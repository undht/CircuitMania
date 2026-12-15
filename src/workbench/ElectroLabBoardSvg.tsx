import React from 'react';
import {
  formatDurationUs,
  type ActiveModuleZone,
  type BoardInputs,
  type TraceStep,
} from '../hardware/types';

interface ElectroLabBoardSvgProps {
  step: TraceStep | null;
  inputs: BoardInputs;
  flashPulseAt: number;
  onToggleButton: (pin: string) => void;
}

const DIP_PIN_OFFSETS: readonly number[] = Array.from({ length: 14 }, (_, i) => i * 8);
const MATRIX_INDICES: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7];
const HANDLE_GRIP_LEFT: readonly number[] = [248, 266, 284, 302];
const HANDLE_GRIP_RIGHT: readonly number[] = [518, 536, 554, 572];
const HEADER_DOTS_BLUE: readonly number[] = Array.from({ length: 12 }, (_, i) => i * 6.2);
const HEADER_DOTS_DARK: readonly number[] = Array.from({ length: 10 }, (_, i) => i * 6.2);

const DPAD_BUTTONS: ReadonlyArray<{
  sw: string;
  ledPin: string;
  cx: number;
  cy: number;
  color: string;
  glow: string;
  label: string;
}> = [
  { sw: 'SW1', ledPin: 'L0', cx: 162, cy: 258, color: '#ef4444', glow: '#fca5a5', label: 'Red Top' },
  { sw: 'SW2', ledPin: 'L1', cx: 134, cy: 286, color: '#2563eb', glow: '#93c5fd', label: 'Blue Left' },
  { sw: 'SW3', ledPin: 'L2', cx: 190, cy: 286, color: '#eab308', glow: '#fde047', label: 'Yellow Right' },
  { sw: 'SW4', ledPin: 'L3', cx: 162, cy: 314, color: '#16a34a', glow: '#86efac', label: 'Green Bottom' },
];

const BANANA_JACKS: ReadonlyArray<{ x: number; fill: string; ring: string; label: string }> = [
  { x: 320, fill: '#1e293b', ring: '#94a3b8', label: 'GND' },
  { x: 378, fill: '#eab308', ring: '#fef08a', label: '3.3V' },
  { x: 436, fill: '#10b981', ring: '#a7f3d0', label: 'VIN' },
  { x: 494, fill: '#dc2626', ring: '#fecaca', label: '+5V' },
];

const ZONE_SIGNAL_PATHS: Record<Exclude<ActiveModuleZone, null>, { d: string; color: string }> = {
  mcu: { d: 'M 152 106 L 152 106', color: '#2563eb' },
  analog: { d: 'M 152 128 L 152 134', color: '#8b5cf6' },
  'digital-io': { d: 'M 44 106 L 37 106 L 37 268 L 44 268', color: '#ec4899' },
  matrix: { d: 'M 260 112 L 264 112 L 264 396 L 250 396', color: '#ef4444' },
  rgb: { d: 'M 44 106 L 37 106 L 37 376 L 78 376', color: '#f59e0b' },
  buzzer: { d: 'M 44 106 L 37 106 L 37 415 L 74 415', color: '#f59e0b' },
  lcd: { d: 'M 260 98 L 282 98', color: '#2563eb' },
  ultrasonic: { d: 'M 260 116 L 264 116 L 264 410 L 372 410', color: '#0284c7' },
  neopixel: { d: 'M 260 116 L 264 116 L 264 408 L 304 408', color: '#06b6d4' },
  ir: { d: 'M 260 119 L 552 119 L 552 74 L 580 74', color: '#f59e0b' },
  wifi: { d: 'M 260 119 L 552 119 L 552 66 L 662 66', color: '#10b981' },
  bluetooth: { d: 'M 260 119 L 552 119 L 552 114 L 662 114', color: '#2563eb' },
  stepper: { d: 'M 260 119 L 552 119 L 552 198 L 632 198', color: '#8b5cf6' },
  servo: { d: 'M 260 119 L 552 119 L 552 294 L 614 294', color: '#2563eb' },
  sd: { d: 'M 260 119 L 552 119 L 552 384 L 566 384', color: '#0f766e' },
  rtc: { d: 'M 260 119 L 552 119 L 552 422 L 615 422', color: '#334155' },
  dht: { d: 'M 260 119 L 552 119 L 552 335 L 698 335 L 698 362', color: '#0ea5e9' },
};

const SectionTab: React.FC<{
  x: number | string;
  y: number | string;
  num: string;
  title: string;
  active?: boolean;
}> = React.memo(function SectionTab({ x, y, num, title, active }) {
  const nx = Number(x);
  const ny = Number(y);
  return (
    <g>
      <rect
        x={nx}
        y={ny}
        width="17"
        height="11.5"
        rx="1.5"
        fill={active ? '#2563eb' : '#1b263b'}
      />
      <text
        x={nx + 8.5}
        y={ny + 8.5}
        textAnchor="middle"
        fill="#ffffff"
        fontSize="7"
        fontWeight="700"
        fontFamily="ui-monospace, SFMono-Regular, monospace"
      >
        {num}
      </text>
      <text
        x={nx + 21}
        y={ny + 8.5}
        fill={active ? '#1d4ed8' : '#1e293b'}
        fontSize="6.7"
        fontWeight="800"
        letterSpacing="0.03em"
        fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
      >
        {title}
      </text>
    </g>
  );
});

export const ElectroLabBoardSvg: React.FC<ElectroLabBoardSvgProps> = React.memo(
  function ElectroLabBoardSvg({ step, inputs, flashPulseAt, onToggleButton }) {
    const pins = step?.pins ?? {};
    const route = step?.signalRoute ?? null;
    const isFlashing = Date.now() - flashPulseAt < 1400;
    const p = step?.peripherals;

    const activeZone = p?.activeZone ?? null;
    const lcdLine0 = (p?.lcd[0] ?? 'ElectroLab Ready').slice(0, 16);
    const lcdLine1 = (p?.lcd[1] ?? 'ATmega328P 16MHz').slice(0, 16);
    const matrixRows = p?.matrixRows ?? [0, 0, 0, 0, 0, 0, 0, 0];
    const [rgbR, rgbG, rgbB] = p?.rgbLed ?? [0, 0, 0];
    const rgbOn = rgbR + rgbG + rgbB > 0;
    const [neoR, neoG, neoB] = p?.neoPixel ?? [0, 0, 0];
    const neoOn = neoR + neoG + neoB > 0 || Boolean(p?.neoRainbow);
    const stepperAngle = p?.stepperAngle ?? 0;
    const servoAngle = p?.servoAngle ?? 90;
    const rtcTime = p?.rtcTime ?? '12:00:00';
    const sdLastFile = p?.sdLastFile ?? null;
    const ultrasonicCm = p?.ultrasonicCm ?? null;
    const dhtTempC = p?.dhtTempC ?? null;
    const dhtHumPct = p?.dhtHumPct ?? null;

    const buzzerActive = Boolean(step?.buzzer.active);
    const buzzerFreq = step?.buzzer.freqHz ?? 0;
    const a0Val = inputs.analogs.A0 ?? 640;
    const a1Val = inputs.analogs.A1 ?? 512;
    const potRotation = -135 + (a0Val / 1023) * 270;
    const tiltActive = Boolean(inputs.buttons.TILT);
    const signalTrace = activeZone ? ZONE_SIGNAL_PATHS[activeZone] : null;

    // Servo horn angle: 0° = left (-90° from up), 90° = straight up (0°), 180° = right (+90°)
    const servoHornDeg = servoAngle - 90;

    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-1.5 select-none">
        <svg
          viewBox="0 0 820 518"
          className="w-full h-full max-h-[460px]"
          role="img"
          aria-label="Interactive ElectroLab briefcase board with ATmega328P-PU microcontroller, LCD 1602 I2C, 8x8 LED Matrix, 4-color D-pad buttons, 400-point breadboard, HC-SR04 Ultrasonic, NeoPixel WS2812, WiFi ESP8266-01, Bluetooth HC-05, 28BYJ-48 Stepper, 9g Servo, microSD, RTC, and DHT22 sensors"
          data-testid="electrolab-board-svg"
        >
          <defs>
            {/* 400-point Breadboard tie-point hole pattern (single DOM node for Chromebook low-RAM) */}
            <pattern id="elBbHoles" width="8.5" height="9" patternUnits="userSpaceOnUse">
              <rect x="2.7" y="3" width="3" height="3" rx="0.5" fill="#475569" />
            </pattern>
            {/* Ultrasonic transducer silver metallic mesh */}
            <radialGradient id="elSonicGrad" cx="42%" cy="38%" r="60%">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="65%" stopColor="#94a3b8" />
              <stop offset="100%" stopColor="#475569" />
            </radialGradient>
            {/* Blue backlit LCD 1602 gradient */}
            <linearGradient id="elLcdBlue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1d4ed8" />
              <stop offset="100%" stopColor="#1e40af" />
            </linearGradient>
            {/* Briefcase dark navy shell gradient */}
            <linearGradient id="elCaseNavy" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#23304c" />
              <stop offset="55%" stopColor="#192338" />
              <stop offset="100%" stopColor="#121a2b" />
            </linearGradient>
          </defs>

          {/* ================= RUGGED ELECTROLAB BRIEFCASE SHELL ================= */}
          {/* Top Hinge Lugs */}
          <rect x="112" y="2" width="68" height="12" rx="3" fill="#1e293b" stroke="#334155" strokeWidth="1" />
          <rect x="640" y="2" width="68" height="12" rx="3" fill="#1e293b" stroke="#334155" strokeWidth="1" />

          {/* Main Briefcase Body */}
          <path
            d="M 38 10 H 782 Q 806 10 808 34 L 814 438 Q 814 468 784 470 H 632 Q 612 470 598 486 L 580 504 Q 568 514 550 514 H 270 Q 252 514 240 504 L 222 486 Q 208 470 188 470 H 36 Q 6 468 6 438 L 12 34 Q 14 10 38 10 Z"
            fill="url(#elCaseNavy)"
            stroke={isFlashing ? '#10b981' : '#334155'}
            strokeWidth={isFlashing ? 3 : 1.6}
          />

          {/* Bottom Curved Carrying Handle Cutout */}
          <path
            d="M 326 488 Q 410 462 494 488 Q 499 492 494 498 Q 410 478 326 498 Q 321 492 326 488 Z"
            fill="#0b1120"
            stroke="#334155"
            strokeWidth="1.2"
          />

          {/* Curved ELECTROLAB Center Badge above Handle */}
          <path
            d="M 342 466 Q 410 442 478 466 L 474 479 Q 410 457 346 479 Z"
            fill="#0f172a"
            stroke="#475569"
            strokeWidth="1"
          />
          <text
            x="410"
            y="466"
            textAnchor="middle"
            fill="#f8fafc"
            fontSize="10.5"
            fontWeight="800"
            letterSpacing="0.16em"
            fontFamily="-apple-system, BlinkMacSystemFont, sans-serif"
          >
            ELECTROLAB
          </text>

          {/* Briefcase Ergonomic Finger Grips Left & Right */}
          {HANDLE_GRIP_LEFT.map((gx, i) => (
            <rect
              key={`gl-${i}`}
              x={gx}
              y={469 - i * 3.5}
              width="12"
              height="19"
              rx="5"
              fill="#334155"
              stroke="#0f172a"
              strokeWidth="1"
            />
          ))}
          {HANDLE_GRIP_RIGHT.map((gx, i) => (
            <rect
              key={`gr-${i}`}
              x={gx}
              y={458.5 + i * 3.5}
              width="12"
              height="19"
              rx="5"
              fill="#334155"
              stroke="#0f172a"
              strokeWidth="1"
            />
          ))}

          {/* ================= CRISP WHITE ELECTROLAB MAIN PCB ================= */}
          <rect
            x="30"
            y="20"
            width="760"
            height="432"
            rx="10"
            fill="#f8fafc"
            stroke="#0f172a"
            strokeWidth="1.5"
          />

          {/* PCB Corner Mounting Screws */}
          {[
            [42, 32],
            [778, 32],
            [42, 440],
            [778, 440],
          ].map(([sx, sy], i) => (
            <g key={`scr-${i}`}>
              <circle cx={sx} cy={sy} r="4.2" fill="#cbd5e1" stroke="#64748b" strokeWidth="0.9" />
              <line x1={sx - 2.4} y1={sy} x2={sx + 2.4} y2={sy} stroke="#475569" strokeWidth="0.9" />
            </g>
          ))}

          {/* ================= TOP-LEFT POWER / USB / BRAND STRIP ================= */}
          <g>
            {/* Power Switch Box */}
            <rect x="52" y="28" width="44" height="34" rx="4" fill="#1e293b" />
            <circle cx="66" cy="41" r="7.5" fill="#0f172a" stroke="#64748b" strokeWidth="1" />
            <circle cx="66" cy="41" r="3" fill="#10b981" />
            <text x="66" y="57" textAnchor="middle" fill="#cbd5e1" fontSize="5.5" fontWeight="700" fontFamily="ui-monospace, monospace">
              POWER
            </text>
            {/* Battery LEDs */}
            <rect x="81" y="34" width="10" height="4" rx="1" fill="#10b981" />
            <rect x="81" y="40" width="10" height="4" rx="1" fill="#10b981" />
            <rect x="81" y="46" width="10" height="4" rx="1" fill="#22c55e" />
            <rect x="81" y="52" width="10" height="4" rx="1" fill="#334155" />

            {/* USB Port */}
            <rect x="102" y="32" width="22" height="26" rx="2.5" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
            <rect x="106" y="37" width="14" height="16" rx="1" fill="#1e293b" />
            <text x="113" y="47" textAnchor="middle" fill="#94a3b8" fontSize="5" fontWeight="700" fontFamily="ui-monospace, monospace">
              USB
            </text>

            {/* Brand Title */}
            <text x="134" y="44" fill="#0f172a" fontSize="12" fontWeight="900" fontFamily="-apple-system, BlinkMacSystemFont, sans-serif">
              ElectroLab
            </text>
            <text x="134" y="56" fill="#475569" fontSize="6.8" fontWeight="600" fontFamily="ui-monospace, SFMono-Regular, monospace">
              ATmega328P · 16 MHz · Uno Compat
            </text>
          </g>

          {/* ================= 00. MICROCONTROLLER (ATMEGA328P-PU) ================= */}
          <g>
            <rect
              x="44"
              y="68"
              width="216"
              height="60"
              rx="4"
              fill="#ffffff"
              stroke={activeZone === 'mcu' ? '#2563eb' : '#cbd5e1'}
              strokeWidth={activeZone === 'mcu' ? 1.8 : 1}
            />
            <SectionTab x="49" y="72" num="00" title="MICROCONTROLLER" active={activeZone === 'mcu'} />

            {/* Live step timing badge inside 00 */}
            <text
              x="254"
              y="80.5"
              textAnchor="end"
              fill={route ? route.color : '#64748b'}
              fontSize="6.8"
              fontWeight="700"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              {step ? `${step.commandName} · ${formatDurationUs(step.durationUs)}` : 'READY · 0 µs'}
            </text>

            {/* 28-pin DIP IC ATMEGA328P-PU */}
            {DIP_PIN_OFFSETS.map((dx, i) => (
              <g key={`dip-${i}`}>
                <rect x={92 + dx} y="89" width="4" height="4.5" fill="#94a3b8" />
                <rect x={92 + dx} y="118.5" width="4" height="4.5" fill="#94a3b8" />
              </g>
            ))}
            <rect x="88" y="93" width="118" height="26" rx="2.5" fill="#111827" stroke="#334155" strokeWidth="1" />
            {/* Pin-1 notch */}
            <path d="M 88 101 A 5 5 0 0 1 88 111" fill="#334155" />
            <text
              x="148"
              y="108.5"
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize="7.4"
              fontWeight="700"
              letterSpacing="0.06em"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
            >
              ATMEGA328P-PU
            </text>
            {/* 16MHz Crystal */}
            <rect x="54" y="96" width="24" height="12" rx="5" fill="#cbd5e1" stroke="#64748b" strokeWidth="0.9" />
            <text x="66" y="104" textAnchor="middle" fill="#334155" fontSize="5.2" fontWeight="700" fontFamily="ui-monospace, monospace">
              16MHz
            </text>
            {/* Reset tactile button */}
            <rect x="218" y="97" width="18" height="16" rx="2.5" fill="#e2e8f0" stroke="#64748b" strokeWidth="0.9" />
            <circle cx="227" cy="105" r="4.5" fill="#dc2626" />
            <text x="227" y="121" textAnchor="middle" fill="#64748b" fontSize="5.2" fontWeight="700" fontFamily="ui-monospace, monospace">
              RST
            </text>
          </g>

          {/* ================= 01. ANALOG INPUTS ================= */}
          <g>
            <rect
              x="44"
              y="134"
              width="216"
              height="80"
              rx="4"
              fill="#ffffff"
              stroke={activeZone === 'analog' ? '#8b5cf6' : '#cbd5e1'}
              strokeWidth={activeZone === 'analog' ? 1.8 : 1}
            />
            <SectionTab x="49" y="138" num="01" title="ANALOG INPUTS" active={activeZone === 'analog'} />

            {/* Sensor rows: TEMT6000 Light, TMP36 Temp, Microphone */}
            <g fontFamily="ui-monospace, SFMono-Regular, monospace">
              {/* Light TEMT6000 */}
              <circle cx="62" cy="161" r="5" fill="#fef3c7" stroke="#d97706" strokeWidth="1" />
              <circle cx="62" cy="161" r="2" fill="#f59e0b" />
              <text x="72" y="160" fill="#0f172a" fontSize="6.4" fontWeight="700">TEMT6000 Light</text>
              <text x="72" y="168" fill="#64748b" fontSize="5.8">A1 · {Math.round((a1Val / 1023) * 100)}%</text>

              {/* Temp TMP36 */}
              <rect x="57" y="176" width="10" height="8" rx="2" fill="#334155" />
              <text x="72" y="180" fill="#0f172a" fontSize="6.4" fontWeight="700">TMP36 Temp</text>
              <text x="72" y="188" fill="#64748b" fontSize="5.8">
                A1 · {Math.round(15 + (a1Val / 1023) * 35)}°C
              </text>

              {/* Microphone */}
              <circle cx="62" cy="201" r="5.5" fill="#94a3b8" stroke="#475569" strokeWidth="1" />
              <circle cx="62" cy="201" r="2.2" fill="#1e293b" />
              <text x="72" y="200" fill="#0f172a" fontSize="6.4" fontWeight="700">Microphone</text>
              <text x="72" y="208" fill="#64748b" fontSize="5.8">A2 · {Math.round(30 + (a0Val / 1023) * 65)} dB</text>
            </g>

            {/* Circular Potentiometer Knob (live rotation from A0) */}
            <g transform="translate(216, 176)">
              <circle cx="0" cy="0" r="23" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
              <circle cx="0" cy="0" r="18" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
              <g transform={`rotate(${potRotation})`}>
                <line x1="0" y1="-4" x2="0" y2="-15" stroke="#f8fafc" strokeWidth="2.4" strokeLinecap="round" />
              </g>
              <circle cx="0" cy="0" r="4" fill="#475569" />
              <text
                x="0"
                y="32"
                textAnchor="middle"
                fill="#334155"
                fontSize="6"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                POT A0: {a0Val}
              </text>
            </g>
          </g>

          {/* ================= 02. DIGITAL I/O (4-COLOR DIAMOND D-PAD + TILT) ================= */}
          <g>
            <rect
              x="44"
              y="220"
              width="216"
              height="112"
              rx="4"
              fill="#ffffff"
              stroke={activeZone === 'digital-io' ? '#ec4899' : '#cbd5e1'}
              strokeWidth={activeZone === 'digital-io' ? 1.8 : 1}
            />
            <SectionTab x="49" y="224" num="02" title="DIGITAL I/O" active={activeZone === 'digital-io'} />

            {/* Left side: Tilt Sensor (clickable) + Pin header strip */}
            <g
              onClick={() => onToggleButton('TILT')}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Toggle ElectroLab TILT sensor (currently ${tiltActive ? 'HIGH' : 'LOW'})`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onToggleButton('TILT');
                }
              }}
            >
              <rect
                x="54"
                y="264"
                width="44"
                height="42"
                rx="4"
                fill={tiltActive ? '#fef3c7' : '#f1f5f9'}
                stroke={tiltActive ? '#d97706' : '#94a3b8'}
                strokeWidth="1.1"
              />
              <circle cx="76" cy="280" r="8" fill="#1e293b" stroke="#64748b" strokeWidth="1" />
              <circle cx={tiltActive ? 79 : 73} cy="280" r="3" fill={tiltActive ? '#f59e0b' : '#94a3b8'} />
              <text x="76" y="300" textAnchor="middle" fill="#1e293b" fontSize="6.2" fontWeight="700" fontFamily="ui-monospace, monospace">
                TILT:{tiltActive ? '1' : '0'}
              </text>
            </g>

            {/* 4-Color Tactile Pushbuttons with Integrated LEDs (Exact Diamond Layout from Photo) */}
            {DPAD_BUTTONS.map((btn) => {
              const pressed = Boolean(inputs.buttons[btn.sw]);
              const ledOn = (pins[btn.ledPin]?.digital ?? 0) === 1;
              const lit = pressed || ledOn;
              return (
                <g
                  key={btn.sw}
                  transform={`translate(${btn.cx}, ${btn.cy})`}
                  onClick={() => onToggleButton(btn.sw)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Toggle ElectroLab ${btn.label} button ${btn.sw} (currently ${pressed ? 'HIGH' : 'LOW'})`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onToggleButton(btn.sw);
                    }
                  }}
                >
                  {/* Rotated square housing */}
                  <rect
                    x="-14"
                    y="-14"
                    width="28"
                    height="28"
                    rx="4"
                    transform="rotate(45)"
                    fill={lit ? btn.glow : '#e2e8f0'}
                    stroke={lit ? btn.color : '#64748b'}
                    strokeWidth={lit ? 1.8 : 1.1}
                  />
                  {/* Colored circular pushbutton cap with center LED */}
                  <circle cx="0" cy="0" r="10.5" fill={btn.color} fillOpacity={lit ? 1 : 0.72} />
                  <circle cx="0" cy="0" r="4.2" fill={lit ? '#ffffff' : 'rgba(255,255,255,0.35)'} />
                </g>
              );
            })}

            <text
              x="248"
              y="326"
              textAnchor="end"
              fill="#64748b"
              fontSize="5.6"
              fontFamily="ui-monospace, monospace"
            >
              CLICK BUTTONS
            </text>
          </g>

          {/* ================= 03. DIGITAL OUTPUTS (RGB + BUZZER + 8x8 LED MATRIX) ================= */}
          <g>
            <rect
              x="44"
              y="338"
              width="216"
              height="106"
              rx="4"
              fill="#ffffff"
              stroke={
                activeZone === 'matrix' || activeZone === 'rgb' || activeZone === 'buzzer'
                  ? '#ef4444'
                  : '#cbd5e1'
              }
              strokeWidth={
                activeZone === 'matrix' || activeZone === 'rgb' || activeZone === 'buzzer' ? 1.8 : 1
              }
            />
            <SectionTab
              x="49"
              y="342"
              num="03"
              title="DIGITAL OUTPUTS"
              active={activeZone === 'matrix' || activeZone === 'rgb' || activeZone === 'buzzer'}
            />

            {/* RGB LED Dome */}
            <g transform="translate(88, 376)">
              {rgbOn && (
                <circle
                  cx="0"
                  cy="0"
                  r="14"
                  fill={`rgb(${rgbR},${rgbG},${rgbB})`}
                  fillOpacity="0.28"
                />
              )}
              <circle
                cx="0"
                cy="0"
                r="9"
                fill={rgbOn ? `rgb(${rgbR},${rgbG},${rgbB})` : '#e2e8f0'}
                stroke="#64748b"
                strokeWidth="1.1"
              />
              <circle cx="-2.5" cy="-2.5" r="2.2" fill="#ffffff" fillOpacity="0.7" />
              <text
                x="14"
                y="2.5"
                fill="#0f172a"
                fontSize="6.4"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                RGB LED
              </text>
            </g>

            {/* Piezo Buzzer */}
            <g transform="translate(88, 415)">
              <circle cx="0" cy="0" r="14" fill="#1e293b" stroke={buzzerActive ? '#f59e0b' : '#475569'} strokeWidth="1.4" />
              <circle cx="0" cy="0" r="4.5" fill={buzzerActive ? '#f59e0b' : '#64748b'} />
              {buzzerActive && (
                <circle
                  cx="0"
                  cy="0"
                  r="17"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="1.6"
                  className="acoustic-wave"
                />
              )}
              <text
                x="18"
                y="-1"
                fill="#0f172a"
                fontSize="6.4"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                BUZZER
              </text>
              <text
                x="18"
                y="8"
                fill={buzzerActive ? '#d97706' : '#64748b'}
                fontSize="5.8"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                {buzzerActive ? `${buzzerFreq} Hz` : 'Muted'}
              </text>
            </g>

            {/* 8x8 LED Matrix I2C Module */}
            <g transform="translate(168, 355)">
              <rect x="0" y="0" width="82" height="82" rx="3" fill="#111827" stroke="#334155" strokeWidth="1.2" />
              {MATRIX_INDICES.map((row) =>
                MATRIX_INDICES.map((col) => {
                  const on = (((matrixRows[row] ?? 0) >> (7 - col)) & 1) === 1;
                  return (
                    <circle
                      key={`m-${row}-${col}`}
                      cx={7.5 + col * 9.6}
                      cy={7.5 + row * 9.6}
                      r={on ? 3.5 : 3.0}
                      fill={on ? '#ef4444' : '#e2e8f0'}
                    />
                  );
                })
              )}
            </g>
          </g>

          {/* ================= 04. DISPLAY (LCD 1602 I2C BLUE BACKLIT) ================= */}
          <g>
            <rect
              x="268"
              y="28"
              width="280"
              height="88"
              rx="4"
              fill="#ffffff"
              stroke={activeZone === 'lcd' ? '#2563eb' : '#cbd5e1'}
              strokeWidth={activeZone === 'lcd' ? 1.8 : 1}
            />
            <SectionTab x="273" y="32" num="04" title="DISPLAY · LCD 1602 I2C" active={activeZone === 'lcd'} />

            {/* LCD Green/Dark PCB Carrier */}
            <rect x="282" y="48" width="252" height="62" rx="3.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.2" />
            {/* 4 Corner Bezel Screws */}
            {[
              [288, 54],
              [528, 54],
              [288, 104],
              [528, 104],
            ].map(([cx, cy], i) => (
              <circle key={`ls-${i}`} cx={cx} cy={cy} r="2.5" fill="#cbd5e1" />
            ))}
            {/* Iconic Blue Backlit 16x2 Character Window */}
            <rect x="296" y="54" width="224" height="50" rx="2.5" fill="url(#elLcdBlue)" stroke="#0f172a" strokeWidth="1.2" />
            {/* 2 Lines of 16-char crisp backlit characters */}
            <text
              x="306"
              y="74"
              fill="#eff6ff"
              fontSize="12.5"
              fontWeight="700"
              letterSpacing="0.14em"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {lcdLine0}
            </text>
            <text
              x="306"
              y="94"
              fill="#dbeafe"
              fontSize="12.5"
              fontWeight="700"
              letterSpacing="0.14em"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            >
              {lcdLine1}
            </text>
          </g>

          {/* ================= 05. PROTOTYPING (400-PT WHITE BREADBOARD) ================= */}
          <g>
            <rect x="268" y="122" width="280" height="190" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
            <SectionTab x="273" y="126" num="05" title="PROTOTYPING · 400 PP" />

            {/* Top Female Pin Header Strips (Blue + Black like the real ElectroLab) */}
            <rect x="284" y="142" width="76" height="10" rx="1.5" fill="#1d4ed8" />
            <rect x="372" y="142" width="66" height="10" rx="1.5" fill="#1e293b" />
            <rect x="448" y="142" width="76" height="10" rx="1.5" fill="#1d4ed8" />
            {HEADER_DOTS_BLUE.map((dx, i) => (
              <g key={`hb-${i}`}>
                <rect x={286 + dx} y="145" width="3.2" height="3.8" fill="#0f172a" />
                <rect x={450 + dx} y="145" width="3.2" height="3.8" fill="#0f172a" />
              </g>
            ))}
            {HEADER_DOTS_DARK.map((dx, i) => (
              <rect key={`hd-${i}`} x={374 + dx} y="145" width="3.2" height="3.8" fill="#64748b" />
            ))}

            {/* 400-point White Solderless Breadboard */}
            <rect x="282" y="158" width="252" height="128" rx="3" fill="#ffffff" stroke="#94a3b8" strokeWidth="1.2" />
            {/* Top Power Rails (+ Red / - Blue) */}
            <line x1="290" y1="165" x2="526" y2="165" stroke="#ef4444" strokeWidth="1.4" />
            <line x1="290" y1="176" x2="526" y2="176" stroke="#2563eb" strokeWidth="1.4" />
            {/* Upper tie-point block (single pattern fill = 1 DOM node!) */}
            <rect x="292" y="182" width="232" height="36" fill="url(#elBbHoles)" />
            {/* Center DIP Trench */}
            <rect x="284" y="219" width="248" height="7" fill="#e2e8f0" />
            {/* Lower tie-point block */}
            <rect x="292" y="227" width="232" height="36" fill="url(#elBbHoles)" />
            {/* Bottom Power Rails (+ Red / - Blue) */}
            <line x1="290" y1="269" x2="526" y2="269" stroke="#ef4444" strokeWidth="1.4" />
            <line x1="290" y1="280" x2="526" y2="280" stroke="#2563eb" strokeWidth="1.4" />

            {/* Bottom Pin Header Strips */}
            <rect x="304" y="293" width="84" height="10" rx="1.5" fill="#1e293b" />
            <rect x="400" y="293" width="114" height="10" rx="1.5" fill="#1d4ed8" />
          </g>

          {/* ================= 06. POWER SUPPLY (4 BANANA JACKS) ================= */}
          <g>
            <rect x="268" y="318" width="280" height="42" rx="4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
            <SectionTab x="273" y="322" num="06" title="POWER SUPPLY" />

            {BANANA_JACKS.map((jack) => (
              <g key={jack.label} transform={`translate(${jack.x}, 343)`}>
                <circle cx="0" cy="0" r="10.5" fill={jack.fill} stroke="#0f172a" strokeWidth="1" />
                <circle cx="0" cy="0" r="6" fill={jack.ring} />
                <circle cx="0" cy="0" r="3.4" fill="#0f172a" />
                <text
                  x="15"
                  y="2.5"
                  fill="#334155"
                  fontSize="6"
                  fontWeight="700"
                  fontFamily="ui-monospace, monospace"
                >
                  {jack.label}
                </text>
              </g>
            ))}
          </g>

          {/* ================= 07. SUPERSONIC EFFECTS (HC-SR04 + NEOPIXEL WS2812) ================= */}
          <g>
            <rect
              x="268"
              y="366"
              width="280"
              height="78"
              rx="4"
              fill="#ffffff"
              stroke={
                activeZone === 'ultrasonic' || activeZone === 'neopixel' ? '#0284c7' : '#cbd5e1'
              }
              strokeWidth={activeZone === 'ultrasonic' || activeZone === 'neopixel' ? 1.8 : 1}
            />
            <SectionTab
              x="273"
              y="370"
              num="07"
              title="SUPERSONIC EFFECTS"
              active={activeZone === 'ultrasonic' || activeZone === 'neopixel'}
            />

            {/* NeoPixel WS2812 SMD Package */}
            <g transform="translate(316, 408)">
              {neoOn && (
                <circle
                  cx="0"
                  cy="0"
                  r="17"
                  fill={`rgb(${neoR},${neoG},${neoB})`}
                  fillOpacity="0.28"
                />
              )}
              <rect x="-11" y="-11" width="22" height="22" rx="3" fill="#f1f5f9" stroke="#64748b" strokeWidth="1.1" />
              <circle
                cx="0"
                cy="0"
                r="7.5"
                fill={neoOn ? `rgb(${neoR},${neoG},${neoB})` : '#cbd5e1'}
                stroke="#475569"
                strokeWidth="0.9"
              />
              <text
                x="0"
                y="22"
                textAnchor="middle"
                fill="#0f172a"
                fontSize="6"
                fontWeight="700"
                fontFamily="ui-monospace, monospace"
              >
                WS2812
              </text>
            </g>

            {/* Iconic HC-SR04 Ultrasonic Sensor (Twin Silver Circular Transducers) */}
            <g transform="translate(372, 386)">
              <rect x="0" y="0" width="124" height="48" rx="4" fill="#1d4ed8" stroke="#1e3a8a" strokeWidth="1.2" />
              {/* Left Transducer (TX) */}
              <circle cx="32" cy="24" r="18" fill="url(#elSonicGrad)" stroke="#334155" strokeWidth="1.2" />
              <circle cx="32" cy="24" r="12" fill="none" stroke="#334155" strokeWidth="0.8" strokeDasharray="2 2" />
              <circle cx="32" cy="24" r="5" fill="#1e293b" />
              {/* Right Transducer (RX) */}
              <circle cx="92" cy="24" r="18" fill="url(#elSonicGrad)" stroke="#334155" strokeWidth="1.2" />
              <circle cx="92" cy="24" r="12" fill="none" stroke="#334155" strokeWidth="0.8" strokeDasharray="2 2" />
              <circle cx="92" cy="24" r="5" fill="#1e293b" />
              {/* Center Crystal + HC-SR04 text */}
              <rect x="57" y="9" width="10" height="5" rx="2" fill="#e2e8f0" />
              <text x="62" y="39" textAnchor="middle" fill="#eff6ff" fontSize="5.8" fontWeight="700" fontFamily="ui-monospace, monospace">
                HC-SR04
              </text>
              {activeZone === 'ultrasonic' && (
                <circle cx="32" cy="24" r="21" fill="none" stroke="#38bdf8" strokeWidth="1.5" className="acoustic-wave" />
              )}
            </g>

            <text
              x="540"
              y="412"
              textAnchor="end"
              fill={ultrasonicCm !== null ? '#0369a1' : '#64748b'}
              fontSize="7"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {ultrasonicCm !== null ? `${ultrasonicCm} cm` : '2-400cm'}
            </text>
          </g>

          {/* ================= 08. COMMUNICATIONS (IR + ESP8266-01 WIFI + HC-05 BT) ================= */}
          <g>
            <rect
              x="556"
              y="28"
              width="220"
              height="112"
              rx="4"
              fill="#ffffff"
              stroke={
                activeZone === 'wifi' || activeZone === 'bluetooth' || activeZone === 'ir'
                  ? '#10b981'
                  : '#cbd5e1'
              }
              strokeWidth={
                activeZone === 'wifi' || activeZone === 'bluetooth' || activeZone === 'ir' ? 1.8 : 1
              }
            />
            <SectionTab
              x="561"
              y="32"
              num="08"
              title="COMMUNICATIONS"
              active={activeZone === 'wifi' || activeZone === 'bluetooth' || activeZone === 'ir'}
            />

            {/* IR Emitter / Receiver */}
            <g transform="translate(592, 74)">
              <circle cx="-10" cy="0" r="6" fill={activeZone === 'ir' ? '#f59e0b' : '#cbd5e1'} stroke="#475569" strokeWidth="1" />
              <rect x="6" y="-7" width="14" height="14" rx="2" fill="#1e293b" stroke={activeZone === 'ir' ? '#f59e0b' : '#475569'} strokeWidth="1" />
              <text x="2" y="18" textAnchor="middle" fill="#334155" fontSize="6" fontWeight="700" fontFamily="ui-monospace, monospace">
                IR TX/RX
              </text>
            </g>

            {/* ESP8266-01 WiFi Module (Black PCB + Gold Meander Antenna) */}
            <g transform="translate(662, 48)">
              <rect
                x="0"
                y="0"
                width="102"
                height="38"
                rx="2.5"
                fill="#18181b"
                stroke={activeZone === 'wifi' ? '#10b981' : '#3f3f46'}
                strokeWidth={activeZone === 'wifi' ? 1.8 : 1}
              />
              {/* IC chip */}
              <rect x="20" y="9" width="22" height="20" rx="1.5" fill="#27272a" stroke="#52525b" strokeWidth="0.8" />
              {/* Gold PCB trace antenna */}
              <path
                d="M 62 30 V 10 H 69 V 26 H 76 V 10 H 83 V 26 H 90 V 10 H 95"
                fill="none"
                stroke="#eab308"
                strokeWidth="1.8"
                strokeLinecap="square"
              />
              <circle cx="10" cy="12" r="3" fill={activeZone === 'wifi' ? '#10b981' : '#3f3f46'} />
              <text x="34" y="34" fill="#d4d4d8" fontSize="5.4" fontWeight="700" fontFamily="ui-monospace, monospace">
                ESP8266-01 WiFi
              </text>
            </g>

            {/* HC-05 Bluetooth Module (Green PCB + Gold Antenna) */}
            <g transform="translate(662, 94)">
              <rect
                x="0"
                y="0"
                width="102"
                height="38"
                rx="2.5"
                fill="#15803d"
                stroke={activeZone === 'bluetooth' ? '#38bdf8' : '#166534'}
                strokeWidth={activeZone === 'bluetooth' ? 1.8 : 1}
              />
              <rect x="20" y="9" width="24" height="20" rx="1.5" fill="#14532d" stroke="#22c55e" strokeWidth="0.8" />
              <path
                d="M 64 30 V 10 H 71 V 26 H 78 V 10 H 85 V 26 H 92 V 10"
                fill="none"
                stroke="#facc15"
                strokeWidth="1.6"
              />
              <circle cx="10" cy="12" r="3" fill={activeZone === 'bluetooth' ? '#38bdf8' : '#14532d'} />
              <text x="34" y="34" fill="#dcfce7" fontSize="5.4" fontWeight="700" fontFamily="ui-monospace, monospace">
                HC-05 Bluetooth
              </text>
            </g>
          </g>

          {/* ================= 09. MOTORS (28BYJ-48 STEPPER + 9g SERVO 0-180°) ================= */}
          <g>
            <rect
              x="556"
              y="146"
              width="220"
              height="186"
              rx="4"
              fill="#ffffff"
              stroke={
                activeZone === 'stepper' || activeZone === 'servo' ? '#8b5cf6' : '#cbd5e1'
              }
              strokeWidth={activeZone === 'stepper' || activeZone === 'servo' ? 1.8 : 1}
            />
            <SectionTab
              x="561"
              y="150"
              num="09"
              title="MOTORS"
              active={activeZone === 'stepper' || activeZone === 'servo'}
            />

            {/* Stepper Motor 28BYJ-48 */}
            <g transform="translate(666, 198)">
              {/* Mounting ears */}
              <rect x="-34" y="-6" width="68" height="12" rx="6" fill="#cbd5e1" stroke="#64748b" strokeWidth="0.9" />
              {/* Metallic cylinder */}
              <circle cx="0" cy="0" r="24" fill="#e2e8f0" stroke={activeZone === 'stepper' ? '#8b5cf6' : '#64748b'} strokeWidth="1.4" />
              <circle cx="0" cy="0" r="18" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.9" />
              {/* Rotating brass shaft + pointer */}
              <g transform={`rotate(${stepperAngle})`}>
                <line x1="0" y1="0" x2="0" y2="-15" stroke="#7c3aed" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="0" cy="0" r="5" fill="#d97706" stroke="#92400e" strokeWidth="1" />
              </g>
              <text x="-82" y="-4" fill="#0f172a" fontSize="6.4" fontWeight="700" fontFamily="ui-monospace, monospace">
                28BYJ-48
              </text>
              <text x="-82" y="6" fill="#64748b" fontSize="5.8" fontFamily="ui-monospace, monospace">
                Stepper
              </text>
              <text x="38" y="3" fill="#7c3aed" fontSize="7" fontWeight="700" fontFamily="ui-monospace, monospace">
                {stepperAngle}°
              </text>
            </g>

            {/* Servo 0-180° 9g (Protractor Arc + Blue SG90 Body + Rotating Horn) */}
            <g transform="translate(666, 294)">
              {/* Semicircular 0° - 180° Protractor Scale */}
              <path
                d="M -52 0 A 52 52 0 0 1 52 0"
                fill="none"
                stroke="#1e293b"
                strokeWidth="1.5"
              />
              <line x1="-52" y1="0" x2="-45" y2="0" stroke="#1e293b" strokeWidth="1.2" />
              <line x1="52" y1="0" x2="45" y2="0" stroke="#1e293b" strokeWidth="1.2" />
              <line x1="0" y1="-52" x2="0" y2="-45" stroke="#1e293b" strokeWidth="1.2" />
              <text x="-58" y="3" textAnchor="end" fill="#475569" fontSize="5.8" fontFamily="ui-monospace, monospace">0°</text>
              <text x="0" y="-56" textAnchor="middle" fill="#475569" fontSize="5.8" fontFamily="ui-monospace, monospace">90°</text>
              <text x="58" y="3" fill="#475569" fontSize="5.8" fontFamily="ui-monospace, monospace">180°</text>

              {/* Blue SG90 Micro Servo Body */}
              <rect x="-13" y="-12" width="26" height="40" rx="3" fill="#2563eb" stroke="#1e40af" strokeWidth="1.2" />
              <rect x="-17" y="-2" width="34" height="5" rx="1.5" fill="#1d4ed8" />

              {/* Live Rotating White Servo Horn */}
              <g transform={`rotate(${servoHornDeg})`}>
                <path
                  d="M -4 4 L -2.5 -36 Q 0 -40 2.5 -36 L 4 4 Z"
                  fill="#ffffff"
                  stroke="#0f172a"
                  strokeWidth="1.1"
                />
                <circle cx="0" cy="0" r="4.2" fill="#e2e8f0" stroke="#1e293b" strokeWidth="1" />
              </g>

              <text x="-94" y="20" fill="#0f172a" fontSize="6.4" fontWeight="700" fontFamily="ui-monospace, monospace">
                SERVO 9g
              </text>
              <text x="-94" y="30" fill="#2563eb" fontSize="7" fontWeight="700" fontFamily="ui-monospace, monospace">
                {servoAngle}°
              </text>
            </g>
          </g>

          {/* ================= 10. DATA LOGGER (microSD + RTC I2C) ================= */}
          <g>
            <rect
              x="556"
              y="338"
              width="106"
              height="106"
              rx="4"
              fill="#ffffff"
              stroke={activeZone === 'sd' || activeZone === 'rtc' ? '#0f766e' : '#cbd5e1'}
              strokeWidth={activeZone === 'sd' || activeZone === 'rtc' ? 1.8 : 1}
            />
            <SectionTab
              x="561"
              y="342"
              num="10"
              title="DATA LOGGER"
              active={activeZone === 'sd' || activeZone === 'rtc'}
            />

            {/* microSD Metal Card Reader Slot */}
            <g transform="translate(566, 362)">
              <rect
                x="0"
                y="0"
                width="34"
                height="44"
                rx="2.5"
                fill="#cbd5e1"
                stroke={activeZone === 'sd' ? '#10b981' : '#64748b'}
                strokeWidth="1.2"
              />
              <rect x="6" y="36" width="22" height="5" rx="1" fill="#1e293b" />
              <text x="17" y="18" textAnchor="middle" fill="#334155" fontSize="5.5" fontWeight="800" fontFamily="ui-monospace, monospace">
                micro
              </text>
              <text x="17" y="26" textAnchor="middle" fill="#334155" fontSize="6.5" fontWeight="800" fontFamily="ui-monospace, monospace">
                SD
              </text>
            </g>

            {/* RTC I2C Coin Battery */}
            <g transform="translate(632, 386)">
              <circle
                cx="0"
                cy="0"
                r="17"
                fill="#e2e8f0"
                stroke={activeZone === 'rtc' ? '#2563eb' : '#64748b'}
                strokeWidth="1.2"
              />
              <circle cx="0" cy="0" r="12" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.9" />
              <text x="0" y="-1" textAnchor="middle" fill="#334155" fontSize="5" fontWeight="700" fontFamily="ui-monospace, monospace">
                CR2032
              </text>
              <text x="0" y="6" textAnchor="middle" fill="#475569" fontSize="5" fontWeight="700" fontFamily="ui-monospace, monospace">
                RTC
              </text>
            </g>

            {/* Live RTC Time & SD Status */}
            <text
              x="565"
              y="423"
              fill={activeZone === 'rtc' ? '#1d4ed8' : '#334155'}
              fontSize="6.4"
              fontWeight="700"
              fontFamily="ui-monospace, monospace"
            >
              {rtcTime}
            </text>
            <text
              x="565"
              y="435"
              fill={sdLastFile ? '#0f766e' : '#64748b'}
              fontSize="5.8"
              fontWeight="600"
              fontFamily="ui-monospace, monospace"
            >
              {sdLastFile ? `SD: ${sdLastFile.slice(0, 12)}` : 'SD: Ready'}
            </text>
          </g>

          {/* ================= 11. SENSORS (DHT22 + ADXL345 I2C) ================= */}
          <g>
            <rect
              x="668"
              y="338"
              width="108"
              height="106"
              rx="4"
              fill="#ffffff"
              stroke={activeZone === 'dht' ? '#0ea5e9' : '#cbd5e1'}
              strokeWidth={activeZone === 'dht' ? 1.8 : 1}
            />
            <SectionTab x="673" y="342" num="11" title="SENSORS" active={activeZone === 'dht'} />

            {/* White Vented DHT22 Module */}
            <g transform="translate(680, 362)">
              <rect
                x="0"
                y="0"
                width="36"
                height="44"
                rx="3"
                fill="#f8fafc"
                stroke={activeZone === 'dht' ? '#0ea5e9' : '#64748b'}
                strokeWidth="1.2"
              />
              {/* Vent Grille Slots */}
              {[8, 15, 22, 29].map((vy) => (
                <g key={`v-${vy}`}>
                  <rect x="6" y={vy} width="10" height="3.5" rx="0.8" fill="#cbd5e1" />
                  <rect x="20" y={vy} width="10" height="3.5" rx="0.8" fill="#cbd5e1" />
                </g>
              ))}
              <text x="18" y="40" textAnchor="middle" fill="#334155" fontSize="5.5" fontWeight="800" fontFamily="ui-monospace, monospace">
                DHT22
              </text>
            </g>

            {/* DHT22 Live Values + ADXL345 Chip */}
            <text x="724" y="374" fill="#0f172a" fontSize="6.4" fontWeight="700" fontFamily="ui-monospace, monospace">
              {dhtTempC !== null ? `${dhtTempC} °C` : `${Math.round(15 + (a1Val / 1023) * 35)} °C`}
            </text>
            <text x="724" y="385" fill="#0284c7" fontSize="6.4" fontWeight="700" fontFamily="ui-monospace, monospace">
              {dhtHumPct !== null ? `${dhtHumPct}% RH` : `${Math.round(25 + (a1Val / 1023) * 65)}% RH`}
            </text>

            {/* ADXL345 Accelerometer Chip */}
            <rect x="726" y="398" width="38" height="22" rx="2.5" fill="#1e293b" stroke="#475569" strokeWidth="1" />
            <text x="745" y="411" textAnchor="middle" fill="#e2e8f0" fontSize="5.5" fontWeight="700" fontFamily="ui-monospace, monospace">
              ADXL345
            </text>
            <text x="745" y="432" textAnchor="middle" fill="#64748b" fontSize="5.4" fontFamily="ui-monospace, monospace">
              3-AXIS I2C
            </text>
          </g>

          {/* ================= LIVE ANIMATED SIGNAL ROUTE OVERLAY ================= */}
          {signalTrace && activeZone !== 'mcu' && (
            <g pointerEvents="none">
              <path
                d={signalTrace.d}
                fill="none"
                stroke={signalTrace.color}
                strokeWidth="3.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity="0.85"
              />
              <path
                d={signalTrace.d}
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.8"
                strokeLinejoin="round"
                strokeLinecap="round"
                className="signal-flow-animated"
              />
            </g>
          )}
        </svg>
      </div>
    );
  }
);

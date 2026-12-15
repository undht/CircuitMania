import React from 'react';
import { formatDurationUs, type BoardInputs, type TraceStep } from '../hardware/types';

interface ArduinoBoardSvgProps {
  step: TraceStep | null;
  inputs: BoardInputs;
  flashPulseAt: number;
  onToggleButton: (pin: string) => void;
}

const DIGITAL_HEADER_PINS = [
  { key: 'D13', label: '13', x: 204, pwm: false },
  { key: 'D12', label: '12', x: 224, pwm: false },
  { key: 'D11', label: '~11', x: 244, pwm: true },
  { key: 'D10', label: '~10', x: 264, pwm: true },
  { key: 'D9', label: '~9', x: 284, pwm: true },
  { key: 'D8', label: '8', x: 304, pwm: false },
  { key: 'D7', label: '7', x: 332, pwm: false },
  { key: 'D6', label: '~6', x: 352, pwm: true },
  { key: 'D5', label: '~5', x: 372, pwm: true },
  { key: 'D4', label: '4', x: 392, pwm: false },
  { key: 'D3', label: '~3', x: 412, pwm: true },
  { key: 'D2', label: '2', x: 432, pwm: false },
];

const ANALOG_HEADER_PINS = [
  { key: 'A0', x: 332 },
  { key: 'A1', x: 352 },
  { key: 'A2', x: 372 },
  { key: 'A3', x: 392 },
  { key: 'A4', x: 412 },
  { key: 'A5', x: 432 },
];

export const ArduinoBoardSvg: React.FC<ArduinoBoardSvgProps> = React.memo(function ArduinoBoardSvg({
  step,
  inputs,
  flashPulseAt,
  onToggleButton,
}) {
  const pins = step?.pins ?? {};
  const activePin = step?.targetPin ?? null;
  const route = step?.signalRoute ?? null;
  const isFlashing = Date.now() - flashPulseAt < 1400;

  const d13High = (pins.D13?.digital ?? 0) === 1;
  const d12High = (pins.D12?.digital ?? 0) === 1;
  const d11High = (pins.D11?.digital ?? 0) === 1;
  const d9Pwm = pins.D9?.pwm ?? (pins.D9?.digital ? 255 : 0);
  const d9Opacity = Math.max(0.12, d9Pwm / 255);
  const buzzerActive = Boolean(step?.buzzer.active);
  const buzzerFreq = step?.buzzer.freqHz ?? 0;
  const servoAngle = pins.D6?.servoAngle ?? 0;
  const a0Val = inputs.analogs.A0 ?? 512;
  const a0Angle = -135 + (a0Val / 1023) * 270;
  const btnPressed = Boolean(inputs.buttons.D2);
  const txActive = activePin === 'TX';

  const wireDefs = [
    {
      pin: 'D13',
      color: '#ef4444',
      d: 'M 204 128 L 204 72 L 548 72 L 548 92',
      mcuTrace: 'M 268 242 L 204 242 L 204 140',
    },
    {
      pin: 'D12',
      color: '#f59e0b',
      d: 'M 224 128 L 224 80 L 604 80 L 604 92',
      mcuTrace: 'M 280 242 L 224 242 L 224 140',
    },
    {
      pin: 'D11',
      color: '#10b981',
      d: 'M 244 128 L 244 88 L 660 88 L 660 92',
      mcuTrace: 'M 294 242 L 244 242 L 244 140',
    },
    {
      pin: 'D9',
      color: '#38bdf8',
      d: 'M 284 128 L 284 96 L 716 96 L 716 102',
      mcuTrace: 'M 318 242 L 284 242 L 284 140',
    },
    {
      pin: 'D8',
      color: '#fbbf24',
      d: 'M 304 128 L 304 114 L 548 114 L 548 192',
      mcuTrace: 'M 332 242 L 304 242 L 304 140',
    },
    {
      pin: 'D6',
      color: '#a855f7',
      d: 'M 352 128 L 352 106 L 660 106 L 660 192',
      mcuTrace: 'M 358 242 L 352 242 L 352 140',
    },
    {
      pin: 'D2',
      color: '#06b6d4',
      d: 'M 432 128 L 432 150 L 548 150 L 548 294',
      mcuTrace: 'M 412 242 L 432 242 L 432 140',
    },
    {
      pin: 'A0',
      color: '#c084fc',
      d: 'M 332 346 L 332 372 L 660 372 L 660 330',
      mcuTrace: 'M 340 278 L 332 278 L 332 332',
    },
  ];

  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-2 select-none">
      <svg
        viewBox="0 0 780 410"
        className="w-full h-full max-h-[410px]"
        role="img"
        aria-label="Interactive Arduino Uno R3 hardware visualizer with live pin signal traces and connected breadboard components"
        data-testid="arduino-board-svg"
      >
        <defs>
          <linearGradient id="unoPcb" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0b5c73" />
            <stop offset="100%" stopColor="#073d4e" />
          </linearGradient>
        </defs>

        {/* Arduino Uno & breadboard sit directly on the drafting mat */}

        {/* ARDUINO UNO R3 PCB */}
        <g>
          {/* Main PCB silhouette */}
          <path
            d="M 62 118 L 448 118 L 464 134 L 464 334 L 448 352 L 62 352 Z"
            fill="url(#unoPcb)"
            stroke={isFlashing ? '#10b981' : '#14829e'}
            strokeWidth={isFlashing ? 2.5 : 1.5}
          />

          {/* USB-B Metal Shield */}
          <rect x="34" y="142" width="48" height="44" rx="3" fill="#94a3b8" stroke="#475569" strokeWidth="1.5" />
          <rect x="38" y="150" width="12" height="28" rx="1" fill="#64748b" />
          <text x="58" y="168" fill="#0f172a" fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">USB</text>

          {/* DC Barrel Power Jack */}
          <rect x="36" y="286" width="46" height="38" rx="3" fill="#1e293b" stroke="#475569" strokeWidth="1.5" />
          <text x="45" y="309" fill="#94a3b8" fontSize="8" fontFamily="JetBrains Mono, monospace">7-12V</text>

          {/* Reset Tactile Button */}
          <rect x="92" y="128" width="18" height="18" rx="3" fill="#cbd5e1" stroke="#475569" strokeWidth="1" />
          <circle cx="101" cy="137" r="4.5" fill="#e11d48" />
          <text x="90" y="156" fill="#cbd5e1" fontSize="7" fontFamily="JetBrains Mono, monospace">RST</text>

          {/* Silkscreen Branding */}
          <text x="112" y="198" fill="#e2e8f0" fontSize="14" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif" letterSpacing="0.06em">
            ARDUINO
          </text>
          <text x="112" y="213" fill="#7dd3fc" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            UNO R3 · 16 MHz
          </text>

          {/* 16 MHz Crystal */}
          <rect x="200" y="286" width="26" height="11" rx="5.5" fill="#cbd5e1" stroke="#64748b" strokeWidth="1" />
          <text x="213" y="309" textAnchor="middle" fill="#94a3b8" fontSize="7.5" fontFamily="JetBrains Mono, monospace">16MHz</text>

          {/* Onboard Status LEDs: ON, L (D13), TX, RX */}
          <g>
            <circle cx="136" cy="236" r="7" fill="#10b981" fillOpacity="0.28" />
            <circle cx="136" cy="236" r="4" fill="#10b981" />
            <text x="145" y="239" fill="#cbd5e1" fontSize="8" fontFamily="ui-monospace, monospace">ON</text>

            {d13High && <circle cx="136" cy="252" r="7.5" fill="#f59e0b" fillOpacity="0.34" />}
            <circle
              cx="136"
              cy="252"
              r="4"
              fill={d13High ? '#f59e0b' : '#334155'}
            />
            <text x="145" y="255" fill="#cbd5e1" fontSize="8" fontFamily="ui-monospace, monospace">L (D13)</text>

            {txActive && <circle cx="136" cy="268" r="7.5" fill="#14b8a6" fillOpacity="0.34" />}
            <circle
              cx="136"
              cy="268"
              r="4"
              fill={txActive ? '#14b8a6' : '#334155'}
            />
            <text x="145" y="271" fill="#cbd5e1" fontSize="8" fontFamily="ui-monospace, monospace">TX</text>

            <circle cx="136" cy="284" r="4" fill="#334155" />
            <text x="145" y="287" fill="#cbd5e1" fontSize="8" fontFamily="ui-monospace, monospace">RX</text>
          </g>

          {/* Internal PCB copper traces from ATmega328P to active pin */}
          {wireDefs.map((w) => {
            const isCurrent = activePin === w.pin;
            return (
              <path
                key={`mcu-${w.pin}`}
                d={w.mcuTrace}
                fill="none"
                stroke={isCurrent ? w.color : 'rgba(125, 211, 252, 0.14)'}
                strokeWidth={isCurrent ? 2.5 : 1}
                className={isCurrent ? 'signal-flow-animated' : undefined}
              />
            );
          })}

          {/* ATmega328P Microcontroller DIP-28 Chip */}
          <g>
            <rect
              x="252"
              y="224"
              width="174"
              height="68"
              rx="4"
              fill="#111827"
              stroke={step?.signalRoute?.kind === 'timing' ? '#f97316' : '#475569'}
              strokeWidth={step?.signalRoute?.kind === 'timing' ? 2.2 : 1.5}
            />
            {/* IC Pin legs */}
            {Array.from({ length: 14 }).map((_, idx) => (
              <g key={idx}>
                <rect x={262 + idx * 11.4} y="219" width="5" height="5" fill="#94a3b8" />
                <rect x={262 + idx * 11.4} y="292" width="5" height="5" fill="#94a3b8" />
              </g>
            ))}
            <path d="M 252 248 A 8 8 0 0 1 252 268" fill="none" stroke="#475569" strokeWidth="1.5" />
            <text x="339" y="253" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              ATmega328P
            </text>
            <text x="339" y="268" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              {step ? `${step.commandName} · ${formatDurationUs(step.durationUs)}` : 'READY'}
            </text>
          </g>

          {/* Top Digital Pin Header Strip */}
          <rect x="194" y="122" width="250" height="20" rx="2" fill="#0f172a" stroke="#334155" strokeWidth="1" />
          <text x="198" y="113" fill="#94a3b8" fontSize="8" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            DIGITAL (PWM ~)
          </text>
          {DIGITAL_HEADER_PINS.map((p) => {
            const pState = pins[p.key];
            const isCurrent = activePin === p.key;
            const isHigh = (pState?.digital ?? 0) === 1;
            const hasPwm = pState?.pwm !== null && (pState?.pwm ?? 0) > 0;
            return (
              <g key={p.key}>
                <rect
                  x={p.x - 5}
                  y={127}
                  width="10"
                  height="10"
                  rx="1.5"
                  fill={isCurrent ? '#0ea5e9' : hasPwm ? '#8b5cf6' : isHigh ? '#10b981' : '#1e293b'}
                  stroke={isCurrent ? '#e0f2fe' : '#64748b'}
                  strokeWidth={isCurrent ? 1.5 : 0.8}
                />
                <text
                  x={p.x}
                  y={153}
                  textAnchor="middle"
                  fill={isCurrent ? '#38bdf8' : '#cbd5e1'}
                  fontSize="7.5"
                  fontWeight={isCurrent ? '700' : '500'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {p.label}
                </text>
              </g>
            );
          })}

          {/* Bottom Power & Analog Pin Header Strip */}
          <rect x="194" y="328" width="114" height="20" rx="2" fill="#0f172a" stroke="#334155" strokeWidth="1" />
          <text x="200" y="323" fill="#94a3b8" fontSize="7.5" fontFamily="JetBrains Mono, monospace">POWER: 3.3V · 5V · GND</text>
          {[210, 232, 254, 276, 296].map((x) => (
            <rect key={x} x={x - 4} y="334" width="8" height="8" rx="1" fill="#334155" stroke="#64748b" strokeWidth="0.7" />
          ))}

          <rect x="322" y="328" width="122" height="20" rx="2" fill="#0f172a" stroke="#334155" strokeWidth="1" />
          <text x="326" y="323" fill="#94a3b8" fontSize="7.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">ANALOG IN</text>
          {ANALOG_HEADER_PINS.map((p) => {
            const isCurrent = activePin === p.key;
            return (
              <g key={p.key}>
                <rect
                  x={p.x - 5}
                  y={333}
                  width="10"
                  height="10"
                  rx="1.5"
                  fill={isCurrent ? '#a855f7' : '#1e293b'}
                  stroke={isCurrent ? '#f3e8ff' : '#64748b'}
                  strokeWidth={isCurrent ? 1.5 : 0.8}
                />
                <text
                  x={p.x}
                  y={360}
                  textAnchor="middle"
                  fill={isCurrent ? '#c084fc' : '#cbd5e1'}
                  fontSize="7.5"
                  fontWeight={isCurrent ? '700' : '500'}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {p.key}
                </text>
              </g>
            );
          })}
        </g>

        {/* JUMPER WIRES FROM ARDUINO TO BREADBOARD PERIPHERALS */}
        {wireDefs.map((w) => {
          const isCurrent = activePin === w.pin;
          const pinSt = pins[w.pin];
          const isEnergized =
            isCurrent ||
            (pinSt?.digital === 1 && w.pin !== 'D2') ||
            (pinSt?.pwm !== null && (pinSt?.pwm ?? 0) > 0);
          return (
            <g key={w.pin}>
              <path
                d={w.d}
                fill="none"
                stroke={w.color}
                strokeWidth={isCurrent ? 3.5 : isEnergized ? 2.4 : 1.5}
                strokeOpacity={isCurrent ? 1 : isEnergized ? 0.88 : 0.38}
                strokeLinejoin="round"
              />
              {isCurrent && (
                <path
                  d={w.d}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  className="signal-flow-animated"
                />
              )}
            </g>
          );
        })}

        {/* CONNECTED BREADBOARD PERIPHERAL DECK */}
        <g>
          <rect
            x="512"
            y="42"
            width="244"
            height="334"
            rx="8"
            fill="var(--bg-panel)"
            stroke="var(--border-subtle)"
            strokeWidth="1.2"
          />
          <text
            x="526"
            y="62"
            fill="var(--text-secondary)"
            fontSize="10"
            fontWeight="600"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            Connected Breadboard Peripherals
          </text>

          {/* 4 LEDs: D13 Red, D12 Yellow, D11 Green, D9 Blue PWM */}
          {[
            { pin: 'D13', name: 'RED', x: 548, on: d13High, fill: '#ef4444', opacity: d13High ? 1 : 0.18, sub: d13High ? '5V' : '0V' },
            { pin: 'D12', name: 'YEL', x: 604, on: d12High, fill: '#f59e0b', opacity: d12High ? 1 : 0.18, sub: d12High ? '5V' : '0V' },
            { pin: 'D11', name: 'GRN', x: 660, on: d11High, fill: '#10b981', opacity: d11High ? 1 : 0.18, sub: d11High ? '5V' : '0V' },
            { pin: 'D9', name: 'PWM', x: 716, on: d9Pwm > 0, fill: '#38bdf8', opacity: d9Opacity, sub: `${Math.round((d9Pwm / 255) * 100)}%` },
          ].map((led) => {
            const isTarget = activePin === led.pin;
            return (
              <g key={led.pin}>
                <rect
                  x={led.x - 23}
                  y="92"
                  width="46"
                  height="64"
                  rx="6"
                  fill="var(--bg-elevated)"
                  stroke={isTarget ? led.fill : 'var(--border-subtle)'}
                  strokeWidth={isTarget ? 1.8 : 1}
                />
                {led.on && (
                  <circle
                    cx={led.x}
                    cy="115"
                    r="16"
                    fill={led.fill}
                    fillOpacity={led.opacity * 0.25}
                  />
                )}
                <circle
                  cx={led.x}
                  cy="115"
                  r="11"
                  fill={led.fill}
                  fillOpacity={led.opacity}
                />
                <circle cx={led.x - 3} cy="111" r="3" fill="#ffffff" fillOpacity={led.on ? 0.55 : 0.15} />
                <text x={led.x} y="139" textAnchor="middle" fill="var(--text-primary)" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                  {led.pin}
                </text>
                <text x={led.x} y="150" textAnchor="middle" fill="var(--text-muted)" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
                  {led.sub}
                </text>
              </g>
            );
          })}

          {/* Piezo Buzzer (D8) */}
          <g>
            <rect
              x="525"
              y="174"
              width="102"
              height="86"
              rx="6"
              fill="var(--bg-elevated)"
              stroke={activePin === 'D8' || buzzerActive ? '#f59e0b' : 'var(--border-subtle)'}
              strokeWidth={activePin === 'D8' || buzzerActive ? 1.8 : 1}
            />
            <circle cx="576" cy="210" r="20" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
            <circle cx="576" cy="210" r="6" fill={buzzerActive ? '#f59e0b' : '#475569'} />
            {buzzerActive && (
              <>
                <circle cx="576" cy="210" r="22" fill="none" stroke="#f59e0b" strokeWidth="1.5" className="acoustic-wave" />
                <circle cx="576" cy="210" r="14" fill="none" stroke="#fbbf24" strokeWidth="1.2" className="acoustic-wave" />
              </>
            )}
            <text x="576" y="244" textAnchor="middle" fill="var(--text-primary)" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              Buzzer D8
            </text>
            <text x="576" y="254" textAnchor="middle" fill={buzzerActive ? '#f59e0b' : 'var(--text-muted)'} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              {buzzerActive ? `${buzzerFreq} Hz ON` : 'Silent'}
            </text>
          </g>

          {/* Micro Servo Motor (D6) */}
          <g>
            <rect
              x="638"
              y="174"
              width="102"
              height="86"
              rx="6"
              fill="var(--bg-elevated)"
              stroke={activePin === 'D6' ? '#a855f7' : 'var(--border-subtle)'}
              strokeWidth={activePin === 'D6' ? 1.8 : 1}
            />
            <rect x="668" y="190" width="42" height="36" rx="4" fill="#1e3a8a" stroke="#60a5fa" strokeWidth="1" />
            <circle cx="689" cy="208" r="11" fill="#0f172a" stroke="#93c5fd" strokeWidth="1" />
            <g transform={`translate(689, 208) rotate(${servoAngle - 90})`}>
              <rect x="-3" y="-17" width="6" height="20" rx="3" fill="#f8fafc" />
              <circle cx="0" cy="0" r="3" fill="#38bdf8" />
            </g>
            <text x="689" y="244" textAnchor="middle" fill="var(--text-primary)" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              Servo D6
            </text>
            <text x="689" y="254" textAnchor="middle" fill="var(--text-muted)" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              {servoAngle}°
            </text>
          </g>

          {/* Interactive Pushbutton (D2) */}
          <g
            onClick={() => onToggleButton('D2')}
            className="cursor-pointer"
            role="button"
            tabIndex={0}
            aria-label={`Toggle Pushbutton D2 (currently ${btnPressed ? 'pressed' : 'released'})`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onToggleButton('D2');
              }
            }}
          >
            <rect
              x="525"
              y="274"
              width="102"
              height="88"
              rx="6"
              fill="var(--bg-elevated)"
              stroke={btnPressed || activePin === 'D2' ? '#06b6d4' : 'var(--border-subtle)'}
              strokeWidth={btnPressed || activePin === 'D2' ? 1.8 : 1}
            />
            <rect x="558" y="288" width="36" height="36" rx="5" fill="#334155" stroke="#64748b" strokeWidth="1.2" />
            <circle
              cx="576"
              cy="306"
              r="11"
              fill={btnPressed ? '#06b6d4' : '#0f172a'}
              stroke="#94a3b8"
              strokeWidth="1.5"
            />
            <text x="576" y="342" textAnchor="middle" fill="var(--text-primary)" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              Button D2
            </text>
            <text x="576" y="354" textAnchor="middle" fill={btnPressed ? '#06b6d4' : 'var(--text-muted)'} fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              {btnPressed ? 'PRESSED (1)' : 'Click to press'}
            </text>
          </g>

          {/* Analog Potentiometer (A0) */}
          <g>
            <rect
              x="638"
              y="274"
              width="102"
              height="88"
              rx="6"
              fill="var(--bg-elevated)"
              stroke={activePin === 'A0' ? '#c084fc' : 'var(--border-subtle)'}
              strokeWidth={activePin === 'A0' ? 1.8 : 1}
            />
            <circle cx="689" cy="306" r="18" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
            <g transform={`translate(689, 306) rotate(${a0Angle})`}>
              <line x1="0" y1="0" x2="0" y2="-13" stroke="#c084fc" strokeWidth="2.8" strokeLinecap="round" />
            </g>
            <circle cx="689" cy="306" r="4" fill="#c084fc" />
            <text x="689" y="342" textAnchor="middle" fill="var(--text-primary)" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
              Dial A0: {a0Val}
            </text>
            <text x="689" y="354" textAnchor="middle" fill="var(--text-muted)" fontSize="7.5" fontFamily="JetBrains Mono, monospace">
              {((a0Val / 1023) * 5).toFixed(2)} V
            </text>
          </g>
        </g>

        {/* Live Signal Route HUD Strip inside SVG top-left */}
        {route && step && (
          <g>
            <rect
              x="22"
              y="18"
              width="464"
              height="34"
              rx="6"
              fill="var(--bg-panel)"
              stroke="var(--border-active)"
              strokeWidth="1.2"
            />
            <rect x="31" y="29" width="8" height="12" rx="2" fill={route.color} />
            <text x="46" y="39" fill="var(--text-primary)" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              {route.from} → {route.to}
            </text>
            <text
              x="474"
              y="39"
              textAnchor="end"
              fill="var(--text-primary)"
              fontSize="10.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {route.label} · {formatDurationUs(step.durationUs)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
});

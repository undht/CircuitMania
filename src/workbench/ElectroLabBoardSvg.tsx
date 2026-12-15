import React from 'react';
import { formatDurationUs, type BoardInputs, type TraceStep } from '../hardware/types';

interface ElectroLabBoardSvgProps {
  step: TraceStep | null;
  inputs: BoardInputs;
  flashPulseAt: number;
  onToggleButton: (pin: string) => void;
}

const SEVEN_SEG_MAP: Record<string, ReadonlySet<string>> = {
  '0': new Set(['a', 'b', 'c', 'd', 'e', 'f']),
  '1': new Set(['b', 'c']),
  '2': new Set(['a', 'b', 'g', 'e', 'd']),
  '3': new Set(['a', 'b', 'g', 'c', 'd']),
  '4': new Set(['f', 'g', 'b', 'c']),
  '5': new Set(['a', 'f', 'g', 'c', 'd']),
  '6': new Set(['a', 'f', 'e', 'd', 'c', 'g']),
  '7': new Set(['a', 'b', 'c']),
  '8': new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g']),
  '9': new Set(['a', 'b', 'c', 'd', 'f', 'g']),
  '-': new Set(['g']),
};

const EMPTY_SEG_SET: ReadonlySet<string> = new Set();

const BUS_ROUTES: ReadonlyArray<{ match: (pin: string) => boolean; d: string; color: string }> = [
  {
    match: (p) => p.startsWith('L'),
    d: 'M 254 190 L 348 190 L 348 112 L 386 112',
    color: '#ec4899',
  },
  {
    match: (p) => p === '7SEG',
    d: 'M 254 220 L 368 220 L 368 214 L 386 214',
    color: '#f43f5e',
  },
  {
    match: (p) => p === 'M1' || p === 'M2',
    d: 'M 254 246 L 352 246 L 352 322 L 386 322',
    color: '#ec4899',
  },
  {
    match: (p) => p === 'BUZZ' || p === 'D8',
    d: 'M 254 236 L 566 236 L 566 214 L 606 214',
    color: '#f59e0b',
  },
  {
    match: (p) => p === 'A0' || p === 'A1',
    d: 'M 176 286 L 176 322 L 154 322',
    color: '#a855f7',
  },
  {
    match: (p) => p === 'SW1' || p === 'SW2',
    d: 'M 122 214 L 96 214 L 96 144',
    color: '#06b6d4',
  },
  {
    match: (p) => p === 'TX',
    d: 'M 176 164 L 176 122 L 240 122',
    color: '#14b8a6',
  },
];

const SevenSegDigit: React.FC<{ char: string; x: number; y: number }> = React.memo(function SevenSegDigit({
  char,
  x,
  y,
}) {
  const active = SEVEN_SEG_MAP[char] ?? EMPTY_SEG_SET;
  const on = '#f43f5e';
  const off = '#261822';
  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* a */}
      <rect x="4" y="0" width="22" height="4.5" rx="2" fill={active.has('a') ? on : off} />
      {/* b */}
      <rect x="26" y="4" width="4.5" height="20" rx="2" fill={active.has('b') ? on : off} />
      {/* c */}
      <rect x="26" y="28" width="4.5" height="20" rx="2" fill={active.has('c') ? on : off} />
      {/* d */}
      <rect x="4" y="48" width="22" height="4.5" rx="2" fill={active.has('d') ? on : off} />
      {/* e */}
      <rect x="0" y="28" width="4.5" height="20" rx="2" fill={active.has('e') ? on : off} />
      {/* f */}
      <rect x="0" y="4" width="4.5" height="20" rx="2" fill={active.has('f') ? on : off} />
      {/* g */}
      <rect x="4" y="24" width="22" height="4.5" rx="2" fill={active.has('g') ? on : off} />
    </g>
  );
});

export const ElectroLabBoardSvg: React.FC<ElectroLabBoardSvgProps> = React.memo(function ElectroLabBoardSvg({
  step,
  inputs,
  flashPulseAt,
  onToggleButton,
}) {
  const pins = step?.pins ?? {};
  const activePin = step?.targetPin ?? null;
  const route = step?.signalRoute ?? null;
  const isFlashing = Date.now() - flashPulseAt < 1400;

  const segStr = (step?.sevenSegValue ?? '00').padStart(2, '0').slice(-2);
  const m1Speed = step?.motors.M1 ?? 0;
  const m2Speed = step?.motors.M2 ?? 0;
  const buzzerActive = Boolean(step?.buzzer.active);
  const buzzerFreq = step?.buzzer.freqHz ?? 0;
  const sw1 = Boolean(inputs.buttons.SW1);
  const sw2 = Boolean(inputs.buttons.SW2);
  const a0Val = inputs.analogs.A0 ?? 640;
  const a1Val = inputs.analogs.A1 ?? 512;

  const ledBits = Array.from({ length: 8 }).map((_, i) => (pins[`L${i}`]?.digital ?? 0) === 1);
  const binaryByte = ledBits
    .slice()
    .reverse()
    .map((b) => (b ? '1' : '0'))
    .join('');

  return (
    <div className="w-full h-full flex flex-col items-center justify-center p-2 select-none">
      <svg
        viewBox="0 0 780 410"
        className="w-full h-full max-h-[410px]"
        role="img"
        aria-label="Interactive ElectroLab Trainer Board visualizer with 8-LED logic bank, 7-segment display, dual motor driver, synth buzzer, and sensor inputs"
        data-testid="electrolab-board-svg"
      >
        <defs>
          <linearGradient id="elBoardBg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#162032" />
            <stop offset="100%" stopColor="#0f1724" />
          </linearGradient>
        </defs>

        {/* Outer Chassis */}
        <rect
          x="10"
          y="10"
          width="760"
          height="390"
          rx="12"
          fill="url(#elBoardBg)"
          stroke={isFlashing ? '#10b981' : '#2c3d57'}
          strokeWidth={isFlashing ? 2.5 : 1.5}
        />

        {/* Corner mounting screws */}
        {[
          [26, 26],
          [754, 26],
          [26, 384],
          [754, 384],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="6" fill="#334155" stroke="#64748b" strokeWidth="1" />
            <line x1={cx - 3.5} y1={cy} x2={cx + 3.5} y2={cy} stroke="#0f172a" strokeWidth="1.2" />
          </g>
        ))}

        {/* Header Silkscreen & Live Signal Strip */}
        <text x="44" y="38" fill="#f8fafc" fontSize="13" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
          ElectroLab Trainer Pro
        </text>
        <text x="208" y="38" fill="#94a3b8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          MCU32 · 48 MHz · 5V / 3.3V LAB BUS
        </text>

        {route && step && (
          <g>
            <rect
              x="426"
              y="18"
              width="312"
              height="28"
              rx="5"
              fill="#0b111a"
              stroke={route.color}
              strokeWidth="1.2"
            />
            <text x="436" y="36" fill="#edf2f8" fontSize="9.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
              {route.from} → {route.to}
            </text>
            <text
              x="728"
              y="36"
              textAnchor="end"
              fill={route.color}
              fontSize="9.5"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatDurationUs(step.durationUs)}
            </text>
          </g>
        )}

        {/* PCB Copper Bus Traces */}
        {BUS_ROUTES.map((br, idx) => {
          const active = activePin ? br.match(activePin) : false;
          return (
            <g key={idx}>
              <path
                d={br.d}
                fill="none"
                stroke={active ? br.color : 'rgba(148, 163, 184, 0.2)'}
                strokeWidth={active ? 3 : 1.5}
                strokeLinejoin="round"
              />
              {active && (
                <path
                  d={br.d}
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  className="signal-flow-animated"
                />
              )}
            </g>
          );
        })}

        {/* LEFT ZONE: Tactile Switches SW1 / SW2 */}
        <g>
          <rect x="34" y="64" width="124" height="96" rx="7" fill="#111a28" stroke="#26354d" strokeWidth="1" />
          <text x="44" y="82" fill="#94a3b8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            INPUT SWITCHES
          </text>

          {[
            { key: 'SW1', x: 66, pressed: sw1 },
            { key: 'SW2', x: 124, pressed: sw2 },
          ].map((sw) => (
            <g
              key={sw.key}
              onClick={() => onToggleButton(sw.key)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Toggle ElectroLab ${sw.key} (currently ${sw.pressed ? 'HIGH' : 'LOW'})`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onToggleButton(sw.key);
                }
              }}
            >
              <rect
                x={sw.x - 18}
                y="94"
                width="36"
                height="36"
                rx="6"
                fill="#1e293b"
                stroke={sw.pressed ? '#06b6d4' : '#475569'}
                strokeWidth={sw.pressed ? 1.8 : 1}
              />
              <circle cx={sw.x} cy="112" r="10" fill={sw.pressed ? '#06b6d4' : '#0f172a'} stroke="#94a3b8" strokeWidth="1.2" />
              <text x={sw.x} y="147" textAnchor="middle" fill="#cbd5e1" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {sw.key} ({sw.pressed ? '1' : '0'})
              </text>
            </g>
          ))}
        </g>

        {/* CENTER-LEFT: ElectroLab MCU32 Core + USB UART */}
        <g>
          <rect x="180" y="64" width="142" height="72" rx="7" fill="#111a28" stroke={activePin === 'TX' ? '#14b8a6' : '#26354d'} strokeWidth="1.2" />
          <text x="192" y="83" fill="#94a3b8" fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            USB-C / UART BRIDGE
          </text>
          <rect x="196" y="94" width="44" height="24" rx="4" fill="#64748b" stroke="#94a3b8" strokeWidth="1" />
          <text x="218" y="109" textAnchor="middle" fill="#0f172a" fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">USB-C</text>
          {activePin === 'TX' && <circle cx="264" cy="106" r="8.5" fill="#14b8a6" fillOpacity="0.32" />}
          <circle cx="264" cy="106" r="5" fill={activePin === 'TX' ? '#14b8a6' : '#334155'} />
          <text x="275" y="109" fill="#cbd5e1" fontSize="8.5" fontFamily="JetBrains Mono, monospace">TX</text>

          {/* MCU Core */}
          <rect
            x="122"
            y="164"
            width="132"
            height="122"
            rx="8"
            fill="#0b111a"
            stroke={step?.signalRoute?.kind === 'timing' ? '#f97316' : '#3b82f6'}
            strokeWidth="1.8"
          />
          {/* QFP pins around chip */}
          {Array.from({ length: 8 }).map((_, i) => (
            <g key={i}>
              <rect x={136 + i * 14} y="159" width="6" height="5" fill="#94a3b8" />
              <rect x={136 + i * 14} y="286" width="6" height="5" fill="#94a3b8" />
            </g>
          ))}
          <text x="188" y="212" textAnchor="middle" fill="#f8fafc" fontSize="12" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            EL-MCU32
          </text>
          <text x="188" y="229" textAnchor="middle" fill="#38bdf8" fontSize="9" fontFamily="JetBrains Mono, monospace">
            {step ? step.commandName : 'IDLE'}
          </text>
          <text x="188" y="246" textAnchor="middle" fill="#94a3b8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
            {step ? formatDurationUs(step.durationUs) : '0 µs'}
          </text>
        </g>

        {/* BOTTOM-LEFT: Analog Sensor Modules A0 & A1 */}
        <g>
          <rect
            x="34"
            y="302"
            width="288"
            height="82"
            rx="7"
            fill="#111a28"
            stroke={activePin === 'A0' || activePin === 'A1' ? '#a855f7' : '#26354d'}
            strokeWidth={activePin === 'A0' || activePin === 'A1' ? 1.8 : 1}
          />
          <text x="46" y="320" fill="#94a3b8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            ANALOG SENSORS (10-BIT ADC)
          </text>
          {[
            { key: 'A0', label: 'Rotary A0', val: a0Val, x: 46 },
            { key: 'A1', label: 'Thermal A1', val: a1Val, x: 186 },
          ].map((s) => {
            const pct = Math.round((s.val / 1023) * 100);
            return (
              <g key={s.key}>
                <text x={s.x} y="340" fill="#e2e8f0" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
                  {s.label}: {s.val}
                </text>
                <rect x={s.x} y="348" width="122" height="8" rx="4" fill="#1e293b" />
                <rect x={s.x} y="348" width={Math.max(4, (122 * pct) / 100)} height="8" rx="4" fill={activePin === s.key ? '#c084fc' : '#8b5cf6'} />
                <text x={s.x} y="372" fill="#94a3b8" fontSize="8" fontFamily="JetBrains Mono, monospace">
                  {((s.val / 1023) * 5).toFixed(2)} V · {pct}%
                </text>
              </g>
            );
          })}
        </g>

        {/* TOP-RIGHT: 8-LED Logic Bank L0–L7 */}
        <g>
          <rect
            x="386"
            y="64"
            width="358"
            height="96"
            rx="7"
            fill="#111a28"
            stroke={activePin?.startsWith('L') ? '#ec4899' : '#26354d'}
            strokeWidth={activePin?.startsWith('L') ? 1.8 : 1}
          />
          <text x="398" y="83" fill="#94a3b8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            8-CHANNEL LED LOGIC BANK (L0–L7)
          </text>
          <text x="732" y="83" textAnchor="end" fill="#f472b6" fontSize="9" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            0b{binaryByte}
          </text>
          {ledBits.map((on, i) => {
            const cx = 414 + i * 42;
            const isTarget = activePin === `L${i}`;
            const ledColor = i >= 6 ? '#f43f5e' : i >= 3 ? '#f59e0b' : '#10b981';
            return (
              <g key={i}>
                <rect
                  x={cx - 15}
                  y="94"
                  width="30"
                  height="52"
                  rx="4"
                  fill="#0b111a"
                  stroke={isTarget ? '#ec4899' : '#1e293b'}
                  strokeWidth={isTarget ? 1.6 : 1}
                />
                {on && <circle cx={cx} cy="114" r="13" fill={ledColor} fillOpacity="0.28" />}
                <circle
                  cx={cx}
                  cy="114"
                  r="9"
                  fill={on ? ledColor : '#1e293b'}
                />
                <text x={cx} y="139" textAnchor="middle" fill={isTarget ? '#f472b6' : '#cbd5e1'} fontSize="8" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                  L{i}
                </text>
              </g>
            );
          })}
        </g>

        {/* MIDDLE-RIGHT: Dual 7-Segment Display + Piezo Synth */}
        <g>
          {/* 7-Segment Module */}
          <rect
            x="386"
            y="174"
            width="202"
            height="100"
            rx="7"
            fill="#111a28"
            stroke={activePin === '7SEG' ? '#f43f5e' : '#26354d'}
            strokeWidth={activePin === '7SEG' ? 1.8 : 1}
          />
          <text x="398" y="192" fill="#94a3b8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            DUAL 7-SEGMENT DISPLAY
          </text>
          <rect x="434" y="202" width="104" height="62" rx="5" fill="#090c12" stroke="#1e293b" strokeWidth="1" />
          <SevenSegDigit char={segStr[0]} x={450} y={207} />
          <SevenSegDigit char={segStr[1]} x={494} y={207} />

          {/* Piezo Tone Synth */}
          <rect
            x="602"
            y="174"
            width="142"
            height="100"
            rx="7"
            fill="#111a28"
            stroke={buzzerActive || activePin === 'BUZZ' ? '#f59e0b' : '#26354d'}
            strokeWidth={buzzerActive || activePin === 'BUZZ' ? 1.8 : 1}
          />
          <text x="614" y="192" fill="#94a3b8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            PIEZO SYNTH
          </text>
          <circle cx="673" cy="224" r="19" fill="#1e293b" stroke="#64748b" strokeWidth="1.5" />
          <circle cx="673" cy="224" r="6" fill={buzzerActive ? '#f59e0b' : '#475569'} />
          {buzzerActive && (
            <circle cx="673" cy="224" r="22" fill="none" stroke="#f59e0b" strokeWidth="1.6" className="acoustic-wave" />
          )}
          <text x="673" y="262" textAnchor="middle" fill={buzzerActive ? '#f59e0b' : '#94a3b8'} fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            {buzzerActive ? `${buzzerFreq} Hz` : 'Muted'}
          </text>
        </g>

        {/* BOTTOM-RIGHT: Dual Motor / Relay H-Bridge Driver */}
        <g>
          <rect
            x="386"
            y="288"
            width="358"
            height="96"
            rx="7"
            fill="#111a28"
            stroke={activePin === 'M1' || activePin === 'M2' ? '#ec4899' : '#26354d'}
            strokeWidth={activePin === 'M1' || activePin === 'M2' ? 1.8 : 1}
          />
          <text x="398" y="307" fill="#94a3b8" fontSize="9" fontWeight="600" fontFamily="JetBrains Mono, monospace">
            H-BRIDGE MOTOR / RELAY DRIVER (PWM)
          </text>

          {[
            { key: 'M1', speed: m1Speed, x: 446 },
            { key: 'M2', speed: m2Speed, x: 616 },
          ].map((m) => {
            const pct = Math.round((m.speed / 255) * 100);
            const running = m.speed > 0;
            const durationSec = Math.max(0.25, 1.8 - (m.speed / 255) * 1.45);
            return (
              <g key={m.key}>
                <circle cx={m.x} cy="346" r="22" fill="#0b111a" stroke={running ? '#ec4899' : '#334155'} strokeWidth="1.5" />
                <g
                  className={running ? 'motor-rotor-spin' : undefined}
                  style={running ? { animationDuration: `${durationSec.toFixed(2)}s` } : undefined}
                >
                  <line x1={m.x - 14} y1="346" x2={m.x + 14} y2="346" stroke={running ? '#f472b6' : '#64748b'} strokeWidth="3.5" strokeLinecap="round" />
                  <line x1={m.x} y1="332" x2={m.x} y2="360" stroke={running ? '#f472b6' : '#64748b'} strokeWidth="3.5" strokeLinecap="round" />
                </g>
                <circle cx={m.x} cy="346" r="4.5" fill="#e2e8f0" />
                <text x={m.x + 34} y="340" fill="#f8fafc" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                  Motor {m.key}
                </text>
                <text x={m.x + 34} y="355" fill={running ? '#f472b6' : '#94a3b8'} fontSize="9" fontFamily="JetBrains Mono, monospace">
                  {running ? `${pct}% (${m.speed}/255)` : 'Stopped'}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
});

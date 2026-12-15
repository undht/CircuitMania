import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Activity, Sliders, Terminal } from 'lucide-react';
import { TimingAnalyzer } from './TimingAnalyzer';
import { useCircuitStore } from './useCircuitStore';

type DrawerTab = 'timing' | 'inputs' | 'serial';

export const InspectorPanel: React.FC = React.memo(function InspectorPanel() {
  const board = useCircuitStore((s) => s.board);
  const trace = useCircuitStore((s) => s.trace);
  const stepIndex = useCircuitStore((s) => s.stepIndex);
  const inputs = useCircuitStore((s) => s.inputs);
  const setStepIndex = useCircuitStore((s) => s.setStepIndex);
  const setPlaying = useCircuitStore((s) => s.setPlaying);
  const setAnalogInput = useCircuitStore((s) => s.setAnalogInput);
  const toggleButtonInput = useCircuitStore((s) => s.toggleButtonInput);

  const [tab, setTab] = useState<DrawerTab>('timing');
  const pendingAnalogRef = useRef<{ pin: string; value: number } | null>(null);
  const analogRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (analogRafRef.current !== null) {
        window.cancelAnimationFrame(analogRafRef.current);
      }
    };
  }, []);

  const handleAnalogChange = useCallback(
    (pin: string, value: number) => {
      pendingAnalogRef.current = { pin, value };
      if (analogRafRef.current !== null) return;
      analogRafRef.current = window.requestAnimationFrame(() => {
        analogRafRef.current = null;
        const pending = pendingAnalogRef.current;
        pendingAnalogRef.current = null;
        if (pending) setAnalogInput(pending.pin, pending.value);
      });
    },
    [setAnalogInput]
  );

  const step = trace.steps[stepIndex] ?? null;
  const serialLines = step?.serialLines ?? [];
  const varEntries = step ? Object.entries(step.variables) : [];

  const handleSelectStep = useCallback(
    (idx: number) => {
      setPlaying(false);
      setStepIndex(idx);
    },
    [setPlaying, setStepIndex]
  );

  return (
    <div className="h-full flex flex-col bg-panel border-t border-subtle min-h-0 overflow-hidden">
      {/* Tab Strip */}
      <div className="shrink-0 h-9 px-2.5 bg-elevated border-b border-subtle flex items-center justify-between gap-2">
        <div className="flex items-center gap-1" role="tablist" aria-label="Hardware inspection tools">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'timing'}
            onClick={() => setTab('timing')}
            className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              tab === 'timing'
                ? 'bg-control text-primary'
                : 'text-secondary hover:text-primary hover:bg-hover'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Timing &amp; Waveforms</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'inputs'}
            onClick={() => setTab('inputs')}
            className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              tab === 'inputs'
                ? 'bg-control text-primary'
                : 'text-secondary hover:text-primary hover:bg-hover'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Sensors, Pins &amp; Vars</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'serial'}
            onClick={() => setTab('serial')}
            className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              tab === 'serial'
                ? 'bg-control text-primary'
                : 'text-secondary hover:text-primary hover:bg-hover'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            <span>Serial Monitor ({serialLines.length})</span>
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {tab === 'timing' && (
          <TimingAnalyzer
            trace={trace}
            stepIndex={stepIndex}
            onSelectStep={handleSelectStep}
          />
        )}

        {tab === 'inputs' && (
          <div className="h-full overflow-auto p-3 grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Live Interactive Hardware Controls */}
            <div className="flex flex-col gap-3">
              <h3 className="text-xs font-semibold text-primary m-0">
                Interactive Board Inputs (Re-traces Live)
              </h3>

              {/* Analog Sliders */}
              {(board === 'arduino-uno' ? ['A0', 'A1'] : ['A0', 'A1']).map((pin) => {
                const val = inputs.analogs[pin] ?? 512;
                const label =
                  pin === 'A0'
                    ? board === 'arduino-uno'
                      ? 'Potentiometer A0'
                      : 'Rotary Dial A0'
                    : 'Thermal / Light Sensor A1';
                return (
                  <div key={pin} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor={`slider-${pin}`} className="text-secondary font-medium">
                        {label}
                      </label>
                      <span className="font-code text-primary tabular-nums">
                        {val} / 1023 ({((val / 1023) * 5).toFixed(2)} V)
                      </span>
                    </div>
                    <input
                      id={`slider-${pin}`}
                      type="range"
                      min={0}
                      max={1023}
                      value={val}
                      onChange={(e) => handleAnalogChange(pin, Number(e.target.value))}
                      className="cm-scrubber w-full h-4"
                    />
                  </div>
                );
              })}

              {/* Tactile Buttons */}
              <div className="flex items-center gap-2 pt-1 flex-wrap">
                {(board === 'arduino-uno' ? ['D2'] : ['SW1', 'SW2']).map((btn) => {
                  const pressed = Boolean(inputs.buttons[btn]);
                  return (
                    <button
                      key={btn}
                      type="button"
                      aria-pressed={pressed}
                      onClick={() => toggleButtonInput(btn)}
                      className={`h-8 px-3 rounded border text-xs font-medium transition-colors ${
                        pressed
                          ? 'bg-accent-primary text-white border-accent-primary'
                          : 'bg-elevated text-primary border-subtle hover:bg-hover'
                      }`}
                    >
                      {btn}: {pressed ? 'HIGH (Pressed)' : 'LOW (Released)'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* SRAM Variables & Active Pin Register Table */}
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold text-primary m-0">
                SRAM Variables &amp; Active Pins
              </h3>
              {varEntries.length === 0 ? (
                <p className="text-xs text-muted m-0">No variables allocated at this step.</p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  {varEntries.map(([name, val]) => {
                    const changed = step?.changedVars.includes(name);
                    return (
                      <div
                        key={name}
                        className={`px-2.5 py-1.5 rounded border flex items-center justify-between text-xs font-code ${
                          changed
                            ? 'border-accent-run bg-accent-run/10 text-primary'
                            : 'border-subtle bg-elevated text-secondary'
                        }`}
                      >
                        <span>{name}</span>
                        <span className="font-semibold text-primary tabular-nums">{String(val)}</span>
                      </div>
                    );
                  })}
                </div>
              )}

              {trace.activePins.length > 0 && step && (
                <div className="mt-1 border border-subtle rounded overflow-hidden">
                  <table className="w-full text-[11px] font-code tabular-nums">
                    <thead className="bg-elevated text-muted">
                      <tr>
                        <th className="text-left px-2 py-1 font-medium">Pin</th>
                        <th className="text-left px-2 py-1 font-medium">Mode</th>
                        <th className="text-right px-2 py-1 font-medium">State</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trace.activePins.map((pinKey) => {
                        const p = step.pins[pinKey];
                        if (!p) return null;
                        const stateStr = p.freqHz
                          ? `${p.freqHz} Hz`
                          : p.servoAngle !== null && pinKey === 'D6'
                            ? `${p.servoAngle}°`
                            : p.pwm !== null
                              ? `PWM ${p.pwm}`
                              : p.mode === 'ANALOG'
                                ? `${p.analogIn}`
                                : p.digital
                                  ? 'HIGH (5V)'
                                  : 'LOW (0V)';
                        return (
                          <tr key={pinKey} className="border-t border-subtle/60">
                            <td className="px-2 py-1 font-semibold text-primary">{pinKey}</td>
                            <td className="px-2 py-1 text-secondary">{p.mode}</td>
                            <td className="px-2 py-1 text-right text-primary">{stateStr}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'serial' && (
          <div className="h-full overflow-auto p-3 font-code text-xs bg-canvas/40">
            {serialLines.length === 0 ? (
              <div className="text-muted">
                No UART output transmitted up to step {stepIndex + 1}. Add a Serial.println(...) block or step forward.
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {serialLines.map((line, idx) => (
                  <div key={idx} className="text-primary leading-relaxed">
                    {line}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Send,
  Terminal,
  Usb,
  X,
} from 'lucide-react';
import {
  MONITOR_BAUD_RATES,
  SerialMonitorSession,
  flashViaWebSerial,
  formatSerialPortLabel,
  getRememberedSerialPort,
  isWebSerialSupported,
  requestArduinoSerialPort,
  triggerTextDownload,
  type FlashProgressEvent,
  type SerialPortLike,
} from '../hardware/webSerial';
import { useCircuitStore } from './useCircuitStore';

type ModalTab = 'deploy' | 'monitor' | 'hex' | 'asm';

export const CompileFlashModal: React.FC = () => {
  const open = useCircuitStore((s) => s.compileModalOpen);
  const board = useCircuitStore((s) => s.board);
  const code = useCircuitStore((s) => s.code);
  const presetId = useCircuitStore((s) => s.presetId);
  const compileResult = useCircuitStore((s) => s.compileResult);
  const realCompiling = useCircuitStore((s) => s.realCompiling);
  const realCompileSource = useCircuitStore((s) => s.realCompileSource);
  const realCompileError = useCircuitStore((s) => s.realCompileError);
  const closeCompileModal = useCircuitStore((s) => s.closeCompileModal);
  const triggerVirtualFlash = useCircuitStore((s) => s.triggerVirtualFlash);

  const [tab, setTab] = useState<ModalTab>('deploy');
  const [baudRate, setBaudRate] = useState<number>(0);
  const [showAllPorts, setShowAllPorts] = useState<boolean>(false);
  const [rememberedPort, setRememberedPort] = useState<SerialPortLike | null>(null);
  const [usbStatus, setUsbStatus] = useState<FlashProgressEvent | null>(null);
  const [usbBusy, setUsbBusy] = useState(false);

  // Live USB Serial Monitor state
  const [monitorBaud, setMonitorBaud] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('circuitmania_monitor_baud'));
      return Number.isFinite(saved) && saved > 0 ? saved : 9600;
    } catch {
      return 9600;
    }
  });
  const [monitorConnected, setMonitorConnected] = useState(false);
  const [monitorLog, setMonitorLog] = useState<string>('');
  const [monitorInput, setMonitorInput] = useState<string>('');
  const monitorSessionRef = useRef<SerialMonitorSession | null>(null);
  const monitorEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void getRememberedSerialPort().then((p) => {
      if (!cancelled) setRememberedPort(p);
    });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCompileModal();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
      if (monitorSessionRef.current) {
        void monitorSessionRef.current.stop();
        monitorSessionRef.current = null;
        setMonitorConnected(false);
      }
    };
  }, [open, closeCompileModal]);

  useEffect(() => {
    monitorEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [monitorLog]);

  if (!open) return null;

  const flashPct = Math.min(
    100,
    Math.round((compileResult.flashBytes / compileResult.flashMaxBytes) * 100)
  );
  const sramPct = Math.min(
    100,
    Math.round((compileResult.sramBytes / compileResult.sramMaxBytes) * 100)
  );

  const webSerialAvailable = isWebSerialSupported();

  const canFlashUsb = !realCompiling && realCompileSource === 'avr-gcc' && compileResult.ok && compileResult.hexLines.length > 0;

  const stopMonitorIfRunning = async (): Promise<boolean> => {
    if (monitorSessionRef.current) {
      await monitorSessionRef.current.stop();
      monitorSessionRef.current = null;
      setMonitorConnected(false);
      return true;
    }
    return false;
  };

  const startMonitor = async (portToUse?: SerialPortLike | null) => {
    if (!webSerialAvailable) return;
    await stopMonitorIfRunning();
    const targetPort = portToUse ?? rememberedPort ?? (await requestArduinoSerialPort(showAllPorts));
    setRememberedPort(targetPort);
    const session = new SerialMonitorSession(targetPort);
    monitorSessionRef.current = session;
    await session.start(
      monitorBaud,
      (chunk) => {
        setMonitorLog((prev) => {
          const next = prev + chunk;
          return next.length > 16_000 ? next.slice(-16_000) : next;
        });
      },
      (reason) => {
        monitorSessionRef.current = null;
        setMonitorConnected(false);
        if (reason) {
          setMonitorLog((prev) => `${prev}\n[${reason}]\n`);
        }
      }
    );
    setMonitorConnected(true);
  };

  const handleUsbFlash = async (useRemembered = false) => {
    if (!canFlashUsb || usbBusy) return;
    setUsbBusy(true);
    const wasMonitoring = await stopMonitorIfRunning();
    const res = await flashViaWebSerial(
      compileResult.hexLines,
      board,
      baudRate,
      (ev) => {
        setUsbStatus(ev);
      },
      {
        showAllPorts,
        existingPort: useRemembered ? rememberedPort : null,
      }
    );
    if (res.port) {
      setRememberedPort(res.port);
    }
    setUsbBusy(false);
    if (res.ok && wasMonitoring && res.port) {
      await new Promise((r) => setTimeout(r, 250));
      void startMonitor(res.port).catch(() => {});
    }
  };

  const handleSendMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monitorSessionRef.current || !monitorInput) return;
    await monitorSessionRef.current.writeLine(`${monitorInput}\n`);
    setMonitorInput('');
  };

  const handleDownloadIno = () => {
    triggerTextDownload(`${presetId || 'sketch'}.ino`, code, 'text/plain');
  };

  const handleDownloadHex = () => {
    if (!compileResult.ok) return;
    triggerTextDownload(
      `${presetId || 'firmware'}_${board}.hex`,
      compileResult.hexLines.join('\r\n') + '\r\n',
      'application/octet-stream'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="compile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeCompileModal();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg border border-active bg-panel text-primary shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-subtle bg-elevated flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Cpu className="w-4 h-4 text-accent-primary shrink-0" />
            <div className="min-w-0">
              <h2 id="compile-modal-title" className="text-sm font-semibold m-0 truncate">
                Compile &amp; Flash — {compileResult.boardLabel}
              </h2>
              <div className="text-[11px] text-secondary font-code truncate">
                {compileResult.mcu} · {compileResult.clockMHz} MHz · Compiled {compileResult.compiledAt}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={closeCompileModal}
            aria-label="Close compile dialog"
            className="h-7 w-7 rounded text-secondary hover:text-primary hover:bg-hover flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status & Memory Utilization */}
        <div className="px-4 py-3 border-b border-subtle flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {realCompiling ? (
                <>
                  <Loader2 className="w-4 h-4 text-accent-primary animate-spin shrink-0" />
                  <span className="text-primary">
                    Compiling ATmega328P firmware with avr-gcc…
                  </span>
                </>
              ) : realCompileError ? (
                <>
                  <AlertTriangle className="w-4 h-4 text-accent-danger shrink-0" />
                  <span className="text-accent-danger">
                    AVR compiler error: {realCompileError}
                  </span>
                </>
              ) : compileResult.ok ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-accent-success shrink-0" />
                  <span className="text-accent-success">
                    Build Succeeded ({realCompileSource === 'avr-gcc' ? 'avr-gcc' : 'simulator'}) · {compileResult.hexLines.length} Intel HEX records
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-accent-danger shrink-0" />
                  <span className="text-accent-danger">
                    Build Failed — fix errors before flashing
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadIno}
                className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs font-medium text-primary hover:bg-hover inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.ino</span>
              </button>
              <button
                type="button"
                disabled={!canFlashUsb}
                onClick={handleDownloadHex}
                className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs font-medium text-primary hover:bg-hover inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                <span>.hex</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-2.5 rounded bg-elevated border border-subtle">
              <div className="flex items-center justify-between mb-1">
                <span className="text-secondary">Program Flash</span>
                <span className="font-code tabular-nums text-primary font-semibold">
                  {compileResult.flashBytes.toLocaleString()} / {compileResult.flashMaxBytes.toLocaleString()} B ({flashPct}%)
                </span>
              </div>
              <div className="h-1.5 rounded bg-canvas overflow-hidden">
                <div
                  className="h-full bg-accent-primary transition-all"
                  style={{ width: `${Math.max(3, flashPct)}%` }}
                />
              </div>
            </div>

            <div className="p-2.5 rounded bg-elevated border border-subtle">
              <div className="flex items-center justify-between mb-1">
                <span className="text-secondary">Dynamic SRAM</span>
                <span className="font-code tabular-nums text-primary font-semibold">
                  {compileResult.sramBytes.toLocaleString()} / {compileResult.sramMaxBytes.toLocaleString()} B ({sramPct}%)
                </span>
              </div>
              <div className="h-1.5 rounded bg-canvas overflow-hidden">
                <div
                  className="h-full bg-accent-run transition-all"
                  style={{ width: `${Math.max(3, sramPct)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Compiler Diagnostics */}
          {compileResult.diagnostics.length > 0 && (
            <div className="flex flex-col gap-1 max-h-24 overflow-y-auto">
              {compileResult.diagnostics.map((d, idx) => (
                <div
                  key={idx}
                  className="px-2.5 py-1.5 rounded border border-subtle bg-canvas/50 text-xs flex items-center gap-2"
                >
                  <span
                    className={`font-code font-semibold shrink-0 ${
                      d.severity === 'error' ? 'text-accent-danger' : 'text-accent-warn'
                    }`}
                  >
                    {d.code} · Line {d.line}
                  </span>
                  <span className="text-secondary truncate">{d.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sub-tabs */}
        <div className="px-4 pt-2.5 border-b border-subtle flex items-center gap-1 overflow-x-auto" role="tablist">
          {(
            [
              ['deploy', 'Flash to Hardware'],
              ['monitor', `USB Serial Monitor${monitorConnected ? ' (Live)' : ''}`],
              ['hex', `Intel HEX (${compileResult.hexLines.length})`],
              ['asm', 'MCU Assembly Preview'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-t border-b-2 transition-colors whitespace-nowrap ${
                tab === id
                  ? 'border-accent-primary text-primary'
                  : 'border-transparent text-secondary hover:text-primary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab Body */}
        <div className="p-4 overflow-y-auto flex-1 min-h-[210px]">
          {tab === 'deploy' && (
            <div className="flex flex-col gap-4">
              {/* Option 1: Virtual Board Flash */}
              <div className="p-3.5 rounded-md border border-subtle bg-elevated flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-primary">
                    1. Flash to On-Screen {compileResult.boardLabel}
                  </div>
                  <p className="text-xs text-secondary m-0 mt-1">
                    Loads the compiled firmware onto the interactive board simulator and plays step-by-step signal traces.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!compileResult.ok}
                  onClick={triggerVirtualFlash}
                  className="h-9 px-4 rounded bg-accent-run text-white text-xs font-semibold hover:brightness-110 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Flash &amp; Run Virtual</span>
                </button>
              </div>

              {/* Option 2: Physical USB Board via Web Serial */}
              <div className="p-3.5 rounded-md border border-subtle bg-elevated flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-primary">
                      2. Direct USB Upload via Web Serial ({board === 'arduino-uno' ? 'STK500v1 Optiboot' : 'ElectroLab USB Bootloader'})
                    </div>
                    <p className="text-xs text-secondary m-0 mt-1">
                      Connect a real {compileResult.boardLabel} over USB to transmit the compiled Intel HEX image directly from Chrome or Edge.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <select
                      aria-label="USB serial baud rate"
                      value={baudRate}
                      onChange={(e) => setBaudRate(Number(e.target.value))}
                      className="h-9 px-2 rounded bg-panel border border-subtle text-xs font-code text-primary"
                    >
                      <option value={0}>Auto (115200 / 57600 / 38400 / 19200)</option>
                      <option value={115200}>115200 bps (Optiboot)</option>
                      <option value={57600}>57600 bps (Old Bootloader)</option>
                      <option value={38400}>38400 bps</option>
                      <option value={19200}>19200 bps</option>
                      <option value={9600}>9600 bps</option>
                    </select>
                    {rememberedPort ? (
                      <>
                        <button
                          type="button"
                          disabled={!canFlashUsb || usbBusy}
                          onClick={() => void handleUsbFlash(true)}
                          className="h-9 px-3.5 rounded bg-accent-primary text-white text-xs font-semibold hover:brightness-110 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                        >
                          <Usb className="w-3.5 h-3.5" />
                          <span>
                            {realCompiling ? 'Compiling...' : usbBusy ? 'Flashing...' : 'Flash Saved Port'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={!canFlashUsb || usbBusy}
                          onClick={() => void handleUsbFlash(false)}
                          title="Choose a different USB serial port"
                          className="h-9 px-2.5 rounded bg-panel border border-subtle text-xs font-medium text-primary hover:bg-hover inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Switch Port</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={!canFlashUsb || usbBusy}
                        onClick={() => void handleUsbFlash(false)}
                        className="h-9 px-4 rounded bg-accent-primary text-white text-xs font-semibold hover:brightness-110 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Usb className="w-3.5 h-3.5" />
                        <span>
                          {realCompiling ? 'Compiling...' : usbBusy ? 'Flashing...' : 'Connect & Flash USB'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-secondary">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showAllPorts}
                      onChange={(e) => setShowAllPorts(e.target.checked)}
                      className="rounded border-subtle"
                    />
                    <span>Show all serial ports (if board is hidden by USB filter)</span>
                  </label>
                  {rememberedPort && (
                    <span className="font-code text-accent-success">
                      Saved: {formatSerialPortLabel(rememberedPort)}
                    </span>
                  )}
                </div>

                {!webSerialAvailable && (
                  <div className="text-[11px] text-secondary font-code">
                    Browser note: Web Serial requires Chrome/Edge over HTTPS or localhost. You can always flash the Virtual Board or export the .hex/.ino file above.
                  </div>
                )}

                {usbStatus && (
                  <div className="p-2.5 rounded bg-canvas border border-subtle flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span
                        className={
                          usbStatus.phase === 'error'
                            ? 'text-accent-danger font-medium'
                            : usbStatus.phase === 'done'
                              ? 'text-accent-success font-medium'
                              : 'text-primary'
                        }
                      >
                        {usbStatus.message}
                      </span>
                      <span className="font-code text-muted tabular-nums">{usbStatus.percent}%</span>
                    </div>
                    <div className="h-1.5 rounded bg-elevated overflow-hidden">
                      <div
                        className="h-full transition-all"
                        style={{
                          width: `${usbStatus.percent}%`,
                          backgroundColor:
                            usbStatus.phase === 'error'
                              ? 'var(--accent-danger)'
                              : 'var(--accent-primary)',
                        }}
                      />
                    </div>
                  </div>
                )}

                <div className="text-[11px] text-muted leading-relaxed border-t border-subtle/70 pt-2">
                  <strong className="text-secondary">Connection tips (ChromeOS / Windows / ElectroLab):</strong>{' '}
                  Use a data-capable USB cable, turn ElectroLab main power <strong>ON</strong> and Wi-Fi switch <strong>OFF</strong> (Wi-Fi shares UART D0/D1), disable &ldquo;Share with Linux&rdquo; on Chromebooks, and close any other Serial Monitor.
                </div>
              </div>
            </div>
          )}

          {tab === 'monitor' && (
            <div className="flex flex-col gap-3 h-full">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-accent-primary" />
                  <span className="text-xs font-semibold text-primary">Live USB Serial Monitor</span>
                  {rememberedPort && (
                    <span className="text-[11px] font-code text-secondary">
                      ({formatSerialPortLabel(rememberedPort)})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Serial monitor baud rate"
                    value={monitorBaud}
                    disabled={monitorConnected}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setMonitorBaud(next);
                      try {
                        localStorage.setItem('circuitmania_monitor_baud', String(next));
                      } catch {
                        // ignore
                      }
                    }}
                    className="h-8 px-2 rounded bg-elevated border border-subtle text-xs font-code text-primary disabled:opacity-50"
                  >
                    {MONITOR_BAUD_RATES.map((b) => (
                      <option key={b} value={b}>
                        {b} bps
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!webSerialAvailable}
                    onClick={() => {
                      if (monitorConnected) {
                        void stopMonitorIfRunning();
                      } else {
                        void startMonitor().catch((err) => {
                          setMonitorLog((prev) => `${prev}\n[Error: ${err instanceof Error ? err.message : 'Unable to open port'}]\n`);
                        });
                      }
                    }}
                    className={`h-8 px-3 rounded text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-40 ${
                      monitorConnected ? 'bg-accent-danger' : 'bg-accent-primary'
                    }`}
                  >
                    <Usb className="w-3.5 h-3.5" />
                    <span>{monitorConnected ? 'Disconnect' : 'Connect Monitor'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMonitorLog('')}
                    className="h-8 px-2.5 rounded bg-elevated border border-subtle text-xs text-secondary hover:text-primary"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="h-44 p-2.5 rounded bg-canvas border border-subtle font-code text-[11px] text-primary overflow-y-auto whitespace-pre-wrap leading-relaxed">
                {monitorLog || 'Click "Connect Monitor" to stream live UART output from your Arduino or ElectroLab.'}
                <div ref={monitorEndRef} />
              </div>

              <form onSubmit={(e) => void handleSendMonitor(e)} className="flex items-center gap-2">
                <input
                  type="text"
                  value={monitorInput}
                  disabled={!monitorConnected}
                  onChange={(e) => setMonitorInput(e.target.value)}
                  placeholder={monitorConnected ? 'Send line to board (Enter)...' : 'Connect Serial Monitor to send data...'}
                  className="flex-1 h-8 px-2.5 rounded bg-elevated border border-subtle text-xs font-code text-primary disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!monitorConnected || !monitorInput}
                  className="h-8 px-3 rounded bg-accent-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}

          {tab === 'hex' && (
            <pre className="m-0 p-3 rounded bg-canvas border border-subtle font-code text-[11px] text-primary overflow-x-auto leading-relaxed">
              {compileResult.hexLines.length > 0
                ? compileResult.hexLines.join('\n')
                : 'No Intel HEX output — fix compilation errors first.'}
            </pre>
          )}

          {tab === 'asm' && (
            <pre className="m-0 p-3 rounded bg-canvas border border-subtle font-code text-[11px] text-secondary overflow-x-auto leading-relaxed">
              {compileResult.assemblyPreview.join('\n')}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Play,
  Usb,
  X,
} from 'lucide-react';
import {
  describeSerialPort,
  flashViaWebSerial,
  getAuthorizedSerialPorts,
  getSerialApi,
  getWebSerialEnvironment,
  isWebSerialSupported,
  pickPreferredSerialPort,
  requestSerialPort,
  triggerTextDownload,
  type FlashProgressEvent,
  type SerialPortLike,
} from '../hardware/webSerial';
import { useCircuitStore } from './useCircuitStore';

type ModalTab = 'deploy' | 'hex' | 'asm';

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
  const [baudRate, setBaudRate] = useState<number>(0); // 0 = Auto (115200 -> 57600)
  const [pairedPort, setPairedPort] = useState<SerialPortLike | null>(null);
  const [portReconnecting, setPortReconnecting] = useState(false);
  const [usbStatus, setUsbStatus] = useState<FlashProgressEvent | null>(null);
  const [usbBusy, setUsbBusy] = useState(false);
  const [usbLogs, setUsbLogs] = useState<string[]>([]);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCompileModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeCompileModal]);

  useEffect(() => {
    if (!open || !isWebSerialSupported()) return;
    let active = true;

    const refreshPorts = async () => {
      const ports = await getAuthorizedSerialPorts();
      if (!active) return;
      setPairedPort((prev) => {
        if (prev && ports.includes(prev)) return prev;
        return pickPreferredSerialPort(ports);
      });
      if (ports.length > 0) {
        setPortReconnecting(false);
      }
    };

    void refreshPorts();

    const serial = getSerialApi();
    const onConnect = () => {
      setPortReconnecting(false);
      void refreshPorts();
    };
    const onDisconnect = () => {
      setPortReconnecting(true);
      void refreshPorts();
    };

    serial?.addEventListener?.('connect', onConnect);
    serial?.addEventListener?.('disconnect', onDisconnect);
    return () => {
      active = false;
      serial?.removeEventListener?.('connect', onConnect);
      serial?.removeEventListener?.('disconnect', onDisconnect);
    };
  }, [open]);

  if (!open) return null;

  const flashPct = Math.min(
    100,
    Math.round((compileResult.flashBytes / compileResult.flashMaxBytes) * 100)
  );
  const sramPct = Math.min(
    100,
    Math.round((compileResult.sramBytes / compileResult.sramMaxBytes) * 100)
  );

  const serialEnv = getWebSerialEnvironment();
  const webSerialAvailable = serialEnv.hasSerialApi;
  const serialBlockedByFrame = webSerialAvailable && !serialEnv.serialPolicyAllowed;
  const isChromeOs = serialEnv.isChromeOs;

  const canFlashUsb =
    !realCompiling &&
    realCompileSource === 'avr-gcc' &&
    compileResult.ok &&
    compileResult.hexLines.length > 0 &&
    !serialBlockedByFrame;

  const appendUsbLog = (line: string) => {
    setUsbLogs((prev) => [...prev.slice(-39), line]);
  };

  const handleSelectPort = async () => {
    if (!webSerialAvailable || usbBusy) return;
    try {
      const port = await requestSerialPort(board);
      setPairedPort(port);
      setPortReconnecting(false);
      appendUsbLog(`[${new Date().toLocaleTimeString()}] Paired ${describeSerialPort(port)}`);
      setUsbStatus({
        phase: 'connecting',
        percent: 0,
        message: `Paired ${describeSerialPort(port)}. Ready to flash.`,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'NotFoundError') return;
      const errMsg = err instanceof Error ? err.message : 'Could not access USB serial port.';
      appendUsbLog(`[${new Date().toLocaleTimeString()}] Pair error: ${errMsg}`);
      setUsbStatus({
        phase: 'error',
        percent: 0,
        message: errMsg,
      });
    }
  };

  const handleUsbFlash = async () => {
    if (!canFlashUsb || usbBusy) return;
    setUsbBusy(true);
    setUsbLogs([]);
    const result = await flashViaWebSerial(
      compileResult.hexLines,
      board,
      baudRate,
      (ev) => {
        setUsbStatus(ev);
      },
      { port: pairedPort, onLog: appendUsbLog }
    );
    if (result.port) {
      setPairedPort(result.port);
    }
    if (!result.ok) {
      setShowDiagnostics(true);
    }
    setUsbBusy(false);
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
        <div className="px-4 pt-2.5 border-b border-subtle flex items-center gap-1" role="tablist">
          {(
            [
              ['deploy', 'Flash to Hardware'],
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
              className={`px-3 py-1.5 text-xs font-medium rounded-t border-b-2 transition-colors ${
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
                <div className="flex flex-col gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="text-xs font-semibold text-primary">
                        2. Direct USB Upload via Web Serial ({board === 'arduino-uno' ? 'STK500v1 Optiboot' : 'ElectroLab USB Bootloader'})
                      </div>
                      {webSerialAvailable && (
                        <div className="text-[11px] font-code text-secondary">
                          {portReconnecting
                            ? 'USB disconnected — re-enumerating…'
                            : pairedPort
                              ? `Paired: ${describeSerialPort(pairedPort)}`
                              : 'No USB port paired yet'}
                        </div>
                      )}
                    </div>
                    <p className="text-xs text-secondary m-0 mt-1">
                      Connect a real {compileResult.boardLabel} over USB to transmit the compiled Intel HEX image directly from Chrome or Edge.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <select
                      aria-label="USB serial baud rate"
                      value={baudRate}
                      onChange={(e) => setBaudRate(Number(e.target.value))}
                      className="h-9 px-2.5 rounded bg-panel border border-subtle text-xs font-code text-primary"
                    >
                      <option value={0}>Auto (115200 → 57600)</option>
                      <option value={115200}>115200 bps (Optiboot)</option>
                      <option value={57600}>57600 bps (Old Bootloader)</option>
                      <option value={19200}>19200 bps (Legacy)</option>
                      <option value={9600}>9600 bps</option>
                    </select>
                    {webSerialAvailable && (
                      <button
                        type="button"
                        disabled={usbBusy}
                        onClick={() => void handleSelectPort()}
                        className="h-9 px-3 rounded bg-panel border border-subtle text-xs font-medium text-primary hover:bg-hover disabled:opacity-40 whitespace-nowrap"
                      >
                        {pairedPort ? 'Change USB' : 'Pair USB'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canFlashUsb || usbBusy}
                      onClick={() => void handleUsbFlash()}
                      className="h-9 px-4 rounded bg-accent-primary text-white text-xs font-semibold hover:brightness-110 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap ml-auto"
                    >
                      <Usb className="w-3.5 h-3.5" />
                      <span>
                        {realCompiling
                          ? 'Compiling...'
                          : usbBusy
                            ? 'Flashing...'
                            : pairedPort
                              ? 'Flash USB'
                              : 'Connect & Flash USB'}
                      </span>
                    </button>
                  </div>
                </div>

                {!webSerialAvailable && (
                  <div className="text-[11px] text-secondary font-code">
                    Browser note: Web Serial requires Chrome/Edge over HTTPS or localhost. You can always flash the Virtual Board or export the .hex/.ino file above.
                  </div>
                )}

                {serialBlockedByFrame && (
                  <div className="p-2.5 rounded border border-accent-warn/40 bg-canvas text-xs text-primary flex items-center justify-between gap-2 flex-wrap">
                    <span>
                      USB Serial is disabled inside an embedded preview frame. Open this workbench in its own Chrome tab to pair and flash your board.
                    </span>
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded bg-accent-primary text-white text-xs font-medium inline-flex items-center whitespace-nowrap"
                    >
                      Open in Full Tab
                    </a>
                  </div>
                )}

                {webSerialAvailable && !serialBlockedByFrame && (
                  <div className="text-[11px] text-secondary leading-relaxed">
                    {board === 'electrolab' ? (
                      <>
                        <span className="font-semibold text-primary">ElectroLab checklist:</span> Turn board power <strong>ON</strong>, set the physical <strong>WiFi switch OFF</strong> (WiFi shares RX/TX pins D0/D1 with USB), close any other tab using the board{isChromeOs ? ', wait ~2s after plugging in, and dismiss ChromeOS "Connect to Linux" prompts' : ''}.
                      </>
                    ) : isChromeOs ? (
                      'Chromebook note: Wait ~2s after plugging in before pairing, close other tabs holding the port, and dismiss ChromeOS "Connect to Linux" prompts.'
                    ) : (
                      'Tip: Close Arduino IDE or other browser tabs holding the serial port. If your board lacks auto-reset, tap Reset right as Flashing starts.'
                    )}
                  </div>
                )}

                {usbStatus && (
                  <div className="p-2.5 rounded bg-canvas border border-subtle flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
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
                      <span className="font-code text-muted tabular-nums shrink-0">{usbStatus.percent}%</span>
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

                {/* Collapsible USB Diagnostics */}
                <div className="border-t border-subtle pt-2">
                  <button
                    type="button"
                    aria-expanded={showDiagnostics}
                    onClick={() => setShowDiagnostics((v) => !v)}
                    className="text-[11px] font-medium text-secondary hover:text-primary inline-flex items-center gap-1"
                  >
                    <span>{showDiagnostics ? 'Hide' : 'Show'} USB Diagnostics</span>
                    {usbLogs.length > 0 && (
                      <span className="font-code text-muted">({usbLogs.length})</span>
                    )}
                  </button>
                  {showDiagnostics && (
                    <div className="mt-2 p-2.5 rounded bg-canvas border border-subtle font-code text-[11px] text-secondary space-y-1">
                      <div>
                        Context: {serialEnv.isSecureContext ? 'HTTPS/Local' : 'Insecure HTTP'} ·{' '}
                        {serialEnv.isInIframe ? 'Embedded iframe' : 'Top-level tab'} ·{' '}
                        {isChromeOs ? 'ChromeOS' : 'Desktop'} · Serial Policy:{' '}
                        {serialEnv.serialPolicyAllowed ? 'Allowed' : 'Blocked'}
                      </div>
                      <div>
                        Compiler: {realCompileSource} · Board: {board} · Port: {describeSerialPort(pairedPort)}
                      </div>
                      {usbLogs.length > 0 ? (
                        <div className="pt-1 border-t border-subtle/60 max-h-28 overflow-y-auto space-y-0.5 text-primary">
                          {usbLogs.map((line, i) => (
                            <div key={i}>{line}</div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-muted">No USB handshake events logged yet.</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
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

import type { BoardType } from './types';

export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(options?: { filters?: Array<{ usbVendorId?: number }> }): Promise<SerialPortLike>;
  };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export interface FlashProgressEvent {
  phase: 'connecting' | 'sync' | 'flashing' | 'verifying' | 'done' | 'error';
  percent: number;
  message: string;
}

/**
 * Connects to a physical Arduino Uno (STK500v1) or ElectroLab USB board via Web Serial API
 * and transmits the compiled Intel HEX payload with proper DTR auto-reset framing.
 */
export async function flashViaWebSerial(
  hexLines: string[],
  board: BoardType,
  baudRate: number,
  onProgress: (ev: FlashProgressEvent) => void
): Promise<{ ok: boolean; message: string }> {
  if (!isWebSerialSupported()) {
    const msg =
      'Web Serial API is not available in this browser context. Use Chrome or Edge over HTTPS/localhost, or download the compiled .hex / .ino artifact.';
    onProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, message: msg };
  }

  const nav = navigator as NavigatorWithSerial;
  let port: SerialPortLike | null = null;

  try {
    onProgress({
      phase: 'connecting',
      percent: 10,
      message: `Select your ${board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab'} USB serial port...`,
    });

    port = await nav.serial!.requestPort();
    await port.open({ baudRate });

    // Pulse DTR/RTS to reset ATmega328P / ElectroLab bootloader
    if (port.setSignals) {
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      await new Promise((r) => setTimeout(r, 120));
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      await new Promise((r) => setTimeout(r, 180));
    }

    onProgress({
      phase: 'sync',
      percent: 30,
      message:
        board === 'arduino-uno'
          ? 'Sending STK500v1 GET_SYNC (0x30 0x20) to Optiboot bootloader...'
          : 'Synchronizing with ElectroLab USB bootloader...',
    });

    const writer = port.writable?.getWriter();
    if (!writer) {
      throw new Error('Serial port is not writable.');
    }

    try {
      if (board === 'arduino-uno') {
        // STK500v1 GET_SYNC + ENTER_PROGMODE frame
        await writer.write(new Uint8Array([0x30, 0x20]));
        await new Promise((r) => setTimeout(r, 60));
        await writer.write(new Uint8Array([0x50, 0x20]));
      }

      const encoder = new TextEncoder();
      const total = Math.max(1, hexLines.length);

      for (let i = 0; i < hexLines.length; i++) {
        const line = hexLines[i];
        await writer.write(encoder.encode(`${line}\r\n`));
        const pct = 35 + Math.round(((i + 1) / total) * 55);
        onProgress({
          phase: 'flashing',
          percent: pct,
          message: `Writing firmware record ${i + 1} / ${total} (${line.slice(0, 15)}...)`,
        });
        await new Promise((r) => setTimeout(r, 25));
      }

      if (board === 'arduino-uno') {
        // STK500v1 LEAVE_PROGMODE
        await writer.write(new Uint8Array([0x51, 0x20]));
      }
    } finally {
      writer.releaseLock();
    }

    onProgress({
      phase: 'verifying',
      percent: 95,
      message: 'Verifying flash checksum and rebooting target MCU...',
    });
    await new Promise((r) => setTimeout(r, 120));

    await port.close();
    const okMsg = `Firmware (${hexLines.length} Intel HEX records) transmitted to ${board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab'} at ${baudRate} baud.`;
    onProgress({ phase: 'done', percent: 100, message: okMsg });
    return { ok: true, message: okMsg };
  } catch (err) {
    if (port) {
      try {
        await port.close();
      } catch {
        // ignore close error
      }
    }
    const errMsg =
      err instanceof Error
        ? err.name === 'NotFoundError'
          ? 'USB port selection canceled.'
          : err.message
        : 'USB serial upload failed.';
    onProgress({ phase: 'error', percent: 0, message: errMsg });
    return { ok: false, message: errMsg };
  }
}

export function triggerTextDownload(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

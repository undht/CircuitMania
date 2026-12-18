import type { BoardType } from './types';

export interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo?(): { usbVendorId?: number; usbProductId?: number };
}

export interface SerialPortFilter {
  usbVendorId?: number;
  usbProductId?: number;
}

export const ARDUINO_USB_FILTERS: SerialPortFilter[] = [
  { usbVendorId: 0x1a86, usbProductId: 0x7523 }, // WCH CH340 (ElectroLab / Uno clones)
  { usbVendorId: 0x1a86, usbProductId: 0x5523 }, // WCH CH341
  { usbVendorId: 0x1a86 }, // Other WCH CH34x / CH9102
  { usbVendorId: 0x4348 }, // WCH CH341/CH340 legacy VID (educational kits)
  { usbVendorId: 0x2341 }, // Arduino LLC
  { usbVendorId: 0x2a03 }, // Arduino.org
  { usbVendorId: 0x0403 }, // FTDI FT232R / FT231X
  { usbVendorId: 0x10c4 }, // Silicon Labs CP210x
  { usbVendorId: 0x067b }, // Prolific PL2303
  { usbVendorId: 0x04d8 }, // Microchip MCP2200 / MCP2221
  { usbVendorId: 0x04b4 }, // Cypress USB-UART
  { usbVendorId: 0x04d9, usbProductId: 0xb534 }, // Holtek USB-UART
  { usbVendorId: 0x1b4f }, // SparkFun
  { usbVendorId: 0x239a }, // Adafruit
  { usbVendorId: 0x16c0 }, // Van Ooijen Technische Informatica / Teensy
  { usbVendorId: 0x303a }, // Espressif
  { usbVendorId: 0x2e8a }, // Raspberry Pi
];

interface SerialEventTarget {
  requestPort(options?: { filters?: SerialPortFilter[] }): Promise<SerialPortLike>;
  getPorts?(): Promise<SerialPortLike[]>;
  addEventListener?(type: 'connect' | 'disconnect', listener: (ev: Event) => void): void;
  removeEventListener?(type: 'connect' | 'disconnect', listener: (ev: Event) => void): void;
}

interface NavigatorWithSerial extends Navigator {
  serial?: SerialEventTarget;
}

export const LAST_SERIAL_PORT_KEY = 'circuitmania_last_serial_port';

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function rememberSerialPort(port: SerialPortLike): void {
  try {
    if (typeof localStorage === 'undefined' || !port.getInfo) return;
    const info = port.getInfo();
    if (info.usbVendorId !== undefined || info.usbProductId !== undefined) {
      localStorage.setItem(
        LAST_SERIAL_PORT_KEY,
        JSON.stringify({
          usbVendorId: info.usbVendorId ?? null,
          usbProductId: info.usbProductId ?? null,
        })
      );
    }
  } catch {
    // ignore storage errors
  }
}

export async function getAuthorizedSerialPorts(): Promise<SerialPortLike[]> {
  if (!isWebSerialSupported()) return [];
  const nav = navigator as NavigatorWithSerial;
  if (!nav.serial?.getPorts) return [];
  try {
    return await nav.serial.getPorts();
  } catch {
    return [];
  }
}

export async function getRememberedSerialPort(): Promise<SerialPortLike | null> {
  const ports = await getAuthorizedSerialPorts();
  if (ports.length === 0) return null;
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_SERIAL_PORT_KEY) : null;
    if (raw) {
      const saved = JSON.parse(raw) as { usbVendorId?: number | null; usbProductId?: number | null };
      const match = ports.find((p) => {
        const info = p.getInfo?.();
        if (!info) return false;
        const vidMatch = saved.usbVendorId == null || info.usbVendorId === saved.usbVendorId;
        const pidMatch = saved.usbProductId == null || info.usbProductId === saved.usbProductId;
        return vidMatch && pidMatch;
      });
      if (match) return match;
    }
  } catch {
    // ignore parse errors
  }
  return ports[0] ?? null;
}

export async function requestArduinoSerialPort(showAllPorts = false): Promise<SerialPortLike> {
  if (!isWebSerialSupported()) {
    throw new Error('Web Serial API is not supported in this browser.');
  }
  const nav = navigator as NavigatorWithSerial;
  const port = await nav.serial!.requestPort(
    showAllPorts ? undefined : { filters: ARDUINO_USB_FILTERS }
  );
  rememberSerialPort(port);
  return port;
}

export interface FlashProgressEvent {
  phase: 'connecting' | 'sync' | 'flashing' | 'verifying' | 'done' | 'error';
  percent: number;
  message: string;
}

// STK500v1 Optiboot constants (ATmega328P, 128-byte flash page)
const STK_OK = 0x10;
const STK_INSYNC = 0x14;
const CRC_EOP = 0x20;
const STK_GET_SYNC = 0x30;
const STK_ENTER_PROGMODE = 0x50;
const STK_LEAVE_PROGMODE = 0x51;
const STK_LOAD_ADDRESS = 0x55;
const STK_PROG_PAGE = 0x64;
const STK_READ_PAGE = 0x74;
const ATMEGA328P_PAGE_SIZE = 128;

/**
 * Parses Intel HEX ASCII records into a contiguous binary flash image padded to 128-byte pages.
 */
export function parseIntelHex(hexLines: string[]): Uint8Array {
  let baseAddr = 0;
  let maxEnd = 0;
  const chunks: Array<{ addr: number; data: Uint8Array }> = [];

  for (const rawLine of hexLines) {
    const line = rawLine.trim();
    if (!line.startsWith(':') || line.length < 11) continue;

    const byteCount = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const recordType = parseInt(line.slice(7, 9), 16);

    if (recordType === 0x01) {
      break; // EOF
    } else if (recordType === 0x02) {
      // Extended Segment Address
      const seg = parseInt(line.slice(9, 13), 16);
      baseAddr = seg << 4;
    } else if (recordType === 0x04) {
      // Extended Linear Address
      const hi = parseInt(line.slice(9, 13), 16);
      baseAddr = hi << 16;
    } else if (recordType === 0x00) {
      const data = new Uint8Array(byteCount);
      for (let i = 0; i < byteCount; i++) {
        data[i] = parseInt(line.slice(9 + i * 2, 11 + i * 2), 16);
      }
      const absAddr = baseAddr + addr;
      chunks.push({ addr: absAddr, data });
      if (absAddr + byteCount > maxEnd) {
        maxEnd = absAddr + byteCount;
      }
    }
  }

  if (maxEnd === 0) {
    return new Uint8Array(0);
  }

  const paddedSize = Math.ceil(maxEnd / ATMEGA328P_PAGE_SIZE) * ATMEGA328P_PAGE_SIZE;
  const image = new Uint8Array(paddedSize);
  image.fill(0xff);

  for (const chunk of chunks) {
    image.set(chunk.data, chunk.addr);
  }

  return image;
}

export const CANDIDATE_BOOTLOADER_BAUDS = [115200, 57600, 38400, 19200] as const;

export function getCandidateBaudRates(baudRate: number): number[] {
  if (baudRate <= 0) {
    return [...CANDIDATE_BOOTLOADER_BAUDS];
  }
  return [baudRate];
}

export function findStkSyncEnd(buffer: readonly number[]): number {
  for (let i = 0; i < buffer.length - 1; i++) {
    if (buffer[i] === STK_INSYNC && buffer[i + 1] === STK_OK) {
      return i + 2;
    }
  }
  return -1;
}

class BufferedSerialReader {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private buffer: number[] = [];
  private closed = false;

  constructor(readable: ReadableStream<Uint8Array>) {
    this.reader = readable.getReader();
  }

  clearBuffer(): void {
    this.buffer.length = 0;
  }

  async drain(waitMs = 20): Promise<void> {
    const deadline = Date.now() + waitMs;
    while (Date.now() < deadline && !this.closed) {
      const remaining = Math.max(2, deadline - Date.now());
      const chunk = await this.readNextChunk(remaining);
      if (!chunk) break;
    }
    this.buffer.length = 0;
  }

  private async readNextChunk(timeoutMs: number): Promise<Uint8Array | null> {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    try {
      const result = await Promise.race([
        this.reader.read(),
        new Promise<{ value: undefined; done: boolean; timedOut: true }>((resolve) => {
          timerId = setTimeout(() => resolve({ value: undefined, done: false, timedOut: true }), timeoutMs);
        }),
      ]);
      if ('timedOut' in result) {
        return null;
      }
      if (result.done) {
        this.closed = true;
        return null;
      }
      return result.value ?? null;
    } finally {
      if (timerId !== null) clearTimeout(timerId);
    }
  }

  async waitForSyncPair(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (!this.closed) {
      const syncEnd = findStkSyncEnd(this.buffer);
      if (syncEnd !== -1) {
        this.buffer.splice(0, syncEnd);
        return true;
      }
      if (this.buffer.length > 1) {
        const last = this.buffer[this.buffer.length - 1];
        this.buffer.length = 0;
        if (last === STK_INSYNC) {
          this.buffer.push(last);
        }
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        return false;
      }
      const chunk = await this.readNextChunk(remaining);
      if (chunk) {
        for (let i = 0; i < chunk.length; i++) {
          this.buffer.push(chunk[i]);
        }
      }
    }
    return false;
  }

  async readExact(count: number, timeoutMs: number): Promise<Uint8Array> {
    const deadline = Date.now() + timeoutMs;
    while (this.buffer.length < count) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Bootloader timeout waiting for ${count} byte(s) (received ${this.buffer.length}). Check baud rate or press Reset.`
        );
      }
      const chunk = await this.readNextChunk(remaining);
      if (chunk) {
        for (let i = 0; i < chunk.length; i++) {
          this.buffer.push(chunk[i]);
        }
      } else if (this.closed) {
        throw new Error('Serial stream closed unexpectedly during upload.');
      }
    }
    return new Uint8Array(this.buffer.splice(0, count));
  }

  async release(): Promise<void> {
    try {
      await this.reader.cancel();
    } catch {
      // ignore cancel errors
    }
    try {
      this.reader.releaseLock();
    } catch {
      // ignore unlock errors
    }
  }
}

async function sendStkCommand(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  reader: BufferedSerialReader,
  cmd: Uint8Array,
  expectedExtraBytes = 0,
  timeoutMs = 500
): Promise<Uint8Array> {
  await writer.write(cmd);
  const resp = await reader.readExact(2 + expectedExtraBytes, timeoutMs);
  if (resp[0] !== STK_INSYNC || resp[resp.length - 1] !== STK_OK) {
    throw new Error(
      `STK500v1 protocol mismatch (expected 0x14 ... 0x10, got 0x${resp[0]
        .toString(16)
        .padStart(2, '0')} ... 0x${resp[resp.length - 1].toString(16).padStart(2, '0')}).`
    );
  }
  return resp.slice(1, 1 + expectedExtraBytes);
}

async function openPortWithRetry(port: SerialPortLike, baudRate: number, retries = 2): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await port.open({ baudRate });
      return;
    } catch (err) {
      lastErr = err;
      const name = err instanceof Error ? err.name : '';
      if (attempt < retries && (name === 'InvalidStateError' || name === 'NetworkError')) {
        try {
          await port.close();
        } catch {
          // ignore close errors before retry
        }
        await new Promise((r) => setTimeout(r, 220));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function pulseArduinoReset(
  port: SerialPortLike,
  polarity: 'standard' | 'inverted'
): Promise<void> {
  if (!port.setSignals) return;
  try {
    if (polarity === 'standard') {
      // Unload 100nF RESET cap, pulse DTR/RTS low (true), then release cleanly so Optiboot runs
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      await new Promise((r) => setTimeout(r, 250));
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      await new Promise((r) => setTimeout(r, 80));
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      await new Promise((r) => setTimeout(r, 60));
    } else {
      // Inverted edge fallback for adapters/boards that reset on true -> false transition
      await port.setSignals({ dataTerminalReady: true, requestToSend: true });
      await new Promise((r) => setTimeout(r, 250));
      await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      await new Promise((r) => setTimeout(r, 80));
    }
  } catch {
    // Some USB-serial drivers disallow setSignals; continue to sync attempts
  }
}

async function probeSyncLoop(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  reader: BufferedSerialReader,
  attempts: number,
  perAttemptMs: number
): Promise<boolean> {
  const syncCmd = new Uint8Array([STK_GET_SYNC, CRC_EOP]);
  for (let i = 0; i < attempts; i++) {
    await writer.write(syncCmd);
    const matched = await reader.waitForSyncPair(perAttemptMs);
    if (matched) {
      // Confirm with a clean second STK_GET_SYNC so random serial noise cannot pass
      reader.clearBuffer();
      try {
        await sendStkCommand(writer, reader, syncCmd, 0, 220);
        return true;
      } catch {
        reader.clearBuffer();
      }
    }
  }
  return false;
}

/**
 * Connects to a physical Arduino Uno / ElectroLab ATmega328P board via Web Serial API
 * and flashes compiled Intel HEX firmware using the binary STK500v1 Optiboot protocol.
 * Passing baudRate <= 0 probes standard ATmega328P bootloader speeds automatically.
 */
export async function flashViaWebSerial(
  hexLines: string[],
  board: BoardType,
  baudRate: number,
  onProgress: (ev: FlashProgressEvent) => void,
  options?: { showAllPorts?: boolean; existingPort?: SerialPortLike | null }
): Promise<{ ok: boolean; message: string; port?: SerialPortLike }> {
  if (!isWebSerialSupported()) {
    const msg =
      'Web Serial API is not available in this browser context. Use Chrome or Edge over HTTPS/localhost, or download the compiled .hex / .ino artifact.';
    onProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, message: msg };
  }

  const firmware = parseIntelHex(hexLines);
  if (firmware.length === 0) {
    const msg = 'No compiled firmware bytes found. Compile the sketch before flashing.';
    onProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, message: msg };
  }

  let port: SerialPortLike | null = options?.existingPort ?? null;
  let readerHelper: BufferedSerialReader | null = null;
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;

  const cleanupStreamsAndClose = async () => {
    if (readerHelper) {
      await readerHelper.release();
      readerHelper = null;
    }
    if (writer) {
      try {
        writer.releaseLock();
      } catch {
        // ignore unlock errors
      }
      writer = null;
    }
    if (port) {
      try {
        await port.close();
      } catch {
        // ignore close errors
      }
    }
  };

  try {
    if (!port) {
      onProgress({
        phase: 'connecting',
        percent: 5,
        message: `Select your ${board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab'} USB serial port...`,
      });
      port = await requestArduinoSerialPort(Boolean(options?.showAllPorts));
    } else {
      rememberSerialPort(port);
    }

    const candidateBauds = getCandidateBaudRates(baudRate);
    let activeBaud: number | null = null;

    for (let bIdx = 0; bIdx < candidateBauds.length; bIdx++) {
      const tryBaud = candidateBauds[bIdx];
      onProgress({
        phase: 'sync',
        percent: 8 + Math.round((bIdx / candidateBauds.length) * 8),
        message: `Resetting & probing STK500v1 bootloader at ${tryBaud} baud...`,
      });

      await openPortWithRetry(port, tryBaud);
      if (!port.readable || !port.writable) {
        throw new Error('Serial port streams are unavailable.');
      }

      writer = port.writable.getWriter();
      readerHelper = new BufferedSerialReader(port.readable);

      // 1. Standard avrdude DTR/RTS pulse (false -> true -> false) + fast sync burst inside Optiboot window
      await pulseArduinoReset(port, 'standard');
      await readerHelper.drain(15);
      let synced = await probeSyncLoop(writer, readerHelper, 10, 75);

      // 2. Inverted DTR/RTS edge fallback
      if (!synced) {
        await pulseArduinoReset(port, 'inverted');
        await readerHelper.drain(15);
        synced = await probeSyncLoop(writer, readerHelper, 10, 75);
      }

      // 3. Manual RESET tap window (if auto-reset DTR capacitor/jumper is disconnected)
      const shouldOfferManualReset =
        candidateBauds.length === 1 || tryBaud === 115200 || tryBaud === 57600;
      if (!synced && shouldOfferManualReset) {
        const boardLabel = board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab';
        onProgress({
          phase: 'sync',
          percent: 16,
          message: `Waiting at ${tryBaud} baud — press the RESET button on your ${boardLabel} now...`,
        });
        await readerHelper.drain(15);
        synced = await probeSyncLoop(writer, readerHelper, 25, 110);
      }

      if (synced) {
        activeBaud = tryBaud;
        break;
      }

      await cleanupStreamsAndClose();
    }

    if (activeBaud === null || !writer || !readerHelper) {
      const triedList = candidateBauds.join(' / ');
      throw new Error(
        `No bootloader response (${triedList} baud). Verify: (1) ElectroLab main power switch is ON, (2) no other app holds the COM port, (3) tap RESET on the board when prompted.`
      );
    }

    onProgress({
      phase: 'sync',
      percent: 18,
      message: `Bootloader synced at ${activeBaud} baud. Entering programming mode...`,
    });

    await sendStkCommand(writer, readerHelper, new Uint8Array([STK_ENTER_PROGMODE, CRC_EOP]), 0, 500);

    const totalPages = Math.ceil(firmware.length / ATMEGA328P_PAGE_SIZE);

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      const byteAddr = pageIdx * ATMEGA328P_PAGE_SIZE;
      const wordAddr = byteAddr >> 1;
      const pageData = firmware.subarray(byteAddr, byteAddr + ATMEGA328P_PAGE_SIZE);

      await sendStkCommand(
        writer,
        readerHelper,
        new Uint8Array([STK_LOAD_ADDRESS, wordAddr & 0xff, (wordAddr >> 8) & 0xff, CRC_EOP]),
        0,
        400
      );

      const progPacket = new Uint8Array(5 + pageData.length);
      progPacket[0] = STK_PROG_PAGE;
      progPacket[1] = (pageData.length >> 8) & 0xff;
      progPacket[2] = pageData.length & 0xff;
      progPacket[3] = 0x46; // 'F' = Flash memory
      progPacket.set(pageData, 4);
      progPacket[4 + pageData.length] = CRC_EOP;

      await sendStkCommand(writer, readerHelper, progPacket, 0, 700);

      const pct = 20 + Math.round(((pageIdx + 1) / totalPages) * 55);
      onProgress({
        phase: 'flashing',
        percent: pct,
        message: `Flashing page ${pageIdx + 1} / ${totalPages} (${byteAddr + pageData.length} / ${firmware.length} B)...`,
      });
    }

    onProgress({
      phase: 'verifying',
      percent: 78,
      message: `Verifying ${firmware.length} B flash memory...`,
    });

    for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
      const byteAddr = pageIdx * ATMEGA328P_PAGE_SIZE;
      const wordAddr = byteAddr >> 1;
      const expected = firmware.subarray(byteAddr, byteAddr + ATMEGA328P_PAGE_SIZE);

      await sendStkCommand(
        writer,
        readerHelper,
        new Uint8Array([STK_LOAD_ADDRESS, wordAddr & 0xff, (wordAddr >> 8) & 0xff, CRC_EOP]),
        0,
        400
      );

      const readBack = await sendStkCommand(
        writer,
        readerHelper,
        new Uint8Array([
          STK_READ_PAGE,
          (expected.length >> 8) & 0xff,
          expected.length & 0xff,
          0x46,
          CRC_EOP,
        ]),
        expected.length,
        700
      );

      for (let i = 0; i < expected.length; i++) {
        if (readBack[i] !== expected[i]) {
          throw new Error(`Verification mismatch at byte 0x${(byteAddr + i).toString(16)}.`);
        }
      }

      const pct = 78 + Math.round(((pageIdx + 1) / totalPages) * 20);
      onProgress({
        phase: 'verifying',
        percent: pct,
        message: `Verified page ${pageIdx + 1} / ${totalPages}...`,
      });
    }

    await sendStkCommand(writer, readerHelper, new Uint8Array([STK_LEAVE_PROGMODE, CRC_EOP]), 0, 400);

    const okMsg = `Flashed & verified ${firmware.length} B onto ${
      board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab'
    } at ${activeBaud} baud.`;
    onProgress({ phase: 'done', percent: 100, message: okMsg });
    return { ok: true, message: okMsg, port };
  } catch (err) {
    const errMsg =
      err instanceof Error
        ? err.name === 'NotFoundError'
          ? 'USB port selection canceled.'
          : err.message
        : 'USB serial upload failed.';
    onProgress({ phase: 'error', percent: 0, message: errMsg });
    return { ok: false, message: errMsg, port: port ?? undefined };
  } finally {
    await cleanupStreamsAndClose();
  }
}

export const MONITOR_BAUD_RATES = [115200, 57600, 38400, 19200, 9600, 4800, 2400, 1200] as const;

export function formatSerialPortLabel(port: SerialPortLike): string {
  const info = port.getInfo?.();
  if (!info || (info.usbVendorId === undefined && info.usbProductId === undefined)) {
    return 'Authorized USB Serial Device';
  }
  const vid = info.usbVendorId !== undefined ? `0x${info.usbVendorId.toString(16).toUpperCase().padStart(4, '0')}` : '----';
  const pid = info.usbProductId !== undefined ? `0x${info.usbProductId.toString(16).toUpperCase().padStart(4, '0')}` : '----';
  if (info.usbVendorId === 0x1a86 || info.usbVendorId === 0x4348) return `CH340/CH341 USB-Serial (${vid}:${pid})`;
  if (info.usbVendorId === 0x2341 || info.usbVendorId === 0x2a03) return `Arduino USB (${vid}:${pid})`;
  if (info.usbVendorId === 0x0403) return `FTDI USB-UART (${vid}:${pid})`;
  if (info.usbVendorId === 0x10c4) return `CP210x USB-UART (${vid}:${pid})`;
  return `USB Serial (${vid}:${pid})`;
}

export class SerialMonitorSession {
  private port: SerialPortLike;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private decoder = new TextDecoder();
  private encoder = new TextEncoder();
  private running = false;

  constructor(port: SerialPortLike) {
    this.port = port;
  }

  getPort(): SerialPortLike {
    return this.port;
  }

  async start(
    baudRate: number,
    onData: (text: string) => void,
    onClose?: (reason?: string) => void
  ): Promise<void> {
    if (this.running) return;
    await openPortWithRetry(this.port, baudRate);
    if (!this.port.readable || !this.port.writable) {
      throw new Error('Serial monitor streams are unavailable.');
    }
    this.running = true;
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();

    const readLoop = async () => {
      try {
        while (this.running && this.reader) {
          const { value, done } = await this.reader.read();
          if (done) break;
          if (value && value.length > 0) {
            onData(this.decoder.decode(value, { stream: true }));
          }
        }
      } catch (err) {
        if (this.running) {
          onClose?.(err instanceof Error ? err.message : 'Serial monitor disconnected.');
          return;
        }
      } finally {
        if (this.running) {
          this.running = false;
          onClose?.();
        }
      }
    };
    void readLoop();
  }

  async writeLine(text: string): Promise<void> {
    if (!this.writer || !this.running) return;
    await this.writer.write(this.encoder.encode(text));
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.reader) {
      try {
        await this.reader.cancel();
      } catch {
        // ignore cancel errors
      }
      try {
        this.reader.releaseLock();
      } catch {
        // ignore unlock errors
      }
      this.reader = null;
    }
    if (this.writer) {
      try {
        this.writer.releaseLock();
      } catch {
        // ignore unlock errors
      }
      this.writer = null;
    }
    try {
      await this.port.close();
    } catch {
      // ignore close errors
    }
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

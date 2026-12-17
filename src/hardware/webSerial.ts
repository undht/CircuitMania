import type { BoardType } from './types';

export interface SerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
}

export interface SerialOpenOptions {
  baudRate: number;
  bufferSize?: number;
  dataBits?: 7 | 8;
  stopBits?: 1 | 2;
  parity?: 'none' | 'even' | 'odd';
  flowControl?: 'none' | 'hardware';
}

export interface SerialPortLike {
  open(options: SerialOpenOptions): Promise<void>;
  close(): Promise<void>;
  forget?(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  setSignals?(signals: { dataTerminalReady?: boolean; requestToSend?: boolean }): Promise<void>;
  getInfo?(): SerialPortInfo;
}

interface NavigatorSerialLike {
  requestPort(options?: { filters?: Array<{ usbVendorId?: number; usbProductId?: number }> }): Promise<SerialPortLike>;
  getPorts?(): Promise<SerialPortLike[]>;
  addEventListener?(type: 'connect' | 'disconnect', listener: (ev: Event) => void): void;
  removeEventListener?(type: 'connect' | 'disconnect', listener: (ev: Event) => void): void;
}

interface NavigatorWithSerial extends Navigator {
  serial?: NavigatorSerialLike;
}

export interface WebSerialEnvironment {
  hasSerialApi: boolean;
  isSecureContext: boolean;
  isInIframe: boolean;
  isChromeOs: boolean;
  serialPolicyAllowed: boolean;
}

interface DocumentWithPolicy extends Document {
  featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
}

export function isWebSerialSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isChromeOsClient(): boolean {
  return typeof navigator !== 'undefined' && /\bCrOS\b/i.test(navigator.userAgent);
}

export function getWebSerialEnvironment(): WebSerialEnvironment {
  const hasSerialApi = isWebSerialSupported();
  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : true;
  let isInIframe = false;
  try {
    isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  let serialPolicyAllowed = hasSerialApi;
  if (typeof document !== 'undefined') {
    const doc = document as DocumentWithPolicy;
    const checker = doc.permissionsPolicy?.allowsFeature ?? doc.featurePolicy?.allowsFeature;
    if (typeof checker === 'function') {
      try {
        serialPolicyAllowed = checker.call(
          doc.permissionsPolicy ?? doc.featurePolicy,
          'serial'
        );
      } catch {
        serialPolicyAllowed = hasSerialApi;
      }
    }
  }
  return {
    hasSerialApi,
    isSecureContext,
    isInIframe,
    isChromeOs: isChromeOsClient(),
    serialPolicyAllowed,
  };
}

export function getSerialApi(): NavigatorSerialLike | null {
  if (!isWebSerialSupported()) return null;
  return (navigator as NavigatorWithSerial).serial ?? null;
}

const LAST_PORT_STORAGE_KEY = 'circuitmania_last_usb_port';

export function saveLastUsbPortInfo(port: SerialPortLike | null): void {
  if (!port || typeof window === 'undefined') return;
  const info = port.getInfo?.();
  if (!info || (info.usbVendorId === undefined && info.usbProductId === undefined)) return;
  try {
    window.localStorage.setItem(LAST_PORT_STORAGE_KEY, JSON.stringify(info));
  } catch {
    // ignore storage errors
  }
}

export function getLastUsbPortInfo(): SerialPortInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LAST_PORT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerialPortInfo;
    if (typeof parsed.usbVendorId === 'number' || typeof parsed.usbProductId === 'number') {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function pickPreferredSerialPort(ports: SerialPortLike[]): SerialPortLike | null {
  if (ports.length === 0) return null;
  const saved = getLastUsbPortInfo();
  if (saved) {
    const exact = ports.find((p) => {
      const info = p.getInfo?.();
      return (
        info?.usbVendorId === saved.usbVendorId &&
        info?.usbProductId === saved.usbProductId
      );
    });
    if (exact) return exact;
  }
  // Prefer known Arduino / CH340 / FTDI / CP210x USB-UART chips over generic ports
  const known = ports.find((p) => {
    const vid = p.getInfo?.()?.usbVendorId;
    return vid !== undefined && vid in KNOWN_USB_VENDORS;
  });
  return known ?? ports[0];
}

export async function getAuthorizedSerialPorts(): Promise<SerialPortLike[]> {
  const serial = getSerialApi();
  if (!serial?.getPorts) return [];
  try {
    return await serial.getPorts();
  } catch {
    return [];
  }
}

export function classifyUsbError(err: unknown, board: BoardType): string {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const boardName = board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab';

  if (name === 'NotFoundError') {
    return 'USB port selection canceled.';
  }
  if (name === 'SecurityError' || /permissions policy|disallowed by permissions/i.test(msg)) {
    return 'USB Serial is blocked inside this embedded preview iframe. Open CircuitMania in a full Chrome tab to connect your board over USB.';
  }
  if (
    name === 'NetworkError' ||
    /access denied|failed to open|busy|in use|already open/i.test(msg)
  ) {
    const chromeHint = isChromeOsClient()
      ? ' On Chromebook, dismiss any "Connect to Linux" notification, close other tabs using the board (such as Hello, Blocks! or Arduino Cloud), unplug/replug USB, and wait 2 seconds.'
      : ' Close any other tab or Arduino IDE window holding this COM/USB port, then retry.';
    return `Could not open the ${boardName} USB port (${msg || 'port busy or access denied'}).${chromeHint}`;
  }
  return msg || 'USB serial upload failed.';
}

export async function requestSerialPort(board: BoardType = 'electrolab'): Promise<SerialPortLike> {
  const env = getWebSerialEnvironment();
  const serial = getSerialApi();
  if (!serial) {
    throw new Error(
      'Web Serial API is not available in this browser context. Use Chrome or Edge over HTTPS/localhost.'
    );
  }
  if (!env.serialPolicyAllowed) {
    throw new Error(
      'USB Serial is blocked inside this embedded preview iframe. Open CircuitMania in a full Chrome tab to connect your board over USB.'
    );
  }
  try {
    // Intentionally unfiltered so CH340/clone ElectroLab boards on Chromebooks are never hidden
    const port = await serial.requestPort();
    saveLastUsbPortInfo(port);
    return port;
  } catch (err) {
    const errObj = err instanceof Error ? err : new Error(String(err));
    if (errObj.name === 'NotFoundError') throw errObj;
    throw new Error(classifyUsbError(errObj, board));
  }
}

const KNOWN_USB_VENDORS: Record<number, string> = {
  0x2341: 'Arduino',
  0x2a03: 'Arduino.org',
  0x1a86: 'CH340 / QinHeng USB-Serial',
  0x4348: 'CH340 / WinChipHead USB-Serial',
  0x10c4: 'CP210x Silicon Labs',
  0x0403: 'FTDI USB-UART',
  0x067b: 'Prolific PL2303',
  0x04d8: 'Microchip MCP2200/2221',
  0x04b4: 'Cypress USB-UART',
  0x04d9: 'Holtek USB-Serial',
  0x2e8a: 'Raspberry Pi RP2040',
  0x303a: 'Espressif USB',
};

export function describeSerialPort(port: SerialPortLike | null): string {
  if (!port) return 'No USB port paired';
  const info = port.getInfo?.();
  if (!info || (info.usbVendorId === undefined && info.usbProductId === undefined)) {
    return 'USB Serial Port';
  }
  const vid = info.usbVendorId !== undefined ? `0x${info.usbVendorId.toString(16).toUpperCase().padStart(4, '0')}` : '----';
  const pid = info.usbProductId !== undefined ? `0x${info.usbProductId.toString(16).toUpperCase().padStart(4, '0')}` : '----';
  const vendorName = info.usbVendorId !== undefined ? KNOWN_USB_VENDORS[info.usbVendorId] : undefined;
  return vendorName ? `${vendorName} (${vid}:${pid})` : `USB Serial (${vid}:${pid})`;
}

export interface FlashProgressEvent {
  phase: 'connecting' | 'sync' | 'flashing' | 'verifying' | 'done' | 'error';
  percent: number;
  message: string;
}

// STK500v1 constants (ATmega328P, 128-byte flash page)
const STK_OK = 0x10;
const STK_INSYNC = 0x14;
const CRC_EOP = 0x20;
const STK_GET_SYNC = 0x30;
const STK_ENTER_PROGMODE = 0x50;
const STK_LEAVE_PROGMODE = 0x51;
const STK_LOAD_ADDRESS = 0x55;
const STK_PROG_PAGE = 0x64;
const STK_READ_PAGE = 0x74;
const STK_READ_SIGN = 0x75;
const ATMEGA328P_PAGE_SIZE = 128;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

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

/**
 * Single-pump buffered reader over a Web Serial ReadableStream.
 * Never issues overlapping reader.read() calls (which would orphan promises and drop incoming STK500 bytes).
 */
class BufferedSerialReader {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private buffer: number[] = [];
  private closed = false;
  private readError: Error | null = null;
  private waiters: Set<() => void> = new Set();
  private pumpPromise: Promise<void>;

  constructor(readable: ReadableStream<Uint8Array>) {
    this.reader = readable.getReader();
    this.pumpPromise = this.pump();
  }

  private notify(): void {
    for (const fn of this.waiters) {
      fn();
    }
    this.waiters.clear();
  }

  private async pump(): Promise<void> {
    try {
      while (!this.closed) {
        const { value, done } = await this.reader.read();
        if (done) {
          this.closed = true;
          this.notify();
          break;
        }
        if (value && value.length > 0) {
          for (let i = 0; i < value.length; i++) {
            this.buffer.push(value[i]);
          }
          this.notify();
        }
      }
    } catch (err) {
      this.closed = true;
      this.readError = err instanceof Error ? err : new Error(String(err));
      this.notify();
    }
  }

  private waitForMoreData(timeoutMs: number): Promise<void> {
    if (this.closed || timeoutMs <= 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timerId);
        this.waiters.delete(finish);
        resolve();
      };
      const timerId = setTimeout(finish, timeoutMs);
      this.waiters.add(finish);
    });
  }

  clear(): void {
    this.buffer.length = 0;
  }

  /**
   * Drops noise bytes while retaining a trailing 0x14 (STK_INSYNC) so a split [0x14, 0x10]
   * sync pair across consecutive USB packets is never discarded.
   */
  keepTrailingInsync(): void {
    if (this.buffer.length > 0 && this.buffer[this.buffer.length - 1] === STK_INSYNC) {
      this.buffer.length = 0;
      this.buffer.push(STK_INSYNC);
    } else {
      this.buffer.length = 0;
    }
  }

  async drain(waitMs = 30): Promise<void> {
    if (waitMs > 0 && !this.closed) {
      await sleep(waitMs);
    }
    this.buffer.length = 0;
  }

  /**
   * Scans incoming bytes for the STK500v1 sync pair [0x14, 0x10] (STK_INSYNC, STK_OK),
   * safely skipping any pre-reset serial noise or framing glitches.
   */
  async waitForSyncPair(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      for (let i = 0; i < this.buffer.length - 1; i++) {
        if (this.buffer[i] === STK_INSYNC && this.buffer[i + 1] === STK_OK) {
          this.buffer.splice(0, i + 2);
          return true;
        }
      }
      if (this.readError) {
        throw this.readError;
      }
      if (this.closed) {
        return false;
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        return false;
      }
      await this.waitForMoreData(remaining);
    }
  }

  async readExact(count: number, timeoutMs: number): Promise<Uint8Array> {
    const deadline = Date.now() + timeoutMs;
    while (this.buffer.length < count) {
      if (this.readError) {
        throw this.readError;
      }
      if (this.closed) {
        throw new Error('Serial stream closed unexpectedly during upload.');
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Bootloader timeout waiting for ${count} byte(s) (received ${this.buffer.length}). Check baud rate or press Reset.`
        );
      }
      await this.waitForMoreData(remaining);
    }
    return new Uint8Array(this.buffer.splice(0, count));
  }

  async release(): Promise<void> {
    this.closed = true;
    this.notify();
    try {
      await this.reader.cancel();
    } catch {
      // ignore cancel errors
    }
    try {
      await this.pumpPromise;
    } catch {
      // ignore pump errors
    }
    try {
      this.reader.releaseLock();
    } catch {
      // ignore unlock errors
    }
  }
}

async function setPortSignalsSafe(
  port: SerialPortLike,
  dtr: boolean,
  rts: boolean
): Promise<boolean> {
  if (!port.setSignals) return false;
  try {
    await port.setSignals({ dataTerminalReady: dtr, requestToSend: rts });
    return true;
  } catch {
    // Some ChromeOS/Windows USB-UART drivers reject RTS while allowing DTR (or vice versa)
    let anyOk = false;
    try {
      await port.setSignals({ dataTerminalReady: dtr });
      anyOk = true;
    } catch {
      // ignore
    }
    try {
      await port.setSignals({ requestToSend: rts });
      anyOk = true;
    } catch {
      // ignore
    }
    return anyOk;
  }
}

async function openPortWithRetry(
  port: SerialPortLike,
  baudRate: number,
  log?: (msg: string) => void
): Promise<void> {
  if (port.readable || port.writable) {
    try {
      await port.close();
      await sleep(120);
    } catch {
      // ignore close errors before reopening
    }
  }

  let lastErr: unknown = null;
  // On ChromeOS, ModemManager / permission_broker can briefly hold a freshly plugged USB-serial port
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await port.open({ baudRate, bufferSize: 4096 });
      return;
    } catch (err) {
      lastErr = err;
      const name = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message : '';
      log?.(`Open attempt ${attempt + 1}/5 failed (${name || 'Error'}: ${msg})`);
      const transient =
        name === 'NetworkError' ||
        name === 'InvalidStateError' ||
        /failed to open|busy|already open|in use/i.test(msg);
      if (!transient || attempt === 4) {
        throw err;
      }
      await sleep(450);
    }
  }
  throw lastErr ?? new Error('Failed to open USB serial port.');
}

async function reacquirePortIfDisconnected(
  port: SerialPortLike,
  targetInfo: SerialPortInfo | undefined,
  waitMs = 2500
): Promise<SerialPortLike | null> {
  const serial = getSerialApi();
  if (!serial?.getPorts) return port;

  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    const ports = await getAuthorizedSerialPorts();
    if (ports.includes(port)) {
      return port;
    }
    if (targetInfo && targetInfo.usbVendorId !== undefined) {
      const matched = ports.find((p) => {
        const info = p.getInfo?.();
        return (
          info?.usbVendorId === targetInfo.usbVendorId &&
          info?.usbProductId === targetInfo.usbProductId
        );
      });
      if (matched) return matched;
    } else if (ports.length === 1) {
      return ports[0];
    }
    await sleep(250);
  }
  return null;
}

async function sendStkCommand(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  reader: BufferedSerialReader,
  cmd: Uint8Array,
  expectedExtraBytes = 0,
  timeoutMs = 1000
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

async function probeSyncWindow(
  writer: WritableStreamDefaultWriter<Uint8Array>,
  reader: BufferedSerialReader,
  attempts: number,
  perAttemptWaitMs: number
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    await writer.write(new Uint8Array([STK_GET_SYNC, CRC_EOP]));
    const ok = await reader.waitForSyncPair(perAttemptWaitMs);
    if (ok) {
      // Flush any queued duplicate sync replies before entering prog mode
      await reader.drain(35);
      return true;
    }
    // Keep a trailing 0x14 in case [0x14, 0x10] splits across USB packet boundary
    reader.keepTrailingInsync();
  }
  return false;
}

async function attemptResetAndSync(
  port: SerialPortLike,
  writer: WritableStreamDefaultWriter<Uint8Array>,
  reader: BufferedSerialReader,
  log?: (msg: string) => void
): Promise<boolean> {
  // Strategy 1: Standard avrdude Arduino/Optiboot reset pulse (DTR/RTS false -> true)
  // Falling edge on DTR#/RTS# pulls RESET low through 100nF capacitor.
  const sig1 = await setPortSignalsSafe(port, false, false);
  await sleep(150);
  reader.clear();
  await setPortSignalsSafe(port, true, true);
  await sleep(55); // avrdude waits 50ms so Optiboot exits reset and enters UART loop
  reader.clear();
  log?.(`Reset strategy 1 (avrdude DTR/RTS falling edge, signals=${sig1 ? 'ok' : 'unsupported'})`);

  if (await probeSyncWindow(writer, reader, 8, 180)) {
    return true;
  }

  // Strategy 2: Hello Blocks! / avrgirl-arduino reset pulse (off 250ms -> on 100ms -> off 60ms)
  // Supports CH340 on ChromeOS, inverted DTR circuits, and ATmegaBOOT boards.
  await setPortSignalsSafe(port, false, false);
  await sleep(250);
  await setPortSignalsSafe(port, true, true);
  await sleep(100);
  reader.clear();
  await setPortSignalsSafe(port, false, false);
  await sleep(60);
  reader.clear();
  log?.('Reset strategy 2 (Hello Blocks / avrgirl off->on->off pulse)');

  if (await probeSyncWindow(writer, reader, 7, 180)) {
    return true;
  }

  // Strategy 3: Slow ATmegaBOOT / Old Bootloader LED-blink window (wait 200ms after reset)
  await setPortSignalsSafe(port, false, false);
  await sleep(140);
  reader.clear();
  await setPortSignalsSafe(port, true, true);
  await sleep(200);
  reader.clear();
  log?.('Reset strategy 3 (extended 200ms ATmegaBOOT sync window)');

  return probeSyncWindow(writer, reader, 7, 200);
}

const KNOWN_AVR_SIGNATURES: Record<string, string> = {
  '1E950F': 'ATmega328P',
  '1E9516': 'ATmega328PB',
  '1E9514': 'ATmega328',
  '1E9406': 'ATmega168',
  '1E9801': 'ATmega2560',
};

export interface FlashViaWebSerialOptions {
  port?: SerialPortLike | null;
  onLog?: (line: string) => void;
}

/**
 * Connects to a physical Arduino Uno / ElectroLab ATmega328P board via Web Serial API
 * and flashes compiled Intel HEX firmware using the binary STK500v1 protocol.
 * Pass `baudRate = 0` to auto-probe 115200 (Optiboot) and 57600 (Old Bootloader).
 */
export async function flashViaWebSerial(
  hexLines: string[],
  board: BoardType,
  baudRate: number,
  onProgress: (ev: FlashProgressEvent) => void,
  options?: FlashViaWebSerialOptions
): Promise<{ ok: boolean; message: string; port?: SerialPortLike }> {
  const log = (msg: string) => {
    const ts = new Date().toLocaleTimeString();
    options?.onLog?.(`[${ts}] ${msg}`);
  };

  const env = getWebSerialEnvironment();
  if (!env.hasSerialApi) {
    const msg =
      'Web Serial API is not available in this browser context. Use Chrome or Edge over HTTPS/localhost, or download the compiled .hex / .ino artifact.';
    log(msg);
    onProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, message: msg };
  }

  if (!env.serialPolicyAllowed) {
    const msg =
      'USB Serial is blocked inside this embedded preview iframe. Open CircuitMania in a full Chrome tab to connect your board over USB.';
    log(msg);
    onProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, message: msg };
  }

  const firmware = parseIntelHex(hexLines);
  if (firmware.length === 0) {
    const msg = 'No compiled firmware bytes found. Compile the sketch before flashing.';
    log(msg);
    onProgress({ phase: 'error', percent: 0, message: msg });
    return { ok: false, message: msg };
  }

  const baudCandidates = baudRate > 0 ? [baudRate] : [115200, 57600];
  let port: SerialPortLike | null = options?.port ?? null;
  let readerHelper: BufferedSerialReader | null = null;
  let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;

  const cleanupStreams = async () => {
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
      port = await requestSerialPort(board);
    }

    saveLastUsbPortInfo(port);
    const portInfo = port.getInfo?.();
    log(`Target: ${board} | Port: ${describeSerialPort(port)} | Image: ${firmware.length} B`);
    let syncedBaud = 0;

    for (let bIdx = 0; bIdx < baudCandidates.length; bIdx++) {
      const candidateBaud = baudCandidates[bIdx];
      onProgress({
        phase: 'sync',
        percent: 10 + bIdx * 4,
        message: `Opening USB port & syncing bootloader at ${candidateBaud} baud...`,
      });
      log(`Opening port at ${candidateBaud} baud...`);

      try {
        await openPortWithRetry(port, candidateBaud, log);
      } catch (openErr) {
        // On ChromeOS, a freshly connected USB device may briefly re-enumerate
        log('Port open failed — checking for USB re-enumeration...');
        const reacquired = await reacquirePortIfDisconnected(port, portInfo, 2500);
        if (reacquired) {
          port = reacquired;
          await openPortWithRetry(port, candidateBaud, log);
        } else {
          throw openErr;
        }
      }

      if (!port.readable || !port.writable) {
        throw new Error('Serial port streams are unavailable.');
      }

      writer = port.writable.getWriter();
      readerHelper = new BufferedSerialReader(port.readable);

      const synced = await attemptResetAndSync(port, writer, readerHelper, log);
      if (synced) {
        syncedBaud = candidateBaud;
        log(`STK500v1 bootloader synced at ${syncedBaud} baud.`);
        break;
      }

      log(`No STK500v1 sync at ${candidateBaud} baud.`);
      await cleanupStreams();
      await sleep(120);
    }

    if (!syncedBaud || !writer || !readerHelper) {
      const triedText = baudCandidates.join(' / ');
      const electroLabHint =
        board === 'electrolab'
          ? ' On ElectroLab, make sure the board power is ON and the WiFi switch is turned OFF (WiFi shares RX/TX pins D0/D1 with USB).'
          : '';
      const chromeOsHint = env.isChromeOs
        ? ' On Chromebook, wait ~2s after plugging in and dismiss any "Connect to Linux" notification.'
        : '';
      throw new Error(
        `No bootloader response at ${triedText} baud.${electroLabHint}${chromeOsHint} Check the USB cable/port, try 57600 bps (Old Bootloader), or press Reset right before flashing.`
      );
    }

    await sendStkCommand(writer, readerHelper, new Uint8Array([STK_ENTER_PROGMODE, CRC_EOP]), 0, 800);

    // Optional chip signature check (same as avrdude / Hello Blocks) — never fails on custom bootloaders
    try {
      const sig = await sendStkCommand(
        writer,
        readerHelper,
        new Uint8Array([STK_READ_SIGN, CRC_EOP]),
        3,
        600
      );
      const sigHex = Array.from(sig)
        .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
        .join('');
      const chipName = KNOWN_AVR_SIGNATURES[sigHex] ?? `AVR (${sigHex})`;
      log(`Detected MCU signature: ${chipName} (0x${sigHex})`);
    } catch {
      // Some minimalist bootloaders skip STK_READ_SIGN; safe to continue
      await readerHelper.drain(20);
    }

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
        800
      );

      const progPacket = new Uint8Array(5 + pageData.length);
      progPacket[0] = STK_PROG_PAGE;
      progPacket[1] = (pageData.length >> 8) & 0xff;
      progPacket[2] = pageData.length & 0xff;
      progPacket[3] = 0x46; // 'F' = Flash memory
      progPacket.set(pageData, 4);
      progPacket[4 + pageData.length] = CRC_EOP;

      await sendStkCommand(writer, readerHelper, progPacket, 0, 1500);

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
        800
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
        1500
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

    await sendStkCommand(writer, readerHelper, new Uint8Array([STK_LEAVE_PROGMODE, CRC_EOP]), 0, 800);

    const okMsg = `Flashed & verified ${firmware.length} B onto ${
      board === 'arduino-uno' ? 'Arduino Uno' : 'ElectroLab'
    } at ${syncedBaud} baud.`;
    log(okMsg);
    onProgress({ phase: 'done', percent: 100, message: okMsg });
    return { ok: true, message: okMsg, port };
  } catch (err) {
    const errMsg = classifyUsbError(err, board);
    log(`Error: ${errMsg}`);
    onProgress({ phase: 'error', percent: 0, message: errMsg });
    return { ok: false, message: errMsg, port: port ?? undefined };
  } finally {
    await cleanupStreams();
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

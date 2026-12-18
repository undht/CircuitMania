import type { BoardType, CompileDiagnostic, CompileResult } from './types';

const ELECTROLAB_HELPERS_RE =
  /\b(matrixInit|matrixPixel|matrixIcon|lcdInit|lcdPrint|lcdClear|neoInit|neoSetPixel|neoAction|servoWrite|setRgbLed|elSetLed|elSetMotor|elSevenSeg|dcMotorRun|stepperMove|readSensor|rtcSetTime|sdWrite|btBegin|btSend|wifiConnect|iotSend|irSend)\s*\(/;

const ELECTROLAB_INLINE_SHIM = `#include <Arduino.h>
#include <Wire.h>

static uint8_t _elMatrixAddr = 0x70;
static uint8_t _elMatrixBuf[8] = {0, 0, 0, 0, 0, 0, 0, 0};
static bool _elMatrixReady = false;

static inline void _elMatrixFlush() {
  Wire.beginTransmission(_elMatrixAddr);
  Wire.write((uint8_t)0x00);
  for (uint8_t y = 0; y < 8; y++) {
    uint8_t row = _elMatrixBuf[y];
    uint8_t mapped = (uint8_t)((row >> 1) | ((row & 1) << 7));
    Wire.write(mapped);
    Wire.write((uint8_t)0x00);
  }
  Wire.endTransmission();
}

inline void matrixInit(uint8_t addr = 0x70) {
  _elMatrixAddr = addr;
  Wire.begin();
  Wire.beginTransmission(_elMatrixAddr); Wire.write((uint8_t)0x21); Wire.endTransmission();
  Wire.beginTransmission(_elMatrixAddr); Wire.write((uint8_t)0x81); Wire.endTransmission();
  Wire.beginTransmission(_elMatrixAddr); Wire.write((uint8_t)0xEF); Wire.endTransmission();
  for (uint8_t i = 0; i < 8; i++) _elMatrixBuf[i] = 0;
  _elMatrixFlush();
  _elMatrixReady = true;
}

inline void matrixPixel(int x, int y, uint8_t state) {
  if (!_elMatrixReady) matrixInit(0x70);
  if (x >= 0 && x < 8 && y >= 0 && y < 8) {
    if (state) _elMatrixBuf[y] |= (uint8_t)(1 << x);
    else _elMatrixBuf[y] &= (uint8_t)~(1 << x);
    _elMatrixFlush();
  }
}

inline void matrixIcon(const char* icon) {
  if (!_elMatrixReady) matrixInit(0x70);
  static const uint8_t _heart[8] = {0x00, 0x66, 0xff, 0xff, 0xff, 0x7e, 0x3c, 0x18};
  static const uint8_t _smile[8] = {0x3c, 0x42, 0xa5, 0x81, 0xa5, 0x99, 0x42, 0x3c};
  static const uint8_t _arrow[8] = {0x18, 0x3c, 0x7e, 0xff, 0x18, 0x18, 0x18, 0x18};
  const uint8_t* src = nullptr;
  if (strcmp(icon, "heart") == 0) src = _heart;
  else if (strcmp(icon, "smile") == 0) src = _smile;
  else if (strcmp(icon, "arrow") == 0) src = _arrow;
  for (uint8_t y = 0; y < 8; y++) {
    uint8_t bits = src ? src[y] : 0;
    uint8_t rev = 0;
    for (uint8_t x = 0; x < 8; x++) {
      if ((bits >> (7 - x)) & 1) rev |= (uint8_t)(1 << x);
    }
    _elMatrixBuf[y] = rev;
  }
  _elMatrixFlush();
}

static uint8_t _elLcdAddr = 0x27;
static bool _elLcdReady = false;

static inline void _elLcdExpWrite(uint8_t data) {
  Wire.beginTransmission(_elLcdAddr);
  Wire.write((uint8_t)(data | 0x08));
  Wire.endTransmission();
}

static inline void _elLcdPulse(uint8_t data) {
  _elLcdExpWrite((uint8_t)(data | 0x04));
  delayMicroseconds(1);
  _elLcdExpWrite((uint8_t)(data & ~0x04));
  delayMicroseconds(50);
}

static inline void _elLcdSend(uint8_t val, uint8_t mode) {
  uint8_t hi = (uint8_t)((val & 0xF0) | mode);
  uint8_t lo = (uint8_t)(((val << 4) & 0xF0) | mode);
  _elLcdExpWrite(hi); _elLcdPulse(hi);
  _elLcdExpWrite(lo); _elLcdPulse(lo);
}

inline void lcdInit(uint8_t cols = 16, uint8_t rows = 2, uint8_t addr = 0x27) {
  (void)cols; (void)rows;
  _elLcdAddr = addr;
  Wire.begin();
  delay(40);
  for (uint8_t i = 0; i < 3; i++) { _elLcdExpWrite(0x30); _elLcdPulse(0x30); delay(5); }
  _elLcdExpWrite(0x20); _elLcdPulse(0x20);
  _elLcdSend(0x28, 0); _elLcdSend(0x0C, 0); _elLcdSend(0x01, 0); delay(2); _elLcdSend(0x06, 0);
  _elLcdReady = true;
}

inline void lcdClear() {
  if (_elLcdReady) { _elLcdSend(0x01, 0); delay(2); }
}

inline void lcdPrint(uint8_t col, uint8_t row, const String& text) {
  if (!_elLcdReady) lcdInit(16, 2, 0x27);
  static const uint8_t offsets[4] = {0x00, 0x40, 0x14, 0x54};
  _elLcdSend((uint8_t)(0x80 | (col + offsets[row & 0x03])), 0);
  for (unsigned int i = 0; i < text.length(); i++) _elLcdSend((uint8_t)text[i], 1);
}

inline void lcdPrint(uint8_t col, uint8_t row, const char* text) { lcdPrint(col, row, String(text)); }
inline void lcdPrint(uint8_t col, uint8_t row, int val) { lcdPrint(col, row, String(val)); }
inline void lcdPrint(uint8_t col, uint8_t row, long val) { lcdPrint(col, row, String(val)); }

static uint8_t _elNeoPin = 6;
static uint8_t _elNeoBuf[24] = {0};
static uint16_t _elNeoCount = 1;

static inline void _elNeoSendByte(volatile uint8_t* port, uint8_t hi, uint8_t lo, uint8_t b) {
  for (uint8_t bit = 0x80; bit; bit >>= 1) {
    if (b & bit) {
      *port = hi;
      __asm__ __volatile__("nop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\t");
      *port = lo;
      __asm__ __volatile__("nop\\n\\tnop\\n\\tnop\\n\\t");
    } else {
      *port = hi;
      __asm__ __volatile__("nop\\n\\tnop\\n\\tnop\\n\\t");
      *port = lo;
      __asm__ __volatile__("nop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\tnop\\n\\t");
    }
  }
}

static inline void _elNeoShow() {
  uint8_t portId = digitalPinToPort(_elNeoPin);
  if (portId == NOT_A_PIN) return;
  volatile uint8_t* port = portOutputRegister(portId);
  uint8_t mask = digitalPinToBitMask(_elNeoPin);
  uint8_t hi = *port | mask;
  uint8_t lo = *port & (uint8_t)~mask;
  uint16_t limit = _elNeoCount > 8 ? 8 : _elNeoCount;
  noInterrupts();
  for (uint16_t i = 0; i < limit; i++) {
    _elNeoSendByte(port, hi, lo, _elNeoBuf[i * 3 + 1]); // G
    _elNeoSendByte(port, hi, lo, _elNeoBuf[i * 3 + 0]); // R
    _elNeoSendByte(port, hi, lo, _elNeoBuf[i * 3 + 2]); // B
  }
  interrupts();
  delayMicroseconds(60);
}

inline void neoInit(uint8_t pin, uint16_t count = 1) {
  _elNeoPin = pin;
  _elNeoCount = count > 8 ? 8 : (count == 0 ? 1 : count);
  pinMode(pin, OUTPUT);
  digitalWrite(pin, LOW);
  for (uint8_t i = 0; i < 24; i++) _elNeoBuf[i] = 0;
  _elNeoShow();
}

inline void neoSetPixel(uint16_t index, uint8_t r, uint8_t g, uint8_t b) {
  if (index < 8) {
    _elNeoBuf[index * 3 + 0] = r;
    _elNeoBuf[index * 3 + 1] = g;
    _elNeoBuf[index * 3 + 2] = b;
  }
  _elNeoShow();
}

inline void neoAction(const char* action) {
  if (action && strcmp(action, "clear") == 0) {
    for (uint8_t i = 0; i < 24; i++) _elNeoBuf[i] = 0;
  } else if (action && strcmp(action, "rainbow") == 0) {
    static const uint8_t pal[8][3] = {
      {255, 0, 0}, {255, 127, 0}, {255, 255, 0}, {0, 255, 0},
      {0, 255, 255}, {0, 100, 255}, {148, 0, 211}, {255, 0, 150}
    };
    uint16_t limit = _elNeoCount > 8 ? 8 : _elNeoCount;
    for (uint16_t i = 0; i < limit; i++) {
      _elNeoBuf[i * 3 + 0] = pal[i & 7][0];
      _elNeoBuf[i * 3 + 1] = pal[i & 7][1];
      _elNeoBuf[i * 3 + 2] = pal[i & 7][2];
    }
  }
  _elNeoShow();
}

inline void setRgbLed(uint8_t pR, uint8_t pG, uint8_t pB, uint8_t r, uint8_t g, uint8_t b) {
  pinMode(pR, OUTPUT); pinMode(pG, OUTPUT); pinMode(pB, OUTPUT);
  analogWrite(pR, r); analogWrite(pG, g); analogWrite(pB, b);
}

inline void elSetLed(uint8_t ch, uint8_t state) {
  uint8_t pin = (ch <= 7) ? (uint8_t)(2 + ch) : ch;
  pinMode(pin, OUTPUT); digitalWrite(pin, state ? HIGH : LOW);
}

inline void elSetMotor(uint8_t ch, int speed) {
  uint8_t pin = (ch == 2) ? 5 : 3;
  pinMode(pin, OUTPUT); analogWrite(pin, constrain(speed, 0, 255));
}
inline void elSetMotor(const char* ch, int speed) {
  elSetMotor((ch && (ch[0] == 'M' || ch[0] == 'm') && ch[1] == '2') ? (uint8_t)2 : (uint8_t)1, speed);
}
inline void dcMotorRun(uint8_t ch, const char* dir, int speed) {
  elSetMotor(ch, (dir && strcmp(dir, "STOP") == 0) ? 0 : speed);
}

inline void servoWrite(uint8_t pin, int angle) {
  int clamped = constrain(angle, 0, 180);
  int pulseUs = map(clamped, 0, 180, 544, 2400);
  pinMode(pin, OUTPUT);
  for (uint8_t i = 0; i < 15; i++) {
    digitalWrite(pin, HIGH);
    delayMicroseconds(pulseUs);
    digitalWrite(pin, LOW);
    delayMicroseconds(20000 - pulseUs);
  }
}

inline void stepperMove(uint8_t motor, int rpm, int steps) {
  (void)motor;
  static const uint8_t seq[4][4] = {{1,0,1,0},{0,1,1,0},{0,1,0,1},{1,0,0,1}};
  static const uint8_t pins[4] = {4, 6, 5, 7};
  for (uint8_t p = 0; p < 4; p++) pinMode(pins[p], OUTPUT);
  long stepDelayMs = max(2L, 60000L / ((long)max(1, rpm) * 2048L));
  int dir = steps >= 0 ? 1 : -1;
  int count = abs(steps);
  for (int i = 0; i < count; i++) {
    int phase = ((i * dir) % 4 + 4) % 4;
    for (uint8_t p = 0; p < 4; p++) digitalWrite(pins[p], seq[phase][p]);
    delay(stepDelayMs);
  }
}

inline void elSevenSeg(int val) { if (_elLcdReady) lcdPrint(0, 1, String("7SEG: ") + val); }

inline int readSensor(const char* kind, uint8_t pin1, uint8_t pin2 = 255) {
  if (strcmp(kind, "ultrasonic") == 0 && pin2 != 255) {
    pinMode(pin1, OUTPUT); pinMode(pin2, INPUT);
    digitalWrite(pin1, LOW); delayMicroseconds(2);
    digitalWrite(pin1, HIGH); delayMicroseconds(10);
    digitalWrite(pin1, LOW);
    return (int)(pulseIn(pin2, HIGH, 25000UL) * 0.0343 / 2.0);
  }
  if (strcmp(kind, "button") == 0 || strcmp(kind, "tilt") == 0) {
    pinMode(pin1, INPUT_PULLUP);
    return digitalRead(pin1);
  }
  return analogRead(pin1);
}

inline void rtcSetTime(uint8_t h, uint8_t m, uint8_t s) { (void)h; (void)m; (void)s; }
inline void sdWrite(const char* file, const String& text) { (void)file; (void)text; }
inline void sdWrite(const char* file, int val) { (void)file; (void)val; }
inline void btBegin(uint8_t rx, uint8_t tx, long baud) { (void)rx; (void)tx; (void)baud; }
inline void btSend(const String& text) { Serial.println(text); }
inline void wifiConnect(const char* ssid, const char* pass) { (void)ssid; (void)pass; }
inline void iotSend(const char* service, const char* field, int val) { (void)service; (void)field; (void)val; }
inline void irSend(uint8_t pin, const char* proto, uint32_t code) { (void)pin; (void)proto; (void)code; }
// --- END ELECTROLAB SHIM ---`;

const SHIM_LINE_COUNT = ELECTROLAB_INLINE_SHIM.split('\n').length;

export function prepareSketchForHexi(rawCode: string): { sketch: string; lineOffset: number } {
  const normalized = rawCode.replace(/\r\n/g, '\n');
  const includeRe = /^[ \t]*#include\s*<ElectroLab\.h>[ \t]*$/m;
  if (includeRe.test(normalized)) {
    return {
      sketch: normalized.replace(includeRe, ELECTROLAB_INLINE_SHIM),
      lineOffset: SHIM_LINE_COUNT - 1,
    };
  }
  if (ELECTROLAB_HELPERS_RE.test(normalized)) {
    return {
      sketch: `${ELECTROLAB_INLINE_SHIM}\n${normalized}`,
      lineOffset: SHIM_LINE_COUNT,
    };
  }
  return { sketch: normalized, lineOffset: 0 };
}

function parseHexiDiagnostics(stderr: string, lineOffset: number): CompileDiagnostic[] {
  const out: CompileDiagnostic[] = [];
  if (!stderr.trim()) return out;
  for (const line of stderr.split(/\r?\n/)) {
    const m = /[^/\\:]+\.ino:(\d+):(?:\d+:)?\s*(error|warning|fatal error):\s*(.+)$/.exec(line);
    if (m) {
      const severity: 'error' | 'warning' = m[2] === 'warning' ? 'warning' : 'error';
      out.push({
        line: Math.max(1, Number(m[1]) - lineOffset),
        severity,
        code: severity === 'warning' ? 'AVR-W' : 'AVR-E',
        message: m[3].trim(),
      });
    }
  }
  if (out.length === 0) {
    const firstLine = stderr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0);
    if (firstLine) {
      out.push({ line: 1, severity: 'error', code: 'AVR-E', message: firstLine });
    }
  }
  return out;
}

export async function compileViaHexi(
  rawCode: string,
  board: BoardType
): Promise<CompileResult> {
  const { sketch, lineOffset } = prepareSketchForHexi(rawCode);
  const resp = await fetch('https://hexi.wokwi.com/build', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      board: 'uno',
      sketch,
    }),
  });

  const text = await resp.text();
  let data: { stdout?: string; stderr?: string; hex?: string } | null = null;
  try {
    data = JSON.parse(text) as { stdout?: string; stderr?: string; hex?: string };
  } catch {
    data = null;
  }

  if (!resp.ok || !data) {
    throw new Error(`Cloud AVR compiler returned HTTP ${resp.status}.`);
  }

  const stdout = data.stdout ?? '';
  const stderr = data.stderr ?? '';
  const hexRaw = data.hex ?? '';
  const hexLines = hexRaw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith(':'));

  const flashMatch = /Sketch uses (\d+) bytes/.exec(stdout);
  const sramMatch = /Global variables use (\d+) bytes/.exec(stdout);
  const flashBytes = flashMatch ? Number(flashMatch[1]) : 0;
  const sramBytes = sramMatch ? Number(sramMatch[1]) : 0;

  const diagnostics = parseHexiDiagnostics(stderr, lineOffset);
  const ok = hexLines.length > 0 && !diagnostics.some((d) => d.severity === 'error');
  const isUno = board === 'arduino-uno';

  return {
    ok,
    target: board,
    boardLabel: isUno ? 'Arduino Uno R3' : 'ElectroLab (ATmega328P-PU)',
    mcu: isUno ? 'ATmega328P (AVR 8-bit)' : 'ATmega328P-PU (Arduino Uno compat)',
    clockMHz: 16,
    flashBytes,
    flashMaxBytes: 32256,
    sramBytes,
    sramMaxBytes: 2048,
    diagnostics,
    hexLines,
    assemblyPreview: stdout ? stdout.trim().split(/\r?\n/) : [],
    binarySize: flashBytes,
    compiledAt: new Date().toLocaleTimeString(),
  };
}

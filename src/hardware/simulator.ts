import { blocksToCode } from './blocksToCode';
import { codeToBlocks } from './codeToBlocks';
import {
  ARDUINO_ANALOG_PINS,
  ARDUINO_DIGITAL_PINS,
  formatDurationUs,
  getBlockCategory,
  type ActiveModuleZone,
  type BlockProgram,
  type BoardInputs,
  type BoardPeripherals,
  type BoardType,
  type MatrixIconKind,
  type PinState,
  type PinWaveformSample,
  type ProgramBlock,
  type SignalRoute,
  type TraceResult,
  type TraceStep,
} from './types';

export const DEFAULT_BOARD_INPUTS: BoardInputs = {
  buttons: {
    D2: false,
    SW1: false,
    SW2: false,
    SW3: false,
    SW4: false,
    TILT: false,
  },
  analogs: {
    A0: 640,
    A1: 512,
    A2: 320,
  },
};

const MATRIX_PRESET_ROWS: Record<MatrixIconKind, readonly number[]> = {
  clear: [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  heart: [0x00, 0x66, 0xff, 0xff, 0xff, 0x7e, 0x3c, 0x18],
  smile: [0x3c, 0x42, 0xa5, 0x81, 0xa5, 0x99, 0x42, 0x3c],
  arrow: [0x18, 0x3c, 0x7e, 0xff, 0x18, 0x18, 0x18, 0x18],
};

const INITIAL_PERIPHERALS: BoardPeripherals = {
  lcd: ['ElectroLab Ready', 'ATmega328P 16MHz'],
  matrixIcon: 'clear',
  matrixRows: MATRIX_PRESET_ROWS.clear,
  rgbLed: [0, 0, 0],
  neoPixel: [0, 0, 0],
  neoRainbow: false,
  stepperAngle: 0,
  servoAngle: 90,
  rtcTime: '12:00:00',
  sdLastFile: null,
  ultrasonicCm: null,
  dhtTempC: null,
  dhtHumPct: null,
  activeZone: null,
};

const ARDUINO_COMPONENT_MAP: Record<string, string> = {
  D13: 'Red LED (D13 / Built-in)',
  D12: 'Yellow LED (D12)',
  D11: 'Green LED (D11)',
  D10: 'LED / PWM Out (D10)',
  D9: 'Blue PWM LED (D9)',
  D8: 'Piezo Buzzer (D8)',
  D6: 'Servo Motor (D6)',
  D5: 'PWM Output (D5)',
  D3: 'PWM Output (D3)',
  D2: 'Pushbutton (D2)',
  A0: 'Potentiometer (A0)',
  A1: 'Light / Temp Sensor (A1)',
  TX: 'USB Serial TX (D1)',
};

const ELECTROLAB_COMPONENT_MAP: Record<string, string> = {
  L0: 'D-Pad Red LED (SW1)',
  L1: 'D-Pad Blue LED (SW2)',
  L2: 'D-Pad Yellow LED (SW3)',
  L3: 'D-Pad Green LED (SW4)',
  L4: 'Matrix / Digital Out 4',
  L5: 'Matrix / Digital Out 5',
  L6: 'Matrix / Digital Out 6',
  L7: 'Status Alert LED (L7)',
  M1: 'Stepper 28BYJ-48',
  M2: 'Servo 9g (0-180°)',
  '7SEG': 'LCD 1602 I2C Display',
  BUZZ: 'Piezo Buzzer (Zone 03)',
  SW1: 'Red Pushbutton (Top)',
  SW2: 'Blue Pushbutton (Left)',
  SW3: 'Yellow Pushbutton (Right)',
  SW4: 'Green Pushbutton (Bottom)',
  TILT: 'TILT Sensor (Zone 02)',
  A0: 'Potentiometer (Zone 01)',
  A1: 'TMP36 / TEMT6000 (Zone 01)',
  A2: 'Microphone (Zone 01)',
  TX: 'USB / UART Bridge',
};

export function resolvePinKey(rawPin: string, vars: Record<string, number | string | boolean>, board: BoardType): string {
  const trimmed = rawPin.trim();
  if (/^A[0-5]$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^L[0-7]$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^SW[1-4]$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^TILT$/i.test(trimmed)) return 'TILT';
  if (/^M[12]$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^D\d+$/i.test(trimmed)) return trimmed.toUpperCase();
  if (trimmed === 'LED_BUILTIN') return 'D13';

  if (Object.prototype.hasOwnProperty.call(vars, trimmed)) {
    const val = vars[trimmed];
    if (typeof val === 'number') {
      return board === 'electrolab' && val >= 0 && val <= 7 ? `L${val}` : `D${Math.round(val)}`;
    }
    if (typeof val === 'string') return resolvePinKey(val, {}, board);
  }

  const num = Number(trimmed);
  if (!Number.isNaN(num)) {
    return board === 'electrolab' && num >= 0 && num <= 7 ? `L${Math.round(num)}` : `D${Math.round(num)}`;
  }

  return trimmed.toUpperCase();
}

export function getComponentName(pinKey: string, board: BoardType): string {
  const map = board === 'electrolab' ? ELECTROLAB_COMPONENT_MAP : ARDUINO_COMPONENT_MAP;
  return map[pinKey] ?? `Pin ${pinKey}`;
}

function createInitialPins(board: BoardType, inputs: BoardInputs): Record<string, PinState> {
  const pins: Record<string, PinState> = {};

  if (board === 'arduino-uno') {
    for (const d of ARDUINO_DIGITAL_PINS) {
      const key = `D${d}`;
      pins[key] = {
        pin: key,
        mode: key === 'D2' ? 'INPUT_PULLUP' : 'INPUT',
        digital: key === 'D2' && inputs.buttons.D2 ? 1 : 0,
        pwm: null,
        analogIn: 0,
        freqHz: null,
        servoAngle: key === 'D6' ? 0 : null,
        lastActiveStep: -1,
      };
    }
    for (const a of ARDUINO_ANALOG_PINS) {
      pins[a] = {
        pin: a,
        mode: 'ANALOG',
        digital: 0,
        pwm: null,
        analogIn: inputs.analogs[a] ?? 512,
        freqHz: null,
        servoAngle: null,
        lastActiveStep: -1,
      };
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const key = `L${i}`;
      pins[key] = {
        pin: key,
        mode: 'OUTPUT',
        digital: 0,
        pwm: null,
        analogIn: 0,
        freqHz: null,
        servoAngle: null,
        lastActiveStep: -1,
      };
    }
    for (const sw of ['SW1', 'SW2', 'SW3', 'SW4', 'TILT']) {
      pins[sw] = {
        pin: sw,
        mode: 'INPUT',
        digital: inputs.buttons[sw] ? 1 : 0,
        pwm: null,
        analogIn: 0,
        freqHz: null,
        servoAngle: null,
        lastActiveStep: -1,
      };
    }
    for (const a of ['A0', 'A1', 'A2']) {
      pins[a] = {
        pin: a,
        mode: 'ANALOG',
        digital: 0,
        pwm: null,
        analogIn: inputs.analogs[a] ?? 512,
        freqHz: null,
        servoAngle: null,
        lastActiveStep: -1,
      };
    }
    for (const extra of ['M1', 'M2', '7SEG', 'BUZZ']) {
      pins[extra] = {
        pin: extra,
        mode: 'OUTPUT',
        digital: 0,
        pwm: extra.startsWith('M') ? 0 : null,
        analogIn: 0,
        freqHz: null,
        servoAngle: null,
        lastActiveStep: -1,
      };
    }
  }

  pins.TX = {
    pin: 'TX',
    mode: 'OUTPUT',
    digital: 0,
    pwm: null,
    analogIn: 0,
    freqHz: null,
    servoAngle: null,
    lastActiveStep: -1,
  };

  return pins;
}

function samePinState(a: PinState, b: PinState): boolean {
  return (
    a.mode === b.mode &&
    a.digital === b.digital &&
    a.pwm === b.pwm &&
    a.analogIn === b.analogIn &&
    a.freqHz === b.freqHz &&
    a.servoAngle === b.servoAngle &&
    a.lastActiveStep === b.lastActiveStep
  );
}

/**
 * Copy-on-Write (CoW) pin snapshot: reuses unchanged PinState objects across steps
 * so multi-cycle traces consume minimal RAM and run with minimal GC pressure.
 */
function snapshotPinsCow(
  prevSnap: Record<string, PinState> | null,
  current: Record<string, PinState>
): Record<string, PinState> {
  const keys = Object.keys(current);
  if (!prevSnap) {
    const out: Record<string, PinState> = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      out[k] = { ...current[k] };
    }
    return out;
  }

  let nextSnap: Record<string, PinState> | null = null;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    const prev = prevSnap[k];
    const cur = current[k];
    if (!prev || !samePinState(prev, cur)) {
      if (!nextSnap) nextSnap = { ...prevSnap };
      nextSnap[k] = { ...cur };
    }
  }
  return nextSnap ?? prevSnap;
}

/**
 * Deterministic, safe arithmetic/boolean/Arduino helper expression evaluator.
 * Never uses eval or new Function on arbitrary JS; tokenizes and parses expressions cleanly.
 */
export function evaluateExpr(
  rawExpr: string,
  vars: Record<string, number | string | boolean>,
  inputs: BoardInputs,
  currentTimeUs: number,
  board: BoardType
): number | string | boolean {
  const expr = rawExpr.trim();
  if (!expr) return 0;

  // Pure single string literal (must not contain internal quotes from concatenation like "A" + x + "B")
  if (
    (expr.startsWith('"') && expr.endsWith('"') && expr.length >= 2 && !expr.slice(1, -1).includes('"')) ||
    (expr.startsWith("'") && expr.endsWith("'") && expr.length >= 2 && !expr.slice(1, -1).includes("'"))
  ) {
    return expr.slice(1, -1);
  }

  // Handle string concatenation with + if quotes are present
  if (expr.includes('"')) {
    const parts = splitByTopLevelOp(expr, '+');
    if (parts.length > 1) {
      return parts
        .map((p) => String(evaluateExpr(p, vars, inputs, currentTimeUs, board)))
        .join('');
    }
  }

  // Built-in constants
  if (expr === 'HIGH' || expr === 'true') return 1;
  if (expr === 'LOW' || expr === 'false') return 0;
  if (expr === 'LED_BUILTIN') return 13;

  // Pure number
  if (/^-?\d+(\.\d+)?$/.test(expr)) return Number(expr);

  // Logical OR ||
  const orParts = splitByTopLevelOp(expr, '||');
  if (orParts.length > 1) {
    return orParts.some((p) => Boolean(evaluateExpr(p, vars, inputs, currentTimeUs, board)));
  }

  // Logical AND &&
  const andParts = splitByTopLevelOp(expr, '&&');
  if (andParts.length > 1) {
    return andParts.every((p) => Boolean(evaluateExpr(p, vars, inputs, currentTimeUs, board)));
  }

  // Comparison operators
  for (const op of ['==', '!=', '>=', '<=', '>', '<'] as const) {
    const cmpParts = splitByTopLevelOp(expr, op);
    if (cmpParts.length === 2) {
      const l = Number(evaluateExpr(cmpParts[0], vars, inputs, currentTimeUs, board));
      const r = Number(evaluateExpr(cmpParts[1], vars, inputs, currentTimeUs, board));
      switch (op) {
        case '==': return l === r;
        case '!=': return l !== r;
        case '>=': return l >= r;
        case '<=': return l <= r;
        case '>': return l > r;
        case '<': return l < r;
      }
    }
  }

  // Addition / Subtraction (right-to-left scan outside parens)
  const addSub = splitLastTopLevelAddSub(expr);
  if (addSub) {
    const l = Number(evaluateExpr(addSub.left, vars, inputs, currentTimeUs, board));
    const r = Number(evaluateExpr(addSub.right, vars, inputs, currentTimeUs, board));
    return addSub.op === '+' ? l + r : l - r;
  }

  // Multiplication / Division / Modulo
  const mulDiv = splitLastTopLevelMulDiv(expr);
  if (mulDiv) {
    const l = Number(evaluateExpr(mulDiv.left, vars, inputs, currentTimeUs, board));
    const r = Number(evaluateExpr(mulDiv.right, vars, inputs, currentTimeUs, board));
    if (mulDiv.op === '*') return l * r;
    if (mulDiv.op === '/') return r === 0 ? 0 : Math.trunc(l / r);
    return r === 0 ? 0 : l % r;
  }

  // Unary ! or -
  if (expr.startsWith('!')) {
    return !evaluateExpr(expr.slice(1), vars, inputs, currentTimeUs, board);
  }
  if (expr.startsWith('-') && expr.length > 1) {
    return -Number(evaluateExpr(expr.slice(1), vars, inputs, currentTimeUs, board));
  }

  // Parenthesized expression
  if (expr.startsWith('(') && expr.endsWith(')') && isMatchingOuterParens(expr)) {
    return evaluateExpr(expr.slice(1, -1), vars, inputs, currentTimeUs, board);
  }

  // Function calls: analogRead, digitalRead, map, constrain, abs, min, max, millis
  const fnMatch = /^([a-zA-Z_]\w*)\s*\((.*)\)$/.exec(expr);
  if (fnMatch) {
    const fn = fnMatch[1];
    const args = splitCallArgs(fnMatch[2]);
    if (fn === 'String' && args[0]) {
      return String(evaluateExpr(args[0], vars, inputs, currentTimeUs, board));
    }
    if (fn === 'millis') return Math.floor(currentTimeUs / 1000);
    if (fn === 'micros') return Math.floor(currentTimeUs);
    if (fn === 'analogRead' && args[0]) {
      const pin = resolvePinKey(args[0], vars, board);
      return inputs.analogs[pin] ?? 512;
    }
    if (fn === 'digitalRead' && args[0]) {
      const pin = resolvePinKey(args[0], vars, board);
      if (pin in inputs.buttons) {
        return inputs.buttons[pin] ? 1 : 0;
      }
      return 0;
    }
    if (fn === 'map' && args.length === 5) {
      const [x, inMin, inMax, outMin, outMax] = args.map((a) =>
        Number(evaluateExpr(a, vars, inputs, currentTimeUs, board))
      );
      if (inMax === inMin) return outMin;
      return Math.round(((x - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin);
    }
    if (fn === 'constrain' && args.length === 3) {
      const [x, lo, hi] = args.map((a) =>
        Number(evaluateExpr(a, vars, inputs, currentTimeUs, board))
      );
      return Math.max(lo, Math.min(hi, x));
    }
    if (fn === 'abs' && args.length === 1) {
      return Math.abs(Number(evaluateExpr(args[0], vars, inputs, currentTimeUs, board)));
    }
    if (fn === 'min' && args.length === 2) {
      return Math.min(
        Number(evaluateExpr(args[0], vars, inputs, currentTimeUs, board)),
        Number(evaluateExpr(args[1], vars, inputs, currentTimeUs, board))
      );
    }
    if (fn === 'max' && args.length === 2) {
      return Math.max(
        Number(evaluateExpr(args[0], vars, inputs, currentTimeUs, board)),
        Number(evaluateExpr(args[1], vars, inputs, currentTimeUs, board))
      );
    }
  }

  // Variable lookup
  if (Object.prototype.hasOwnProperty.call(vars, expr)) {
    return vars[expr];
  }

  // Pin identifier fallback (e.g. A0)
  if (/^A[0-5]$/i.test(expr)) return expr.toUpperCase();

  return 0;
}

function isMatchingOuterParens(expr: string): boolean {
  let depth = 0;
  for (let i = 0; i < expr.length; i++) {
    if (expr[i] === '(') depth++;
    else if (expr[i] === ')') {
      depth--;
      if (depth === 0 && i < expr.length - 1) return false;
    }
  }
  return depth === 0;
}

function splitCallArgs(str: string): string[] {
  const res: string[] = [];
  let cur = '';
  let depth = 0;
  let inQuotes = false;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        res.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += ch;
  }
  if (cur.trim()) res.push(cur.trim());
  return res;
}

function splitByTopLevelOp(expr: string, op: string): string[] {
  const parts: string[] = [];
  let cur = '';
  let depth = 0;
  let inQuotes = false;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (!inQuotes) {
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (depth === 0 && expr.slice(i, i + op.length) === op) {
        // Avoid matching single '=' inside '==' or '!=' or '>=' or '<='
        if (op.length === 1 && (op === '>' || op === '<') && expr[i + 1] === '=') {
          cur += ch;
          continue;
        }
        parts.push(cur.trim());
        cur = '';
        i += op.length - 1;
        continue;
      }
    }
    cur += ch;
  }
  parts.push(cur.trim());
  return parts;
}

function splitLastTopLevelAddSub(expr: string): { left: string; op: '+' | '-'; right: string } | null {
  let depth = 0;
  let inQuotes = false;
  for (let i = expr.length - 1; i >= 1; i--) {
    const ch = expr[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (inQuotes) continue;
    if (ch === ')') depth++;
    else if (ch === '(') depth--;
    else if (depth === 0 && (ch === '+' || ch === '-')) {
      const prev = expr.slice(0, i).trim();
      if (!prev || /[+\-*/%(<>=!&|]$/.test(prev)) continue;
      return { left: prev, op: ch, right: expr.slice(i + 1).trim() };
    }
  }
  return null;
}

function splitLastTopLevelMulDiv(expr: string): { left: string; op: '*' | '/' | '%'; right: string } | null {
  let depth = 0;
  let inQuotes = false;
  for (let i = expr.length - 1; i >= 1; i--) {
    const ch = expr[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (inQuotes) continue;
    if (ch === ')') depth++;
    else if (ch === '(') depth--;
    else if (depth === 0 && (ch === '*' || ch === '/' || ch === '%')) {
      return { left: expr.slice(0, i).trim(), op: ch, right: expr.slice(i + 1).trim() };
    }
  }
  return null;
}

const MAX_STEPS = 240;

export function simulateProgram(
  program: BlockProgram,
  board: BoardType,
  inputs: BoardInputs = DEFAULT_BOARD_INPUTS,
  loopCycles = 2,
  lineMapOverride?: { blockLineMap: Record<string, number>; lineBlockMap: Record<number, string> }
): TraceResult {
  const codeGen = lineMapOverride ? null : blocksToCode(program, board);
  const blockLineMap = lineMapOverride?.blockLineMap ?? codeGen!.blockLineMap;
  const lineBlockMap = lineMapOverride?.lineBlockMap ?? codeGen!.lineBlockMap;

  const pins = createInitialPins(board, inputs);
  const vars: Record<string, number | string | boolean> = {};
  const serialLines: string[] = [];
  let sevenSegValue = '00';
  const motors = { M1: 0, M2: 0 };
  let buzzer: { active: boolean; pin: string | null; freqHz: number } = {
    active: false,
    pin: null,
    freqHz: 0,
  };
  let serialBaud = 9600;
  let currentTimeUs = 0;

  const steps: TraceStep[] = [];
  const touchedPins = new Set<string>();

  // Structural Copy-on-Write caches reused whenever a slice is untouched
  let lastPinsSnap: Record<string, PinState> | null = null;
  let lastVarsSnap: Record<string, number | string | boolean> = {};
  let lastSerialSnap: string[] = [];
  let lastMotorsSnap: { M1: number; M2: number } = { M1: 0, M2: 0 };
  let lastBuzzerSnap: { active: boolean; pin: string | null; freqHz: number } = {
    active: false,
    pin: null,
    freqHz: 0,
  };
  let curPeripherals: BoardPeripherals = INITIAL_PERIPHERALS;
  let lastPeripheralsSnap: BoardPeripherals = INITIAL_PERIPHERALS;
  const EMPTY_CHANGED: string[] = [];

  const updatePeripherals = (patch: Partial<BoardPeripherals>) => {
    curPeripherals = { ...curPeripherals, ...patch };
  };

  const recordStep = (opts: {
    phase: 'global' | 'setup' | 'loop';
    loopIteration: number;
    block: ProgramBlock;
    codeSnippet: string;
    commandName: string;
    durationUs: number;
    targetPin: string | null;
    signalRoute: SignalRoute | null;
    narration: string;
    changedVars?: string[];
    activeZone?: ActiveModuleZone;
  }) => {
    if (steps.length >= MAX_STEPS) return;
    const startTimeUs = currentTimeUs;
    const endTimeUs = startTimeUs + opts.durationUs;
    currentTimeUs = endTimeUs;

    if (opts.targetPin) {
      touchedPins.add(opts.targetPin);
      if (pins[opts.targetPin]) {
        pins[opts.targetPin].lastActiveStep = steps.length;
      }
    }

    lastPinsSnap = snapshotPinsCow(lastPinsSnap, pins);
    if (opts.changedVars && opts.changedVars.length > 0) {
      lastVarsSnap = { ...vars };
    }
    if (serialLines.length !== lastSerialSnap.length) {
      lastSerialSnap = serialLines.slice();
    }
    if (motors.M1 !== lastMotorsSnap.M1 || motors.M2 !== lastMotorsSnap.M2) {
      lastMotorsSnap = { M1: motors.M1, M2: motors.M2 };
    }
    if (
      buzzer.active !== lastBuzzerSnap.active ||
      buzzer.pin !== lastBuzzerSnap.pin ||
      buzzer.freqHz !== lastBuzzerSnap.freqHz
    ) {
      lastBuzzerSnap = { active: buzzer.active, pin: buzzer.pin, freqHz: buzzer.freqHz };
    }

    const stepZone = opts.activeZone ?? null;
    if (curPeripherals !== lastPeripheralsSnap || curPeripherals.activeZone !== stepZone) {
      lastPeripheralsSnap =
        curPeripherals.activeZone === stepZone
          ? curPeripherals
          : { ...curPeripherals, activeZone: stepZone };
      curPeripherals = lastPeripheralsSnap;
    }

    steps.push({
      index: steps.length,
      phase: opts.phase,
      loopIteration: opts.loopIteration,
      blockId: opts.block.id,
      line: blockLineMap[opts.block.id] ?? 1,
      codeSnippet: opts.codeSnippet,
      commandName: opts.commandName,
      category: getBlockCategory(opts.block),
      startTimeUs,
      durationUs: opts.durationUs,
      endTimeUs,
      targetPin: opts.targetPin,
      targetComponent: opts.targetPin ? getComponentName(opts.targetPin, board) : null,
      signalRoute: opts.signalRoute,
      narration: opts.narration,
      pins: lastPinsSnap,
      variables: lastVarsSnap,
      changedVars: opts.changedVars ?? EMPTY_CHANGED,
      serialLines: lastSerialSnap,
      sevenSegValue,
      motors: lastMotorsSnap,
      buzzer: lastBuzzerSnap,
      peripherals: lastPeripheralsSnap,
    });
  };

  const execList = (
    list: ProgramBlock[],
    phase: 'global' | 'setup' | 'loop',
    loopIteration: number
  ) => {
    for (const block of list) {
      if (steps.length >= MAX_STEPS) return;

      switch (block.kind) {
        case 'pinMode': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          if (!pins[pinKey]) {
            pins[pinKey] = {
              pin: pinKey,
              mode: block.mode,
              digital: 0,
              pwm: null,
              analogIn: 0,
              freqHz: null,
              servoAngle: null,
              lastActiveStep: steps.length,
            };
          } else {
            pins[pinKey].mode = block.mode;
          }
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `pinMode(${block.pin}, ${block.mode});`,
            commandName: 'pinMode',
            durationUs: 4,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: 'cpu',
              label: `DDR ${block.mode}`,
              color: '#0ea5e9',
            },
            narration: `Configure ${pinKey} (${comp}) direction register as ${block.mode} (~4 µs).`,
          });
          break;
        }

        case 'digitalWrite': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const isHigh = block.value === 'HIGH';
          if (pins[pinKey]) {
            pins[pinKey].digital = isHigh ? 1 : 0;
            pins[pinKey].pwm = null;
          }
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `digitalWrite(${block.pin}, ${block.value});`,
            commandName: 'digitalWrite',
            durationUs: 4,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: isHigh ? 'digital-high' : 'digital-low',
              label: isHigh ? '5.0V HIGH' : '0.0V LOW',
              color: isHigh ? '#10b981' : '#64748b',
            },
            narration: `Drive ${pinKey} → ${comp} to ${block.value} (${isHigh ? '5.0V' : '0.0V'}) in 4 µs.`,
          });
          break;
        }

        case 'analogWrite': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const rawVal = Number(evaluateExpr(block.value, vars, inputs, currentTimeUs, board));
          const duty = Math.max(0, Math.min(255, Math.round(rawVal)));
          const pct = Math.round((duty / 255) * 100);
          if (pins[pinKey]) {
            pins[pinKey].pwm = duty;
            pins[pinKey].digital = duty > 0 ? 1 : 0;
          }
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `analogWrite(${block.pin}, ${duty});`,
            commandName: 'analogWrite',
            durationUs: 12,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: 'pwm',
              label: `PWM ${pct}% (${duty}/255)`,
              color: '#8b5cf6',
            },
            narration: `Set PWM Timer on ${pinKey} → ${comp} to ${duty}/255 (${pct}% duty, ~${((duty / 255) * 5).toFixed(2)}V avg) in 12 µs.`,
          });
          break;
        }

        case 'analogRead': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const reading = inputs.analogs[pinKey] ?? pins[pinKey]?.analogIn ?? 512;
          vars[block.varName] = reading;
          if (pins[pinKey]) {
            pins[pinKey].analogIn = reading;
          }
          const comp = getComponentName(pinKey, board);
          const volts = ((reading / 1023) * 5).toFixed(2);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `int ${block.varName} = analogRead(${block.pin});`,
            commandName: 'analogRead',
            durationUs: 112,
            targetPin: pinKey,
            signalRoute: {
              from: comp,
              to: 'MCU',
              pin: pinKey,
              kind: 'analog-in',
              label: `ADC ${reading} (${volts}V)`,
              color: '#a855f7',
            },
            narration: `Sample 10-bit ADC from ${comp} (${pinKey} → MCU): ${reading}/1023 (${volts}V) stored in ${block.varName} (112 µs conversion).`,
            changedVars: [block.varName],
            activeZone: 'analog',
          });
          break;
        }

        case 'digitalRead': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const pressed = Boolean(inputs.buttons[pinKey]);
          const val = pressed ? 1 : 0;
          vars[block.varName] = val;
          if (pins[pinKey]) {
            pins[pinKey].digital = val;
          }
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `int ${block.varName} = digitalRead(${block.pin});`,
            commandName: 'digitalRead',
            durationUs: 5,
            targetPin: pinKey,
            signalRoute: {
              from: comp,
              to: 'MCU',
              pin: pinKey,
              kind: val ? 'digital-high' : 'digital-low',
              label: val ? 'READ HIGH' : 'READ LOW',
              color: '#0ea5e9',
            },
            narration: `Read logic state from ${comp} (${pinKey} → MCU): ${val ? 'HIGH (1)' : 'LOW (0)'} stored in ${block.varName} (5 µs).`,
            changedVars: [block.varName],
            activeZone: 'digital-io',
          });
          break;
        }

        case 'delay': {
          const ms = Math.max(1, Number(evaluateExpr(block.ms, vars, inputs, currentTimeUs, board)) || 0);
          const us = ms * 1000;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `delay(${ms});`,
            commandName: 'delay',
            durationUs: us,
            targetPin: null,
            signalRoute: {
              from: 'Timer0',
              to: 'MCU',
              pin: 'CLK',
              kind: 'timing',
              label: `WAIT ${formatDurationUs(us)}`,
              color: '#f97316',
            },
            narration: `Hold all active pins steady while Timer0 waits ${formatDurationUs(us)} (${ms} ms).`,
          });
          break;
        }

        case 'delayMicroseconds': {
          const us = Math.max(1, Number(evaluateExpr(block.us, vars, inputs, currentTimeUs, board)) || 1);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `delayMicroseconds(${us});`,
            commandName: 'delayMicroseconds',
            durationUs: us,
            targetPin: null,
            signalRoute: {
              from: 'Clock',
              to: 'MCU',
              pin: 'CLK',
              kind: 'timing',
              label: `WAIT ${us} µs`,
              color: '#f97316',
            },
            narration: `Busy-wait on 16 MHz system clock for ${us} µs while holding pin outputs.`,
          });
          break;
        }

        case 'tone': {
          const pinKey = board === 'electrolab' ? 'BUZZ' : resolvePinKey(block.pin, vars, board);
          const freq = Math.max(31, Math.round(Number(evaluateExpr(block.freq, vars, inputs, currentTimeUs, board)) || 440));
          const durMs = block.duration
            ? Math.max(0, Number(evaluateExpr(block.duration, vars, inputs, currentTimeUs, board)) || 0)
            : 0;
          buzzer = { active: true, pin: pinKey, freqHz: freq };
          if (pins[pinKey]) {
            pins[pinKey].digital = 1;
            pins[pinKey].freqHz = freq;
          }
          const durationUs = durMs > 0 ? durMs * 1000 : 18;
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet:
              durMs > 0
                ? `tone(${block.pin}, ${freq}, ${durMs});`
                : `tone(${block.pin}, ${freq});`,
            commandName: 'tone',
            durationUs,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: 'tone',
              label: `${freq} Hz${durMs > 0 ? ` · ${durMs}ms` : ''}`,
              color: '#f59e0b',
            },
            narration: `Generate ${freq} Hz square wave on ${pinKey} → ${comp}${durMs > 0 ? ` for ${durMs} ms` : ' (continuous until noTone)'}.`,
            activeZone: 'buzzer',
          });
          if (durMs > 0) {
            buzzer = { active: false, pin: null, freqHz: 0 };
            if (pins[pinKey]) {
              pins[pinKey].digital = 0;
              pins[pinKey].freqHz = null;
            }
          }
          break;
        }

        case 'noTone': {
          const pinKey = board === 'electrolab' ? 'BUZZ' : resolvePinKey(block.pin, vars, board);
          buzzer = { active: false, pin: null, freqHz: 0 };
          if (pins[pinKey]) {
            pins[pinKey].digital = 0;
            pins[pinKey].freqHz = null;
          }
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `noTone(${block.pin});`,
            commandName: 'noTone',
            durationUs: 8,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: 'digital-low',
              label: 'MUTE 0 Hz',
              color: '#64748b',
            },
            narration: `Stop square wave timer on ${pinKey} → ${comp} (8 µs).`,
            activeZone: 'buzzer',
          });
          break;
        }

        case 'servoWrite': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const angle = Math.max(
            0,
            Math.min(180, Math.round(Number(evaluateExpr(block.angle, vars, inputs, currentTimeUs, board)) || 0))
          );
          const pulseUs = Math.round(544 + (angle / 180) * (2400 - 544));
          if (pins[pinKey]) {
            pins[pinKey].servoAngle = angle;
            pins[pinKey].pwm = Math.round((angle / 180) * 255);
            pins[pinKey].digital = 1;
          }
          updatePeripherals({ servoAngle: angle });
          const comp = board === 'electrolab' ? 'Servo 9g (0-180°)' : getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `servoWrite(${block.pin}, ${angle});`,
            commandName: 'servoWrite',
            durationUs: 20_000,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: 'pwm',
              label: `${angle}° (${pulseUs}µs)`,
              color: '#8b5cf6',
            },
            narration: `Send 50 Hz servo pulse (${pulseUs} µs high) on ${pinKey} → ${comp} to rotate arm to ${angle}° (20 ms frame).`,
            activeZone: 'servo',
          });
          break;
        }

        case 'serialBegin': {
          serialBaud = Number(evaluateExpr(block.baud, vars, inputs, currentTimeUs, board)) || 9600;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `Serial.begin(${serialBaud});`,
            commandName: 'Serial.begin',
            durationUs: 32,
            targetPin: 'TX',
            signalRoute: {
              from: 'MCU',
              to: getComponentName('TX', board),
              pin: 'TX',
              kind: 'serial',
              label: `UART ${serialBaud} bps`,
              color: '#14b8a6',
            },
            narration: `Initialize UART hardware serial transceiver at ${serialBaud} baud (32 µs).`,
          });
          break;
        }

        case 'serialPrint': {
          const val = evaluateExpr(block.value, vars, inputs, currentTimeUs, board);
          const text = String(val);
          const byteCount = text.length + (block.newline ? 2 : 0);
          const usPerByte = Math.round((10 / Math.max(300, serialBaud)) * 1_000_000);
          const durationUs = Math.max(100, byteCount * usPerByte);
          if (block.newline || serialLines.length === 0) {
            serialLines.push(`[${formatDurationUs(currentTimeUs)}] ${text}`);
          } else {
            serialLines[serialLines.length - 1] += text;
          }
          pins.TX.digital = 1;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `Serial.${block.newline ? 'println' : 'print'}(${block.value});`,
            commandName: block.newline ? 'Serial.println' : 'Serial.print',
            durationUs,
            targetPin: 'TX',
            signalRoute: {
              from: 'MCU',
              to: getComponentName('TX', board),
              pin: 'TX',
              kind: 'serial',
              label: `TX "${text.slice(0, 14)}"`,
              color: '#14b8a6',
            },
            narration: `Transmit "${text}" (${byteCount} bytes @ ${serialBaud} baud) over USB UART TX in ${formatDurationUs(durationUs)}.`,
          });
          pins.TX.digital = 0;
          break;
        }

        case 'varDecl': {
          const val = evaluateExpr(block.expr, vars, inputs, currentTimeUs, board);
          vars[block.name] = val;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `${block.varType} ${block.name} = ${block.expr};`,
            commandName: 'varDecl',
            durationUs: 2,
            targetPin: null,
            signalRoute: {
              from: 'ALU',
              to: 'SRAM',
              pin: 'MEM',
              kind: 'cpu',
              label: `${block.name} = ${val}`,
              color: '#10b981',
            },
            narration: `Allocate ${block.varType} "${block.name}" in SRAM and initialize to ${val} (~2 µs).`,
            changedVars: [block.name],
          });
          break;
        }

        case 'varAssign': {
          const val = evaluateExpr(block.expr, vars, inputs, currentTimeUs, board);
          vars[block.name] = val;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `${block.name} = ${block.expr};`,
            commandName: 'varAssign',
            durationUs: 2,
            targetPin: null,
            signalRoute: {
              from: 'ALU',
              to: 'SRAM',
              pin: 'MEM',
              kind: 'cpu',
              label: `${block.name} ← ${val}`,
              color: '#10b981',
            },
            narration: `Update variable "${block.name}" to ${val} in SRAM (~2 µs).`,
            changedVars: [block.name],
          });
          break;
        }

        case 'elLed': {
          const chVal = Math.max(
            0,
            Math.min(7, Math.round(Number(evaluateExpr(block.channel, vars, inputs, currentTimeUs, board)) || 0))
          );
          const pinKey = `L${chVal}`;
          const isHigh = block.state === 'HIGH';
          if (pins[pinKey]) {
            pins[pinKey].digital = isHigh ? 1 : 0;
            pins[pinKey].mode = 'OUTPUT';
          }
          const comp = getComponentName(pinKey, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `elSetLed(${chVal}, ${block.state});`,
            commandName: 'elSetLed',
            durationUs: 6,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: pinKey,
              kind: isHigh ? 'digital-high' : 'digital-low',
              label: isHigh ? 'LED ON (5V)' : 'LED OFF (0V)',
              color: isHigh ? '#ec4899' : '#64748b',
            },
            narration: `Switch ElectroLab ${comp} ${isHigh ? 'ON (5.0V)' : 'OFF (0.0V)'} in 6 µs.`,
            activeZone: 'digital-io',
          });
          break;
        }

        case 'elMotor': {
          const speed = Math.max(
            0,
            Math.min(255, Math.round(Number(evaluateExpr(block.speed, vars, inputs, currentTimeUs, board)) || 0))
          );
          motors[block.channel] = speed;
          const pct = Math.round((speed / 255) * 100);
          if (pins[block.channel]) {
            pins[block.channel].pwm = speed;
            pins[block.channel].digital = speed > 0 ? 1 : 0;
          }
          if (block.channel === 'M1') {
            updatePeripherals({ stepperAngle: (curPeripherals.stepperAngle + Math.round(speed * 0.45)) % 360 });
          } else {
            updatePeripherals({ servoAngle: Math.round((speed / 255) * 180) });
          }
          const comp = getComponentName(block.channel, board);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `elSetMotor(${block.channel === 'M2' ? 2 : 1}, ${speed});`,
            commandName: 'elSetMotor',
            durationUs: 24,
            targetPin: block.channel,
            signalRoute: {
              from: 'MCU',
              to: comp,
              pin: block.channel,
              kind: 'motor',
              label: `${block.channel} ${pct}% PWM`,
              color: '#ec4899',
            },
            narration: `Drive ElectroLab ${comp} at ${pct}% power (${speed}/255 PWM) in 24 µs.`,
            activeZone: block.channel === 'M2' ? 'servo' : 'stepper',
          });
          break;
        }

        case 'elSevenSeg': {
          const rawVal = evaluateExpr(block.value, vars, inputs, currentTimeUs, board);
          const displayStr = String(Math.round(Number(rawVal))).slice(-2).padStart(2, '0');
          sevenSegValue = Number.isNaN(Number(rawVal)) ? String(rawVal).slice(0, 2) : displayStr;
          if (pins['7SEG']) {
            pins['7SEG'].digital = 1;
          }
          updatePeripherals({
            lcd: [curPeripherals.lcd[0], `Display: ${sevenSegValue}`.padEnd(16, ' ').slice(0, 16)],
          });
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `elSevenSeg(${block.value});`,
            commandName: 'elSevenSeg',
            durationUs: 28,
            targetPin: '7SEG',
            signalRoute: {
              from: 'MCU',
              to: 'LCD 1602 I2C',
              pin: '7SEG',
              kind: 'display',
              label: `DISP [${sevenSegValue}]`,
              color: '#f43f5e',
            },
            narration: `Write value "${sevenSegValue}" to ElectroLab LCD 1602 I2C display (28 µs).`,
            activeZone: 'lcd',
          });
          break;
        }

        case 'repeat': {
          const count = Math.max(
            0,
            Math.min(16, Math.round(Number(evaluateExpr(block.count, vars, inputs, currentTimeUs, board)) || 0))
          );
          const v = block.varName || 'i';
          for (let iter = 0; iter < count; iter++) {
            if (steps.length >= MAX_STEPS) break;
            vars[v] = iter;
            recordStep({
              phase,
              loopIteration,
              block,
              codeSnippet: `for (int ${v} = ${iter}; ${v} < ${count}; ${v}++)`,
              commandName: 'repeat',
              durationUs: 2,
              targetPin: null,
              signalRoute: {
                from: 'CPU',
                to: 'ALU',
                pin: 'LOOP',
                kind: 'cpu',
                label: `${v} = ${iter} / ${count - 1}`,
                color: '#f59e0b',
              },
              narration: `Loop iteration ${iter + 1} of ${count} (${v} = ${iter}) — evaluates loop check in 2 µs.`,
              changedVars: [v],
            });
            execList(block.body, phase, loopIteration);
          }
          break;
        }

        case 'ifElse': {
          const cond = Boolean(evaluateExpr(block.condition, vars, inputs, currentTimeUs, board));
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `if (${block.condition}) // → ${cond ? 'true' : 'false'}`,
            commandName: 'if',
            durationUs: 3,
            targetPin: null,
            signalRoute: {
              from: 'ALU',
              to: 'Branch',
              pin: 'BR',
              kind: 'cpu',
              label: cond ? 'BRANCH TRUE' : 'BRANCH FALSE',
              color: '#f59e0b',
            },
            narration: `Evaluate condition (${block.condition}) → ${cond ? 'TRUE (enter then-branch)' : 'FALSE (enter else-branch)'} in 3 µs.`,
          });
          if (cond) {
            execList(block.thenBody, phase, loopIteration);
          } else if (block.elseBody.length > 0) {
            execList(block.elseBody, phase, loopIteration);
          }
          break;
        }

        case 'pulseInRead': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const a0 = inputs.analogs.A0 ?? 512;
          const usVal = Math.round(120 + (a0 / 1023) * 1800);
          vars[block.varName] = usVal;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `long ${block.varName} = pulseIn(${block.pin}, ${block.state});`,
            commandName: 'pulseIn',
            durationUs: usVal,
            targetPin: pinKey,
            signalRoute: {
              from: getComponentName(pinKey, board),
              to: 'MCU',
              pin: pinKey,
              kind: 'analog-in',
              label: `PULSE ${usVal} µs`,
              color: '#334867',
            },
            narration: `Measure ${block.state} pulse width on ${pinKey}: ${usVal} µs stored in ${block.varName}.`,
            changedVars: [block.varName],
          });
          break;
        }

        case 'waitForever': {
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: 'while (true) { delay(100); }',
            commandName: 'waitForever',
            durationUs: 100_000,
            targetPin: null,
            signalRoute: {
              from: 'CPU',
              to: 'MCU',
              pin: 'HLT',
              kind: 'timing',
              label: 'HALT / END',
              color: '#008cc9',
            },
            narration: 'Halt execution in wait-forever loop (100 ms sample window).',
          });
          return;
        }

        case 'rgbLed': {
          const rPin = resolvePinKey(block.pinR, vars, board);
          const gPin = resolvePinKey(block.pinG, vars, board);
          const bPin = resolvePinKey(block.pinB, vars, board);
          const r = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.r, vars, inputs, currentTimeUs, board)) || 0)));
          const g = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.g, vars, inputs, currentTimeUs, board)) || 0)));
          const b = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.b, vars, inputs, currentTimeUs, board)) || 0)));
          for (const [pk, val] of [[rPin, r], [gPin, g], [bPin, b]] as const) {
            if (pins[pk]) {
              pins[pk].pwm = val;
              pins[pk].digital = val > 0 ? 1 : 0;
              touchedPins.add(pk);
            }
          }
          updatePeripherals({ rgbLed: [r, g, b] });
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `setRgbLed(${block.pinR}, ${block.pinG}, ${block.pinB}, ${r}, ${g}, ${b});`,
            commandName: 'RGB LED',
            durationUs: 36,
            targetPin: rPin,
            signalRoute: {
              from: 'MCU',
              to: `RGB LED (${rPin}/${gPin}/${bPin})`,
              pin: rPin,
              kind: 'pwm',
              label: `RGB(${r},${g},${b})`,
              color: '#f59e0b',
            },
            narration: `Drive RGB LED channels (${rPin}=${r}, ${gPin}=${g}, ${bPin}=${b}) via 3× hardware PWM (36 µs).`,
            activeZone: 'rgb',
          });
          break;
        }

        case 'dcMotor': {
          const spd = block.dir === 'STOP'
            ? 0
            : Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.speed, vars, inputs, currentTimeUs, board)) || 0)));
          const chKey = block.channel.trim() === '2' ? 'M2' : 'M1';
          motors[chKey] = spd;
          const targetPin = board === 'electrolab' ? chKey : chKey === 'M2' ? 'D5' : 'D3';
          if (pins[targetPin]) {
            pins[targetPin].pwm = spd;
            pins[targetPin].digital = spd > 0 ? 1 : 0;
          }
          if (spd > 0) {
            updatePeripherals({ stepperAngle: (curPeripherals.stepperAngle + 45) % 360 });
          }
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `dcMotorRun(${block.channel}, ${block.dir}, ${spd});`,
            commandName: 'DC Motor',
            durationUs: 24,
            targetPin,
            signalRoute: {
              from: 'MCU',
              to: `DC Motor #${block.channel}`,
              pin: targetPin,
              kind: 'motor',
              label: `${block.dir} ${Math.round((spd / 255) * 100)}%`,
              color: '#874d8c',
            },
            narration: `Set DC Motor #${block.channel} direction ${block.dir} at PWM ${spd}/255 (24 µs).`,
            activeZone: 'stepper',
          });
          break;
        }

        case 'stepperMove': {
          const rpm = Math.max(1, Math.round(Number(evaluateExpr(block.rpm, vars, inputs, currentTimeUs, board)) || 10));
          const stepCnt = Math.round(Number(evaluateExpr(block.steps, vars, inputs, currentTimeUs, board)) || 1);
          const durationUs = Math.min(2_000_000, Math.max(500, Math.abs(stepCnt) * Math.round(60_000 / (rpm * 20))));
          const targetPin = board === 'electrolab' ? 'M1' : 'D9';
          if (pins[targetPin]) {
            pins[targetPin].digital = 1;
            pins[targetPin].pwm = 180;
          }
          const deltaDeg = Math.round((stepCnt / 2048) * 360) || (stepCnt >= 0 ? 30 : -30);
          updatePeripherals({
            stepperAngle: (((curPeripherals.stepperAngle + deltaDeg) % 360) + 360) % 360,
          });
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `stepperMove(${block.motor}, ${rpm}, ${stepCnt});`,
            commandName: 'Stepper',
            durationUs,
            targetPin,
            signalRoute: {
              from: 'MCU',
              to: `Stepper 28BYJ-48`,
              pin: targetPin,
              kind: 'motor',
              label: `${stepCnt} steps @ ${rpm} rpm`,
              color: '#874d8c',
            },
            narration: `Step 28BYJ-48 motor #${block.motor} by ${stepCnt} steps at ${rpm} RPM (${formatDurationUs(durationUs)}).`,
            activeZone: 'stepper',
          });
          break;
        }

        case 'serialWrite': {
          const val = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.byteVal, vars, inputs, currentTimeUs, board)) || 0)));
          serialLines.push(`[${formatDurationUs(currentTimeUs)}] 0x${val.toString(16).toUpperCase().padStart(2, '0')} (${val})`);
          pins.TX.digital = 1;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `Serial.write(${val});`,
            commandName: 'Serial.write',
            durationUs: 1040,
            targetPin: 'TX',
            signalRoute: {
              from: 'MCU',
              to: getComponentName('TX', board),
              pin: 'TX',
              kind: 'serial',
              label: `BYTE 0x${val.toString(16).toUpperCase().padStart(2, '0')}`,
              color: '#009b77',
            },
            narration: `Transmit raw byte ${val} (0x${val.toString(16).toUpperCase()}) over UART TX.`,
          });
          pins.TX.digital = 0;
          break;
        }

        case 'varStringDecl': {
          vars[block.name] = block.value;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `String ${block.name} = "${block.value}";`,
            commandName: 'String',
            durationUs: 8,
            targetPin: null,
            signalRoute: {
              from: 'CPU',
              to: 'SRAM',
              pin: 'STR',
              kind: 'cpu',
              label: `${block.name} = "${block.value.slice(0, 10)}"`,
              color: '#e8a848',
            },
            narration: `Store String "${block.name}" = "${block.value}" in SRAM (8 µs).`,
            changedVars: [block.name],
          });
          break;
        }

        case 'changeVar': {
          const curVal = Number(vars[block.name] ?? 0);
          const delta = Number(evaluateExpr(block.delta, vars, inputs, currentTimeUs, board)) || 0;
          const nextVal = curVal + delta;
          vars[block.name] = nextVal;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `${block.name} += ${delta};`,
            commandName: 'changeVar',
            durationUs: 2,
            targetPin: null,
            signalRoute: {
              from: 'ALU',
              to: 'SRAM',
              pin: 'MEM',
              kind: 'cpu',
              label: `${block.name} = ${nextVal}`,
              color: '#f59e0b',
            },
            narration: `Increment "${block.name}" by ${delta} → ${nextVal} (2 µs).`,
            changedVars: [block.name],
          });
          break;
        }

        case 'mathMap': {
          const v = Number(evaluateExpr(block.value, vars, inputs, currentTimeUs, board)) || 0;
          const inMin = Number(evaluateExpr(block.inMin, vars, inputs, currentTimeUs, board)) || 0;
          const inMax = Number(evaluateExpr(block.inMax, vars, inputs, currentTimeUs, board)) || 1023;
          const outMin = Number(evaluateExpr(block.outMin, vars, inputs, currentTimeUs, board)) || 0;
          const outMax = Number(evaluateExpr(block.outMax, vars, inputs, currentTimeUs, board)) || 100;
          const mapped = inMax === inMin ? outMin : Math.round(((v - inMin) * (outMax - outMin)) / (inMax - inMin) + outMin);
          vars[block.varName] = mapped;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `int ${block.varName} = map(${v}, ${inMin}, ${inMax}, ${outMin}, ${outMax});`,
            commandName: 'map',
            durationUs: 14,
            targetPin: null,
            signalRoute: {
              from: 'ALU',
              to: 'SRAM',
              pin: 'MATH',
              kind: 'cpu',
              label: `${block.varName} = ${mapped}`,
              color: '#009b77',
            },
            narration: `Map ${v} from [${inMin}..${inMax}] to [${outMin}..${outMax}] → ${block.varName} = ${mapped} (14 µs).`,
            changedVars: [block.varName],
          });
          break;
        }

        case 'mathRandom': {
          const lo = Math.round(Number(evaluateExpr(block.min, vars, inputs, currentTimeUs, board)) || 0);
          const hi = Math.round(Number(evaluateExpr(block.max, vars, inputs, currentTimeUs, board)) || 100);
          const span = Math.max(1, hi - lo);
          const deterministic = lo + ((steps.length * 37 + loopIteration * 19 + 11) % span);
          vars[block.varName] = deterministic;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `int ${block.varName} = random(${lo}, ${hi});`,
            commandName: 'random',
            durationUs: 18,
            targetPin: null,
            signalRoute: {
              from: 'PRNG',
              to: 'SRAM',
              pin: 'RND',
              kind: 'cpu',
              label: `${block.varName} = ${deterministic}`,
              color: '#009b77',
            },
            narration: `Generate pseudo-random integer in [${lo}, ${hi}) → ${block.varName} = ${deterministic} (18 µs).`,
            changedVars: [block.varName],
          });
          break;
        }

        case 'sensorRead': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const a0 = inputs.analogs.A0 ?? 640;
          const a1 = inputs.analogs.A1 ?? 512;
          let reading = a0;
          let unit = '';
          let dur = 112;
          let zone: ActiveModuleZone = 'analog';
          switch (block.sensor) {
            case 'ultrasonic':
              reading = Math.round(5 + (a0 / 1023) * 180);
              unit = ' cm';
              dur = 1800;
              zone = 'ultrasonic';
              updatePeripherals({ ultrasonicCm: reading });
              break;
            case 'dhtTemp':
              reading = Math.round(15 + (a1 / 1023) * 35);
              unit = ' °C';
              dur = 240;
              zone = 'dht';
              updatePeripherals({ dhtTempC: reading });
              break;
            case 'temp':
              reading = Math.round(15 + (a1 / 1023) * 35);
              unit = ' °C';
              dur = 240;
              zone = 'analog';
              break;
            case 'dhtHum':
              reading = Math.round(25 + (a1 / 1023) * 65);
              unit = ' %';
              dur = 240;
              zone = 'dht';
              updatePeripherals({ dhtHumPct: reading });
              break;
            case 'light':
              reading = Math.round((a1 / 1023) * 100);
              unit = ' %';
              zone = 'analog';
              break;
            case 'sound':
              reading = Math.round(30 + (a0 / 1023) * 65);
              unit = ' dB';
              zone = 'analog';
              break;
            case 'button':
            case 'tilt':
              reading = inputs.buttons[pinKey] ? 1 : 0;
              dur = 5;
              zone = 'digital-io';
              break;
            case 'pot':
            default:
              reading = inputs.analogs[pinKey] ?? a0;
              zone = 'analog';
              break;
          }
          vars[block.varName] = reading;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `int ${block.varName} = readSensor("${block.sensor}", ${block.pin}${block.pin2 ? `, ${block.pin2}` : ''});`,
            commandName: block.sensor,
            durationUs: dur,
            targetPin: pinKey,
            signalRoute: {
              from: `Sensor (${block.sensor})`,
              to: 'MCU',
              pin: pinKey,
              kind: 'analog-in',
              label: `${reading}${unit}`,
              color: '#e8a848',
            },
            narration: `Read ${block.sensor} sensor on ${pinKey} → ${block.varName} = ${reading}${unit} (${formatDurationUs(dur)}).`,
            changedVars: [block.varName],
            activeZone: zone,
          });
          break;
        }

        case 'lcdInit':
        case 'lcdPrint':
        case 'lcdClear': {
          const msg =
            block.kind === 'lcdPrint'
              ? String(evaluateExpr(block.text, vars, inputs, currentTimeUs, board))
              : block.kind === 'lcdInit'
                ? `Init ${block.cols}x${block.rows} @ ${block.addr}`
                : 'Clear display';
          if (block.kind === 'lcdClear') {
            updatePeripherals({ lcd: ['', ''] });
          } else if (block.kind === 'lcdInit') {
            updatePeripherals({ lcd: ['LCD 1602 Ready', `I2C ${block.addr}`] });
          } else {
            const rowIdx = Number(evaluateExpr(block.row, vars, inputs, currentTimeUs, board)) >= 1 ? 1 : 0;
            const colIdx = Math.max(0, Math.min(15, Math.round(Number(evaluateExpr(block.col, vars, inputs, currentTimeUs, board)) || 0)));
            const base = (curPeripherals.lcd[rowIdx] || '').padEnd(16, ' ');
            const written = (base.slice(0, colIdx) + msg + base.slice(colIdx + msg.length)).slice(0, 16).trimEnd();
            const nextLcd: [string, string] =
              rowIdx === 0 ? [written, curPeripherals.lcd[1]] : [curPeripherals.lcd[0], written];
            updatePeripherals({ lcd: nextLcd });
          }
          serialLines.push(`[LCD] ${msg}`);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet:
              block.kind === 'lcdPrint'
                ? `lcdPrint(${block.col}, ${block.row}, ${block.text});`
                : block.kind === 'lcdInit'
                  ? `lcdInit(${block.cols}, ${block.rows}, ${block.addr});`
                  : 'lcdClear();',
            commandName: 'LCD I2C',
            durationUs: block.kind === 'lcdClear' ? 1600 : 420,
            targetPin: board === 'arduino-uno' ? 'A4' : '7SEG',
            signalRoute: {
              from: 'MCU',
              to: 'LCD 1602 I2C',
              pin: board === 'arduino-uno' ? 'A4' : '7SEG',
              kind: 'display',
              label: `LCD "${msg.slice(0, 14)}"`,
              color: '#2563eb',
            },
            narration: `Send I2C LCD command: ${msg}.`,
            activeZone: 'lcd',
          });
          break;
        }

        case 'matrixInit':
        case 'matrixPixel':
        case 'matrixIcon': {
          const desc =
            block.kind === 'matrixPixel'
              ? `Pixel (${block.x},${block.y}) ${block.state}`
              : block.kind === 'matrixIcon'
                ? `Icon "${block.icon}"`
                : `Init 8×8 @ ${block.addr}`;
          if (block.kind === 'matrixInit') {
            updatePeripherals({ matrixIcon: 'clear', matrixRows: MATRIX_PRESET_ROWS.clear });
          } else if (block.kind === 'matrixIcon') {
            updatePeripherals({
              matrixIcon: block.icon,
              matrixRows: MATRIX_PRESET_ROWS[block.icon] ?? MATRIX_PRESET_ROWS.clear,
            });
          } else {
            const mx = Math.max(0, Math.min(7, Math.round(Number(evaluateExpr(block.x, vars, inputs, currentTimeUs, board)) || 0)));
            const my = Math.max(0, Math.min(7, Math.round(Number(evaluateExpr(block.y, vars, inputs, currentTimeUs, board)) || 0)));
            const nextRows = curPeripherals.matrixRows.slice();
            if (block.state === 'HIGH') {
              nextRows[my] = (nextRows[my] ?? 0) | (1 << (7 - mx));
            } else {
              nextRows[my] = (nextRows[my] ?? 0) & ~(1 << (7 - mx));
            }
            updatePeripherals({ matrixIcon: 'custom', matrixRows: nextRows });
          }
          serialLines.push(`[Matrix 8x8] ${desc}`);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet:
              block.kind === 'matrixPixel'
                ? `matrixPixel(${block.x}, ${block.y}, ${block.state});`
                : block.kind === 'matrixIcon'
                  ? `matrixIcon("${block.icon}");`
                  : `matrixInit(${block.addr});`,
            commandName: 'Matrix 8×8',
            durationUs: 320,
            targetPin: board === 'arduino-uno' ? 'A5' : '7SEG',
            signalRoute: {
              from: 'MCU',
              to: 'LED Matrix 8×8 I2C',
              pin: board === 'arduino-uno' ? 'A5' : '7SEG',
              kind: 'display',
              label: desc,
              color: '#ef4444',
            },
            narration: `Update 8×8 LED Matrix over I2C: ${desc} (320 µs).`,
            activeZone: 'matrix',
          });
          break;
        }

        case 'neoInit':
        case 'neoSet':
        case 'neoShow': {
          const pinKey = block.kind === 'neoInit' ? resolvePinKey(block.pin, vars, board) : (board === 'arduino-uno' ? 'D6' : 'L0');
          if (pins[pinKey]) {
            pins[pinKey].digital = block.kind === 'neoShow' && block.action === 'clear' ? 0 : 1;
          }
          if (block.kind === 'neoSet') {
            const nr = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.r, vars, inputs, currentTimeUs, board)) || 0)));
            const ng = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.g, vars, inputs, currentTimeUs, board)) || 0)));
            const nb = Math.max(0, Math.min(255, Math.round(Number(evaluateExpr(block.b, vars, inputs, currentTimeUs, board)) || 0)));
            updatePeripherals({ neoPixel: [nr, ng, nb], neoRainbow: false });
          } else if (block.kind === 'neoShow') {
            if (block.action === 'clear') {
              updatePeripherals({ neoPixel: [0, 0, 0], neoRainbow: false });
            } else if (block.action === 'rainbow') {
              updatePeripherals({ neoPixel: [236, 72, 153], neoRainbow: true });
            }
          }
          const desc =
            block.kind === 'neoSet'
              ? `LED[${block.index}]=(${block.r},${block.g},${block.b})`
              : block.kind === 'neoInit'
                ? `Init ${block.count} LEDs on ${pinKey}`
                : `NeoPixel ${block.action}`;
          serialLines.push(`[NeoPixel] ${desc}`);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet:
              block.kind === 'neoSet'
                ? `neoSetPixel(${block.index}, ${block.r}, ${block.g}, ${block.b});`
                : block.kind === 'neoInit'
                  ? `neoInit(${block.pin}, ${block.count});`
                  : `neoAction("${block.action}");`,
            commandName: 'NeoPixel',
            durationUs: 240,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: 'NeoPixel WS2812',
              pin: pinKey,
              kind: 'display',
              label: desc.slice(0, 18),
              color: '#06b6d4',
            },
            narration: `Shift 800 kHz WS2812 data frame: ${desc} (240 µs).`,
            activeZone: 'neopixel',
          });
          break;
        }

        case 'rtcSet': {
          const ts = `${block.hour.padStart(2, '0')}:${block.minute.padStart(2, '0')}:${block.second.padStart(2, '0')}`;
          updatePeripherals({ rtcTime: ts });
          serialLines.push(`[RTC] Time set → ${ts}`);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `rtcSetTime(${block.hour}, ${block.minute}, ${block.second});`,
            commandName: 'RTC Clock',
            durationUs: 480,
            targetPin: board === 'arduino-uno' ? 'A4' : 'TX',
            signalRoute: {
              from: 'MCU',
              to: 'RTC I2C',
              pin: board === 'arduino-uno' ? 'A4' : 'TX',
              kind: 'serial',
              label: `RTC ${ts}`,
              color: '#334867',
            },
            narration: `Write clock registers on I2C RTC → ${ts} (480 µs).`,
            activeZone: 'rtc',
          });
          break;
        }

        case 'sdWrite': {
          const payload = String(evaluateExpr(block.text, vars, inputs, currentTimeUs, board));
          updatePeripherals({ sdLastFile: block.file });
          serialLines.push(`[SD:${block.file}] ${payload}`);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `sdWrite("${block.file}", ${block.text});`,
            commandName: 'SD Card',
            durationUs: 3200,
            targetPin: board === 'arduino-uno' ? 'D4' : 'TX',
            signalRoute: {
              from: 'MCU',
              to: `microSD (${block.file})`,
              pin: board === 'arduino-uno' ? 'D4' : 'TX',
              kind: 'serial',
              label: `WRITE ${block.file}`,
              color: '#334867',
            },
            narration: `Write "${payload}" to microSD file "${block.file}" (3.2 ms).`,
            activeZone: 'sd',
          });
          break;
        }

        case 'btInit':
        case 'btSend': {
          const text =
            block.kind === 'btSend'
              ? String(evaluateExpr(block.text, vars, inputs, currentTimeUs, board))
              : `Init RX=${block.rx} TX=${block.tx} @ ${block.baud}`;
          serialLines.push(`[Bluetooth] ${text}`);
          pins.TX.digital = 1;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet:
              block.kind === 'btSend'
                ? `btSend(${block.text});`
                : `btBegin(${block.rx}, ${block.tx}, ${block.baud});`,
            commandName: 'Bluetooth',
            durationUs: 1200,
            targetPin: 'TX',
            signalRoute: {
              from: 'MCU',
              to: 'Bluetooth HC-05',
              pin: 'TX',
              kind: 'serial',
              label: `BT "${text.slice(0, 14)}"`,
              color: '#008cc9',
            },
            narration: `Bluetooth HC-05 UART packet: ${text} (1.2 ms).`,
            activeZone: 'bluetooth',
          });
          pins.TX.digital = 0;
          break;
        }

        case 'wifiConnect':
        case 'iotSend': {
          const summary =
            block.kind === 'wifiConnect'
              ? `Connect SSID="${block.ssid}"`
              : `${block.service} ${block.field}=${evaluateExpr(block.value, vars, inputs, currentTimeUs, board)}`;
          serialLines.push(`[WiFi IoT] ${summary}`);
          pins.TX.digital = 1;
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet:
              block.kind === 'wifiConnect'
                ? `wifiConnect("${block.ssid}", "***");`
                : `iotSend("${block.service}", "${block.field}", ${block.value});`,
            commandName: 'WiFi IoT',
            durationUs: 4500,
            targetPin: 'TX',
            signalRoute: {
              from: 'MCU',
              to: 'WiFi ESP8266-01',
              pin: 'TX',
              kind: 'serial',
              label: summary.slice(0, 18),
              color: '#009b77',
            },
            narration: `ESP8266-01 WiFi AT command: ${summary} (4.5 ms).`,
            activeZone: 'wifi',
          });
          pins.TX.digital = 0;
          break;
        }

        case 'irSend': {
          const pinKey = resolvePinKey(block.pin, vars, board);
          const codeVal = evaluateExpr(block.code, vars, inputs, currentTimeUs, board);
          if (pins[pinKey]) {
            pins[pinKey].digital = 1;
            pins[pinKey].freqHz = 38000;
          }
          serialLines.push(`[IR ${block.protocol}] pin ${pinKey} → ${codeVal}`);
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `irSend(${block.pin}, "${block.protocol}", ${codeVal});`,
            commandName: 'IR Send',
            durationUs: 67_500,
            targetPin: pinKey,
            signalRoute: {
              from: 'MCU',
              to: `IR Emitter (${pinKey})`,
              pin: pinKey,
              kind: 'tone',
              label: `${block.protocol} 38kHz`,
              color: '#e8a848',
            },
            narration: `Modulate 38 kHz infrared ${block.protocol} frame (${codeVal}) on ${pinKey} (67.5 ms).`,
            activeZone: 'ir',
          });
          if (pins[pinKey]) {
            pins[pinKey].digital = 0;
            pins[pinKey].freqHz = null;
          }
          break;
        }

        case 'funcCall': {
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: `${block.name}(${block.args});`,
            commandName: block.name,
            durationUs: 6,
            targetPin: null,
            signalRoute: {
              from: 'CPU',
              to: 'STACK',
              pin: 'CALL',
              kind: 'cpu',
              label: `${block.name}()`,
              color: '#874d8c',
            },
            narration: `Call subroutine ${block.name}(${block.args}) (6 µs overhead).`,
          });
          break;
        }

        case 'countLoop': {
          const v = block.varName || 'i';
          const from = Math.round(Number(evaluateExpr(block.from, vars, inputs, currentTimeUs, board)) || 0);
          const to = Math.round(Number(evaluateExpr(block.to, vars, inputs, currentTimeUs, board)) || 0);
          const stepVal = Math.max(1, Math.abs(Math.round(Number(evaluateExpr(block.step, vars, inputs, currentTimeUs, board)) || 1)));
          let guard = 0;
          for (let cur = from; cur <= to && guard < 16; cur += stepVal, guard++) {
            if (steps.length >= MAX_STEPS) break;
            vars[v] = cur;
            recordStep({
              phase,
              loopIteration,
              block,
              codeSnippet: `for (int ${v} = ${cur}; ${v} <= ${to}; ${v} += ${stepVal})`,
              commandName: 'count',
              durationUs: 2,
              targetPin: null,
              signalRoute: {
                from: 'CPU',
                to: 'ALU',
                pin: 'LOOP',
                kind: 'cpu',
                label: `${v} = ${cur}..${to}`,
                color: '#008cc9',
              },
              narration: `Count loop ${v} = ${cur} (range ${from}..${to}, step +${stepVal}).`,
              changedVars: [v],
            });
            execList(block.body, phase, loopIteration);
          }
          break;
        }

        case 'whileLoop': {
          let guard = 0;
          while (guard < 8 && steps.length < MAX_STEPS) {
            const cond = Boolean(evaluateExpr(block.condition, vars, inputs, currentTimeUs, board));
            recordStep({
              phase,
              loopIteration,
              block,
              codeSnippet: `while (${block.condition}) // → ${cond ? 'true' : 'false'}`,
              commandName: 'while',
              durationUs: 3,
              targetPin: null,
              signalRoute: {
                from: 'ALU',
                to: 'Branch',
                pin: 'WHILE',
                kind: 'cpu',
                label: cond ? 'LOOP TRUE' : 'EXIT LOOP',
                color: '#008cc9',
              },
              narration: `Evaluate while (${block.condition}) → ${cond ? 'TRUE (run body)' : 'FALSE (exit loop)'}.`,
            });
            if (!cond) break;
            execList(block.body, phase, loopIteration);
            guard++;
          }
          break;
        }

        case 'rawCode': {
          recordStep({
            phase,
            loopIteration,
            block,
            codeSnippet: block.code,
            commandName: 'statement',
            durationUs: 4,
            targetPin: null,
            signalRoute: {
              from: 'CPU',
              to: 'MCU',
              pin: 'CPU',
              kind: 'cpu',
              label: 'CUSTOM OP',
              color: '#94a3b8',
            },
            narration: `Execute custom statement "${block.code}" (~4 µs).`,
          });
          break;
        }
      }
    }
  };

  execList(program.globals, 'global', 0);
  execList(program.setup, 'setup', 0);
  const clampedCycles = Math.max(1, Math.min(4, loopCycles));
  for (let c = 1; c <= clampedCycles; c++) {
    execList(program.loop, 'loop', c);
  }

  // Build per-pin waveforms across all steps
  const activePins = Array.from(touchedPins);
  const waveforms: Record<string, PinWaveformSample[]> = {};
  for (const pinKey of activePins) {
    waveforms[pinKey] = steps.map((step) => {
      const p = step.pins[pinKey];
      if (!p) {
        return {
          stepIndex: step.index,
          startTimeUs: step.startTimeUs,
          endTimeUs: step.endTimeUs,
          level: 0,
          kind: 'low',
          label: '0',
        };
      }
      if (pinKey === 'TX') {
        const isTx = step.targetPin === 'TX';
        return {
          stepIndex: step.index,
          startTimeUs: step.startTimeUs,
          endTimeUs: step.endTimeUs,
          level: isTx ? 1 : 0,
          kind: isTx ? 'serial' : 'low',
          label: isTx ? 'TX' : 'IDLE',
        };
      }
      if (p.freqHz && p.freqHz > 0) {
        return {
          stepIndex: step.index,
          startTimeUs: step.startTimeUs,
          endTimeUs: step.endTimeUs,
          level: 0.75,
          kind: 'tone',
          label: `${p.freqHz}Hz`,
        };
      }
      if (p.pwm !== null && p.pwm > 0) {
        return {
          stepIndex: step.index,
          startTimeUs: step.startTimeUs,
          endTimeUs: step.endTimeUs,
          level: p.pwm / 255,
          kind: 'pwm',
          label: `${Math.round((p.pwm / 255) * 100)}%`,
        };
      }
      if (p.mode === 'ANALOG') {
        return {
          stepIndex: step.index,
          startTimeUs: step.startTimeUs,
          endTimeUs: step.endTimeUs,
          level: p.analogIn / 1023,
          kind: 'analog',
          label: `${p.analogIn}`,
        };
      }
      return {
        stepIndex: step.index,
        startTimeUs: step.startTimeUs,
        endTimeUs: step.endTimeUs,
        level: p.digital,
        kind: p.digital ? 'high' : 'low',
        label: p.digital ? 'HIGH' : 'LOW',
      };
    });
  }

  return {
    board,
    steps,
    totalDurationUs: currentTimeUs,
    activePins,
    waveforms,
    errors: [],
    blockLineMap,
    lineBlockMap,
  };
}

export function traceCode(
  code: string,
  board: BoardType,
  inputs: BoardInputs = DEFAULT_BOARD_INPUTS,
  loopCycles = 2
): TraceResult {
  const parsed = codeToBlocks(code);
  const sim = simulateProgram(parsed.program, board, inputs, loopCycles, {
    blockLineMap: parsed.blockLineMap,
    lineBlockMap: parsed.lineBlockMap,
  });
  return {
    ...sim,
    errors: parsed.errors,
  };
}

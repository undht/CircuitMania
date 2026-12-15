export type BoardType = 'arduino-uno' | 'electrolab';

export type EditorViewMode = 'blocks' | 'split' | 'code';

export type BlockCategory =
  | 'logic'
  | 'control'
  | 'math'
  | 'text'
  | 'variables'
  | 'functions'
  | 'digital'
  | 'analog'
  | 'timing'
  | 'serial'
  | 'sensors'
  | 'actuators'
  | 'displays'
  | 'motors'
  | 'comms'
  | 'storage'
  | 'electrolab';

export type PinModeValue = 'OUTPUT' | 'INPUT' | 'INPUT_PULLUP';
export type DigitalLevel = 'HIGH' | 'LOW';
export type VarType = 'int' | 'float' | 'bool';
export type MotorChannel = 'M1' | 'M2';
export type SensorKind =
  | 'ultrasonic'
  | 'dhtTemp'
  | 'dhtHum'
  | 'light'
  | 'temp'
  | 'sound'
  | 'pot'
  | 'button'
  | 'tilt';
export type MatrixIconKind = 'heart' | 'smile' | 'arrow' | 'clear';
export type NeoActionKind = 'show' | 'clear' | 'rainbow';
export type DcMotorDir = 'FWD' | 'REV' | 'STOP';
export type IotServiceKind = 'IFTTT' | 'ThingSpeak' | 'Thinger';
export type IrProtocolKind = 'NEC' | 'RC5' | 'SONY';

export type ProgramBlock =
  | { id: string; kind: 'pinMode'; pin: string; mode: PinModeValue }
  | { id: string; kind: 'digitalWrite'; pin: string; value: DigitalLevel }
  | { id: string; kind: 'analogWrite'; pin: string; value: string }
  | { id: string; kind: 'analogRead'; varName: string; pin: string }
  | { id: string; kind: 'digitalRead'; varName: string; pin: string }
  | { id: string; kind: 'pulseInRead'; varName: string; pin: string; state: DigitalLevel }
  | { id: string; kind: 'delay'; ms: string }
  | { id: string; kind: 'delayMicroseconds'; us: string }
  | { id: string; kind: 'waitForever' }
  | { id: string; kind: 'tone'; pin: string; freq: string; duration: string }
  | { id: string; kind: 'noTone'; pin: string }
  | { id: string; kind: 'rgbLed'; pinR: string; pinG: string; pinB: string; r: string; g: string; b: string }
  | { id: string; kind: 'servoWrite'; pin: string; angle: string }
  | { id: string; kind: 'dcMotor'; channel: string; dir: DcMotorDir; speed: string }
  | { id: string; kind: 'stepperMove'; motor: string; rpm: string; steps: string }
  | { id: string; kind: 'serialBegin'; baud: string }
  | { id: string; kind: 'serialPrint'; value: string; newline: boolean }
  | { id: string; kind: 'serialWrite'; byteVal: string }
  | { id: string; kind: 'varDecl'; varType: VarType; name: string; expr: string }
  | { id: string; kind: 'varStringDecl'; name: string; value: string }
  | { id: string; kind: 'varAssign'; name: string; expr: string }
  | { id: string; kind: 'changeVar'; name: string; delta: string }
  | { id: string; kind: 'mathMap'; varName: string; value: string; inMin: string; inMax: string; outMin: string; outMax: string }
  | { id: string; kind: 'mathRandom'; varName: string; min: string; max: string }
  | { id: string; kind: 'repeat'; count: string; varName: string; body: ProgramBlock[] }
  | { id: string; kind: 'countLoop'; varName: string; from: string; to: string; step: string; body: ProgramBlock[] }
  | { id: string; kind: 'whileLoop'; condition: string; body: ProgramBlock[] }
  | {
      id: string;
      kind: 'ifElse';
      condition: string;
      thenBody: ProgramBlock[];
      elseBody: ProgramBlock[];
    }
  | { id: string; kind: 'sensorRead'; sensor: SensorKind; varName: string; pin: string; pin2?: string }
  | { id: string; kind: 'lcdInit'; cols: string; rows: string; addr: string }
  | { id: string; kind: 'lcdPrint'; col: string; row: string; text: string }
  | { id: string; kind: 'lcdClear' }
  | { id: string; kind: 'matrixInit'; addr: string }
  | { id: string; kind: 'matrixPixel'; x: string; y: string; state: DigitalLevel }
  | { id: string; kind: 'matrixIcon'; icon: MatrixIconKind }
  | { id: string; kind: 'neoInit'; pin: string; count: string }
  | { id: string; kind: 'neoSet'; index: string; r: string; g: string; b: string }
  | { id: string; kind: 'neoShow'; action: NeoActionKind }
  | { id: string; kind: 'rtcSet'; hour: string; minute: string; second: string }
  | { id: string; kind: 'sdWrite'; file: string; text: string }
  | { id: string; kind: 'btInit'; rx: string; tx: string; baud: string }
  | { id: string; kind: 'btSend'; text: string }
  | { id: string; kind: 'wifiConnect'; ssid: string; pass: string }
  | { id: string; kind: 'iotSend'; service: IotServiceKind; field: string; value: string }
  | { id: string; kind: 'irSend'; pin: string; protocol: IrProtocolKind; code: string }
  | { id: string; kind: 'funcCall'; name: string; args: string }
  | { id: string; kind: 'elLed'; channel: string; state: DigitalLevel }
  | { id: string; kind: 'elMotor'; channel: MotorChannel; speed: string }
  | { id: string; kind: 'elSevenSeg'; value: string }
  | { id: string; kind: 'rawCode'; code: string };

export interface FloatingBlockStack {
  id: string;
  x: number;
  y: number;
  blocks: ProgramBlock[];
}

export interface BlockProgram {
  globals: ProgramBlock[];
  setup: ProgramBlock[];
  loop: ProgramBlock[];
}

export interface PinState {
  pin: string;
  mode: 'INPUT' | 'OUTPUT' | 'INPUT_PULLUP' | 'ANALOG';
  digital: 0 | 1;
  pwm: number | null;
  analogIn: number;
  freqHz: number | null;
  servoAngle: number | null;
  lastActiveStep: number;
}

export type SignalKind =
  | 'digital-high'
  | 'digital-low'
  | 'pwm'
  | 'analog-in'
  | 'tone'
  | 'serial'
  | 'motor'
  | 'display'
  | 'timing'
  | 'cpu';

export interface SignalRoute {
  from: string;
  to: string;
  pin: string;
  kind: SignalKind;
  label: string;
  color: string;
}

export type ActiveModuleZone =
  | 'mcu'
  | 'analog'
  | 'digital-io'
  | 'matrix'
  | 'rgb'
  | 'buzzer'
  | 'lcd'
  | 'ultrasonic'
  | 'neopixel'
  | 'ir'
  | 'wifi'
  | 'bluetooth'
  | 'stepper'
  | 'servo'
  | 'sd'
  | 'rtc'
  | 'dht'
  | null;

export interface BoardPeripherals {
  lcd: [string, string];
  matrixIcon: MatrixIconKind | 'custom';
  matrixRows: readonly number[]; // 8 bytes, each bit 0..7 represents column 0..7
  rgbLed: readonly [number, number, number];
  neoPixel: readonly [number, number, number];
  neoRainbow: boolean;
  stepperAngle: number; // 0..359 deg
  servoAngle: number; // 0..180 deg
  rtcTime: string;
  sdLastFile: string | null;
  ultrasonicCm: number | null;
  dhtTempC: number | null;
  dhtHumPct: number | null;
  activeZone: ActiveModuleZone;
}

export interface TraceStep {
  index: number;
  phase: 'global' | 'setup' | 'loop';
  loopIteration: number;
  blockId: string | null;
  line: number;
  codeSnippet: string;
  commandName: string;
  category: BlockCategory;
  startTimeUs: number;
  durationUs: number;
  endTimeUs: number;
  targetPin: string | null;
  targetComponent: string | null;
  signalRoute: SignalRoute | null;
  narration: string;
  pins: Record<string, PinState>;
  variables: Record<string, number | string | boolean>;
  changedVars: string[];
  serialLines: string[];
  sevenSegValue: string;
  motors: { M1: number; M2: number };
  buzzer: { active: boolean; pin: string | null; freqHz: number };
  peripherals: BoardPeripherals;
}

export interface PinWaveformSample {
  stepIndex: number;
  startTimeUs: number;
  endTimeUs: number;
  level: number; // 0..1 normalized
  kind: 'low' | 'high' | 'pwm' | 'tone' | 'analog' | 'serial';
  label: string;
}

export interface TraceResult {
  board: BoardType;
  steps: TraceStep[];
  totalDurationUs: number;
  activePins: string[];
  waveforms: Record<string, PinWaveformSample[]>;
  errors: ParseError[];
  blockLineMap: Record<string, number>;
  lineBlockMap: Record<number, string>;
}

export interface ParseError {
  line: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface BoardInputs {
  buttons: Record<string, boolean>;
  analogs: Record<string, number>;
}

export interface CompileDiagnostic {
  line: number;
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

export interface CompileResult {
  ok: boolean;
  target: BoardType;
  boardLabel: string;
  mcu: string;
  clockMHz: number;
  flashBytes: number;
  flashMaxBytes: number;
  sramBytes: number;
  sramMaxBytes: number;
  diagnostics: CompileDiagnostic[];
  hexLines: string[];
  assemblyPreview: string[];
  binarySize: number;
  compiledAt: string;
}

export interface SketchPreset {
  id: string;
  board: BoardType;
  title: string;
  summary: string;
  code: string;
  defaultInputs?: Partial<BoardInputs>;
}

export const ARDUINO_PWM_PINS = new Set(['3', '5', '6', '9', '10', '11', 'D3', 'D5', 'D6', 'D9', 'D10', 'D11']);

export const ARDUINO_DIGITAL_PINS = [
  '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13',
];

export const ARDUINO_ANALOG_PINS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];

export const ELECTROLAB_LED_CHANNELS = ['0', '1', '2', '3', '4', '5', '6', '7'];

export const BLOCK_CATEGORY_META: Record<
  BlockCategory,
  { label: string; color: string; bg: string; border: string }
> = {
  logic: { label: 'Logic', color: '#334867', bg: 'rgba(51, 72, 103, 0.14)', border: 'rgba(51, 72, 103, 0.45)' },
  control: { label: 'Control', color: '#008cc9', bg: 'rgba(0, 140, 201, 0.14)', border: 'rgba(0, 140, 201, 0.45)' },
  math: { label: 'Math', color: '#009b77', bg: 'rgba(0, 155, 119, 0.14)', border: 'rgba(0, 155, 119, 0.45)' },
  text: { label: 'Text', color: '#e8a848', bg: 'rgba(232, 168, 72, 0.14)', border: 'rgba(232, 168, 72, 0.45)' },
  variables: { label: 'Variables', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.45)' },
  functions: { label: 'Functions', color: '#874d8c', bg: 'rgba(135, 77, 140, 0.14)', border: 'rgba(135, 77, 140, 0.45)' },
  digital: { label: 'Pins I/O', color: '#334867', bg: 'rgba(51, 72, 103, 0.14)', border: 'rgba(51, 72, 103, 0.45)' },
  analog: { label: 'Analog & PWM', color: '#008cc9', bg: 'rgba(0, 140, 201, 0.14)', border: 'rgba(0, 140, 201, 0.45)' },
  timing: { label: 'Time', color: '#008cc9', bg: 'rgba(0, 140, 201, 0.14)', border: 'rgba(0, 140, 201, 0.45)' },
  serial: { label: 'Serial', color: '#009b77', bg: 'rgba(0, 155, 119, 0.14)', border: 'rgba(0, 155, 119, 0.45)' },
  sensors: { label: 'Sensors', color: '#e8a848', bg: 'rgba(232, 168, 72, 0.14)', border: 'rgba(232, 168, 72, 0.45)' },
  actuators: { label: 'Actuators', color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.45)' },
  displays: { label: 'Displays', color: '#e07a68', bg: 'rgba(224, 122, 104, 0.14)', border: 'rgba(224, 122, 104, 0.45)' },
  motors: { label: 'Motors', color: '#874d8c', bg: 'rgba(135, 77, 140, 0.14)', border: 'rgba(135, 77, 140, 0.45)' },
  comms: { label: 'Comms & IoT', color: '#009b77', bg: 'rgba(0, 155, 119, 0.14)', border: 'rgba(0, 155, 119, 0.45)' },
  storage: { label: 'Clock & SD', color: '#334867', bg: 'rgba(51, 72, 103, 0.14)', border: 'rgba(51, 72, 103, 0.45)' },
  electrolab: { label: 'ElectroLab', color: '#e63973', bg: 'rgba(230, 57, 115, 0.14)', border: 'rgba(230, 57, 115, 0.45)' },
};

export function getBlockCategory(block: ProgramBlock): BlockCategory {
  switch (block.kind) {
    case 'ifElse':
      return 'logic';
    case 'repeat':
    case 'countLoop':
    case 'whileLoop':
      return 'control';
    case 'mathMap':
    case 'mathRandom':
      return 'math';
    case 'varStringDecl':
      return 'text';
    case 'varDecl':
    case 'varAssign':
    case 'changeVar':
      return 'variables';
    case 'funcCall':
      return 'functions';
    case 'pinMode':
    case 'digitalWrite':
    case 'digitalRead':
    case 'pulseInRead':
      return 'digital';
    case 'analogWrite':
    case 'analogRead':
      return 'analog';
    case 'delay':
    case 'delayMicroseconds':
    case 'waitForever':
      return 'timing';
    case 'serialBegin':
    case 'serialPrint':
    case 'serialWrite':
      return 'serial';
    case 'sensorRead':
      return 'sensors';
    case 'tone':
    case 'noTone':
    case 'rgbLed':
      return 'actuators';
    case 'lcdInit':
    case 'lcdPrint':
    case 'lcdClear':
    case 'matrixInit':
    case 'matrixPixel':
    case 'matrixIcon':
    case 'neoInit':
    case 'neoSet':
    case 'neoShow':
      return 'displays';
    case 'servoWrite':
    case 'dcMotor':
    case 'stepperMove':
      return 'motors';
    case 'btInit':
    case 'btSend':
    case 'wifiConnect':
    case 'iotSend':
    case 'irSend':
      return 'comms';
    case 'rtcSet':
    case 'sdWrite':
      return 'storage';
    case 'elLed':
    case 'elMotor':
    case 'elSevenSeg':
      return 'electrolab';
    case 'rawCode':
      return 'control';
  }
}

export function formatDurationUs(us: number): string {
  if (us < 1000) return `${Math.round(us)} µs`;
  if (us < 1_000_000) {
    const ms = us / 1000;
    return ms >= 10 || Number.isInteger(ms) ? `${ms.toFixed(ms % 1 === 0 ? 0 : 1)} ms` : `${ms.toFixed(2)} ms`;
  }
  return `${(us / 1_000_000).toFixed(2)} s`;
}

import type { BoardType, FloatingBlockStack, ProgramBlock } from '../hardware/types';
import { cloneProgramBlock, createUniqueBlockId } from './useCircuitStore';

export type ToolboxCatId =
  | 'logic'
  | 'control'
  | 'math'
  | 'text'
  | 'variables'
  | 'functions'
  | 'pins'
  | 'time'
  | 'serial'
  | 'sensors'
  | 'actuators'
  | 'lcd'
  | 'matrix'
  | 'neopixel'
  | 'motors'
  | 'rtc'
  | 'sdcard'
  | 'bluetooth'
  | 'wifi'
  | 'infrared'
  | 'electrolab';

export type SectionKey = 'setup' | 'loop';
export type ClickTargetMode = 'free' | 'setup' | 'loop';

export interface CategorySpec {
  id: ToolboxCatId;
  label: string;
  color: string;
  border: string;
  group: 'core' | 'hardware';
  boards: BoardType[];
}

// Authentic HelloBlocks 2-group color-coded category rail
export const TOOLBOX_CATEGORIES: CategorySpec[] = [
  // Core programming (filled rounded-square swatches)
  { id: 'logic', label: 'Logic', color: '#334867', border: '#233248', group: 'core', boards: ['arduino-uno', 'electrolab'] },
  { id: 'control', label: 'Control', color: '#008cc9', border: '#006b9a', group: 'core', boards: ['arduino-uno', 'electrolab'] },
  { id: 'math', label: 'Math', color: '#009b77', border: '#007559', group: 'core', boards: ['arduino-uno', 'electrolab'] },
  { id: 'text', label: 'Text', color: '#e8a848', border: '#be832c', group: 'core', boards: ['arduino-uno', 'electrolab'] },
  { id: 'variables', label: 'Variables', color: '#f59e0b', border: '#c47b04', group: 'core', boards: ['arduino-uno', 'electrolab'] },
  { id: 'functions', label: 'Functions', color: '#874d8c', border: '#66386a', group: 'core', boards: ['arduino-uno', 'electrolab'] },

  // Hardware & Modules (outlined rounded-square swatches)
  { id: 'pins', label: 'Pins I/O', color: '#334867', border: '#233248', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'time', label: 'Time', color: '#008cc9', border: '#006b9a', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'serial', label: 'Serial', color: '#009b77', border: '#007559', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'sensors', label: 'Sensors', color: '#e8a848', border: '#be832c', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'actuators', label: 'Actuators', color: '#f59e0b', border: '#c47b04', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'lcd', label: 'LCD', color: '#e07a68', border: '#b85b4a', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'matrix', label: 'Matrix 8×8', color: '#e07a68', border: '#b85b4a', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'neopixel', label: 'NeoPixel', color: '#e07a68', border: '#b85b4a', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'motors', label: 'Motors', color: '#874d8c', border: '#66386a', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'rtc', label: 'Clock RTC', color: '#334867', border: '#233248', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'sdcard', label: 'SD Card', color: '#334867', border: '#233248', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'bluetooth', label: 'Bluetooth', color: '#008cc9', border: '#006b9a', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'wifi', label: 'WiFi IoT', color: '#009b77', border: '#007559', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'infrared', label: 'Infrared', color: '#e8a848', border: '#be832c', group: 'hardware', boards: ['arduino-uno', 'electrolab'] },
  { id: 'electrolab', label: 'ElectroLab', color: '#e63973', border: '#b82557', group: 'hardware', boards: ['electrolab'] },
];

export interface PaletteItem {
  id: string;
  category: ToolboxCatId;
  subheading?: string;
  searchText: string;
  previewParts: Array<{ text: string; slot?: boolean }>;
  defaultSection: SectionKey;
  boards: BoardType[];
  create: () => ProgramBlock;
}

const ALL_BOARDS: BoardType[] = ['arduino-uno', 'electrolab'];

export const PALETTE_ITEMS: PaletteItem[] = [
  // LOGIC
  {
    id: 'ifOnly',
    category: 'logic',
    subheading: 'Conditionals',
    searchText: 'if then logic condition compare branch',
    previewParts: [{ text: 'if' }, { text: 'val > 500', slot: true }, { text: 'do' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({
      id: createUniqueBlockId('if'),
      kind: 'ifElse',
      condition: 'sensorVal > 500',
      thenBody: [{ id: createUniqueBlockId('dw'), kind: 'digitalWrite', pin: '13', value: 'HIGH' }],
      elseBody: [],
    }),
  },
  {
    id: 'ifElse',
    category: 'logic',
    searchText: 'if else condition branch compare boolean',
    previewParts: [{ text: 'if' }, { text: 'btn == HIGH', slot: true }, { text: 'then / else' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({
      id: createUniqueBlockId('ife'),
      kind: 'ifElse',
      condition: 'btnState == HIGH',
      thenBody: [{ id: createUniqueBlockId('dw'), kind: 'digitalWrite', pin: '13', value: 'HIGH' }],
      elseBody: [{ id: createUniqueBlockId('dw'), kind: 'digitalWrite', pin: '13', value: 'LOW' }],
    }),
  },
  {
    id: 'boolVar',
    category: 'logic',
    subheading: 'Boolean flag',
    searchText: 'bool boolean true false logic flag',
    previewParts: [{ text: 'make bool' }, { text: 'ready', slot: true }, { text: '=' }, { text: 'true', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('vb'), kind: 'varDecl', varType: 'bool', name: 'ready', expr: 'true' }),
  },

  // CONTROL
  {
    id: 'repeat',
    category: 'control',
    subheading: 'Loops',
    searchText: 'repeat for loop times iterate',
    previewParts: [{ text: 'repeat' }, { text: '4', slot: true }, { text: 'times' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({
      id: createUniqueBlockId('rep'),
      kind: 'repeat',
      varName: 'i',
      count: '4',
      body: [{ id: createUniqueBlockId('dl'), kind: 'delay', ms: '200' }],
    }),
  },
  {
    id: 'countLoop',
    category: 'control',
    searchText: 'count for loop range from to step by',
    previewParts: [
      { text: 'count' },
      { text: 'i', slot: true },
      { text: 'from' },
      { text: '0', slot: true },
      { text: 'to' },
      { text: '9', slot: true },
    ],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({
      id: createUniqueBlockId('cnt'),
      kind: 'countLoop',
      varName: 'i',
      from: '0',
      to: '9',
      step: '1',
      body: [{ id: createUniqueBlockId('dl'), kind: 'delay', ms: '150' }],
    }),
  },
  {
    id: 'whileLoop',
    category: 'control',
    searchText: 'while repeat condition loop until',
    previewParts: [{ text: 'repeat while' }, { text: 'x < 5', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({
      id: createUniqueBlockId('whl'),
      kind: 'whileLoop',
      condition: 'x < 5',
      body: [{ id: createUniqueBlockId('chg'), kind: 'changeVar', name: 'x', delta: '1' }],
    }),
  },

  // MATH
  {
    id: 'mathMap',
    category: 'math',
    subheading: 'Scaling & Random',
    searchText: 'map scale range convert analog math',
    previewParts: [
      { text: 'map' },
      { text: 'sensorVal', slot: true },
      { text: '0..1023 → 0..255', slot: true },
    ],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({
      id: createUniqueBlockId('mp'),
      kind: 'mathMap',
      varName: 'pwmVal',
      value: 'sensorVal',
      inMin: '0',
      inMax: '1023',
      outMin: '0',
      outMax: '255',
    }),
  },
  {
    id: 'mathRandom',
    category: 'math',
    searchText: 'random number integer math min max',
    previewParts: [
      { text: 'random' },
      { text: '1', slot: true },
      { text: 'to' },
      { text: '100', slot: true },
      { text: '→' },
      { text: 'rnd', slot: true },
    ],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('rn'), kind: 'mathRandom', varName: 'rnd', min: '1', max: '100' }),
  },
  {
    id: 'changeVar',
    category: 'math',
    searchText: 'change increment decrement add counter math',
    previewParts: [{ text: 'change' }, { text: 'x', slot: true }, { text: 'by' }, { text: '1', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('cv'), kind: 'changeVar', name: 'x', delta: '1' }),
  },

  // TEXT
  {
    id: 'varStringDecl',
    category: 'text',
    subheading: 'Text variables',
    searchText: 'string text message label quote',
    previewParts: [{ text: 'String' }, { text: 'msg', slot: true }, { text: '=' }, { text: '"Hello!"', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('st'), kind: 'varStringDecl', name: 'msg', value: 'Hello!' }),
  },
  {
    id: 'serialPrintText',
    category: 'text',
    searchText: 'print text message serial log',
    previewParts: [{ text: 'Serial println' }, { text: '"Hello!"', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('spt'), kind: 'serialPrint', value: '"Hello!"', newline: true }),
  },

  // VARIABLES
  {
    id: 'varDecl',
    category: 'variables',
    subheading: 'Numeric variables',
    searchText: 'variable int create declare number',
    previewParts: [{ text: 'make int' }, { text: 'x', slot: true }, { text: '=' }, { text: '0', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('vd'), kind: 'varDecl', varType: 'int', name: 'x', expr: '0' }),
  },
  {
    id: 'varFloatDecl',
    category: 'variables',
    searchText: 'variable float decimal create declare',
    previewParts: [{ text: 'make float' }, { text: 'temp', slot: true }, { text: '=' }, { text: '24.5', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('vf'), kind: 'varDecl', varType: 'float', name: 'temp', expr: '24.5' }),
  },
  {
    id: 'varAssign',
    category: 'variables',
    searchText: 'set variable assign update expression',
    previewParts: [{ text: 'set' }, { text: 'x', slot: true }, { text: '=' }, { text: 'x + 1', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('va'), kind: 'varAssign', name: 'x', expr: 'x + 1' }),
  },
  {
    id: 'varIncrement',
    category: 'variables',
    searchText: 'increment change variable +=',
    previewParts: [{ text: 'change' }, { text: 'x', slot: true }, { text: 'by' }, { text: '1', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('vi'), kind: 'changeVar', name: 'x', delta: '1' }),
  },

  // FUNCTIONS
  {
    id: 'funcCall',
    category: 'functions',
    subheading: 'Subroutines & C++',
    searchText: 'function call procedure subroutine',
    previewParts: [{ text: 'call' }, { text: 'blinkAlert', slot: true }, { text: '(' }, { text: '3', slot: true }, { text: ')' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('fc'), kind: 'funcCall', name: 'blinkAlert', args: '3' }),
  },
  {
    id: 'rawCode',
    category: 'functions',
    searchText: 'custom c++ code statement raw',
    previewParts: [{ text: 'C++' }, { text: '// custom;', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('rc'), kind: 'rawCode', code: 'digitalWrite(13, HIGH);' }),
  },

  // PINS I/O
  {
    id: 'pinMode',
    category: 'pins',
    subheading: 'Digital & PWM I/O',
    searchText: 'pinmode set pin output input pullup',
    previewParts: [{ text: 'set pin' }, { text: 'D13', slot: true }, { text: 'as' }, { text: 'OUTPUT', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('pm'), kind: 'pinMode', pin: '13', mode: 'OUTPUT' }),
  },
  {
    id: 'digitalWrite',
    category: 'pins',
    searchText: 'digitalwrite write pin high low led',
    previewParts: [{ text: 'write pin' }, { text: 'D13', slot: true }, { text: 'to' }, { text: 'HIGH', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('dw'), kind: 'digitalWrite', pin: '13', value: 'HIGH' }),
  },
  {
    id: 'analogWrite',
    category: 'pins',
    searchText: 'analogwrite pwm brightness fade duty',
    previewParts: [{ text: 'set PWM' }, { text: 'D9~', slot: true }, { text: 'to' }, { text: '180', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('aw'), kind: 'analogWrite', pin: '9', value: '180' }),
  },
  {
    id: 'digitalRead',
    category: 'pins',
    searchText: 'digitalread button switch read d2',
    previewParts: [{ text: 'digitalRead' }, { text: 'D2', slot: true }, { text: '→' }, { text: 'btn', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('dr'), kind: 'digitalRead', pin: '2', varName: 'btnState' }),
  },
  {
    id: 'analogRead',
    category: 'pins',
    searchText: 'analogread sensor dial potentiometer read a0',
    previewParts: [{ text: 'analogRead' }, { text: 'A0', slot: true }, { text: '→' }, { text: 'val', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('ar'), kind: 'analogRead', pin: 'A0', varName: 'sensorVal' }),
  },
  {
    id: 'pulseInRead',
    category: 'pins',
    searchText: 'pulsein pulse width echo duration pin',
    previewParts: [{ text: 'pulseIn' }, { text: 'D7', slot: true }, { text: 'HIGH', slot: true }, { text: '→' }, { text: 'dur', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('pl'), kind: 'pulseInRead', varName: 'pulseUs', pin: '7', state: 'HIGH' }),
  },

  // TIME
  {
    id: 'delay',
    category: 'time',
    subheading: 'Delays & Timers',
    searchText: 'delay wait pause sleep milliseconds ms',
    previewParts: [{ text: 'wait' }, { text: '500', slot: true }, { text: 'ms' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('dl'), kind: 'delay', ms: '500' }),
  },
  {
    id: 'delayMicroseconds',
    category: 'time',
    searchText: 'delaymicroseconds wait microseconds us pulse',
    previewParts: [{ text: 'wait' }, { text: '250', slot: true }, { text: 'µs' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('dlu'), kind: 'delayMicroseconds', us: '250' }),
  },
  {
    id: 'waitForever',
    category: 'time',
    searchText: 'wait forever end halt stop loop',
    previewParts: [{ text: 'wait forever (END)' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('wf'), kind: 'waitForever' }),
  },

  // SERIAL
  {
    id: 'serialBegin',
    category: 'serial',
    subheading: 'UART Serial Port',
    searchText: 'serial begin uart baud monitor',
    previewParts: [{ text: 'Serial start' }, { text: '9600', slot: true }, { text: 'bps' }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sb'), kind: 'serialBegin', baud: '9600' }),
  },
  {
    id: 'serialPrint',
    category: 'serial',
    searchText: 'serial println print log output monitor',
    previewParts: [{ text: 'Serial println' }, { text: '"OK"', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sp'), kind: 'serialPrint', value: '"Signal OK"', newline: true }),
  },
  {
    id: 'serialWrite',
    category: 'serial',
    searchText: 'serial write raw byte uart send',
    previewParts: [{ text: 'Serial send byte' }, { text: '65', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sw'), kind: 'serialWrite', byteVal: '65' }),
  },

  // SENSORS
  {
    id: 'sensorUltrasonic',
    category: 'sensors',
    subheading: 'Distance & Environment',
    searchText: 'ultrasonic hc-sr04 distance cm trig echo sensor',
    previewParts: [{ text: 'Ultrasonic' }, { text: 'T:7', slot: true }, { text: 'E:8', slot: true }, { text: '→' }, { text: 'dist', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('su'), kind: 'sensorRead', sensor: 'ultrasonic', varName: 'distCm', pin: '7', pin2: '8' }),
  },
  {
    id: 'sensorDhtTemp',
    category: 'sensors',
    searchText: 'dht11 dht22 temperature celsius sensor',
    previewParts: [{ text: 'DHT Temp' }, { text: 'D4', slot: true }, { text: '→' }, { text: 'tempC', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sdt'), kind: 'sensorRead', sensor: 'dhtTemp', varName: 'tempC', pin: '4' }),
  },
  {
    id: 'sensorDhtHum',
    category: 'sensors',
    searchText: 'dht11 dht22 humidity percent sensor',
    previewParts: [{ text: 'DHT Humidity' }, { text: 'D4', slot: true }, { text: '→' }, { text: 'hum', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sdh'), kind: 'sensorRead', sensor: 'dhtHum', varName: 'humidity', pin: '4' }),
  },
  {
    id: 'sensorLight',
    category: 'sensors',
    subheading: 'Analog & Digital Sensors',
    searchText: 'light ldr photoresistor brightness sensor a1',
    previewParts: [{ text: 'Light LDR' }, { text: 'A1', slot: true }, { text: '→' }, { text: 'lux', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sl'), kind: 'sensorRead', sensor: 'light', varName: 'lightPct', pin: 'A1' }),
  },
  {
    id: 'sensorPot',
    category: 'sensors',
    searchText: 'potentiometer knob dial analog sensor a0',
    previewParts: [{ text: 'Potentiometer' }, { text: 'A0', slot: true }, { text: '→' }, { text: 'pot', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('spot'), kind: 'sensorRead', sensor: 'pot', varName: 'potVal', pin: 'A0' }),
  },
  {
    id: 'sensorSound',
    category: 'sensors',
    searchText: 'microphone sound audio db sensor',
    previewParts: [{ text: 'Microphone' }, { text: 'A0', slot: true }, { text: '→' }, { text: 'db', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('ssnd'), kind: 'sensorRead', sensor: 'sound', varName: 'soundDb', pin: 'A0' }),
  },
  {
    id: 'sensorButton',
    category: 'sensors',
    searchText: 'pushbutton switch button pressed tilt sensor',
    previewParts: [{ text: 'Pushbutton' }, { text: 'D2', slot: true }, { text: '→' }, { text: 'btn', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sbtn'), kind: 'sensorRead', sensor: 'button', varName: 'pressed', pin: '2' }),
  },

  // ACTUATORS
  {
    id: 'ledOn',
    category: 'actuators',
    subheading: 'LEDs & RGB',
    searchText: 'led turn on off light pin actuator',
    previewParts: [{ text: 'LED pin' }, { text: 'D13', slot: true }, { text: 'HIGH', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('led'), kind: 'digitalWrite', pin: '13', value: 'HIGH' }),
  },
  {
    id: 'rgbLed',
    category: 'actuators',
    searchText: 'rgb led color red green blue pwm',
    previewParts: [
      { text: 'RGB LED' },
      { text: 'R:255', slot: true },
      { text: 'G:80', slot: true },
      { text: 'B:0', slot: true },
    ],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('rgb'), kind: 'rgbLed', pinR: '9', pinG: '10', pinB: '11', r: '255', g: '80', b: '0' }),
  },
  {
    id: 'tone',
    category: 'actuators',
    subheading: 'Buzzer & Audio',
    searchText: 'tone buzzer sound beep frequency hz note',
    previewParts: [{ text: 'Buzzer' }, { text: 'D8', slot: true }, { text: '880', slot: true }, { text: 'Hz' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('tn'), kind: 'tone', pin: '8', freq: '880', duration: '200' }),
  },
  {
    id: 'noTone',
    category: 'actuators',
    searchText: 'notone mute stop buzzer silent',
    previewParts: [{ text: 'Stop buzzer' }, { text: 'D8', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('nt'), kind: 'noTone', pin: '8' }),
  },

  // LCD
  {
    id: 'lcdInit',
    category: 'lcd',
    subheading: 'I2C Character Display',
    searchText: 'lcd init i2c 16x2 20x4 display screen',
    previewParts: [{ text: 'LCD Init' }, { text: '16×2', slot: true }, { text: '0x27', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('li'), kind: 'lcdInit', cols: '16', rows: '2', addr: '0x27' }),
  },
  {
    id: 'lcdPrint',
    category: 'lcd',
    searchText: 'lcd print text cursor display row col',
    previewParts: [{ text: 'LCD print' }, { text: '0,0', slot: true }, { text: '"Ready"', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('lp'), kind: 'lcdPrint', col: '0', row: '0', text: '"Ready"' }),
  },
  {
    id: 'lcdClear',
    category: 'lcd',
    searchText: 'lcd clear erase screen display',
    previewParts: [{ text: 'LCD clear screen' }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('lc'), kind: 'lcdClear' }),
  },

  // MATRIX 8x8
  {
    id: 'matrixInit',
    category: 'matrix',
    subheading: 'I2C 8×8 LED Matrix',
    searchText: 'matrix 8x8 led init i2c 0x70 display',
    previewParts: [{ text: 'Matrix 8×8 Init' }, { text: '0x70', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('mi'), kind: 'matrixInit', addr: '0x70' }),
  },
  {
    id: 'matrixPixel',
    category: 'matrix',
    searchText: 'matrix 8x8 pixel dot x y draw',
    previewParts: [{ text: 'Matrix pixel' }, { text: 'x:3', slot: true }, { text: 'y:4', slot: true }, { text: 'HIGH', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('mpix'), kind: 'matrixPixel', x: '3', y: '4', state: 'HIGH' }),
  },
  {
    id: 'matrixIcon',
    category: 'matrix',
    searchText: 'matrix 8x8 icon heart smile arrow clear',
    previewParts: [{ text: 'Matrix icon' }, { text: 'heart', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('mic'), kind: 'matrixIcon', icon: 'heart' }),
  },

  // NEOPIXEL
  {
    id: 'neoInit',
    category: 'neopixel',
    subheading: 'WS2812B LED Strip',
    searchText: 'neopixel ws2812b strip init pin leds',
    previewParts: [{ text: 'NeoPixel Init' }, { text: 'D6', slot: true }, { text: '8 LEDs', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('ni'), kind: 'neoInit', pin: '6', count: '8' }),
  },
  {
    id: 'neoSet',
    category: 'neopixel',
    searchText: 'neopixel set led rgb color pixel',
    previewParts: [{ text: 'NeoPixel #' }, { text: '0', slot: true }, { text: '0,180,255', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('ns'), kind: 'neoSet', index: '0', r: '0', g: '180', b: '255' }),
  },
  {
    id: 'neoShow',
    category: 'neopixel',
    searchText: 'neopixel show clear rainbow update strip',
    previewParts: [{ text: 'NeoPixel' }, { text: 'show', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('na'), kind: 'neoShow', action: 'show' }),
  },

  // MOTORS
  {
    id: 'servoWrite',
    category: 'motors',
    subheading: 'Servo actuator',
    searchText: 'servo rotate angle motor degrees',
    previewParts: [{ text: 'Servo pin' }, { text: 'D6', slot: true }, { text: 'angle' }, { text: '90°', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sv'), kind: 'servoWrite', pin: '6', angle: '90' }),
  },
  {
    id: 'stepperMove',
    category: 'motors',
    subheading: 'Stepper motor',
    searchText: 'stepper motor steps rpm rotate',
    previewParts: [{ text: 'Stepper #' }, { text: '1', slot: true }, { text: '10 rpm', slot: true }, { text: '200 steps', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('stp'), kind: 'stepperMove', motor: '1', rpm: '10', steps: '200' }),
  },
  {
    id: 'dcMotor',
    category: 'motors',
    subheading: 'DC motor',
    searchText: 'dc motor forward reverse stop speed pwm',
    previewParts: [{ text: 'DC Motor #' }, { text: '1', slot: true }, { text: 'FWD', slot: true }, { text: '200', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('dcm'), kind: 'dcMotor', channel: '1', dir: 'FWD', speed: '200' }),
  },

  // CLOCK RTC
  {
    id: 'rtcSet',
    category: 'rtc',
    subheading: 'Digital Clock (DS3231)',
    searchText: 'rtc clock time date hour minute second',
    previewParts: [{ text: 'RTC set' }, { text: '12:30:00', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('rtc'), kind: 'rtcSet', hour: '12', minute: '30', second: '0' }),
  },

  // SD CARD
  {
    id: 'sdWrite',
    category: 'sdcard',
    subheading: 'SPI SD Storage',
    searchText: 'sd card file write log.txt storage spi',
    previewParts: [{ text: 'SD write' }, { text: '"log.txt"', slot: true }, { text: '"OK"', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('sdw'), kind: 'sdWrite', file: 'log.txt', text: '"Logged"' }),
  },

  // BLUETOOTH
  {
    id: 'btInit',
    category: 'bluetooth',
    subheading: 'HC-05 / HC-06 Bluetooth',
    searchText: 'bluetooth init rx tx baud hc-05 wireless',
    previewParts: [{ text: 'Bluetooth Init' }, { text: 'RX:2', slot: true }, { text: 'TX:3', slot: true }, { text: '9600', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('bti'), kind: 'btInit', rx: '2', tx: '3', baud: '9600' }),
  },
  {
    id: 'btSend',
    category: 'bluetooth',
    searchText: 'bluetooth send message text wireless',
    previewParts: [{ text: 'Bluetooth send' }, { text: '"Hello"', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('bts'), kind: 'btSend', text: '"Hello BT"' }),
  },

  // WIFI IOT
  {
    id: 'wifiConnect',
    category: 'wifi',
    subheading: 'ESP-01 WiFi & Cloud IoT',
    searchText: 'wifi esp-01 connect ssid password network',
    previewParts: [{ text: 'WiFi Connect' }, { text: 'LabWiFi', slot: true }],
    defaultSection: 'setup',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('wf'), kind: 'wifiConnect', ssid: 'LabWiFi', pass: 'pass123' }),
  },
  {
    id: 'iotSend',
    category: 'wifi',
    searchText: 'iot ifttt thingspeak thinger telegram webhook upload cloud',
    previewParts: [{ text: 'IoT' }, { text: 'ThingSpeak', slot: true }, { text: 'field1', slot: true }, { text: 'sensorVal', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('iot'), kind: 'iotSend', service: 'ThingSpeak', field: 'field1', value: 'sensorVal' }),
  },

  // INFRARED
  {
    id: 'irSend',
    category: 'infrared',
    subheading: 'Multiprotocol IR Emitter',
    searchText: 'infrared ir emitter remote nec rc5 sony send',
    previewParts: [{ text: 'IR Emit' }, { text: 'D3', slot: true }, { text: 'NEC', slot: true }, { text: '16236607', slot: true }],
    defaultSection: 'loop',
    boards: ALL_BOARDS,
    create: () => ({ id: createUniqueBlockId('ir'), kind: 'irSend', pin: '3', protocol: 'NEC', code: '16236607' }),
  },

  // ELECTROLAB
  {
    id: 'elLed',
    category: 'electrolab',
    subheading: 'ElectroLab Trainer Board',
    searchText: 'electrolab led bank l0 l7 channel',
    previewParts: [{ text: 'LED bank' }, { text: 'L0', slot: true }, { text: 'ON', slot: true }],
    defaultSection: 'loop',
    boards: ['electrolab'],
    create: () => ({ id: createUniqueBlockId('el'), kind: 'elLed', channel: '0', state: 'HIGH' }),
  },
  {
    id: 'elMotor',
    category: 'electrolab',
    searchText: 'electrolab motor m1 m2 speed relay h-bridge',
    previewParts: [{ text: 'Motor' }, { text: 'M1', slot: true }, { text: 'speed' }, { text: '180', slot: true }],
    defaultSection: 'loop',
    boards: ['electrolab'],
    create: () => ({ id: createUniqueBlockId('em'), kind: 'elMotor', channel: 'M1', speed: '180' }),
  },
  {
    id: 'elSevenSeg',
    category: 'electrolab',
    searchText: 'electrolab 7-segment display number digit',
    previewParts: [{ text: '7-Segment' }, { text: '42', slot: true }],
    defaultSection: 'loop',
    boards: ['electrolab'],
    create: () => ({ id: createUniqueBlockId('es'), kind: 'elSevenSeg', value: '42' }),
  },
];

export const PALETTE_BY_ID = new Map(PALETTE_ITEMS.map((item) => [item.id, item]));
export const CATEGORY_BY_ID = new Map(TOOLBOX_CATEGORIES.map((c) => [c.id, c]));

export function getBlockPalette(block: ProgramBlock): { color: string; border: string } {
  switch (block.kind) {
    case 'ifElse':
    case 'pinMode':
    case 'digitalWrite':
    case 'analogWrite':
    case 'digitalRead':
    case 'analogRead':
    case 'pulseInRead':
    case 'rtcSet':
    case 'sdWrite':
      return { color: '#334867', border: '#233248' };
    case 'repeat':
    case 'countLoop':
    case 'whileLoop':
    case 'delay':
    case 'delayMicroseconds':
    case 'waitForever':
    case 'btInit':
    case 'btSend':
      return { color: '#008cc9', border: '#006b9a' };
    case 'mathMap':
    case 'mathRandom':
    case 'serialBegin':
    case 'serialPrint':
    case 'serialWrite':
    case 'wifiConnect':
    case 'iotSend':
      return { color: '#009b77', border: '#007559' };
    case 'varStringDecl':
    case 'sensorRead':
    case 'irSend':
      return { color: '#e8a848', border: '#be832c' };
    case 'varDecl':
    case 'varAssign':
    case 'changeVar':
    case 'tone':
    case 'noTone':
    case 'rgbLed':
      return { color: '#f59e0b', border: '#c47b04' };
    case 'lcdInit':
    case 'lcdPrint':
    case 'lcdClear':
    case 'matrixInit':
    case 'matrixPixel':
    case 'matrixIcon':
    case 'neoInit':
    case 'neoSet':
    case 'neoShow':
      return { color: '#e07a68', border: '#b85b4a' };
    case 'servoWrite':
    case 'dcMotor':
    case 'stepperMove':
    case 'funcCall':
      return { color: '#874d8c', border: '#66386a' };
    case 'elLed':
    case 'elMotor':
    case 'elSevenSeg':
      return { color: '#e63973', border: '#b82557' };
    case 'rawCode':
      return { color: '#5c6b7f', border: '#465366' };
  }
}

/* ---------- Pure immutable block tree helpers ---------- */
export function containsBlockId(block: ProgramBlock, targetId: string): boolean {
  if (block.id === targetId) return true;
  if (block.kind === 'repeat' || block.kind === 'countLoop' || block.kind === 'whileLoop') {
    return block.body.some((b) => containsBlockId(b, targetId));
  }
  if (block.kind === 'ifElse') {
    return (
      block.thenBody.some((b) => containsBlockId(b, targetId)) ||
      block.elseBody.some((b) => containsBlockId(b, targetId))
    );
  }
  return false;
}

export function updateBlockInList(
  list: ProgramBlock[],
  targetId: string,
  updater: (b: ProgramBlock) => ProgramBlock
): ProgramBlock[] {
  return list.map((b) => {
    if (b.id === targetId) return updater(b);
    if (b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') {
      return { ...b, body: updateBlockInList(b.body, targetId, updater) };
    }
    if (b.kind === 'ifElse') {
      return {
        ...b,
        thenBody: updateBlockInList(b.thenBody, targetId, updater),
        elseBody: updateBlockInList(b.elseBody, targetId, updater),
      };
    }
    return b;
  });
}

export function mutateBlockList(
  list: ProgramBlock[],
  targetId: string,
  action: 'delete' | 'up' | 'down' | 'duplicate'
): ProgramBlock[] {
  const idx = list.findIndex((b) => b.id === targetId);
  if (idx !== -1) {
    const next = list.slice();
    if (action === 'delete') {
      next.splice(idx, 1);
      return next;
    }
    if (action === 'up' && idx > 0) {
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next;
    }
    if (action === 'down' && idx < next.length - 1) {
      [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
      return next;
    }
    if (action === 'duplicate') {
      next.splice(idx + 1, 0, cloneProgramBlock(next[idx]));
      return next;
    }
    return next;
  }

  return list.map((b) => {
    if (b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') {
      return { ...b, body: mutateBlockList(b.body, targetId, action) };
    }
    if (b.kind === 'ifElse') {
      return {
        ...b,
        thenBody: mutateBlockList(b.thenBody, targetId, action),
        elseBody: mutateBlockList(b.elseBody, targetId, action),
      };
    }
    return b;
  });
}

export function extractBlockById(
  list: ProgramBlock[],
  targetId: string
): { extracted: ProgramBlock | null; list: ProgramBlock[] } {
  const idx = list.findIndex((b) => b.id === targetId);
  if (idx !== -1) {
    const next = list.slice();
    const [extracted] = next.splice(idx, 1);
    return { extracted, list: next };
  }
  let found: ProgramBlock | null = null;
  const mapped = list.map((b) => {
    if (found) return b;
    if (b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') {
      const res = extractBlockById(b.body, targetId);
      if (res.extracted) {
        found = res.extracted;
        return { ...b, body: res.list };
      }
    } else if (b.kind === 'ifElse') {
      const resThen = extractBlockById(b.thenBody, targetId);
      if (resThen.extracted) {
        found = resThen.extracted;
        return { ...b, thenBody: resThen.list };
      }
      const resElse = extractBlockById(b.elseBody, targetId);
      if (resElse.extracted) {
        found = resElse.extracted;
        return { ...b, elseBody: resElse.list };
      }
    }
    return b;
  });
  return { extracted: found, list: mapped };
}

export function insertAfterBlock(
  list: ProgramBlock[],
  targetId: string,
  newBlocks: ProgramBlock[]
): ProgramBlock[] {
  const idx = list.findIndex((b) => b.id === targetId);
  if (idx !== -1) {
    const next = list.slice();
    next.splice(idx + 1, 0, ...newBlocks);
    return next;
  }
  return list.map((b) => {
    if (b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') {
      return { ...b, body: insertAfterBlock(b.body, targetId, newBlocks) };
    }
    if (b.kind === 'ifElse') {
      return {
        ...b,
        thenBody: insertAfterBlock(b.thenBody, targetId, newBlocks),
        elseBody: insertAfterBlock(b.elseBody, targetId, newBlocks),
      };
    }
    return b;
  });
}

export function appendInsideContainer(
  list: ProgramBlock[],
  containerId: string,
  branch: 'body' | 'then' | 'else',
  newBlocks: ProgramBlock[]
): ProgramBlock[] {
  return list.map((b) => {
    if (b.id === containerId) {
      if ((b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') && branch === 'body') {
        return { ...b, body: [...b.body, ...newBlocks] };
      }
      if (b.kind === 'ifElse' && branch === 'then') {
        return { ...b, thenBody: [...b.thenBody, ...newBlocks] };
      }
      if (b.kind === 'ifElse' && branch === 'else') {
        return { ...b, elseBody: [...b.elseBody, ...newBlocks] };
      }
    }
    if (b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') {
      return { ...b, body: appendInsideContainer(b.body, containerId, branch, newBlocks) };
    }
    if (b.kind === 'ifElse') {
      return {
        ...b,
        thenBody: appendInsideContainer(b.thenBody, containerId, branch, newBlocks),
        elseBody: appendInsideContainer(b.elseBody, containerId, branch, newBlocks),
      };
    }
    return b;
  });
}

export function extractFromFloatingStacks(
  stacks: FloatingBlockStack[],
  blockId: string
): { extractedBlocks: ProgramBlock[]; stacks: FloatingBlockStack[] } {
  for (let i = 0; i < stacks.length; i++) {
    const stack = stacks[i];
    // If dragging the top block of a floating stack, move the entire floating stack together!
    if (stack.blocks[0]?.id === blockId) {
      const next = stacks.slice();
      next.splice(i, 1);
      return { extractedBlocks: stack.blocks, stacks: next };
    }
    const res = extractBlockById(stack.blocks, blockId);
    if (res.extracted) {
      const next = stacks.slice();
      if (res.list.length === 0) {
        next.splice(i, 1);
      } else {
        next[i] = { ...stack, blocks: res.list };
      }
      return { extractedBlocks: [res.extracted], stacks: next };
    }
  }
  return { extractedBlocks: [], stacks };
}

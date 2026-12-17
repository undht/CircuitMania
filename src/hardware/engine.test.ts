import test from 'node:test';
import assert from 'node:assert/strict';
import { blocksToCode } from './blocksToCode';
import { codeToBlocks } from './codeToBlocks';
import { compileSketch } from './compiler';
import { DEFAULT_BOARD_INPUTS, simulateProgram, traceCode } from './simulator';
import { SKETCH_PRESETS } from './presets';
import { prepareSketchForHexi } from './hexiCompiler';
import { flashViaWebSerial, parseIntelHex, type SerialPortLike } from './webSerial';
import type { BlockProgram } from './types';

test('Blocks -> Code -> Blocks round-trip preserves Arduino sketch structure', () => {
  const program: BlockProgram = {
    globals: [{ id: 'g1', kind: 'varDecl', varType: 'int', name: 'speed', expr: '180' }],
    setup: [
      { id: 's1', kind: 'serialBegin', baud: '9600' },
      { id: 's2', kind: 'pinMode', pin: '13', mode: 'OUTPUT' },
    ],
    loop: [
      { id: 'l1', kind: 'digitalWrite', pin: '13', value: 'HIGH' },
      { id: 'l2', kind: 'delay', ms: '250' },
      {
        id: 'l3',
        kind: 'repeat',
        varName: 'i',
        count: '3',
        body: [
          { id: 'l4', kind: 'analogWrite', pin: '9', value: 'speed' },
          { id: 'l5', kind: 'serialPrint', value: '"tick"', newline: true },
        ],
      },
    ],
  };

  const { code } = blocksToCode(program, 'arduino-uno');
  assert.match(code, /int speed = 180;/);
  assert.match(code, /pinMode\(13, OUTPUT\);/);
  assert.match(code, /delay\(250\);/);
  assert.match(code, /for \(int i = 0; i < 3; i\+\+\)/);

  const reparsed = codeToBlocks(code);
  assert.equal(reparsed.errors.length, 0);
  assert.equal(reparsed.program.globals.length, 1);
  assert.equal(reparsed.program.setup.length, 2);
  assert.equal(reparsed.program.loop.length, 3);
  assert.equal(reparsed.program.loop[2].kind, 'repeat');
  if (reparsed.program.loop[2].kind === 'repeat') {
    assert.equal(reparsed.program.loop[2].body.length, 2);
  }
});

test('Simulator tracks exact microsecond/millisecond command durations and pin routing', () => {
  const sketch = `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(250);
}`;

  const trace = traceCode(sketch, 'arduino-uno', DEFAULT_BOARD_INPUTS, 1);
  assert.equal(trace.errors.length, 0);
  assert.equal(trace.steps.length, 5);

  // pinMode (4us) + digitalWrite HIGH (4us) + delay(500) (500,000us) + digitalWrite LOW (4us) + delay(250) (250,000us)
  assert.equal(trace.steps[0].durationUs, 4);
  assert.equal(trace.steps[1].pins.D13.digital, 1);
  assert.equal(trace.steps[1].signalRoute?.to, 'Red LED (D13 / Built-in)');
  assert.equal(trace.steps[2].durationUs, 500_000);
  assert.equal(trace.steps[3].pins.D13.digital, 0);
  assert.equal(trace.totalDurationUs, 750_012);
  assert.ok(trace.activePins.includes('D13'));
  assert.equal(trace.waveforms.D13.length, 5);
});

test('Interactive analog input changes conditional branch execution in ElectroLab', () => {
  const preset = SKETCH_PRESETS.find((p) => p.id === 'electrolab-thermal-fan')!;
  const hotTrace = traceCode(
    preset.code,
    'electrolab',
    { buttons: { SW1: false, SW2: false }, analogs: { A0: 500, A1: 900, A2: 200 } },
    1
  );
  const coolTrace = traceCode(
    preset.code,
    'electrolab',
    { buttons: { SW1: false, SW2: false }, analogs: { A0: 500, A1: 120, A2: 200 } },
    1
  );

  const hotLast = hotTrace.steps[hotTrace.steps.length - 1];
  const coolLast = coolTrace.steps[coolTrace.steps.length - 1];

  assert.equal(hotLast.motors.M1, 220);
  assert.equal(hotLast.pins.L7.digital, 1);
  assert.equal(coolLast.motors.M1, 80);
  assert.equal(coolLast.pins.L0.digital, 1);
});

test('Compiler validates hardware rules and emits valid Intel HEX checksums', () => {
  const validSketch = SKETCH_PRESETS[0].code;
  const compiled = compileSketch(validSketch, 'arduino-uno');
  assert.equal(compiled.ok, true);
  assert.ok(compiled.hexLines.length >= 2);
  assert.equal(compiled.hexLines[compiled.hexLines.length - 1], ':00000001FF');

  // Verify every Intel HEX record checksum equals 0 mod 256
  for (const line of compiled.hexLines) {
    assert.ok(line.startsWith(':'));
    let sum = 0;
    for (let i = 1; i < line.length; i += 2) {
      sum = (sum + parseInt(line.slice(i, i + 2), 16)) & 0xff;
    }
    assert.equal(sum, 0, `Invalid Intel HEX checksum for record ${line}`);
  }

  // Verify missing semicolon causes compile failure & non-PWM warning is raised
  const badSketch = `void setup() {
  pinMode(13, OUTPUT)
}
void loop() {
  analogWrite(13, 128);
}`;
  const badRes = compileSketch(badSketch, 'arduino-uno');
  assert.equal(badRes.ok, false);
  assert.ok(badRes.diagnostics.some((d) => d.severity === 'error'));
  assert.ok(badRes.diagnostics.some((d) => d.code === 'W202'));
});

test('All built-in Arduino and ElectroLab presets parse, trace, and compile cleanly', () => {
  for (const preset of SKETCH_PRESETS) {
    const parsed = codeToBlocks(preset.code);
    assert.equal(parsed.errors.length, 0, `Preset ${preset.id} had parse errors`);
    const trace = simulateProgram(parsed.program, preset.board, DEFAULT_BOARD_INPUTS, 1);
    assert.ok(trace.steps.length >= 4, `Preset ${preset.id} produced too few steps`);
    const compiled = compileSketch(preset.code, preset.board);
    assert.equal(compiled.ok, true, `Preset ${preset.id} failed to compile`);
  }
});

test('Copy-on-Write trace snapshots share untouched pin objects across steps without mutating history', () => {
  const sketch = `void setup() {
  pinMode(13, OUTPUT);
}
void loop() {
  digitalWrite(13, HIGH);
  delay(200);
  digitalWrite(13, LOW);
}`;
  const trace = traceCode(sketch, 'arduino-uno', DEFAULT_BOARD_INPUTS, 1);
  assert.equal(trace.steps.length, 4);
  // Step 1 (digitalWrite HIGH) vs Step 2 (delay): pins did not change, so exact pins map is reused
  assert.equal(trace.steps[1].pins, trace.steps[2].pins);
  // Step 1 vs Step 3 (digitalWrite LOW): D13 changed, but untouched D12 shares the exact same PinState object
  assert.notEqual(trace.steps[1].pins.D13, trace.steps[3].pins.D13);
  assert.equal(trace.steps[1].pins.D13.digital, 1);
  assert.equal(trace.steps[3].pins.D13.digital, 0);
  assert.equal(trace.steps[1].pins.D12, trace.steps[3].pins.D12);
});

test('New HelloBlocks hardware, display, sensor, comms, and loop blocks round-trip, simulate, and compile', () => {
  const program: BlockProgram = {
    globals: [{ id: 'g1', kind: 'varStringDecl', name: 'tag', value: 'Lab1' }],
    setup: [
      { id: 's1', kind: 'lcdInit', cols: '16', rows: '2', addr: '0x27' },
      { id: 's2', kind: 'neoInit', pin: '6', count: '8' },
      { id: 's3', kind: 'btInit', rx: '2', tx: '3', baud: '9600' },
      { id: 's4', kind: 'rtcSet', hour: '14', minute: '30', second: '0' },
    ],
    loop: [
      { id: 'l1', kind: 'sensorRead', sensor: 'ultrasonic', varName: 'dist', pin: '7', pin2: '8' },
      { id: 'l2', kind: 'rgbLed', pinR: '9', pinG: '10', pinB: '11', r: '255', g: '120', b: '0' },
      { id: 'l3', kind: 'lcdPrint', col: '0', row: '0', text: '"Hello"' },
      { id: 'l4', kind: 'matrixIcon', icon: 'heart' },
      { id: 'l5', kind: 'neoSet', index: '0', r: '0', g: '180', b: '255' },
      { id: 'l6', kind: 'dcMotor', channel: '1', dir: 'FWD', speed: '210' },
      { id: 'l7', kind: 'btSend', text: '"OK"' },
      { id: 'l8', kind: 'iotSend', service: 'ThingSpeak', field: 'field1', value: 'dist' },
      { id: 'l9', kind: 'irSend', pin: '3', protocol: 'NEC', code: '16236607' },
      { id: 'l10', kind: 'sdWrite', file: 'log.txt', text: '"saved"' },
      {
        id: 'l11',
        kind: 'countLoop',
        varName: 'k',
        from: '1',
        to: '3',
        step: '1',
        body: [{ id: 'l12', kind: 'changeVar', name: 'dist', delta: '1' }],
      },
    ],
  };

  const { code } = blocksToCode(program, 'arduino-uno');
  const reparsed = codeToBlocks(code);
  assert.equal(reparsed.errors.length, 0);
  assert.equal(reparsed.program.globals[0].kind, 'varStringDecl');
  assert.equal(reparsed.program.setup.length, 4);
  assert.equal(reparsed.program.loop.length, 11);
  assert.equal(reparsed.program.loop[10].kind, 'countLoop');

  const trace = simulateProgram(reparsed.program, 'arduino-uno', DEFAULT_BOARD_INPUTS, 1);
  assert.ok(trace.steps.length >= 16);
  const last = trace.steps[trace.steps.length - 1];
  assert.equal(last.pins.D9.pwm, 255);
  assert.equal(last.motors.M1, 210);
  assert.ok(last.serialLines.some((s) => s.includes('[LCD] Hello')));
  assert.ok(last.serialLines.some((s) => s.includes('[Bluetooth] OK')));
  assert.ok(last.serialLines.some((s) => s.includes('[SD:log.txt] saved')));

  const compiled = compileSketch(code, 'arduino-uno');
  assert.equal(compiled.ok, true);
  assert.ok(compiled.hexLines.length >= 3);
});

test('Real ElectroLab board targets ATmega328P-PU 16 MHz and tracks live LCD, Matrix, NeoPixel, Servo & Stepper peripherals', () => {
  const showcase = SKETCH_PRESETS.find((p) => p.id === 'electrolab-showcase')!;
  const compiled = compileSketch(showcase.code, 'electrolab');
  assert.equal(compiled.ok, true);
  assert.equal(compiled.clockMHz, 16);
  assert.match(compiled.mcu, /ATmega328P-PU/);
  assert.equal(compiled.flashMaxBytes, 32256);
  assert.equal(compiled.sramMaxBytes, 2048);

  const trace = traceCode(showcase.code, 'electrolab', DEFAULT_BOARD_INPUTS, 1);
  assert.equal(trace.errors.length, 0);
  const last = trace.steps[trace.steps.length - 1];
  assert.equal(last.peripherals.lcd[0], 'ElectroLab Live!');
  assert.equal(last.peripherals.lcd[1], 'Smile + Gold LED');
  assert.equal(last.peripherals.matrixIcon, 'smile');
  assert.deepEqual(last.peripherals.rgbLed, [40, 230, 110]);
  assert.deepEqual(last.peripherals.neoPixel, [255, 160, 0]);

  const robotics = SKETCH_PRESETS.find((p) => p.id === 'electrolab-robotics')!;
  const roboTrace = traceCode(robotics.code, 'electrolab', DEFAULT_BOARD_INPUTS, 1);
  const roboLast = roboTrace.steps[roboTrace.steps.length - 1];
  assert.equal(roboLast.peripherals.servoAngle, 150);
  assert.equal(roboLast.peripherals.stepperAngle, 180);
  assert.equal(roboLast.peripherals.rtcTime, '14:30:00');
  assert.equal(roboLast.peripherals.sdLastFile, 'sonar.csv');
  assert.ok(roboLast.peripherals.ultrasonicCm !== null && roboLast.peripherals.ultrasonicCm > 0);
  assert.equal(roboLast.peripherals.lcd[1], `Dist: ${roboLast.peripherals.ultrasonicCm} cm`);
});

test('parseIntelHex decodes data records into 128-byte aligned ATmega328P flash pages', () => {
  const bytes = parseIntelHex([
    ':040000000C9434002E',
    ':00000001FF',
  ]);
  assert.equal(bytes.length, 128);
  assert.equal(bytes[0], 0x0c);
  assert.equal(bytes[1], 0x94);
  assert.equal(bytes[2], 0x34);
  assert.equal(bytes[3], 0x00);
  assert.equal(bytes[4], 0xff);
});

test('prepareSketchForHexi inlines pure Wire.h ElectroLab shim when ElectroLab.h is included', () => {
  const tree = SKETCH_PRESETS.find((p) => p.id === 'electrolab-christmas-tree')!;
  const prepared = prepareSketchForHexi(tree.code);
  assert.ok(!prepared.sketch.includes('#include <ElectroLab.h>'));
  assert.ok(prepared.sketch.includes('#include <Wire.h>'));
  assert.ok(prepared.sketch.includes('inline void matrixPixel'));
  assert.ok(prepared.lineOffset > 20);
});

function createMockStk500Port(opts: {
  expectedBaud: number;
  failInitialOpenCount?: number;
  rejectRts?: boolean;
  ignoreFirstSyncCount?: number;
  injectPreSyncNoise?: boolean;
}): SerialPortLike & { flashMemory: Uint8Array } {
  const flashMemory = new Uint8Array(256).fill(0xff);
  let currentWordAddr = 0;
  let openAttempts = 0;
  let currentBaud = 0;
  let syncCalls = 0;
  let rxQueue: number[] = [];
  let controllerRef: ReadableStreamDefaultController<Uint8Array> | null = null;

  const pushBytes = (bytes: number[]) => {
    if (controllerRef) {
      controllerRef.enqueue(new Uint8Array(bytes));
    }
  };

  const handleIncoming = (chunk: Uint8Array) => {
    if (currentBaud !== opts.expectedBaud) return;
    for (const b of chunk) rxQueue.push(b);

    while (rxQueue.length > 0) {
      const cmd = rxQueue[0];
      if (cmd === 0x30) {
        if (rxQueue.length < 2) return;
        rxQueue.splice(0, 2);
        syncCalls += 1;
        if (syncCalls <= (opts.ignoreFirstSyncCount ?? 0)) continue;
        if (opts.injectPreSyncNoise && syncCalls === (opts.ignoreFirstSyncCount ?? 0) + 1) {
          pushBytes([0x00, 0x14, 0x10]);
        } else {
          pushBytes([0x14, 0x10]);
        }
      } else if (cmd === 0x50 || cmd === 0x51) {
        if (rxQueue.length < 2) return;
        rxQueue.splice(0, 2);
        pushBytes([0x14, 0x10]);
      } else if (cmd === 0x55) {
        if (rxQueue.length < 4) return;
        currentWordAddr = rxQueue[1] | (rxQueue[2] << 8);
        rxQueue.splice(0, 4);
        pushBytes([0x14, 0x10]);
      } else if (cmd === 0x64) {
        if (rxQueue.length < 5) return;
        const len = (rxQueue[1] << 8) | rxQueue[2];
        if (rxQueue.length < 5 + len) return;
        const data = rxQueue.slice(4, 4 + len);
        rxQueue.splice(0, 5 + len);
        const byteAddr = currentWordAddr << 1;
        flashMemory.set(data, byteAddr);
        pushBytes([0x14, 0x10]);
      } else if (cmd === 0x74) {
        if (rxQueue.length < 5) return;
        const len = (rxQueue[1] << 8) | rxQueue[2];
        rxQueue.splice(0, 5);
        const byteAddr = currentWordAddr << 1;
        const slice = Array.from(flashMemory.subarray(byteAddr, byteAddr + len));
        pushBytes([0x14, ...slice, 0x10]);
      } else if (cmd === 0x75) {
        if (rxQueue.length < 2) return;
        rxQueue.splice(0, 2);
        // ATmega328P signature: 0x1E 0x95 0x0F
        pushBytes([0x14, 0x1e, 0x95, 0x0f, 0x10]);
      } else {
        rxQueue.shift();
      }
    }
  };

  let readable: ReadableStream<Uint8Array> | null = null;
  let writable: WritableStream<Uint8Array> | null = null;

  return {
    flashMemory,
    get readable() {
      return readable;
    },
    get writable() {
      return writable;
    },
    getInfo() {
      return { usbVendorId: 0x1a86, usbProductId: 0x7523 };
    },
    async setSignals(signals) {
      if (opts.rejectRts && signals.requestToSend !== undefined) {
        throw new Error('RTS unsupported on driver');
      }
    },
    async open({ baudRate }) {
      openAttempts += 1;
      if (openAttempts <= (opts.failInitialOpenCount ?? 0)) {
        const err = new Error('Failed to open serial port');
        err.name = 'NetworkError';
        throw err;
      }
      currentBaud = baudRate;
      syncCalls = 0;
      rxQueue = [];
      readable = new ReadableStream<Uint8Array>({
        start(controller) {
          controllerRef = controller;
        },
        cancel() {
          controllerRef = null;
        },
      });
      writable = new WritableStream<Uint8Array>({
        write(chunk) {
          handleIncoming(chunk);
        },
      });
    },
    async close() {
      readable = null;
      writable = null;
      controllerRef = null;
    },
  };
}

test('flashViaWebSerial syncs cleanly with pre-sync noise, ChromeOS open retries, signature read, and auto-baud 57600 fallback', async () => {
  const originalSerialDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serial');
  const mockPort = createMockStk500Port({
    expectedBaud: 57600,
    failInitialOpenCount: 1,
    rejectRts: true,
    ignoreFirstSyncCount: 2,
    injectPreSyncNoise: true,
  });

  Object.defineProperty(navigator, 'serial', {
    configurable: true,
    value: {
      requestPort: async () => mockPort,
      getPorts: async () => [mockPort],
    },
  });

  try {
    const events: string[] = [];
    const logs: string[] = [];
    const res = await flashViaWebSerial(
      [':040000000C9434002E', ':00000001FF'],
      'electrolab',
      0, // Auto: tries 115200 first, then falls back to 57600
      (ev) => events.push(`${ev.phase}:${ev.percent}`),
      { port: mockPort, onLog: (line) => logs.push(line) }
    );

    assert.equal(res.ok, true, res.message);
    assert.match(res.message, /57600 baud/);
    assert.equal(mockPort.flashMemory[0], 0x0c);
    assert.equal(mockPort.flashMemory[1], 0x94);
    assert.equal(mockPort.flashMemory[2], 0x34);
    assert.equal(mockPort.flashMemory[3], 0x00);
    assert.ok(events.includes('done:100'));
    assert.ok(logs.some((l) => l.includes('ATmega328P')));
  } finally {
    if (originalSerialDescriptor) {
      Object.defineProperty(navigator, 'serial', originalSerialDescriptor);
    } else {
      delete (navigator as unknown as Record<string, unknown>).serial;
    }
  }
});

test('dcMotorRun codegen emits quoted string direction and classifies iframe/ChromeOS USB errors', async () => {
  const { classifyUsbError } = await import('./webSerial');
  const { code } = blocksToCode(
    {
      globals: [],
      setup: [],
      loop: [{ id: 'm1', kind: 'dcMotor', channel: '1', dir: 'FWD', speed: '200' }],
    },
    'electrolab'
  );
  assert.match(code, /dcMotorRun\(1, "FWD", 200\);/);

  const secErr = new Error('Access to the feature "serial" is disallowed by permissions policy');
  secErr.name = 'SecurityError';
  assert.match(classifyUsbError(secErr, 'electrolab'), /full Chrome tab/i);

  const netErr = new Error('Failed to open serial port');
  netErr.name = 'NetworkError';
  assert.match(classifyUsbError(netErr, 'electrolab'), /ElectroLab USB port/i);
});





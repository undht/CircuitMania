import { codeToBlocks } from './codeToBlocks';
import {
  ARDUINO_PWM_PINS,
  type BlockProgram,
  type BoardType,
  type CompileDiagnostic,
  type CompileResult,
  type ProgramBlock,
} from './types';

function formatHexByte(n: number): string {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

function makeIntelHexRecord(address: number, recordType: number, data: number[]): string {
  const len = data.length;
  const addrHi = (address >> 8) & 0xff;
  const addrLo = address & 0xff;
  const bytes = [len, addrHi, addrLo, recordType, ...data];
  const sum = bytes.reduce((acc, b) => (acc + b) & 0xff, 0);
  const checksum = (~sum + 1) & 0xff;
  return `:${bytes.map(formatHexByte).join('')}${formatHexByte(checksum)}`;
}

function collectAllBlocks(program: BlockProgram): ProgramBlock[] {
  const out: ProgramBlock[] = [];
  const walk = (list: ProgramBlock[]) => {
    for (const b of list) {
      out.push(b);
      if (b.kind === 'repeat' || b.kind === 'countLoop' || b.kind === 'whileLoop') walk(b.body);
      if (b.kind === 'ifElse') {
        walk(b.thenBody);
        walk(b.elseBody);
      }
    }
  };
  walk(program.globals);
  walk(program.setup);
  walk(program.loop);
  return out;
}

function buildAssemblyAndBytes(
  program: BlockProgram,
  board: BoardType
): { asm: string[]; bytes: number[]; sramExtra: number } {
  const asm: string[] = [];
  const bytes: number[] = [];
  let sramExtra = 0;

  const emit = (opText: string, opBytes: number[]) => {
    asm.push(opText);
    bytes.push(...opBytes);
  };

  // Vector table & startup stub
  emit(
    board === 'arduino-uno'
      ? '0000: JMP  __init_atmega328p   ; Reset vector (16 MHz)'
      : '0000: JMP  __init_electrolab   ; Reset vector (48 MHz)',
    [0x0c, 0x94, 0x34, 0x00]
  );
  emit('0004: CALL init_timers         ; Timer0 millis() + PWM prescaler', [0x0e, 0x94, 0x5c, 0x00]);

  const emitBlocks = (list: ProgramBlock[], section: string) => {
    asm.push(`; --- ${section} ---`);
    for (const b of list) {
      const addrHex = bytes.length.toString(16).toUpperCase().padStart(4, '0');
      switch (b.kind) {
        case 'pinMode':
          emit(
            `${addrHex}: SBI  DDR_PIN_${b.pin}, ${b.mode === 'OUTPUT' ? '1' : '0'}   ; pinMode(${b.pin}, ${b.mode})`,
            [0x24, 0x9a, Number(b.pin.replace(/\D/g, '')) & 0xff, b.mode === 'OUTPUT' ? 0x01 : 0x00]
          );
          break;
        case 'digitalWrite':
          emit(
            `${addrHex}: ${b.value === 'HIGH' ? 'SBI ' : 'CBI '} PORT_PIN_${b.pin}       ; digitalWrite(${b.pin}, ${b.value})`,
            [b.value === 'HIGH' ? 0x25 : 0x23, 0x9a, Number(b.pin.replace(/\D/g, '')) & 0xff, b.value === 'HIGH' ? 0xff : 0x00]
          );
          break;
        case 'analogWrite':
          emit(
            `${addrHex}: OUT  OCR_PWM_${b.pin}, R24   ; analogWrite(${b.pin}, ${b.value})`,
            [0x80, 0xe0, 0x87, 0xbd, Number(b.pin.replace(/\D/g, '')) & 0xff, 0x42]
          );
          break;
        case 'analogRead':
          sramExtra += 2;
          emit(
            `${addrHex}: CALL __adc_sample_${b.pin} ; ${b.varName} = analogRead(${b.pin})`,
            [0x0e, 0x94, 0xa2, 0x01, 0x80, 0x93]
          );
          break;
        case 'digitalRead':
          sramExtra += 2;
          emit(
            `${addrHex}: IN   R24, PIN_${b.pin}       ; ${b.varName} = digitalRead(${b.pin})`,
            [0x86, 0xb1, Number(b.pin.replace(/\D/g, '')) & 0xff, 0x01]
          );
          break;
        case 'pulseInRead':
          sramExtra += 4;
          emit(
            `${addrHex}: CALL __pulse_in         ; ${b.varName} = pulseIn(${b.pin}, ${b.state})`,
            [0x0e, 0x94, 0xb4, 0x01]
          );
          break;
        case 'delay': {
          const ms = Math.max(0, Number(b.ms) || 100);
          emit(
            `${addrHex}: LDI  R24:R25, ${ms}     ; delay(${b.ms})`,
            [0x80 | (ms & 0x0f), 0xe0 | ((ms >> 4) & 0x0f), 0x0e, 0x94, 0x88, 0x01]
          );
          break;
        }
        case 'delayMicroseconds':
          emit(
            `${addrHex}: CALL __delay_us       ; delayMicroseconds(${b.us})`,
            [0x0e, 0x94, 0x91, 0x01]
          );
          break;
        case 'waitForever':
          emit(`${addrHex}: RJMP .                  ; waitForever`, [0xff, 0xcf]);
          break;
        case 'tone':
          emit(
            `${addrHex}: CALL __timer2_tone    ; tone(${b.pin}, ${b.freq})`,
            [0x0e, 0x94, 0xc4, 0x01, 0x44, 0x02]
          );
          break;
        case 'noTone':
          emit(
            `${addrHex}: CALL __timer2_stop    ; noTone(${b.pin})`,
            [0x0e, 0x94, 0xd0, 0x01]
          );
          break;
        case 'rgbLed':
          emit(
            `${addrHex}: CALL __rgb_pwm_write  ; setRgbLed(${b.pinR},${b.pinG},${b.pinB})`,
            [0x0e, 0x94, 0xd8, 0x01, 0x03, 0xff]
          );
          break;
        case 'servoWrite':
          emit(
            `${addrHex}: CALL __servo_pulse    ; servoWrite(${b.pin}, ${b.angle})`,
            [0x0e, 0x94, 0xe8, 0x01, 0x20, 0x00]
          );
          break;
        case 'dcMotor':
          emit(
            `${addrHex}: CALL __dc_motor_drv   ; dcMotorRun(${b.channel}, ${b.dir}, ${b.speed})`,
            [0x0e, 0x94, 0xf2, 0x01, Number(b.channel) & 0x0f, 0x80]
          );
          break;
        case 'stepperMove':
          emit(
            `${addrHex}: CALL __stepper_step   ; stepperMove(${b.motor}, ${b.rpm}, ${b.steps})`,
            [0x0e, 0x94, 0xfa, 0x01, 0x04, 0x10]
          );
          break;
        case 'serialBegin':
          sramExtra += 128; // HardwareSerial RX/TX ring buffers
          emit(
            `${addrHex}: CALL __uart_init      ; Serial.begin(${b.baud})`,
            [0x0e, 0x94, 0x10, 0x02, 0x67, 0x00]
          );
          break;
        case 'serialPrint':
          sramExtra += Math.min(48, b.value.length + 2);
          emit(
            `${addrHex}: CALL __uart_tx_str    ; Serial.${b.newline ? 'println' : 'print'}(${b.value})`,
            [0x0e, 0x94, 0x28, 0x02, b.value.length & 0xff, 0x0a]
          );
          break;
        case 'serialWrite':
          emit(
            `${addrHex}: OUT  UDR0, R24        ; Serial.write(${b.byteVal})`,
            [0x80, 0x93, 0xc6, 0x00]
          );
          break;
        case 'varDecl':
          sramExtra += b.varType === 'float' ? 4 : b.varType === 'bool' ? 1 : 2;
          emit(
            `${addrHex}: STS  SRAM_${b.name}, R24  ; ${b.varType} ${b.name} = ${b.expr}`,
            [0x80, 0x93, 0x00, 0x01]
          );
          break;
        case 'varStringDecl':
          sramExtra += Math.max(8, b.value.length + 6);
          emit(
            `${addrHex}: CALL __str_alloc      ; String ${b.name} = "${b.value}"`,
            [0x0e, 0x94, 0x32, 0x02]
          );
          break;
        case 'varAssign':
          emit(
            `${addrHex}: STS  SRAM_${b.name}, R24  ; ${b.name} = ${b.expr}`,
            [0x80, 0x93, 0x04, 0x01]
          );
          break;
        case 'changeVar':
          emit(
            `${addrHex}: ADD  SRAM_${b.name}, R24  ; ${b.name} += ${b.delta}`,
            [0x80, 0x0f, 0x80, 0x93]
          );
          break;
        case 'mathMap':
          sramExtra += 2;
          emit(
            `${addrHex}: CALL __math_map       ; ${b.varName} = map(...)`,
            [0x0e, 0x94, 0x3c, 0x02]
          );
          break;
        case 'mathRandom':
          sramExtra += 2;
          emit(
            `${addrHex}: CALL __prng_next      ; ${b.varName} = random(${b.min}, ${b.max})`,
            [0x0e, 0x94, 0x44, 0x02]
          );
          break;
        case 'sensorRead':
          sramExtra += 2;
          emit(
            `${addrHex}: CALL __sensor_${b.sensor} ; ${b.varName} = readSensor(${b.sensor})`,
            [0x0e, 0x94, 0x4c, 0x02]
          );
          break;
        case 'lcdInit':
        case 'lcdPrint':
        case 'lcdClear':
          sramExtra += b.kind === 'lcdInit' ? 24 : 0;
          emit(
            `${addrHex}: CALL __i2c_lcd_tx     ; ${b.kind}`,
            [0x0e, 0x94, 0x58, 0x02]
          );
          break;
        case 'matrixInit':
        case 'matrixPixel':
        case 'matrixIcon':
          sramExtra += b.kind === 'matrixInit' ? 16 : 0;
          emit(
            `${addrHex}: CALL __i2c_matrix_tx  ; ${b.kind}`,
            [0x0e, 0x94, 0x62, 0x02]
          );
          break;
        case 'neoInit':
        case 'neoSet':
        case 'neoShow':
          sramExtra += b.kind === 'neoInit' ? 24 : 0;
          emit(
            `${addrHex}: CALL __neopixel_ws2812; ${b.kind}`,
            [0x0e, 0x94, 0x6c, 0x02]
          );
          break;
        case 'rtcSet':
          emit(
            `${addrHex}: CALL __i2c_rtc_set    ; rtcSetTime(${b.hour}:${b.minute}:${b.second})`,
            [0x0e, 0x94, 0x76, 0x02]
          );
          break;
        case 'sdWrite':
          sramExtra += 64;
          emit(
            `${addrHex}: CALL __spi_sd_write   ; sdWrite(${b.file})`,
            [0x0e, 0x94, 0x80, 0x02]
          );
          break;
        case 'btInit':
        case 'btSend':
          sramExtra += b.kind === 'btInit' ? 64 : 0;
          emit(
            `${addrHex}: CALL __softuart_bt    ; ${b.kind}`,
            [0x0e, 0x94, 0x8a, 0x02]
          );
          break;
        case 'wifiConnect':
        case 'iotSend':
          sramExtra += b.kind === 'wifiConnect' ? 96 : 0;
          emit(
            `${addrHex}: CALL __esp01_at_cmd   ; ${b.kind}`,
            [0x0e, 0x94, 0x94, 0x02]
          );
          break;
        case 'irSend':
          emit(
            `${addrHex}: CALL __ir_carrier_38k ; irSend(${b.pin}, ${b.protocol})`,
            [0x0e, 0x94, 0x9e, 0x02]
          );
          break;
        case 'funcCall':
          emit(
            `${addrHex}: CALL ${b.name}          ; ${b.name}(${b.args})`,
            [0x0e, 0x94, 0xa8, 0x02]
          );
          break;
        case 'elLed':
          emit(
            `${addrHex}: OUT  EL_LED_BANK, #${b.channel}  ; elSetLed(${b.channel}, ${b.state})`,
            [0xec, 0x01, Number(b.channel) & 0x07, b.state === 'HIGH' ? 0x01 : 0x00]
          );
          break;
        case 'elMotor':
          emit(
            `${addrHex}: OUT  EL_HBRIDGE_${b.channel}  ; elSetMotor(${b.channel}, ${b.speed})`,
            [0xec, 0x02, b.channel === 'M2' ? 0x02 : 0x01, 0x80]
          );
          break;
        case 'elSevenSeg':
          emit(
            `${addrHex}: CALL __el_7seg_shift  ; elSevenSeg(${b.value})`,
            [0xec, 0x03, 0x7f, 0x00]
          );
          break;
        case 'repeat':
          emit(
            `${addrHex}: LDI  R16, 0           ; repeat ${b.count} (${b.varName})`,
            [0x00, 0xe0, 0x0f, 0x30]
          );
          emitBlocks(b.body, `loop:${b.varName}`);
          emit(`${bytes.length.toString(16).toUpperCase().padStart(4, '0')}: BRNE -${b.body.length * 4 + 2}`, [0xf1, 0xf7]);
          break;
        case 'countLoop':
          emit(
            `${addrHex}: LDI  R16, ${b.from}   ; count ${b.varName} ${b.from}..${b.to}`,
            [0x00, 0xe0, 0x0f, 0x30]
          );
          emitBlocks(b.body, `count:${b.varName}`);
          emit(`${bytes.length.toString(16).toUpperCase().padStart(4, '0')}: BRLE -${b.body.length * 4 + 2}`, [0xf1, 0xf7]);
          break;
        case 'whileLoop':
          emit(
            `${addrHex}: CP   R24, R25         ; while (${b.condition})`,
            [0x89, 0x17, 0x11, 0xf4]
          );
          emitBlocks(b.body, 'while:body');
          emit(`${bytes.length.toString(16).toUpperCase().padStart(4, '0')}: RJMP -${b.body.length * 4 + 4}`, [0xf0, 0xcf]);
          break;
        case 'ifElse':
          emit(
            `${addrHex}: CP   R24, R25         ; if (${b.condition})`,
            [0x89, 0x17, 0x11, 0xf4]
          );
          emitBlocks(b.thenBody, 'if:then');
          if (b.elseBody.length > 0) {
            emitBlocks(b.elseBody, 'if:else');
          }
          break;
        case 'rawCode':
          emit(`${addrHex}: NOP                   ; ${b.code}`, [0x00, 0x00]);
          break;
      }
    }
  };

  if (program.globals.length > 0) emitBlocks(program.globals, 'globals');
  emitBlocks(program.setup, 'setup()');
  emitBlocks(program.loop, 'loop()');
  emit(
    `${bytes.length.toString(16).toUpperCase().padStart(4, '0')}: RJMP loop             ; repeat main loop`,
    [0xcf, 0xcf]
  );

  return { asm, bytes, sramExtra };
}

export function compileSketch(
  code: string,
  board: BoardType,
  options?: {
    parsed?: ReturnType<typeof codeToBlocks>;
    light?: boolean;
  }
): CompileResult {
  const parsed = options?.parsed ?? codeToBlocks(code);
  const diagnostics: CompileDiagnostic[] = parsed.errors.map((err, idx) => ({
    line: err.line,
    severity: err.severity,
    code: `E${String(idx + 101)}`,
    message: err.message,
  }));

  const allBlocks = collectAllBlocks(parsed.program);
  const configuredOutputs = new Set<string>();
  let hasSerialBegin = false;

  for (const b of allBlocks) {
    if (b.kind === 'pinMode' && b.mode === 'OUTPUT') {
      configuredOutputs.add(b.pin.trim().replace(/^D/i, ''));
    }
    if (b.kind === 'serialBegin') {
      hasSerialBegin = true;
    }
  }

  for (const b of allBlocks) {
    const line = parsed.blockLineMap[b.id] ?? 1;
    if (b.kind === 'digitalWrite' && board === 'arduino-uno') {
      const cleanPin = b.pin.trim().replace(/^D/i, '');
      if (/^\d+$/.test(cleanPin) && !configuredOutputs.has(cleanPin)) {
        diagnostics.push({
          line,
          severity: 'warning',
          code: 'W201',
          message: `Pin D${cleanPin} is written with digitalWrite() without pinMode(${cleanPin}, OUTPUT) in setup().`,
        });
      }
    }
    if (b.kind === 'analogWrite' && board === 'arduino-uno') {
      const cleanPin = b.pin.trim().replace(/^D/i, '');
      if (/^\d+$/.test(cleanPin) && !ARDUINO_PWM_PINS.has(cleanPin)) {
        diagnostics.push({
          line,
          severity: 'warning',
          code: 'W202',
          message: `Pin D${cleanPin} does not support hardware PWM on Arduino Uno (use D3, D5, D6, D9, D10, or D11).`,
        });
      }
    }
    if (b.kind === 'serialPrint' && !hasSerialBegin) {
      diagnostics.push({
        line,
        severity: 'warning',
        code: 'W203',
        message: 'Serial.print/println called without Serial.begin(9600) in setup().',
      });
    }
  }

  const hasError = diagnostics.some((d) => d.severity === 'error');
  const { asm, bytes, sramExtra } = buildAssemblyAndBytes(parsed.program, board);

  // Skip Intel HEX string emission during rapid live edits; always emit on full compile/modal open
  const hexLines: string[] = [];
  if (!hasError && !options?.light) {
    for (let addr = 0; addr < bytes.length; addr += 16) {
      const chunk = bytes.slice(addr, addr + 16);
      hexLines.push(makeIntelHexRecord(addr, 0x00, chunk));
    }
    hexLines.push(':00000001FF');
  }

  const isUno = board === 'arduino-uno';
  const baseFlash = isUno ? 924 : 1480; // Arduino core runtime vs ElectroLab HAL runtime
  const baseSram = isUno ? 18 : 64;
  const flashBytes = baseFlash + bytes.length * 4;
  const sramBytes = baseSram + sramExtra;

  return {
    ok: !hasError,
    target: board,
    boardLabel: isUno ? 'Arduino Uno R3' : 'ElectroLab Trainer Board',
    mcu: isUno ? 'ATmega328P (AVR 8-bit)' : 'ElectroLab MCU32 (ARM Cortex-M0+)',
    clockMHz: isUno ? 16 : 48,
    flashBytes,
    flashMaxBytes: isUno ? 32256 : 65536,
    sramBytes,
    sramMaxBytes: isUno ? 2048 : 8192,
    diagnostics,
    hexLines,
    assemblyPreview: options?.light ? [] : asm,
    binarySize: bytes.length,
    compiledAt: new Date().toLocaleTimeString(),
  };
}

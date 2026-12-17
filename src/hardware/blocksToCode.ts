import type { BoardType, ProgramBlock, BlockProgram } from './types';

export interface CodeGenResult {
  code: string;
  blockLineMap: Record<string, number>;
  lineBlockMap: Record<number, string>;
}

function normalizePinCode(pin: string): string {
  const trimmed = pin.trim();
  if (/^D(\d+)$/i.test(trimmed)) {
    return trimmed.slice(1);
  }
  return trimmed;
}

function quoteIfNeeded(raw: string): string {
  const t = raw.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t;
  }
  return `"${t.replace(/"/g, '\\"')}"`;
}

function formatBlockLines(
  block: ProgramBlock,
  indent: string,
  lines: string[],
  blockLineMap: Record<string, number>,
  lineBlockMap: Record<number, string>
): void {
  const pushLine = (text: string, recordId?: string) => {
    const lineNo = lines.length + 1;
    lines.push(text);
    if (recordId) {
      blockLineMap[recordId] = lineNo;
      lineBlockMap[lineNo] = recordId;
    }
  };

  switch (block.kind) {
    case 'pinMode':
      pushLine(`${indent}pinMode(${normalizePinCode(block.pin)}, ${block.mode});`, block.id);
      break;
    case 'digitalWrite':
      pushLine(`${indent}digitalWrite(${normalizePinCode(block.pin)}, ${block.value});`, block.id);
      break;
    case 'analogWrite':
      pushLine(`${indent}analogWrite(${normalizePinCode(block.pin)}, ${block.value});`, block.id);
      break;
    case 'analogRead':
      pushLine(`${indent}int ${block.varName} = analogRead(${block.pin.trim()});`, block.id);
      break;
    case 'digitalRead':
      pushLine(
        `${indent}int ${block.varName} = digitalRead(${normalizePinCode(block.pin)});`,
        block.id
      );
      break;
    case 'pulseInRead':
      pushLine(
        `${indent}long ${block.varName} = pulseIn(${normalizePinCode(block.pin)}, ${block.state});`,
        block.id
      );
      break;
    case 'delay':
      pushLine(`${indent}delay(${block.ms});`, block.id);
      break;
    case 'delayMicroseconds':
      pushLine(`${indent}delayMicroseconds(${block.us});`, block.id);
      break;
    case 'waitForever':
      pushLine(`${indent}while (true) { delay(100); }`, block.id);
      break;
    case 'tone':
      if (block.duration && block.duration.trim() !== '' && block.duration.trim() !== '0') {
        pushLine(
          `${indent}tone(${normalizePinCode(block.pin)}, ${block.freq}, ${block.duration});`,
          block.id
        );
      } else {
        pushLine(`${indent}tone(${normalizePinCode(block.pin)}, ${block.freq});`, block.id);
      }
      break;
    case 'noTone':
      pushLine(`${indent}noTone(${normalizePinCode(block.pin)});`, block.id);
      break;
    case 'rgbLed':
      pushLine(
        `${indent}setRgbLed(${normalizePinCode(block.pinR)}, ${normalizePinCode(block.pinG)}, ${normalizePinCode(block.pinB)}, ${block.r}, ${block.g}, ${block.b});`,
        block.id
      );
      break;
    case 'servoWrite':
      pushLine(`${indent}servoWrite(${normalizePinCode(block.pin)}, ${block.angle});`, block.id);
      break;
    case 'dcMotor':
      pushLine(
        `${indent}dcMotorRun(${block.channel}, "${block.dir}", ${block.speed});`,
        block.id
      );
      break;
    case 'stepperMove':
      pushLine(
        `${indent}stepperMove(${block.motor}, ${block.rpm}, ${block.steps});`,
        block.id
      );
      break;
    case 'serialBegin':
      pushLine(`${indent}Serial.begin(${block.baud});`, block.id);
      break;
    case 'serialPrint':
      pushLine(
        `${indent}Serial.${block.newline ? 'println' : 'print'}(${block.value});`,
        block.id
      );
      break;
    case 'serialWrite':
      pushLine(`${indent}Serial.write(${block.byteVal});`, block.id);
      break;
    case 'varDecl':
      pushLine(`${indent}${block.varType} ${block.name} = ${block.expr};`, block.id);
      break;
    case 'varStringDecl':
      pushLine(`${indent}String ${block.name} = ${quoteIfNeeded(block.value)};`, block.id);
      break;
    case 'varAssign':
      pushLine(`${indent}${block.name} = ${block.expr};`, block.id);
      break;
    case 'changeVar':
      pushLine(`${indent}${block.name} += ${block.delta};`, block.id);
      break;
    case 'mathMap':
      pushLine(
        `${indent}int ${block.varName} = map(${block.value}, ${block.inMin}, ${block.inMax}, ${block.outMin}, ${block.outMax});`,
        block.id
      );
      break;
    case 'mathRandom':
      pushLine(
        `${indent}int ${block.varName} = random(${block.min}, ${block.max});`,
        block.id
      );
      break;
    case 'sensorRead': {
      const p1 = normalizePinCode(block.pin);
      const args = block.pin2 ? `${p1}, ${normalizePinCode(block.pin2)}` : p1;
      pushLine(`${indent}int ${block.varName} = readSensor("${block.sensor}", ${args});`, block.id);
      break;
    }
    case 'lcdInit':
      pushLine(`${indent}lcdInit(${block.cols}, ${block.rows}, ${block.addr});`, block.id);
      break;
    case 'lcdPrint':
      pushLine(`${indent}lcdPrint(${block.col}, ${block.row}, ${block.text});`, block.id);
      break;
    case 'lcdClear':
      pushLine(`${indent}lcdClear();`, block.id);
      break;
    case 'matrixInit':
      pushLine(`${indent}matrixInit(${block.addr});`, block.id);
      break;
    case 'matrixPixel':
      pushLine(`${indent}matrixPixel(${block.x}, ${block.y}, ${block.state});`, block.id);
      break;
    case 'matrixIcon':
      pushLine(`${indent}matrixIcon("${block.icon}");`, block.id);
      break;
    case 'neoInit':
      pushLine(`${indent}neoInit(${normalizePinCode(block.pin)}, ${block.count});`, block.id);
      break;
    case 'neoSet':
      pushLine(`${indent}neoSetPixel(${block.index}, ${block.r}, ${block.g}, ${block.b});`, block.id);
      break;
    case 'neoShow':
      pushLine(`${indent}neoAction("${block.action}");`, block.id);
      break;
    case 'rtcSet':
      pushLine(`${indent}rtcSetTime(${block.hour}, ${block.minute}, ${block.second});`, block.id);
      break;
    case 'sdWrite':
      pushLine(`${indent}sdWrite(${quoteIfNeeded(block.file)}, ${block.text});`, block.id);
      break;
    case 'btInit':
      pushLine(
        `${indent}btBegin(${normalizePinCode(block.rx)}, ${normalizePinCode(block.tx)}, ${block.baud});`,
        block.id
      );
      break;
    case 'btSend':
      pushLine(`${indent}btSend(${block.text});`, block.id);
      break;
    case 'wifiConnect':
      pushLine(`${indent}wifiConnect(${quoteIfNeeded(block.ssid)}, ${quoteIfNeeded(block.pass)});`, block.id);
      break;
    case 'iotSend':
      pushLine(
        `${indent}iotSend("${block.service}", ${quoteIfNeeded(block.field)}, ${block.value});`,
        block.id
      );
      break;
    case 'irSend':
      pushLine(
        `${indent}irSend(${normalizePinCode(block.pin)}, "${block.protocol}", ${block.code});`,
        block.id
      );
      break;
    case 'funcCall':
      pushLine(`${indent}${block.name}(${block.args});`, block.id);
      break;
    case 'elLed':
      pushLine(`${indent}elSetLed(${block.channel}, ${block.state});`, block.id);
      break;
    case 'elMotor': {
      const chNum = block.channel === 'M2' ? '2' : '1';
      pushLine(`${indent}elSetMotor(${chNum}, ${block.speed});`, block.id);
      break;
    }
    case 'elSevenSeg':
      pushLine(`${indent}elSevenSeg(${block.value});`, block.id);
      break;
    case 'repeat': {
      const v = block.varName || 'i';
      pushLine(`${indent}for (int ${v} = 0; ${v} < ${block.count}; ${v}++) {`, block.id);
      for (const child of block.body) {
        formatBlockLines(child, `${indent}  `, lines, blockLineMap, lineBlockMap);
      }
      pushLine(`${indent}}`);
      break;
    }
    case 'countLoop': {
      const v = block.varName || 'i';
      pushLine(
        `${indent}for (int ${v} = ${block.from}; ${v} <= ${block.to}; ${v} += ${block.step}) {`,
        block.id
      );
      for (const child of block.body) {
        formatBlockLines(child, `${indent}  `, lines, blockLineMap, lineBlockMap);
      }
      pushLine(`${indent}}`);
      break;
    }
    case 'whileLoop': {
      pushLine(`${indent}while (${block.condition}) {`, block.id);
      for (const child of block.body) {
        formatBlockLines(child, `${indent}  `, lines, blockLineMap, lineBlockMap);
      }
      pushLine(`${indent}}`);
      break;
    }
    case 'ifElse': {
      pushLine(`${indent}if (${block.condition}) {`, block.id);
      for (const child of block.thenBody) {
        formatBlockLines(child, `${indent}  `, lines, blockLineMap, lineBlockMap);
      }
      if (block.elseBody.length > 0) {
        pushLine(`${indent}} else {`);
        for (const child of block.elseBody) {
          formatBlockLines(child, `${indent}  `, lines, blockLineMap, lineBlockMap);
        }
      }
      pushLine(`${indent}}`);
      break;
    }
    case 'rawCode': {
      const rawLines = block.code.split('\n');
      rawLines.forEach((raw, idx) => {
        pushLine(`${indent}${raw.trim()}`, idx === 0 ? block.id : undefined);
      });
      break;
    }
  }
}

export function blocksToCode(program: BlockProgram, board: BoardType): CodeGenResult {
  const lines: string[] = [];
  const blockLineMap: Record<string, number> = {};
  const lineBlockMap: Record<number, string> = {};

  if (board === 'electrolab') {
    lines.push('#include <ElectroLab.h>');
    lines.push('');
  }

  if (program.globals.length > 0) {
    for (const block of program.globals) {
      formatBlockLines(block, '', lines, blockLineMap, lineBlockMap);
    }
    lines.push('');
  }

  lines.push('void setup() {');
  for (const block of program.setup) {
    formatBlockLines(block, '  ', lines, blockLineMap, lineBlockMap);
  }
  lines.push('}');
  lines.push('');
  lines.push('void loop() {');
  for (const block of program.loop) {
    formatBlockLines(block, '  ', lines, blockLineMap, lineBlockMap);
  }
  lines.push('}');

  return {
    code: lines.join('\n'),
    blockLineMap,
    lineBlockMap,
  };
}

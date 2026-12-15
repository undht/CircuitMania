import type {
  BlockProgram,
  DcMotorDir,
  DigitalLevel,
  IotServiceKind,
  IrProtocolKind,
  MatrixIconKind,
  MotorChannel,
  NeoActionKind,
  ParseError,
  PinModeValue,
  ProgramBlock,
  SensorKind,
  VarType,
} from './types';

export interface CodeParseResult {
  program: BlockProgram;
  errors: ParseError[];
  blockLineMap: Record<string, number>;
  lineBlockMap: Record<number, string>;
}

interface SourceLine {
  lineNo: number;
  raw: string;
  trimmed: string;
}

let idCounter = 0;
function nextBlockId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${idCounter}`;
}

export function resetBlockIdCounter(): void {
  idCounter = 0;
}

function stripLineComment(line: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    if (ch === "'" && !inDouble && prev !== '\\') inSingle = !inSingle;
    else if (ch === '"' && !inSingle && prev !== '\\') inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i);
    }
  }
  return line;
}

function splitTopLevelArgs(argStr: string): string[] {
  const args: string[] = [];
  let current = '';
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i];
    const prev = i > 0 ? argStr[i - 1] : '';
    if (ch === "'" && !inDouble && prev !== '\\') inSingle = !inSingle;
    else if (ch === '"' && !inSingle && prev !== '\\') inDouble = !inDouble;
    else if (!inSingle && !inDouble) {
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      else if (ch === ')' || ch === ']' || ch === '}') depth--;
      else if (ch === ',' && depth === 0) {
        args.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim().length > 0) args.push(current.trim());
  return args;
}

function normalizeDigitalLevel(raw: string): DigitalLevel {
  const up = raw.trim().toUpperCase();
  if (up === 'HIGH' || up === '1' || up === 'TRUE') return 'HIGH';
  return 'LOW';
}

function normalizePinMode(raw: string): PinModeValue {
  const up = raw.trim().toUpperCase();
  if (up === 'INPUT_PULLUP') return 'INPUT_PULLUP';
  if (up === 'INPUT') return 'INPUT';
  return 'OUTPUT';
}

function parseSingleStatement(stmt: string, lineNo: number, errors: ParseError[]): ProgramBlock | null {
  const s = stmt.trim();
  if (!s || s === ';') return null;

  // Check missing semicolon on regular statement
  if (!s.endsWith(';')) {
    errors.push({
      line: lineNo,
      severity: 'error',
      message: `Missing semicolon ';' at end of statement: "${s}"`,
    });
    return { id: nextBlockId('raw'), kind: 'rawCode', code: s };
  }

  const body = s.slice(0, -1).trim();

  // pinMode(pin, MODE)
  let m = /^pinMode\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length === 2) {
      return {
        id: nextBlockId('pinMode'),
        kind: 'pinMode',
        pin: args[0],
        mode: normalizePinMode(args[1]),
      };
    }
  }

  // digitalWrite(pin, HIGH/LOW)
  m = /^digitalWrite\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length === 2) {
      return {
        id: nextBlockId('digW'),
        kind: 'digitalWrite',
        pin: args[0],
        value: normalizeDigitalLevel(args[1]),
      };
    }
  }

  // analogWrite(pin, val)
  m = /^analogWrite\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length === 2) {
      return {
        id: nextBlockId('anaW'),
        kind: 'analogWrite',
        pin: args[0],
        value: args[1],
      };
    }
  }

  // delay(ms)
  m = /^delay\s*\((.+)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('delay'),
      kind: 'delay',
      ms: m[1].trim(),
    };
  }

  // delayMicroseconds(us)
  m = /^delayMicroseconds\s*\((.+)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('delayUs'),
      kind: 'delayMicroseconds',
      us: m[1].trim(),
    };
  }

  // tone(pin, freq[, duration])
  m = /^tone\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length >= 2) {
      return {
        id: nextBlockId('tone'),
        kind: 'tone',
        pin: args[0],
        freq: args[1],
        duration: args[2] ?? '',
      };
    }
  }

  // noTone(pin)
  m = /^noTone\s*\((.+)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('noTone'),
      kind: 'noTone',
      pin: m[1].trim(),
    };
  }

  // servoWrite(pin, angle)
  m = /^servoWrite\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length === 2) {
      return {
        id: nextBlockId('servo'),
        kind: 'servoWrite',
        pin: args[0],
        angle: args[1],
      };
    }
  }

  // Serial.begin(baud)
  m = /^Serial\.begin\s*\((.+)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('serBeg'),
      kind: 'serialBegin',
      baud: m[1].trim(),
    };
  }

  // Serial.print / Serial.println
  m = /^Serial\.(println|print)\s*\((.*)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('serPrt'),
      kind: 'serialPrint',
      newline: m[1] === 'println',
      value: m[2].trim() || '""',
    };
  }

  // Serial.write(byte)
  m = /^Serial\.write\s*\((.+)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('serWr'),
      kind: 'serialWrite',
      byteVal: m[1].trim(),
    };
  }

  // setRgbLed(pinR, pinG, pinB, r, g, b)
  m = /^setRgbLed\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 6) {
      return {
        id: nextBlockId('rgb'),
        kind: 'rgbLed',
        pinR: a[0],
        pinG: a[1],
        pinB: a[2],
        r: a[3],
        g: a[4],
        b: a[5],
      };
    }
  }

  // dcMotorRun(ch, dir, speed)
  m = /^dcMotorRun\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      const dirRaw = a[1].replace(/['"]/g, '').toUpperCase();
      const dir: DcMotorDir = dirRaw === 'REV' ? 'REV' : dirRaw === 'STOP' ? 'STOP' : 'FWD';
      return {
        id: nextBlockId('dcm'),
        kind: 'dcMotor',
        channel: a[0],
        dir,
        speed: a[2],
      };
    }
  }

  // stepperMove(motor, rpm, steps)
  m = /^stepperMove\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      return {
        id: nextBlockId('stp'),
        kind: 'stepperMove',
        motor: a[0],
        rpm: a[1],
        steps: a[2],
      };
    }
  }

  // LCD blocks
  m = /^lcdInit\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      return { id: nextBlockId('lcdI'), kind: 'lcdInit', cols: a[0], rows: a[1], addr: a[2] };
    }
  }
  m = /^lcdPrint\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      return { id: nextBlockId('lcdP'), kind: 'lcdPrint', col: a[0], row: a[1], text: a[2] };
    }
  }
  if (/^lcdClear\s*\(\s*\)$/.test(body)) {
    return { id: nextBlockId('lcdC'), kind: 'lcdClear' };
  }

  // Matrix 8x8 blocks
  m = /^matrixInit\s*\((.+)\)$/.exec(body);
  if (m) {
    return { id: nextBlockId('matI'), kind: 'matrixInit', addr: m[1].trim() };
  }
  m = /^matrixPixel\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      return {
        id: nextBlockId('matP'),
        kind: 'matrixPixel',
        x: a[0],
        y: a[1],
        state: normalizeDigitalLevel(a[2]),
      };
    }
  }
  m = /^matrixIcon\s*\((.+)\)$/.exec(body);
  if (m) {
    const raw = m[1].trim().replace(/^["']|["']$/g, '').toLowerCase();
    const icon: MatrixIconKind =
      raw === 'smile' || raw === 'arrow' || raw === 'clear' ? raw : 'heart';
    return { id: nextBlockId('matIcon'), kind: 'matrixIcon', icon };
  }

  // NeoPixel blocks
  m = /^neoInit\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 2) {
      return { id: nextBlockId('neoI'), kind: 'neoInit', pin: a[0], count: a[1] };
    }
  }
  m = /^neoSetPixel\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 4) {
      return { id: nextBlockId('neoS'), kind: 'neoSet', index: a[0], r: a[1], g: a[2], b: a[3] };
    }
  }
  m = /^neoAction\s*\((.+)\)$/.exec(body);
  if (m) {
    const raw = m[1].trim().replace(/^["']|["']$/g, '').toLowerCase();
    const action: NeoActionKind = raw === 'clear' || raw === 'rainbow' ? raw : 'show';
    return { id: nextBlockId('neoA'), kind: 'neoShow', action };
  }

  // RTC & SD Card
  m = /^rtcSetTime\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      return { id: nextBlockId('rtc'), kind: 'rtcSet', hour: a[0], minute: a[1], second: a[2] };
    }
  }
  m = /^sdWrite\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 2) {
      return {
        id: nextBlockId('sdW'),
        kind: 'sdWrite',
        file: a[0].replace(/^["']|["']$/g, ''),
        text: a[1],
      };
    }
  }

  // Bluetooth, WiFi, IoT, IR
  m = /^btBegin\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      return { id: nextBlockId('btI'), kind: 'btInit', rx: a[0], tx: a[1], baud: a[2] };
    }
  }
  m = /^btSend\s*\((.+)\)$/.exec(body);
  if (m) {
    return { id: nextBlockId('btS'), kind: 'btSend', text: m[1].trim() };
  }
  m = /^wifiConnect\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 2) {
      return {
        id: nextBlockId('wifi'),
        kind: 'wifiConnect',
        ssid: a[0].replace(/^["']|["']$/g, ''),
        pass: a[1].replace(/^["']|["']$/g, ''),
      };
    }
  }
  m = /^iotSend\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      const svcRaw = a[0].replace(/^["']|["']$/g, '');
      const service: IotServiceKind =
        svcRaw === 'IFTTT' || svcRaw === 'Thinger' ? svcRaw : 'ThingSpeak';
      return {
        id: nextBlockId('iot'),
        kind: 'iotSend',
        service,
        field: a[1].replace(/^["']|["']$/g, ''),
        value: a[2],
      };
    }
  }
  m = /^irSend\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[1]);
    if (a.length === 3) {
      const protoRaw = a[1].replace(/^["']|["']$/g, '').toUpperCase();
      const protocol: IrProtocolKind =
        protoRaw === 'RC5' || protoRaw === 'SONY' ? protoRaw : 'NEC';
      return { id: nextBlockId('ir'), kind: 'irSend', pin: a[0], protocol, code: a[2] };
    }
  }

  // ElectroLab helpers: elSetLed(ch, state), elSetMotor(ch, speed), elSevenSeg(val)
  m = /^elSetLed\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length === 2) {
      return {
        id: nextBlockId('elLed'),
        kind: 'elLed',
        channel: args[0],
        state: normalizeDigitalLevel(args[1]),
      };
    }
  }

  m = /^elSetMotor\s*\((.+)\)$/.exec(body);
  if (m) {
    const args = splitTopLevelArgs(m[1]);
    if (args.length === 2) {
      const chRaw = args[0].replace(/['"]/g, '').toUpperCase();
      const channel: MotorChannel = chRaw === '2' || chRaw === 'M2' ? 'M2' : 'M1';
      return {
        id: nextBlockId('elMot'),
        kind: 'elMotor',
        channel,
        speed: args[1],
      };
    }
  }

  m = /^elSevenSeg\s*\((.+)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('el7seg'),
      kind: 'elSevenSeg',
      value: m[1].trim(),
    };
  }

  // int x = analogRead(A0)
  m = /^(?:(?:const\s+)?(?:int|long|uint16_t|auto)\s+)?([a-zA-Z_]\w*)\s*=\s*analogRead\s*\((.+)\)$/.exec(
    body
  );
  if (m) {
    return {
      id: nextBlockId('anaR'),
      kind: 'analogRead',
      varName: m[1],
      pin: m[2].trim(),
    };
  }

  // int x = digitalRead(2)
  m = /^(?:(?:const\s+)?(?:int|bool|byte|auto)\s+)?([a-zA-Z_]\w*)\s*=\s*digitalRead\s*\((.+)\)$/.exec(
    body
  );
  if (m) {
    return {
      id: nextBlockId('digR'),
      kind: 'digitalRead',
      varName: m[1],
      pin: m[2].trim(),
    };
  }

  // long dur = pulseIn(pin, HIGH)
  m = /^(?:(?:const\s+)?(?:long|unsigned\s+long|int|auto)\s+)?([a-zA-Z_]\w*)\s*=\s*pulseIn\s*\((.+)\)$/.exec(
    body
  );
  if (m) {
    const a = splitTopLevelArgs(m[2]);
    if (a.length >= 2) {
      return {
        id: nextBlockId('pls'),
        kind: 'pulseInRead',
        varName: m[1],
        pin: a[0],
        state: normalizeDigitalLevel(a[1]),
      };
    }
  }

  // int x = readSensor("ultrasonic", 7, 8)
  m = /^(?:(?:const\s+)?(?:int|float|long|auto)\s+)?([a-zA-Z_]\w*)\s*=\s*readSensor\s*\((.+)\)$/.exec(
    body
  );
  if (m) {
    const a = splitTopLevelArgs(m[2]);
    if (a.length >= 2) {
      const kindRaw = a[0].replace(/^["']|["']$/g, '') as SensorKind;
      return {
        id: nextBlockId('sns'),
        kind: 'sensorRead',
        sensor: kindRaw,
        varName: m[1],
        pin: a[1],
        pin2: a[2],
      };
    }
  }

  // int x = map(val, 0, 1023, 0, 100)
  m = /^(?:(?:const\s+)?(?:int|long|auto)\s+)?([a-zA-Z_]\w*)\s*=\s*map\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[2]);
    if (a.length === 5) {
      return {
        id: nextBlockId('map'),
        kind: 'mathMap',
        varName: m[1],
        value: a[0],
        inMin: a[1],
        inMax: a[2],
        outMin: a[3],
        outMax: a[4],
      };
    }
  }

  // int x = random(min, max)
  m = /^(?:(?:const\s+)?(?:int|long|auto)\s+)?([a-zA-Z_]\w*)\s*=\s*random\s*\((.+)\)$/.exec(body);
  if (m) {
    const a = splitTopLevelArgs(m[2]);
    if (a.length === 2) {
      return {
        id: nextBlockId('rnd'),
        kind: 'mathRandom',
        varName: m[1],
        min: a[0],
        max: a[1],
      };
    }
  }

  // String name = "..."
  m = /^String\s+([a-zA-Z_]\w*)\s*=\s*(.+)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('strD'),
      kind: 'varStringDecl',
      name: m[1],
      value: m[2].trim().replace(/^["']|["']$/g, ''),
    };
  }

  // Variable declaration: (const) int/float/bool name = expr
  m = /^(?:const\s+)?(int|float|double|bool|long|byte)\s+([a-zA-Z_]\w*)\s*=\s*(.+)$/.exec(body);
  if (m) {
    const rawType = m[1];
    const varType: VarType =
      rawType === 'float' || rawType === 'double'
        ? 'float'
        : rawType === 'bool'
          ? 'bool'
          : 'int';
    return {
      id: nextBlockId('varDecl'),
      kind: 'varDecl',
      varType,
      name: m[2],
      expr: m[3].trim(),
    };
  }

  // Increment / decrement sugar: x++ or x--
  m = /^([a-zA-Z_]\w*)\s*(\+\+|--)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('chg'),
      kind: 'changeVar',
      name: m[1],
      delta: m[2] === '++' ? '1' : '-1',
    };
  }

  // Compound += -> changeVar
  m = /^([a-zA-Z_]\w*)\s*\+=\s*(.+)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('chg'),
      kind: 'changeVar',
      name: m[1],
      delta: m[2].trim(),
    };
  }

  // Compound assignment: x -= / *= / /=
  m = /^([a-zA-Z_]\w*)\s*([\-*/])=\s*(.+)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('varSet'),
      kind: 'varAssign',
      name: m[1],
      expr: `${m[1]} ${m[2]} (${m[3].trim()})`,
    };
  }

  // Assignment: x = expr
  m = /^([a-zA-Z_]\w*)\s*=\s*(.+)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('varSet'),
      kind: 'varAssign',
      name: m[1],
      expr: m[2].trim(),
    };
  }

  // Simple function call: myFunc(args)
  m = /^([a-zA-Z_]\w*)\s*\((.*)\)$/.exec(body);
  if (m) {
    return {
      id: nextBlockId('fn'),
      kind: 'funcCall',
      name: m[1],
      args: m[2].trim(),
    };
  }

  // Fallback raw code block (preserves any custom C++ safely!)
  return {
    id: nextBlockId('raw'),
    kind: 'rawCode',
    code: s,
  };
}

function findMatchingBrace(lines: SourceLine[], startIdx: number): number {
  let depth = 0;
  for (let i = startIdx; i < lines.length; i++) {
    const text = lines[i].trimmed;
    for (let j = 0; j < text.length; j++) {
      if (text[j] === '{') depth++;
      else if (text[j] === '}') {
        depth--;
        if (depth === 0) return i;
      }
    }
  }
  return -1;
}

function parseBlockSlice(
  lines: SourceLine[],
  startIdx: number,
  endIdx: number,
  errors: ParseError[],
  blockLineMap: Record<string, number>,
  lineBlockMap: Record<number, string>
): ProgramBlock[] {
  const blocks: ProgramBlock[] = [];
  let i = startIdx;

  while (i <= endIdx) {
    const cur = lines[i];
    const text = cur.trimmed;
    if (!text || text === '{' || text === '}') {
      i++;
      continue;
    }

    // while (true) { delay(100); } -> waitForever
    if (/^while\s*\(\s*(?:true|1)\s*\)\s*\{\s*(?:delay\s*\(\s*\d+\s*\)\s*;)?\s*\}$/.test(text)) {
      const id = nextBlockId('wf');
      blockLineMap[id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = id;
      blocks.push({ id, kind: 'waitForever' });
      i++;
      continue;
    }

    // for (int i = 0; i < N; i++) {
    const forMatch =
      /^for\s*\(\s*(?:int\s+)?([a-zA-Z_]\w*)\s*=\s*0\s*;\s*\1\s*<\s*([^;]+);\s*(?:\1\+\+|\+\+\1|\1\s*\+=\s*1)\s*\)\s*\{?$/.exec(
        text
      );
    if (forMatch) {
      const openIdx = text.includes('{') ? i : i + 1;
      const closeIdx = findMatchingBrace(lines, openIdx);
      if (closeIdx === -1 || closeIdx > endIdx) {
        errors.push({
          line: cur.lineNo,
          severity: 'error',
          message: 'Unclosed "for" loop block — missing closing brace "}".',
        });
        break;
      }
      const id = nextBlockId('repeat');
      blockLineMap[id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = id;
      const body = parseBlockSlice(
        lines,
        openIdx + 1,
        closeIdx - 1,
        errors,
        blockLineMap,
        lineBlockMap
      );
      blocks.push({
        id,
        kind: 'repeat',
        varName: forMatch[1],
        count: forMatch[2].trim(),
        body,
      });
      i = closeIdx + 1;
      continue;
    }

    // for (int i = from; i <= to; i += step) {
    const countMatch =
      /^for\s*\(\s*(?:int\s+)?([a-zA-Z_]\w*)\s*=\s*([^;]+);\s*\1\s*<=\s*([^;]+);\s*\1\s*\+=\s*([^)]+)\)\s*\{?$/.exec(
        text
      );
    if (countMatch) {
      const openIdx = text.includes('{') ? i : i + 1;
      const closeIdx = findMatchingBrace(lines, openIdx);
      if (closeIdx === -1 || closeIdx > endIdx) {
        errors.push({
          line: cur.lineNo,
          severity: 'error',
          message: 'Unclosed "for" count loop block — missing closing brace "}".',
        });
        break;
      }
      const id = nextBlockId('cntLoop');
      blockLineMap[id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = id;
      const body = parseBlockSlice(
        lines,
        openIdx + 1,
        closeIdx - 1,
        errors,
        blockLineMap,
        lineBlockMap
      );
      blocks.push({
        id,
        kind: 'countLoop',
        varName: countMatch[1],
        from: countMatch[2].trim(),
        to: countMatch[3].trim(),
        step: countMatch[4].trim(),
        body,
      });
      i = closeIdx + 1;
      continue;
    }

    // while (cond) {
    const whileMatch = /^while\s*\((.+)\)\s*\{?$/.exec(text);
    if (whileMatch) {
      const openIdx = text.includes('{') ? i : i + 1;
      const closeIdx = findMatchingBrace(lines, openIdx);
      if (closeIdx === -1 || closeIdx > endIdx) {
        errors.push({
          line: cur.lineNo,
          severity: 'error',
          message: 'Unclosed "while" loop block — missing closing brace "}".',
        });
        break;
      }
      const id = nextBlockId('whl');
      blockLineMap[id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = id;
      const body = parseBlockSlice(
        lines,
        openIdx + 1,
        closeIdx - 1,
        errors,
        blockLineMap,
        lineBlockMap
      );
      blocks.push({
        id,
        kind: 'whileLoop',
        condition: whileMatch[1].trim(),
        body,
      });
      i = closeIdx + 1;
      continue;
    }

    // if (cond) { ... } [else { ... }]
    const ifMatch = /^if\s*\((.+)\)\s*\{?$/.exec(text);
    if (ifMatch) {
      const openIdx = text.includes('{') ? i : i + 1;
      const closeIdx = findMatchingBrace(lines, openIdx);
      if (closeIdx === -1 || closeIdx > endIdx) {
        errors.push({
          line: cur.lineNo,
          severity: 'error',
          message: 'Unclosed "if" block — missing closing brace "}".',
        });
        break;
      }
      const id = nextBlockId('ifElse');
      blockLineMap[id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = id;
      const thenBody = parseBlockSlice(
        lines,
        openIdx + 1,
        closeIdx - 1,
        errors,
        blockLineMap,
        lineBlockMap
      );

      let elseBody: ProgramBlock[] = [];
      let nextI = closeIdx + 1;

      const closeText = lines[closeIdx].trimmed;
      const inlineElse = /^\}\s*else\s*\{?$/.test(closeText);
      const nextLineElse =
        !inlineElse && nextI <= endIdx && /^else\s*\{?$/.test(lines[nextI].trimmed);

      if (inlineElse || nextLineElse) {
        const elseHeaderIdx = inlineElse ? closeIdx : nextI;
        const elseHeaderText = lines[elseHeaderIdx].trimmed;
        // Count brace from the `else` keyword onward
        const elseOpenIdx = elseHeaderText.endsWith('{') ? elseHeaderIdx : elseHeaderIdx + 1;
        let elseCloseIdx = -1;
        let depth = 0;
        for (let k = elseOpenIdx; k <= endIdx; k++) {
          const lineStr =
            k === closeIdx ? lines[k].trimmed.replace(/^\}\s*else/, '') : lines[k].trimmed;
          for (let c = 0; c < lineStr.length; c++) {
            if (lineStr[c] === '{') depth++;
            else if (lineStr[c] === '}') {
              depth--;
              if (depth === 0) {
                elseCloseIdx = k;
                break;
              }
            }
          }
          if (elseCloseIdx !== -1) break;
        }
        if (elseCloseIdx === -1) {
          errors.push({
            line: lines[elseHeaderIdx].lineNo,
            severity: 'error',
            message: 'Unclosed "else" block — missing closing brace "}".',
          });
          break;
        }
        elseBody = parseBlockSlice(
          lines,
          elseOpenIdx + 1,
          elseCloseIdx - 1,
          errors,
          blockLineMap,
          lineBlockMap
        );
        nextI = elseCloseIdx + 1;
      }

      blocks.push({
        id,
        kind: 'ifElse',
        condition: ifMatch[1].trim(),
        thenBody,
        elseBody,
      });
      i = nextI;
      continue;
    }

    const parsed = parseSingleStatement(text, cur.lineNo, errors);
    if (parsed) {
      blockLineMap[parsed.id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = parsed.id;
      blocks.push(parsed);
    }
    i++;
  }

  return blocks;
}

export function codeToBlocks(code: string): CodeParseResult {
  resetBlockIdCounter();
  const errors: ParseError[] = [];
  const blockLineMap: Record<string, number> = {};
  const lineBlockMap: Record<number, string> = {};

  // Strip block comments while preserving line count
  const withoutBlockComments = code.replace(/\/\*[\s\S]*?\*\//g, (match) =>
    match.replace(/[^\n]/g, ' ')
  );

  const rawLines = withoutBlockComments.split('\n');
  const lines: SourceLine[] = rawLines.map((raw, idx) => ({
    lineNo: idx + 1,
    raw,
    trimmed: stripLineComment(raw).trim(),
  }));

  // Global brace balance check
  let braceBalance = 0;
  for (const line of lines) {
    for (const ch of line.trimmed) {
      if (ch === '{') braceBalance++;
      else if (ch === '}') {
        braceBalance--;
        if (braceBalance < 0) {
          errors.push({
            line: line.lineNo,
            severity: 'error',
            message: 'Unexpected closing brace "}" without a matching opening "{".',
          });
          braceBalance = 0;
        }
      }
    }
  }
  if (braceBalance > 0) {
    errors.push({
      line: lines.length,
      severity: 'error',
      message: `Missing ${braceBalance} closing brace(s) "}" in sketch.`,
    });
  }

  const globals: ProgramBlock[] = [];
  let setup: ProgramBlock[] = [];
  let loop: ProgramBlock[] = [];
  let foundSetup = false;
  let foundLoop = false;

  let i = 0;
  while (i < lines.length) {
    const cur = lines[i];
    const text = cur.trimmed;
    if (!text) {
      i++;
      continue;
    }

    // Ignore #include directives cleanly
    if (text.startsWith('#include')) {
      i++;
      continue;
    }

    // #define NAME VALUE -> global int constant
    const defMatch = /^#define\s+([a-zA-Z_]\w*)\s+(.+)$/.exec(text);
    if (defMatch) {
      const id = nextBlockId('varDecl');
      blockLineMap[id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = id;
      globals.push({
        id,
        kind: 'varDecl',
        varType: 'int',
        name: defMatch[1],
        expr: defMatch[2].trim(),
      });
      i++;
      continue;
    }

    // void setup()
    if (/^void\s+setup\s*\(\s*\)\s*\{?$/.test(text)) {
      foundSetup = true;
      const openIdx = text.includes('{') ? i : i + 1;
      const closeIdx = findMatchingBrace(lines, openIdx);
      if (closeIdx === -1) {
        errors.push({
          line: cur.lineNo,
          severity: 'error',
          message: 'Unclosed void setup() function — missing "}".',
        });
        break;
      }
      setup = parseBlockSlice(
        lines,
        openIdx + 1,
        closeIdx - 1,
        errors,
        blockLineMap,
        lineBlockMap
      );
      i = closeIdx + 1;
      continue;
    }

    // void loop()
    if (/^void\s+loop\s*\(\s*\)\s*\{?$/.test(text)) {
      foundLoop = true;
      const openIdx = text.includes('{') ? i : i + 1;
      const closeIdx = findMatchingBrace(lines, openIdx);
      if (closeIdx === -1) {
        errors.push({
          line: cur.lineNo,
          severity: 'error',
          message: 'Unclosed void loop() function — missing "}".',
        });
        break;
      }
      loop = parseBlockSlice(
        lines,
        openIdx + 1,
        closeIdx - 1,
        errors,
        blockLineMap,
        lineBlockMap
      );
      i = closeIdx + 1;
      continue;
    }

    // Top-level global variable or statement
    const parsed = parseSingleStatement(text, cur.lineNo, errors);
    if (parsed) {
      blockLineMap[parsed.id] = cur.lineNo;
      lineBlockMap[cur.lineNo] = parsed.id;
      globals.push(parsed);
    }
    i++;
  }

  if (!foundSetup && !foundLoop && globals.length === 0 && code.trim().length > 0) {
    errors.push({
      line: 1,
      severity: 'error',
      message: 'Sketch must define void setup() and void loop() functions.',
    });
  }

  return {
    program: { globals, setup, loop },
    errors,
    blockLineMap,
    lineBlockMap,
  };
}

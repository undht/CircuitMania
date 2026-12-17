import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import express from 'express';
import type { Request, Response } from 'express';

const execFileAsync = promisify(execFile);

const ROOT_DIR = process.cwd();
const ARDUINO_DIR = path.join(ROOT_DIR, '.arduino');
const ARDUINO_CLI = path.join(ARDUINO_DIR, 'arduino-cli');
const HARDWARE_LIBS = path.join(ROOT_DIR, 'hardware-libs');
const BUILD_CACHE_ROOT = '/tmp/circuitmania-builds';
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const ELECTROLAB_HELPERS_RE =
  /\b(matrixInit|matrixPixel|matrixIcon|lcdInit|lcdPrint|lcdClear|neoInit|neoSetPixel|neoAction|servoWrite|setRgbLed|elSetLed|elSetMotor|elSevenSeg|dcMotorRun|stepperMove|readSensor|rtcSetTime|sdWrite|btBegin|btSend|wifiConnect|iotSend|irSend)\s*\(/;

interface CompileDiagnostic {
  line: number;
  severity: 'error' | 'warning' | 'info';
  code: string;
  message: string;
}

interface ArduinoCliSection {
  name?: string;
  size?: number;
  max_size?: number;
}

interface ArduinoCliOutput {
  success?: boolean;
  error?: string;
  compiler_out?: string;
  compiler_err?: string;
  builder_result?: {
    executable_sections?: ArduinoCliSection[];
  };
}

function getArduinoEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ARDUINO_DIRECTORIES_DATA: path.join(ARDUINO_DIR, 'data'),
    ARDUINO_DIRECTORIES_DOWNLOADS: path.join(ARDUINO_DIR, 'downloads'),
    ARDUINO_DIRECTORIES_USER: path.join(ARDUINO_DIR, 'user'),
  };
}

function prepareSketchSource(rawCode: string): { source: string; addedLines: number } {
  let code = rawCode.replace(/\r\n/g, '\n');
  let addedLines = 0;

  if (!/#include\s*<ElectroLab\.h>/.test(code) && ELECTROLAB_HELPERS_RE.test(code)) {
    code = `#include <ElectroLab.h>\n${code}`;
    addedLines += 1;
  }

  return { source: code, addedLines };
}

function parseCompilerDiagnostics(rawText: string, addedLines: number): CompileDiagnostic[] {
  const diagnostics: CompileDiagnostic[] = [];
  if (!rawText) return diagnostics;

  const lines = rawText.split(/\r?\n/);
  for (const line of lines) {
    const m = /[^/\\]+\.ino:(\d+):(?:\d+:)?\s*(error|warning|fatal error):\s*(.+)$/.exec(line);
    if (m) {
      const parsedLine = Math.max(1, Number(m[1]) - addedLines);
      const severity: 'error' | 'warning' = m[2] === 'warning' ? 'warning' : 'error';
      diagnostics.push({
        line: parsedLine,
        severity,
        code: severity === 'warning' ? 'AVR-W' : 'AVR-E',
        message: m[3].trim(),
      });
    }
  }

  if (diagnostics.length === 0 && rawText.trim().length > 0) {
    const firstNonEmpty = rawText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !l.startsWith('Used library') && !l.startsWith('Used platform'));
    if (firstNonEmpty) {
      diagnostics.push({
        line: 1,
        severity: 'error',
        code: 'AVR-E',
        message: firstNonEmpty,
      });
    }
  }

  return diagnostics;
}

async function getElfSizes(elfPath: string): Promise<{ flashBytes: number; sramBytes: number }> {
  const sizePath = path.join(
    ARDUINO_DIR,
    'data',
    'packages',
    'arduino',
    'tools',
    'avr-gcc',
    '7.3.0-atmel3.6.1-arduino7',
    'bin',
    'avr-size'
  );
  if (!existsSync(sizePath) || !existsSync(elfPath)) {
    return { flashBytes: 0, sramBytes: 0 };
  }
  try {
    const { stdout } = await execFileAsync(sizePath, [elfPath], { timeout: 5000 });
    const lines = stdout.trim().split(/\r?\n/);
    if (lines.length >= 2) {
      const cols = lines[1].trim().split(/\s+/);
      const text = Number(cols[0]) || 0;
      const data = Number(cols[1]) || 0;
      const bss = Number(cols[2]) || 0;
      return { flashBytes: text + data, sramBytes: data + bss };
    }
  } catch {
    // ignore size lookup errors
  }
  return { flashBytes: 0, sramBytes: 0 };
}

async function generateAssemblyPreview(elfPath: string): Promise<string[]> {
  const objdumpPath = path.join(
    ARDUINO_DIR,
    'data',
    'packages',
    'arduino',
    'tools',
    'avr-gcc',
    '7.3.0-atmel3.6.1-arduino7',
    'bin',
    'avr-objdump'
  );
  if (!existsSync(objdumpPath) || !existsSync(elfPath)) return [];

  try {
    const { stdout } = await execFileAsync(objdumpPath, ['-d', '-S', elfPath], {
      maxBuffer: 4 * 1024 * 1024,
      timeout: 8000,
    });
    return stdout
      .split(/\r?\n/)
      .filter((l) => /^\s*[0-9a-f]+:/i.test(l) || /^0000[0-9a-f]+\s+</i.test(l))
      .slice(0, 140);
  } catch {
    return [];
  }
}

async function handleCompile(req: Request, res: Response): Promise<void> {
  try {
    const body = req.body as { code?: unknown; board?: unknown } | undefined;
    const rawCode = typeof body?.code === 'string' ? body.code : '';
    const board = body?.board === 'electrolab' ? 'electrolab' : 'arduino-uno';

    if (!rawCode.trim()) {
      res.status(400).json({ ok: false, error: 'Sketch code is empty.' });
      return;
    }

    if (rawCode.length > 120_000) {
      res.status(400).json({ ok: false, error: 'Sketch exceeds maximum allowed size.' });
      return;
    }

    if (!existsSync(ARDUINO_CLI)) {
      res.status(503).json({
        ok: false,
        error: 'AVR toolchain (arduino-cli) is not installed on the server.',
      });
      return;
    }

    const { source, addedLines } = prepareSketchSource(rawCode);
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 16);
    const sketchName = `sketch_${hash}`;
    const sketchDir = path.join(BUILD_CACHE_ROOT, sketchName);
    const outDir = path.join(sketchDir, 'build');
    const sketchFile = path.join(sketchDir, `${sketchName}.ino`);

    await mkdir(outDir, { recursive: true });
    await writeFile(sketchFile, source, 'utf8');

    const args = [
      'compile',
      '--fqbn',
      'arduino:avr:uno',
      '--libraries',
      HARDWARE_LIBS,
      '--output-dir',
      outDir,
      '--format',
      'json',
      sketchDir,
    ];

    let stdoutText = '';
    let stderrText = '';
    let execFailed = false;

    try {
      const result = await execFileAsync(ARDUINO_CLI, args, {
        env: getArduinoEnv(),
        maxBuffer: 8 * 1024 * 1024,
        timeout: 45_000,
      });
      stdoutText = result.stdout;
      stderrText = result.stderr;
    } catch (err) {
      execFailed = true;
      const e = err as { stdout?: string; stderr?: string; message?: string };
      stdoutText = e.stdout ?? '';
      stderrText = e.stderr ?? e.message ?? 'Compilation failed.';
    }

    let parsedJson: ArduinoCliOutput | null = null;
    try {
      parsedJson = JSON.parse(stdoutText) as ArduinoCliOutput;
    } catch {
      parsedJson = null;
    }

    const compilerErr = parsedJson?.compiler_err || parsedJson?.error || stderrText || '';
    const ok = !execFailed && Boolean(parsedJson?.success);
    const diagnostics = parseCompilerDiagnostics(compilerErr, addedLines);

    const isUno = board === 'arduino-uno';
    const baseResult = {
      ok,
      target: board,
      boardLabel: isUno ? 'Arduino Uno R3' : 'ElectroLab (ATmega328P-PU)',
      mcu: isUno ? 'ATmega328P (AVR 8-bit)' : 'ATmega328P-PU (Arduino Uno compat)',
      clockMHz: 16,
      flashMaxBytes: 32256,
      sramMaxBytes: 2048,
      compiledAt: new Date().toLocaleTimeString(),
      source: 'avr-gcc' as const,
    };

    if (!ok) {
      res.status(200).json({
        ...baseResult,
        flashBytes: 0,
        sramBytes: 0,
        binarySize: 0,
        hexLines: [],
        assemblyPreview: [],
        diagnostics:
          diagnostics.length > 0
            ? diagnostics
            : [
                {
                  line: 1,
                  severity: 'error',
                  code: 'AVR-E',
                  message: compilerErr.trim() || 'avr-gcc compilation failed.',
                },
              ],
      });
      return;
    }

    const hexPath = path.join(outDir, `${sketchName}.ino.hex`);
    const elfPath = path.join(outDir, `${sketchName}.ino.elf`);
    const hexRaw = await readFile(hexPath, 'utf8');
    const hexLines = hexRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith(':'));

    const [{ flashBytes, sramBytes }, assemblyPreview] = await Promise.all([
      getElfSizes(elfPath),
      generateAssemblyPreview(elfPath),
    ]);

    res.json({
      ...baseResult,
      flashBytes,
      flashMaxBytes: 32256,
      sramBytes,
      sramMaxBytes: 2048,
      binarySize: flashBytes,
      hexLines,
      assemblyPreview,
      diagnostics: diagnostics.filter((d) => d.severity !== 'error'),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unexpected compiler error.';
    res.status(500).json({ ok: false, error: msg });
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      avrReady: existsSync(ARDUINO_CLI),
    });
  });

  app.post('/api/compile', (req: Request, res: Response) => {
    void handleCompile(req, res);
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CircuitMania server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();

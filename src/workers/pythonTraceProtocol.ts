import type { TraceLimits } from '../engines/limits';
import type { TracePayload } from '../types/trace';
import { KEYFRAME_INTERVAL } from '../types/traceHelpers';

type ExpectedRun = TraceLimits & { sourceCode: string; stdin: string };
const statuses = new Set(['ok', 'runtime_error', 'compile_error', 'step_limit_exceeded', 'memory_limit_exceeded']);
const isRecord = (obj: unknown) => obj !== null && typeof obj === 'object' && !Array.isArray(obj);

export function validPythonStatus(status: unknown, message: unknown): boolean {
  return (status === 'loading' || status === 'loading_ds' || status === 'ready' || status === 'error') &&
    (message === undefined || typeof message === 'string');
}

const VALID_VALUE_KINDS = new Set([
  'primitive',
  'array',
  'stl_linear',
  'stl_heap',
  'stl_associative',
  'pair',
  'struct',
  'bitset',
  'dataframe',
  'ndarray',
]);

/** Both Python transports must agree with the originating run before profiling or paging. */
export function readPythonTrace(input: unknown, run: ExpectedRun): TracePayload {
  if (input instanceof ArrayBuffer) {
    // JSON can escape a UTF-16 code unit as six ASCII bytes. Source and input
    // are echoed outside the retained trace budget.
    const echo = 6 * (run.sourceCode.length + run.stdin.length);
    if (input.byteLength > echo + (3 * run.memoryMiB + 1) * 1048576) {
      throw new Error('Python trace exceeds transfer budget');
    }
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(input));
  }
  const trace = input as TracePayload;
  if (trace?.schemaVersion !== '2.0.0' || trace.language !== 'python' ||
      !statuses.has(trace.status) || trace.sourceCode !== run.sourceCode || trace.stdin !== run.stdin ||
      typeof trace.fullStdout !== 'string' || !Array.isArray(trace.steps) ||
      trace.steps.length > run.maxSteps || trace.metadata?.totalSteps !== trace.steps.length ||
      trace.keyframeInterval !== KEYFRAME_INTERVAL || !isRecord(trace.keyframes) ||
      !isRecord(trace.callGraphNodes) || !isRecord(trace.functionRanges) ||
      !Array.isArray(trace.directives) || !Array.isArray(trace.detectedViews) ||
      !Array.isArray(trace.valuePool) || trace.zram !== undefined) {
    throw new Error('Invalid Python trace envelope');
  }
  const poolLen = trace.valuePool.length;
  for (let i = 0; i < poolLen; i++) {
    const v = trace.valuePool[i] as { kind?: unknown; typeName?: unknown } | null | undefined;
    if (!isRecord(v) || typeof v?.kind !== 'string' || !VALID_VALUE_KINDS.has(v.kind) || typeof v.typeName !== 'string') {
      throw new Error('Invalid Python trace valuePool entry');
    }
  }
  for (const node of Object.values(trace.callGraphNodes)) {
    if (!isRecord(node) || typeof node.frameId !== 'string' || typeof node.functionName !== 'string' ||
        !Number.isSafeInteger(node.createdAtStep)) {
      throw new Error('Invalid Python trace callGraphNode');
    }
  }
  for (const range of Object.values(trace.functionRanges)) {
    if (!isRecord(range) || !Number.isSafeInteger(range.startLine) || !Number.isSafeInteger(range.endLine)) {
      throw new Error('Invalid Python trace functionRange');
    }
  }
  for (const dir of trace.directives) {
    if (!isRecord(dir) || typeof dir.id !== 'string' || typeof dir.type !== 'string') {
      throw new Error('Invalid Python trace directive');
    }
  }
  for (const snap of Object.values(trace.keyframes)) {
    if (!isRecord(snap) || !Number.isSafeInteger(snap.stepIndex) || !Array.isArray(snap.callStack) || !isRecord(snap.globals)) {
      throw new Error('Invalid Python trace keyframe');
    }
    for (const vid of Object.values(snap.globals)) {
      if (!Number.isSafeInteger(vid) || vid < 0 || vid >= poolLen) {
        throw new Error('Invalid Python trace keyframe value reference');
      }
    }
  }
  let stdout = 0;
  for (let i = 0; i < trace.steps.length; i++) {
    const step = trace.steps[i];
    if (step?.stepIndex !== i || !Number.isSafeInteger(step.line) ||
        !Array.isArray(step.mutations) || !Number.isSafeInteger(step.io?.stdoutLen) ||
        step.io.stdoutLen < stdout || step.io.stdoutLen > trace.fullStdout.length) {
      throw new Error('Invalid Python trace step');
    }
    stdout = step.io.stdoutLen;
    if (i % KEYFRAME_INTERVAL === 0) {
      const snap = trace.keyframes[i];
      if (snap?.stepIndex !== i || !Array.isArray(snap.callStack) || !isRecord(snap.globals)) {
        throw new Error('Invalid Python trace keyframe');
      }
    }
  }
  return trace;
}

import type { TracePayload } from '../types/trace';
import { getStepEventType, getStepLine } from '../types/traceHelpers';

const sourceLinesCache = new WeakMap<TracePayload, readonly string[]>();

export function getTraceSourceLines(trace: TracePayload): readonly string[] {
  let cached = sourceLinesCache.get(trace);
  if (!cached) {
    cached = trace.sourceCode.split('\n');
    sourceLinesCache.set(trace, cached);
  }
  return cached;
}

export interface LineFirstSeenIndex {
  stepCount: number;
  any: Map<number, number>;
  nonCall: Map<number, number>;
}

const firstSeenCache = new WeakMap<TracePayload, LineFirstSeenIndex>();

export function getLineFirstSeenMaps(trace: TracePayload): LineFirstSeenIndex {
  const stepCount = trace.steps.length;
  let cached = firstSeenCache.get(trace);
  if (cached && cached.stepCount === stepCount) return cached;

  const any = new Map<number, number>();
  const nonCall = new Map<number, number>();
  for (let i = 0; i < stepCount; i++) {
    const ln = getStepLine(trace, i);
    if (!any.has(ln)) any.set(ln, i);
    if (!nonCall.has(ln) && getStepEventType(trace, i) !== 'call') {
      nonCall.set(ln, i);
    }
  }
  cached = { stepCount, any, nonCall };
  firstSeenCache.set(trace, cached);
  return cached;
}

const EXECUTED_TEXT_LRU_MAX = 64;
const executedTextCache = new WeakMap<TracePayload, Map<number, string>>();

export function getExecutedSourceLinesText(trace: TracePayload, stepIndex: number): string {
  let stepMap = executedTextCache.get(trace);
  if (!stepMap) {
    stepMap = new Map<number, string>();
    executedTextCache.set(trace, stepMap);
  }
  const existing = stepMap.get(stepIndex);
  if (existing !== undefined) {
    // Refresh LRU order
    stepMap.delete(stepIndex);
    stepMap.set(stepIndex, existing);
    return existing;
  }

  const lines = getTraceSourceLines(trace);
  const { any } = getLineFirstSeenMaps(trace);
  const parts: string[] = [];
  for (let ln = 1; ln <= lines.length; ln++) {
    const firstSeen = any.get(ln);
    if (firstSeen !== undefined && firstSeen <= stepIndex) {
      parts.push(lines[ln - 1]);
    }
  }
  const text = parts.join('\n');
  if (stepMap.size >= EXECUTED_TEXT_LRU_MAX) {
    const oldest = stepMap.keys().next().value;
    if (oldest !== undefined) stepMap.delete(oldest);
  }
  stepMap.set(stepIndex, text);
  return text;
}


import type { TracePayload, TraceValue } from '../../types/trace';
import {
  formatTraceValueShort,
  getArrayElementAt,
  getArrayLength,
  readArrayElements,
  resolveStepState,
} from '../../types/traceHelpers';
import { getExecutedSourceLinesText } from '../../utils/traceStepIndex';
import { resolveStructureVid } from './extractor';

export type BitmaskDisplayFormat = 'dec' | 'bin' | 'bits' | 'alpha';

export interface SparseTableBlockInfo {
  row: number;
  col: number;
  range: [number, number];
  valueStr: string;
  bigValue: bigint | null;
}

export interface SparseTableQueryInfo {
  l: number;
  r: number;
  len: number;
  k: number;
  block1: SparseTableBlockInfo;
  block2: SparseTableBlockInfo;
  overlapRange: [number, number] | null;
  combineOp: 'or' | 'and' | 'min' | 'max' | 'gcd' | 'unknown';
  combinedBigInt: bigint | null;
  combinedDisplay: string;
  alphaLetters?: string[];
  popcountResult?: number;
}

export const MAX_SPARSE_ROWS = 256;
export const MAX_SPARSE_COLS = 32;

export interface SparseTableAnalysis {
  varPath: string;
  rows: number;
  cols: number;
  totalRows: number;
  totalCols: number;
  rowOffset: number;
  partialRows: boolean;
  partialCols: boolean;
  bitWidth: number;
  rawMatrix: string[][];
  bigMatrix: Array<Array<bigint | null>>;
  computedMask: boolean[][];
  activeReads: Array<[number, number]>;
  activeWrite: [number, number] | null;
  sequenceLabels: string[] | null;
  sequenceVarPath: string | null;
  logArray: number[] | null;
  logVarPath: string | null;
  isBitmaskLike: boolean;
  supportsAlpha: boolean;
  alphaUpper: boolean;
  query: SparseTableQueryInfo | null;
}

function toBigIntSafe(val: TraceValue | undefined): bigint | null {
  if (!val || val.kind !== 'primitive') return null;
  if (typeof val.value === 'boolean') return val.value ? 1n : 0n;
  if (typeof val.value === 'number') {
    return Number.isFinite(val.value) ? BigInt(Math.trunc(val.value)) : null;
  }
  if (typeof val.value === 'string' && /^-?\d+$/.test(val.value.trim())) {
    try {
      return BigInt(val.value.trim());
    } catch {
      return null;
    }
  }
  return null;
}

export function extractSetBitIndices(v: bigint, maxBits = 64): number[] {
  const res: number[] = [];
  if (v === 0n) return res;
  const width = Math.max(1, Math.min(64, maxBits));
  const unsigned = v < 0n ? BigInt.asUintN(width, v) : v;
  for (let b = 0; b < width; b++) {
    if (((unsigned >> BigInt(b)) & 1n) !== 0n) res.push(b);
  }
  return res;
}

export function formatBitmaskCell(
  bigVal: bigint | null,
  rawStr: string,
  format: BitmaskDisplayFormat,
  alphaUpper = false,
  bitWidth = 64
): string {
  if (bigVal === null) return rawStr;
  if (format === 'dec') return bigVal.toString(10);
  const width = Math.max(1, Math.min(64, bitWidth));
  const unsigned = bigVal < 0n ? BigInt.asUintN(width, bigVal) : bigVal;
  const extraBits = unsigned >= (1n << BigInt(width)) ? unsigned.toString(2).length - width : 0;
  if (format === 'bin') {
    const binStr = BigInt.asUintN(width, unsigned).toString(2);
    return extraBits > 0 ? `${binStr} (+${extraBits} bits)` : binStr;
  }
  const bits = extractSetBitIndices(unsigned, width);
  if (format === 'bits') {
    const base = bits.length === 0 ? '{}' : `{${bits.join(', ')}}`;
    return extraBits > 0 ? `${base} (+${extraBits} bits)` : base;
  }
  if (format === 'alpha') {
    if (bits.length === 0 && extraBits === 0) return '{}';
    const baseCode = alphaUpper ? 65 : 97;
    const tokens = bits.map((b) =>
      b >= 0 && b < 26 ? String.fromCharCode(baseCode + b) : String(b)
    );
    const base = `{${tokens.join(', ')}}`;
    return extraBits > 0 ? `${base} (+${extraBits} bits)` : base;
  }
  return rawStr;
}

function getExecutedCodeUpTo(trace: TracePayload, stepIndex: number): string {
  return getExecutedSourceLinesText(trace, stepIndex);
}

interface SparseTimelineEntry {
  clearSteps: number[];
  initSteps: number[];
  writes: Array<{ step: number; r: number; c: number }>;
  scanned: Uint8Array;
}

const sparseTimelineCache = new WeakMap<TracePayload, Map<string, SparseTimelineEntry>>();

function scanStepIntoTimeline(
  trace: TracePayload,
  t: number,
  varPath: string,
  ownerFrameId: string | undefined,
  entry: SparseTimelineEntry
) {
  const st = trace.steps[t];
  if (!st) return;
  entry.scanned[t] = 1;
  for (const ev of st.accesses ?? []) {
    if (ev.target !== varPath && !ev.target.endsWith(`.${varPath}`)) continue;
    if (ownerFrameId && ev.frameId && ev.frameId !== ownerFrameId) continue;
    if (ev.op === 'write') {
      if (ev.indices && ev.indices.length === 2) {
        entry.writes.push({ step: t, r: ev.indices[0], c: ev.indices[1] });
      } else {
        entry.clearSteps.push(t);
        entry.initSteps.push(t);
      }
    }
  }
  for (const mut of st.mutations ?? []) {
    if (mut.variableName !== varPath && !mut.variableName.endsWith(`.${varPath}`)) continue;
    if (mut.indices.length === 2) {
      entry.writes.push({ step: t, r: mut.indices[0], c: mut.indices[1] });
    } else if (mut.action === 'init' || mut.action === 'update') {
      entry.initSteps.push(t);
    }
  }
}

function getSparseWriteTimeline(
  trace: TracePayload,
  varPath: string,
  ownerFrameId: string | undefined,
  clamped: number
): SparseTimelineEntry {
  let byKey = sparseTimelineCache.get(trace);
  if (!byKey) {
    byKey = new Map<string, SparseTimelineEntry>();
    sparseTimelineCache.set(trace, byKey);
  }
  const key = `${varPath}|${ownerFrameId ?? ''}`;
  let entry = byKey.get(key);
  if (!entry) {
    entry = {
      clearSteps: [],
      initSteps: [],
      writes: [],
      scanned: new Uint8Array(trace.steps.length),
    };
    for (let t = 0; t < trace.steps.length; t++) {
      scanStepIntoTimeline(trace, t, varPath, ownerFrameId, entry);
    }
    byKey.set(key, entry);
  } else if (trace.steps[clamped] && !entry.scanned[clamped]) {
    // A previously cold ZRAM page is now hydrated: scan newly visible steps and keep sorted
    const start = Math.max(0, clamped - 256);
    const end = Math.min(trace.steps.length - 1, clamped + 256);
    let added = false;
    for (let t = start; t <= end; t++) {
      if (trace.steps[t] && !entry.scanned[t]) {
        scanStepIntoTimeline(trace, t, varPath, ownerFrameId, entry);
        added = true;
      }
    }
    if (added) {
      entry.clearSteps.sort((a, b) => a - b);
      entry.initSteps.sort((a, b) => a - b);
      entry.writes.sort((a, b) => a.step - b.step);
    }
  }
  return entry;
}

function lastStepLeq(steps: number[], target: number): number {
  let lo = 0;
  let hi = steps.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (steps[mid] <= target) {
      ans = steps[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function firstWriteAtOrAfter(writes: Array<{ step: number }>, minStep: number): number {
  let lo = 0;
  let hi = writes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (writes[mid].step < minStep) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function analyzeSparseTableState(
  trace: TracePayload,
  stepIndex: number,
  varPath: string,
  options?: Record<string, unknown>
): SparseTableAnalysis | null {
  const clamped = Math.max(0, Math.min(stepIndex, Math.max(0, trace.steps.length - 1)));
  const resolved = resolveStepState(trace, clamped);
  if (!resolved) return null;

  const ownerFrameId =
    typeof options?.ownerFrameId === 'string' ? options.ownerFrameId : undefined;
  const arrVid = resolveStructureVid(trace, resolved, varPath, ownerFrameId);
  if (arrVid === undefined) return null;

  const arrVal = trace.valuePool[arrVid];
  if (!arrVal || arrVal.kind !== 'array') return null;

  // Active reads & writes at stepIndex (read early to position row window on large tables)
  const activeReads: Array<[number, number]> = [];
  let activeWrite: [number, number] | null = null;
  const curStep = trace.steps[clamped];
  if (curStep) {
    for (const ev of curStep.accesses ?? []) {
      if (ev.target !== varPath && !ev.target.endsWith(`.${varPath}`)) continue;
      if (ownerFrameId && ev.frameId && ev.frameId !== ownerFrameId) continue;
      if (ev.indices && ev.indices.length === 2) {
        const [r, c] = ev.indices;
        if (ev.op === 'write') activeWrite = [r, c];
        else activeReads.push([r, c]);
      }
    }
  }

  const rowVids = readArrayElements(arrVal);
  const totalRows = rowVids.length;
  const partialRows = totalRows > MAX_SPARSE_ROWS;
  const focusRow = activeWrite?.[0] ?? activeReads[0]?.[0] ?? 0;
  const rowOffset =
    partialRows && focusRow >= MAX_SPARSE_ROWS
      ? Math.max(0, Math.min(totalRows - MAX_SPARSE_ROWS, focusRow - Math.floor(MAX_SPARSE_ROWS / 2)))
      : 0;
  const visibleEndRow = Math.min(totalRows, rowOffset + MAX_SPARSE_ROWS);
  const rows = Math.max(0, visibleEndRow - rowOffset);

  let totalCols = 0;
  let cols = 0;
  let partialCols = false;
  let bitWidth = 64;
  let sawElementType = false;
  const rawMatrix: string[][] = [];
  const bigMatrix: Array<Array<bigint | null>> = [];

  for (let r = rowOffset; r < visibleEndRow; r++) {
    const rv = trace.valuePool[rowVids[r]];
    if (!rv || rv.kind !== 'array') {
      rawMatrix.push([]);
      bigMatrix.push([]);
      continue;
    }
    const cLen = getArrayLength(rv);
    if (cLen > totalCols) totalCols = cLen;
    if (cLen > MAX_SPARSE_COLS) partialCols = true;
    const visCLen = Math.min(cLen, MAX_SPARSE_COLS);
    if (visCLen > cols) cols = visCLen;
    const rawRow: string[] = [];
    const bigRow: Array<bigint | null> = [];
    for (let c = 0; c < visCLen; c++) {
      const cVid = getArrayElementAt(rv, c)!;
      const cVal = trace.valuePool[cVid];
      if (!sawElementType && cVal?.kind === 'primitive') {
        sawElementType = true;
        if (/^(?:int|unsigned int|int32_t|uint32_t)$/i.test(cVal.typeName)) bitWidth = 32;
        else if (/^(?:short|unsigned short|int16_t|uint16_t)$/i.test(cVal.typeName)) bitWidth = 16;
        else if (/^(?:char|unsigned char|int8_t|uint8_t)$/i.test(cVal.typeName)) bitWidth = 8;
      }
      rawRow.push(formatTraceValueShort(trace.valuePool, cVid));
      bigRow.push(toBigIntSafe(cVal));
    }
    rawMatrix.push(rawRow);
    bigMatrix.push(bigRow);
  }

  // Determine cell computation mask strictly causally up to stepIndex using cached write timeline
  const computedMask: boolean[][] = Array.from({ length: rows }, () =>
    Array<boolean>(cols).fill(false)
  );
  const timeline = getSparseWriteTimeline(trace, varPath, ownerFrameId, clamped);
  const lastClearStep = lastStepLeq(timeline.clearSteps, clamped);
  const lastInitStep = lastStepLeq(timeline.initSteps, clamped);
  let sawAnyWriteSinceClear = false;
  const startWriteIdx = firstWriteAtOrAfter(timeline.writes, lastClearStep + 1);
  for (let i = startWriteIdx; i < timeline.writes.length; i++) {
    const w = timeline.writes[i];
    if (w.step > clamped) break;
    sawAnyWriteSinceClear = true;
    const localR = w.r - rowOffset;
    if (localR >= 0 && localR < rows && w.c >= 0 && w.c < cols) {
      computedMask[localR][w.c] = true;
    }
  }
  if (!sawAnyWriteSinceClear && lastInitStep === -1 && cols > 0) {
    const anyNonZero = bigMatrix.some((row) => row.some((v) => v !== null && v !== 0n));
    if (anyNonZero) {
      for (let r = 0; r < rows; r++) computedMask[r].fill(true);
    }
  }

  // Resolve companion sequence string / array & log array
  let sequenceLabels: string[] | null = null;
  let sequenceVarPath: string | null = null;
  let logArray: number[] | null = null;
  let logVarPath: string | null = null;

  const prefixDot = varPath.includes('.') ? varPath.slice(0, varPath.lastIndexOf('.') + 1) : '';
  const candidateSeqNames = [
    ...(typeof options?.textVar === 'string' ? [options.textVar] : []),
    `${prefixDot}s`,
    's',
    'str',
    'text',
    'a',
    'arr',
    'v',
  ];
  for (const name of candidateSeqNames) {
    if (name === varPath) continue;
    const svid = resolveStructureVid(trace, resolved, name, ownerFrameId);
    if (svid === undefined) continue;
    const sval = trace.valuePool[svid];
    if (sval?.kind === 'primitive' && sval.typeName === 'string') {
      const str = String(sval.value ?? '');
      if (str.length === rows || (rows > 0 && str.length > 0)) {
        sequenceLabels = str.split('');
        sequenceVarPath = name;
        break;
      }
    } else if (sval?.kind === 'array' && !sval.is2D && getArrayLength(sval) === rows) {
      sequenceLabels = readArrayElements(sval).map((ev) => formatTraceValueShort(trace.valuePool, ev));
      sequenceVarPath = name;
      break;
    }
  }

  const candidateLogNames = [
    ...(typeof options?.logVar === 'string' ? [options.logVar] : []),
    `${prefixDot}lg`,
    `${prefixDot}log`,
    'lg',
    'log2',
  ];
  for (const name of candidateLogNames) {
    const lvid = resolveStructureVid(trace, resolved, name, ownerFrameId);
    if (lvid === undefined) continue;
    const lval = trace.valuePool[lvid];
    if (lval?.kind === 'array' && !lval.is2D && getArrayLength(lval) >= 3) {
      logArray = readArrayElements(lval).map((ev) => Number(formatTraceValueShort(trace.valuePool, ev)));
      logVarPath = name;
      break;
    }
  }

  // Causal semantic format checks from executed lines <= stepIndex (exclude index-stride `1 << j` / `1 << (j - 1)` and cout/cerr `<<`)
  const executedCode = getExecutedCodeUpTo(trace, clamped);
  const codeWithoutStrideShifts = executedCode
    .replace(/\b(?:std::)?(?:cout|cerr|clog)\b[^;\n]*/g, '')
    .replace(
      /\b(?:1|1U|1LL|1ULL)\s*<<\s*(?:\(\s*)?[a-zA-Z_]\w*(?:\s*-\s*1\s*)?\)?/g,
      'POW2'
    );
  const hasBitOps =
    /(?:^|[^|])\|(?:[^|]|$)/.test(codeWithoutStrideShifts) ||
    /<<|\b__builtin_popcount(?:ll)?\b/.test(codeWithoutStrideShifts);
  const alphaLower = /-\s*'a'/.test(executedCode);
  const alphaUpper = /-\s*'A'/.test(executedCode);
  const isBitmaskLike = hasBitOps;
  const supportsAlpha = (alphaLower || alphaUpper) && hasBitOps;

  // Detect combine op
  const combineOp: SparseTableQueryInfo['combineOp'] =
    /\b__builtin_popcount|(?:^|[^|])\|(?:[^|]|$)/.test(codeWithoutStrideShifts)
      ? 'or'
      : /\bmin\s*\(/.test(executedCode)
      ? 'min'
      : /\bmax\s*\(/.test(executedCode)
      ? 'max'
      : /\bgcd\s*\(/.test(executedCode)
      ? 'gcd'
      : /(?:^|[^&])&(?:[^&]|$)/.test(executedCode)
      ? 'and'
      : 'unknown';

  // Extract active query q(l, r) if inside a query step or read/return on two equal-column intervals
  let query: SparseTableQueryInfo | null = null;
  if (activeReads.length >= 2 && cols > 0) {
    const rA = activeReads[0];
    const rB = activeReads[1];
    // Query pair typically has same col k and non-write return/read without activeWrite on [wi, wj]
    const isBuildCombine = activeWrite !== null && rA[1] === activeWrite[1] - 1 && rB[1] === activeWrite[1] - 1;
    if (!isBuildCombine && rA[1] === rB[1] && rA[0] < totalRows && rB[0] < totalRows && rA[1] >= 0 && rA[1] < cols) {
      const k = rA[1];
      const topFrame = resolved.callStack[resolved.callStack.length - 1];
      const lFromFrame = topFrame?.args.l !== undefined ? Number(formatTraceValueShort(trace.valuePool, topFrame.args.l)) : undefined;
      const rFromFrame = topFrame?.args.r !== undefined ? Number(formatTraceValueShort(trace.valuePool, topFrame.args.r)) : undefined;

      const span = 1 << k;
      const row1 = Math.min(rA[0], rB[0]);
      const row2 = Math.max(rA[0], rB[0]);
      const end2 = Math.min(totalRows - 1, row2 + span - 1);
      const l = lFromFrame !== undefined && Number.isInteger(lFromFrame) ? lFromFrame : row1;
      const r = rFromFrame !== undefined && Number.isInteger(rFromFrame) ? rFromFrame : end2;
      const len = Math.max(1, r - l + 1);

      const localR1 = row1 - rowOffset;
      const localR2 = row2 - rowOffset;
      const v1 = localR1 >= 0 && localR1 < rows ? (bigMatrix[localR1]?.[k] ?? null) : null;
      const v2 = localR2 >= 0 && localR2 < rows ? (bigMatrix[localR2]?.[k] ?? null) : null;
      const s1 = localR1 >= 0 && localR1 < rows ? (rawMatrix[localR1]?.[k] ?? '?') : '?';
      const s2 = localR2 >= 0 && localR2 < rows ? (rawMatrix[localR2]?.[k] ?? '?') : '?';

      let combinedBig: bigint | null = null;
      if (v1 !== null && v2 !== null) {
        if (combineOp === 'or') combinedBig = v1 | v2;
        else if (combineOp === 'and') combinedBig = v1 & v2;
        else if (combineOp === 'min') combinedBig = v1 < v2 ? v1 : v2;
        else if (combineOp === 'max') combinedBig = v1 > v2 ? v1 : v2;
      }
      const b1End = Math.min(totalRows - 1, row1 + span - 1);
      const b2End = Math.min(totalRows - 1, row2 + span - 1);
      const overlapStart = Math.max(row1, row2);
      const overlapEnd = Math.min(b1End, b2End);
      const overlapRange: [number, number] | null =
        overlapStart <= overlapEnd ? [overlapStart, overlapEnd] : null;

      let alphaLetters: string[] | undefined;
      let popcountResult: number | undefined;
      if (combinedBig !== null && combineOp === 'or') {
        const setBits = extractSetBitIndices(combinedBig, bitWidth);
        popcountResult = setBits.length;
        if (supportsAlpha) {
          const base = alphaUpper ? 65 : 97;
          alphaLetters = setBits
            .filter((b) => b >= 0 && b < 26)
            .map((b) => String.fromCharCode(base + b));
        }
      }

      query = {
        l,
        r,
        len,
        k,
        block1: { row: row1, col: k, range: [row1, b1End], valueStr: s1, bigValue: v1 },
        block2: { row: row2, col: k, range: [row2, b2End], valueStr: s2, bigValue: v2 },
        overlapRange,
        combineOp,
        combinedBigInt: combinedBig,
        combinedDisplay: combinedBig !== null ? combinedBig.toString(10) : `${s1}, ${s2}`,
        alphaLetters,
        popcountResult,
      };
    }
  }

  return {
    varPath,
    rows,
    cols,
    totalRows,
    totalCols,
    rowOffset,
    partialRows,
    partialCols,
    bitWidth,
    rawMatrix,
    bigMatrix,
    computedMask,
    activeReads,
    activeWrite,
    sequenceLabels,
    sequenceVarPath,
    logArray,
    logVarPath,
    isBitmaskLike,
    supportsAlpha,
    alphaUpper,
    query,
  };
}

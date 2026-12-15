import test from 'node:test';
import assert from 'node:assert/strict';
import { executeCppTrace } from '../src/engines/cpp/tracer';
import { ValuePoolBuilder } from '../src/types/traceHelpers';
import type { TracePayload } from '../src/types/trace';
import {
  MAX_SPARSE_ROWS,
  analyzeSparseTableState,
  formatBitmaskCell,
} from '../src/visualizers/structures/sparseTableAnalyzer';

const JAVI_SPARSE_TABLE = `#include <bits/stdc++.h>
using namespace std;

struct SparseTable {
    int n;
    int maxlog;
    vector<vector<int>> st;
    vector<int> lg;
    void build(const string &s) {
        n = s.size();
        lg.assign(n + 1, 0);
        lg[1] = 0;
        for (int i = 2; i <= n; i++) lg[i] = lg[i / 2] + 1;
        maxlog = lg[n] + 1;
        st.assign(n, vector<int>(maxlog, 0));
        for (int i = 0; i < n; i++) st[i][0] = (1 << (s[i] - 'a'));
        for (int j = 1; j < maxlog; j++) {
            for (int i = 0; i + (1 << j) <= n; i++) {
                st[i][j] = st[i][j - 1] | st[i + (1 << (j - 1))][j - 1];
            }
        }
    }
    int q(int l, int r) {
        int len = r - l + 1;
        int k = lg[len];
        return __builtin_popcount(st[l][k] | st[r - (1 << k) + 1][k]);
    }
};

int main() {
    string s = "patata";
    SparseTable st;
    st.build(s);
    int l = 2, r = 4;
    cout << "Entre las posiciones " << l << " y " << r << " hay " << st.q(l-1, r-1) << " carácteres diferentes";
}`;

test('B5: Sparse Table analyzer verifies Javi values, causal fill progression, query intervals, and bitmask formats', () => {
  const trace = executeCppTrace(JAVI_SPARSE_TABLE, '');
  assert.equal(trace.status, 'ok');
  assert.equal(
    trace.fullStdout,
    'Entre las posiciones 2 y 4 hay 2 carácteres diferentes'
  );

  const lines = trace.sourceCode.split('\n');
  const assignLine = lines.findIndex((l) => l.includes('st.assign(n, vector<int>')) + 1;
  const mergeLine = lines.findIndex((l) => l.includes('st[i][j] = st[i][j - 1]')) + 1;
  const retLine = lines.findIndex((l) => l.includes('return __builtin_popcount(')) + 1;

  // Right after st.assign(...): uncomputed cells have computedMask === false
  const assignStep = trace.steps.findIndex(
    (s) => s.line === assignLine && (s.accesses ?? []).some((a) => a.target === 'st.st' && a.op === 'write')
  );
  assert.ok(assignStep >= 0);
  const assignAnalysis = analyzeSparseTableState(trace, assignStep, 'st.st');
  assert.ok(assignAnalysis);
  assert.equal(assignAnalysis.rows, 6);
  assert.equal(assignAnalysis.cols, 3);
  assert.deepEqual(assignAnalysis.logArray, [0, 0, 1, 1, 2, 2, 2]);
  assert.deepEqual(assignAnalysis.sequenceLabels, ['p', 'a', 't', 'a', 't', 'a']);
  assert.equal(assignAnalysis.computedMask[0][0], false);

  // Merge step: two reads [0,0], [1,0] and one write [0,1]
  const mergeStep = trace.steps.findIndex(
    (s) => s.line === mergeLine && (s.accesses ?? []).some((a) => a.target === 'st.st' && a.op === 'write')
  );
  assert.ok(mergeStep > assignStep);
  const mergeAnalysis = analyzeSparseTableState(trace, mergeStep, 'st.st');
  assert.ok(mergeAnalysis);
  assert.deepEqual(mergeAnalysis.activeWrite, [0, 1]);
  assert.equal(mergeAnalysis.activeReads.length, 2);
  assert.equal(mergeAnalysis.computedMask[0][1], true);
  assert.equal(mergeAnalysis.computedMask[2][2], false);

  // Query return step st.q(1, 3): exact final 6x3 table, intervals [1,2] & [2,3], overlap [2,2], {a, t} -> 2
  const retStep = trace.steps.findIndex((s) => s.line === retLine && s.eventType === 'return');
  assert.ok(retStep > mergeStep);
  const retAnalysis = analyzeSparseTableState(trace, retStep, 'st.st');
  assert.ok(retAnalysis);
  assert.equal(retAnalysis.isBitmaskLike, true);
  assert.equal(retAnalysis.supportsAlpha, true);
  assert.deepEqual(retAnalysis.rawMatrix, [
    ['32768', '32769', '557057'],
    ['1', '524289', '524289'],
    ['524288', '524289', '524289'],
    ['1', '524289', '0'],
    ['524288', '524289', '0'],
    ['1', '0', '0'],
  ]);
  assert.ok(retAnalysis.query);
  assert.equal(retAnalysis.query.l, 1);
  assert.equal(retAnalysis.query.r, 3);
  assert.equal(retAnalysis.query.len, 3);
  assert.equal(retAnalysis.query.k, 1);
  assert.equal(retAnalysis.query.block1.row, 1);
  assert.equal(retAnalysis.query.block1.col, 1);
  assert.deepEqual(retAnalysis.query.block1.range, [1, 2]);
  assert.equal(retAnalysis.query.block2.row, 2);
  assert.equal(retAnalysis.query.block2.col, 1);
  assert.deepEqual(retAnalysis.query.block2.range, [2, 3]);
  assert.deepEqual(retAnalysis.query.overlapRange, [2, 2]);
  assert.deepEqual(retAnalysis.query.alphaLetters, ['a', 't']);
  assert.equal(retAnalysis.query.popcountResult, 2);
});

test('B5: Bitmask formatter matches Dec/Bin/Bits/a-z accurately and disables a-z for non-alpha RMQ tables', () => {
  assert.equal(formatBitmaskCell(524289n, '524289', 'dec'), '524289');
  assert.equal(formatBitmaskCell(524289n, '524289', 'bin'), '10000000000000000001');
  assert.equal(formatBitmaskCell(524289n, '524289', 'bits'), '{0, 19}');
  assert.equal(formatBitmaskCell(524289n, '524289', 'alpha'), '{a, t}');

  const numericRmq = `#include <bits/stdc++.h>
using namespace std;
int main() {
    vector<int> a = {5, 1, 9, 2};
    int n = a.size();
    vector<int> lg(n + 1, 0);
    for (int i = 2; i <= n; i++) lg[i] = lg[i / 2] + 1;
    vector<vector<int>> rmq(n, vector<int>(3, 0));
    for (int i = 0; i < n; i++) rmq[i][0] = a[i];
    for (int j = 1; j < 3; j++)
        for (int i = 0; i + (1 << j) <= n; i++)
            rmq[i][j] = min(rmq[i][j - 1], rmq[i + (1 << (j - 1))][j - 1]);
    cout << rmq[0][2];
}`;
  const trace = executeCppTrace(numericRmq, '');
  assert.equal(trace.status, 'ok');
  assert.equal(trace.fullStdout, '1');
  const endAnalysis = analyzeSparseTableState(trace, trace.steps.length - 2, 'rmq');
  assert.ok(endAnalysis);
  assert.equal(endAnalysis.isBitmaskLike, false);
  assert.equal(endAnalysis.supportsAlpha, false);
});

test('F22: Sparse table caps rendered rows at 256 for n=50000, sets partial flags, and caches write timeline', () => {
  const pool = new ValuePoolBuilder();
  const zeroVid = pool.allocPrimitive(0, 'int');
  const rowVid = pool.allocArray('vector<int>', Array(16).fill(zeroVid));
  const stVid = pool.allocArray('vector<vector<int>>', Array(50000).fill(rowVid));

  const totalSteps = 2000;
  const steps = Array.from({ length: totalSteps }, (_, i) => ({
    stepIndex: i,
    line: 1,
    nextLine: i + 1 < totalSteps ? 1 : null,
    eventType: 'line' as const,
    diff: i === 0 ? { globalUpdates: { st: stVid } } : {},
    mutations: [],
    accesses: i === 500 ? [{ target: 'st', op: 'write' as const, indices: [300, 2] }] : undefined,
    io: { stdinCharsConsumed: 0, stdoutLen: 0, stdoutDelta: '' },
    narration: { key: 'narr.exprPlain' },
  }));

  const trace: TracePayload = {
    schemaVersion: '2.0.0',
    language: 'cpp',
    status: 'ok',
    sourceCode: '// 50k sparse table',
    stdin: '',
    fullStdout: '',
    metadata: { totalSteps: steps.length, truncated: false, executionTimeMs: 1, interactiveMode: false },
    directives: [],
    detectedViews: [],
    callGraphNodes: {},
    functionRanges: {},
    keyframeInterval: 32,
    valuePool: pool.toPool(),
    keyframes: { 0: { stepIndex: 0, globals: { st: stVid }, callStack: [] } },
    steps,
  };

  const t0 = performance.now();
  const first = analyzeSparseTableState(trace, 0, 'st');
  const coldMs = performance.now() - t0;

  assert.ok(first);
  assert.equal(first.rows, MAX_SPARSE_ROWS);
  assert.equal(first.cols, 16);
  assert.equal(first.totalRows, 50000);
  assert.equal(first.totalCols, 16);
  assert.equal(first.partialRows, true);
  assert.equal(first.partialCols, false);
  assert.equal(first.rowOffset, 0);

  const t1 = performance.now();
  const shifted = analyzeSparseTableState(trace, 500, 'st');
  const warmMs = performance.now() - t1;

  assert.ok(shifted);
  assert.equal(shifted.rows, MAX_SPARSE_ROWS);
  assert.ok(shifted.rowOffset > 0 && 300 >= shifted.rowOffset && 300 < shifted.rowOffset + shifted.rows);
  assert.deepEqual(shifted.activeWrite, [300, 2]);
  assert.equal(shifted.computedMask[300 - shifted.rowOffset][2], true);
  assert.ok(coldMs < 500, `Expected initial 50k analysis < 500ms, took ${coldMs.toFixed(2)}ms`);
  assert.ok(warmMs < 100, `Expected cached 50k analysis < 100ms, took ${warmMs.toFixed(2)}ms`);
});

test('F26: Negative and oversized bitmasks share consistent bit width across Bin and Bits', () => {
  const bin64 = formatBitmaskCell(-1n, '-1', 'bin');
  const bits64 = formatBitmaskCell(-1n, '-1', 'bits');
  assert.equal(bin64.replace(/[^1]/g, '').length, 64);
  assert.equal(bits64.split(',').length, 64);

  const bin32 = formatBitmaskCell(-1n, '-1', 'bin', false, 32);
  const bits32 = formatBitmaskCell(-1n, '-1', 'bits', false, 32);
  assert.equal(bin32.replace(/[^1]/g, '').length, 32);
  assert.equal(bits32.split(',').length, 32);

  const overflowBits = formatBitmaskCell(1n << 40n, String(1n << 40n), 'bits', false, 32);
  assert.ok(overflowBits.includes('+9 bits'), `Expected overflow badge in: ${overflowBits}`);
});


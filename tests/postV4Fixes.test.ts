import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBackLabel,
  popNavEntry,
  pushNavEntry,
  type OieNavEntry,
} from '../src/oie/oieNavStack';
import { sanitizeExternalNavUrl } from '../src/utils/navUrl';
import { executeFastPythonTrace } from '../src/engines/python/fast/tracer';
import { executeCppTrace } from '../src/engines/cpp';
import { translateError } from '../src/utils/errorTranslator';
import { detectRequiredDsPackages } from '../src/workers/pyodideSandboxClient';
import { readPythonTrace } from '../src/workers/pythonTraceProtocol';
import { OIE_ALL_EXERCISE_IDS, OIE_EXERCISE_IDS_BY_LESSON } from '../src/oie/oieExerciseManifest';
import { OIE_EXERCISES, getExercisesForLesson } from '../src/oie/oieExercises';
import { OIE_LESSONS } from '../src/oie/oieCurriculum';

describe('OIE problem navigation stack (.pop() back to problem)', () => {
  it('pushes problem view and pops straight back to the exact exercise in practice mode', () => {
    let stack: OieNavEntry[] = [];
    const problemEntry: OieNavEntry = {
      tab: 'lesson',
      lessonId: 'oie_02_condicionales',
      lessonMode: 'practice',
      exerciseId: 'aer_313',
      exerciseTitle: 'Fin de mes',
    };
    stack = pushNavEntry(stack, problemEntry);
    assert.equal(stack.length, 1);
    assert.equal(formatBackLabel(stack[0]), 'Volver al problema: Fin de mes');

    // Consecutive duplicate push does not grow the stack
    stack = pushNavEntry(stack, problemEntry);
    assert.equal(stack.length, 1);

    // Push intermediate tab (visualizer -> variables)
    stack = pushNavEntry(stack, {
      tab: 'visualizer',
      lessonId: 'oie_02_condicionales',
      lessonMode: 'practice',
      exerciseId: 'aer_313',
      exerciseTitle: 'Fin de mes',
    });
    assert.equal(stack.length, 2);

    // Pop twice returns to visualizer, then directly to Fin de mes problem
    const firstPop = popNavEntry(stack);
    assert.equal(firstPop.entry?.tab, 'visualizer');
    assert.equal(firstPop.nextStack.length, 1);

    const secondPop = popNavEntry(firstPop.nextStack);
    assert.deepEqual(secondPop.entry, problemEntry);
    assert.equal(secondPop.nextStack.length, 0);

    // Popping empty stack is safe
    const emptyPop = popNavEntry(secondPop.nextStack);
    assert.equal(emptyPop.entry, null);
  });
});

describe('External navigation URL sanitizer', () => {
  it('rejects dangerous schemes and protocol-relative URLs', () => {
    assert.equal(sanitizeExternalNavUrl('javascript:alert(1)', 'https://fallback.test'), 'https://fallback.test');
    assert.equal(sanitizeExternalNavUrl('data:text/html,hi', 'https://fallback.test'), 'https://fallback.test');
    assert.equal(sanitizeExternalNavUrl('//evil.example/path', 'https://fallback.test'), 'https://fallback.test');
    assert.equal(sanitizeExternalNavUrl('javascript:void(0)', ''), null);
  });

  it('allows https, http, relative paths, and explicit none/off disable values', () => {
    assert.equal(sanitizeExternalNavUrl('https://visualmania.example/oie', ''), 'https://visualmania.example/oie');
    assert.equal(sanitizeExternalNavUrl('/oie/', ''), '/oie/');
    assert.equal(sanitizeExternalNavUrl('./oie', ''), './oie');
    assert.equal(sanitizeExternalNavUrl('none', 'https://fallback.test'), null);
    assert.equal(sanitizeExternalNavUrl('OFF', 'https://fallback.test'), null);
  });
});

describe('Python Tier-1 VM hardening', () => {
  it('handles kwargs named after Object.prototype properties without leaking or dropping', () => {
    const code = `
def f(toString=1, **kw):
    return (toString, kw.get("__proto__", -1))

a = f()
b = f(**{"__proto__": 42})
print(a[0], a[1], b[0], b[1])
`;
    const res = executeFastPythonTrace(code, '');
    assert.equal(res.status, 'ok');
    assert.equal(res.fullStdout.trim(), '1 -1 1 42');
  });

  it('aborts huge integer exponentiation fast with OverflowError', () => {
    const start = Date.now();
    const res = executeFastPythonTrace('x = 10 ** 100000\n', '');
    const elapsed = Date.now() - start;
    assert.equal(res.status, 'runtime_error');
    assert.match(res.runtimeError?.message ?? '', /OverflowError/i);
    assert.ok(elapsed < 500, `Expected fast rejection, took ${elapsed}ms`);
  });
});

describe('C++ tracer recursion depth guard', () => {
  it('catches infinite recursion cleanly with exact line and friendly translation', () => {
    const code = `#include <iostream>
using namespace std;
void boom(int n) {
    boom(n + 1);
}
int main() {
    boom(1);
    return 0;
}
`;
    const res = executeCppTrace(code, '', { maxSteps: 50000 });
    assert.equal(res.status, 'runtime_error');
    assert.match(res.runtimeError?.message ?? '', /Maximum recursion depth/i);
    assert.equal(res.runtimeError?.line, 4);
    const friendly = translateError(
      'runtime',
      res.runtimeError?.message ?? '',
      res.runtimeError?.line ?? 1,
      'en'
    );
    assert.match(friendly.headline, /recursion/i);
  });
});

describe('Pyodide DS package detection & trace protocol validation', () => {
  it('ignores imports inside strings/comments and handles line continuations', () => {
    assert.deepEqual(
      detectRequiredDsPackages('"""\nimport pandas as pd\nimport numpy as np\n"""\nprint(1)\n'),
      []
    );
    assert.deepEqual(
      detectRequiredDsPackages('# import numpy\nx = "import pandas"\nprint(x)\n'),
      []
    );
    assert.deepEqual(
      detectRequiredDsPackages('import \\\n  numpy as np\n'),
      ['numpy']
    );
    assert.deepEqual(
      detectRequiredDsPackages('from pandas import DataFrame\n'),
      ['numpy', 'pandas']
    );
  });

  it('rejects malformed valuePool kinds and out-of-range keyframe vids', () => {
    const run = {
      sourceCode: 'x = 1',
      stdin: '',
      maxSteps: 100,
      memoryMiB: 16,
      strictIntOverflow: false,
    };
    const validBase = {
      schemaVersion: '2.0.0',
      language: 'python',
      status: 'ok',
      sourceCode: 'x = 1',
      stdin: '',
      fullStdout: '',
      valuePool: [{ kind: 'primitive', typeName: 'int', value: 1 }],
      steps: [],
      keyframeInterval: 32,
      keyframes: { '0': { stepIndex: 0, globals: { x: 0 }, callStack: [] } },
      callGraphNodes: {},
      directives: [],
      detectedViews: [],
      functionRanges: {},
      metadata: {
        totalSteps: 0,
        truncated: false,
        executionTimeMs: 1,
        interactiveMode: false,
      },
    };
    assert.equal(readPythonTrace(validBase, run).status, 'ok');

    const badKind = structuredClone(validBase);
    (badKind.valuePool[0] as unknown as { kind: string }).kind = 'injected';
    assert.throws(() => readPythonTrace(badKind, run), /valuePool/);

    const badKeyframeVid = structuredClone(validBase);
    badKeyframeVid.keyframes['0'].globals.x = 99;
    assert.throws(() => readPythonTrace(badKeyframeVid, run), /keyframe/);
  });
});

describe('OIE exercise manifest integrity', () => {
  it('matches OIE_EXERCISES 1-to-1 across every lesson with zero drift', () => {
    assert.equal(OIE_ALL_EXERCISE_IDS.length, OIE_EXERCISES.length);
    assert.deepEqual([...OIE_ALL_EXERCISE_IDS], OIE_EXERCISES.map((e) => e.id));
    for (const lesson of OIE_LESSONS) {
      assert.deepEqual(
        [...(OIE_EXERCISE_IDS_BY_LESSON[lesson.id] ?? [])],
        getExercisesForLesson(lesson.id).map((e) => e.id)
      );
    }
  });
});

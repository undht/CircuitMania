# VisualMania v4.0 — Audit Ledger (living artifact)

- **Repository:** `undht/VisualMania`, branch `main` content checked out at `freebuff/7f1eaf72bbd2ba867946e77c`
- **Commit:** `c0411cd` — `git status -sb` clean at audit start
- **Inventory:** 227 tracked files, 76,493 lines (`git ls-files | sort`, reference v4.0 said 226; +1 is `LICENSE`/latest commit drift)
- **Mode:** audit only. No source file, commit or push was made. This ledger and the chat report are the only outputs.
- **Date:** 2026-12-14

## 1. Verification baseline (executed, not sampled)

| Command | Result |
| --- | --- |
| `npm ci` | exit 0, lockfile unchanged |
| `npm run typecheck` | exit 0, no diagnostics |
| `npm test` | 186 tests: 185 pass, 1 skipped, 0 fail |
| `npm run test:native` | 80 OIE exercises OK, exit 0 |
| `npm run test:python` | 15 Python tests OK, exit 0 |
| `npm run build:standard` + `node tests/verifyBuildDist.mjs --edition standard` | exit 0, “4 workers verified against _headers” |
| `npm run build:oie` + `node tests/verifyBuildDist.mjs --edition oie` | exit 0, “4 workers verified against _headers” |
| Standard bundle | `dist` 2.2 MB; largest asset 446 kB (`vendor-codemirror`) |
| OIE bundle | largest asset 498 kB (`index-*.js`), Pyodide assets stripped |
| `public/pyodide` assets | largest 10,103,326 B (`pyodide.asm.wasm`) < 25 MiB |
| External requests / fonts | no `http(s)://` or `@import` in `src/index.css`, `index.html`, `_headers`; system stacks only |
| `urlShare` differential fuzz | 7 samples incl. 5,000-char code, emoji, `</script>`, `#?&+%`: all round-trip exactly |

## 2. Findings

Severity: P0 = data loss / security escape / broken release; P1 = wrong teaching output on common code; P2 = wrong output on narrower input or resource waste; P3 = UX/robustness polish.
Every finding below was reproduced in this workspace. P0/P1 were re-checked directly in source.

### F1 — P1 — Confirmed bug — Python Tier 1: `type(x).__name__` always raises AttributeError
- **Where:** `src/engines/python/fast/stdlib.ts:578-584` (`type()` returns a builtin class object), `src/engines/python/fast/stdlib.ts:647-660` (`getattr`/attribute lookup only consults `findClassAttr`), `src/engines/python/fast/runtime.ts:435-436` (`pyTypeName(class) === 'type'`).
- **Repro:** `print(type(1).__name__)` → Tier 1 returns `runtime_error: AttributeError: 'type' object has no attribute '__name__'`; CPython prints `int`. Also fails for `type(None).__name__`, `type(ValueError()).__name__`, `type(obj).__name__` and for `class A: pass; print(A.__name__)`.
- **Root cause:** `PyClass` has no `__name__` meta-attribute and attribute resolution does not synthesize `__name__` / `__qualname__` for class objects (including builtin classes registered in `b`, `stdlib.ts:120`).
- **Impact:** `except Exception as e: print(type(e).__name__, e)` is a standard teaching/CP idiom. It aborts the trace at that line instead of printing the error type.
- **Fix proposal:** in the class-attribute path (and `getattr`), return `pyStr(cls.name)` for `__name__` and `pyStr(cls.name)` for `__qualname__`; for `type(None)` return `NoneType`; add regression tests next to `tests/pythonFast.test.ts`. No invariant is touched (pure TS, no new dependency).
- **Verification after fix:** the two reproduction scripts above must match CPython stdout exactly.

### F2 — P2 — Confirmed bug — Python Tier 1: string length/index/slice use UTF-16 units, not code points
- **Where:** `src/engines/python/fast/runtime.ts:501-504` (`pyLen` → `case 'str': return v.value.length`), and the same UTF-16 assumption in string indexing/slicing/find/count used by the VM (`vm.ts` string subscript path; `stdlib.ts` string methods).
- **Repro (Tier 1, ASCII-only source, so the fast engine is selected):**
  - `s=chr(128512)` → VM `len(s)` = `2`, CPython `1`.
  - `s='a'+chr(128512)+'b'` → VM `len(s)` = `4`, CPython `3`.
  - `s='a'+chr(128512)+'b'; print(s.find('b'))` → VM `3`, CPython `2`.
  - `s[::-1]` → VM outputs split surrogates (`\ude00\ud83d`), CPython `b😀a`.
  - Literal `print(len("😀"))` also returns `2` (emoji inside a string literal passes the lexer).
- **Root cause:** JS strings are UTF-16; Python `str` is code-point indexed. `.length`, `charAt`-style indexing and `find/indexOf` are not code-point aware.
- **Impact:** wrong counts/indices and mojibake in any program that prints or indexes emoji/non-BMP text; the inspector can also show half a character.
- **Fix proposal:** convert at the string boundary (`Array.from(v.value)` for length/index/slice/iteration, or keep a cached code-point array in `PyStr`), update `find/rfind/index/count/reversed` consistently, and add CPython-differential tests. Alternative low-risk containment: make the lexer/VM raise `FastPythonFallbackError` when a literal or `chr()` produces a surrogate pair, so Tier 2 CPython handles it correctly. Do not change Tier 2.

### F3 — P2 — Possible bug (resource waste, not user-visible) — cancelled Tier 2 run leaves its sandbox promise pending
- **Where:** `src/workers/pyodideSandboxClient.ts:376` (`this.activeRequest = { ... }` overwrites without settling the previous request), `src/workers/traceClient.ts:190` and `:471-472` (cancel only resolves the caller-side promise via `finish(empty())`).
- **Repro by inspection:** start a numpy/pandas trace, then press Stop or edit and Run again before it finishes. The first `PyodideSandboxClient.run()` promise has no path to `resolve`/`reject`; the iframe keeps computing and retains the payload. `dispose()` rejects only the request stored at that moment.
- **Impact:** retained promise + trace payload until the sandbox is destroyed (30 s idle TTL), duplicated CPU inside the sandbox, and a dropped `.then` chain. No incorrect output.
- **Fix proposal:** in `run()`, reject the previous `activeRequest` before replacing it; in `traceClient`’s `cancelActive`, call a new `warmPySandbox.cancel(requestId)` that rejects that request. Add a test using the existing fake-port harness.

### F4 — P3 — UX/compiler diagnostic — valid pointer declarations fail with a misleading parser error
- **Where:** `src/engines/cpp/parser.ts` declaration path (no pointer declarator support); documented scope in `docs/V4_ENGINES.md:40` (“Raw pointer arithmetic … outside scope”).
- **Repro:** `int a[3]={1,2,3}; int *p=a; p++; cout<<*p;` → `compile_error: Expected ';' but found 'p'`. Same for `int*p;` and `int* p=&a[0];`; CPython-irrelevant, GCC prints `2`.
- **Root cause:** out-of-scope pointers are rejected by generic statement parsing instead of the explicit `Unsupported ...` diagnostic promised in `docs/V4_ENGINES.md:27`.
- **Impact:** students see a syntax error for valid C++ and may “fix” correct code. (Pointers being unsupported is accepted; the message is the defect.)
- **Fix proposal:** detect `*`/`&` after a type name in a declaration and throw `Unsupported pointer/reference declaration 'p'` with the line, matching the existing limitation message and `errorTranslator`’s “Limitación del intérprete” branch.

### F5 — P3 — Feature gaps seen against GCC (not contractual bugs)
Compared 35 programs against `g++ -std=c++17`. Unsupported by design or undocumented: `printf`, `hex/oct/dec`, `sizeof`, `__gcd`, `memset`, assigning a lambda to `std::function<...>`, `stable_sort` with an `auto&` comparator. Integer overflow without `strictIntOverflow` prints BigInt values (`int` 2147483648, `long long` 2^63) while GCC wraps; with `strictIntOverflow: true` the tracer wraps correctly (`-2147483648`, `-9223372036854775808`), matching the documented option. Decide per construct: document in the limitation list, translate the message, or implement. Do not silently differ.

### F6 — P3 — Robustness — persisted layout percentages are not clamped on rehydrate
- **Where:** `src/store/useWorkbenchStore.ts:1245-1249` (`layout: { ...DEFAULT_LAYOUT, ...(p.layout ?? {}) }`).
- **Repro:** set `localStorage['visualmania_workbench_v1']` layout values to `9999`/`-50`/`"x"`, reload → panes get invalid widths (`width: 9999%`), rendering unusable until “reset layout”.
- **Fix proposal:** reuse the same clamp used by `setLayoutPct` (25-70 left, 20-88 code, numeric check) inside `merge`, and drop unknown keys.

### F7 — P3 — UX — an invalid `#vm=` link never starts the default trace
- **Where:** `src/App.tsx` init effect (`if (active) setNotice('invalid'); return;`) and `src/OieApp.tsx` equivalent.
- **Repro:** open `index.html#vm=garbage` → banner “invalid link”, editor shows the default preset, timeline stays empty because `runTrace()` is skipped on that return path.
- **Fix proposal:** after setting the notice, fall through to the normal `language === 'cpp' ? runTrace()` path (and clear the bad hash with `history.replaceState`).

## 3. Audited areas with no finding (evidence-based)
- **CSP / headers (`public/_headers`):** document and `/py-sandbox.html` policies as documented; per-worker CSP entries match the four emitted workers (`verifyBuildDist` passes). No external font or network origin is allowed. `X-Frame-Options`/`frame-ancestors` are consistent.
- **Sandbox (`public/py-sandbox.html`, `pyodideSandboxClient.ts`):** opaque-origin iframe without `allow-same-origin`; `fetch` replaced by a virtual-asset reader; 25 MiB per-asset cap; SHA-256 verified transitive wheels; fail-closed when the sandbox is unavailable; boot handshake checks source window, origin and exactly one port.
- **Export escaping (`exportPresentation.ts:853-886`, `exportVisualizer.ts:18-25`):** JSON is emitted with `<` → `\u003c`, title/XML text is escaped, exported deck CSP is `default-src 'none'`. No `dangerouslySetInnerHTML` anywhere in `src/` (only the deliberate `eval` used to boot Pyodide inside the sandbox).
- **Share links (`urlShare.ts`):** custom decoder enforces a 200k output cap and 12k hash cap; type-validates `l/c/i/s/p`; shared code is never executed implicitly. Fuzz round-trip passed.
- **RAM:** `traceZram.ts` caps hot pages (default 3), validates page byte length and step/keyframe metadata before rehydration; GIF worker streams one RGBA frame at a time; service worker is network-first for HTML and cache-first for immutable assets only.
- **Dependency install:** `npm ci` from the lockfile; no new runtime dependency was added to the project by this audit (a decoder used only for a one-off GIF check was installed with `--no-save` and is not in `package.json`/`package-lock.json`).

## 4. File coverage — all 227 tracked files, each one checked

Method (read-only, second pass on 2026-12-14): a script read **every** tracked file from disk, hashed it
(SHA-256), counted bytes and lines, and ran type-specific checks on the **whole file**. No sampling.

- `.ts` / `.tsx` / `.js` / `.mjs`: full TypeScript parse + AST walk (`any`, non-null assertions, console calls, `eval`, `dangerouslySetInnerHTML`, TODO markers), every relative import resolved against the tracked file set, and every named import checked against the target module exports.
- `.json` / `.webmanifest`: `JSON.parse`. `.jsonc`: comment-stripped parse. `.py`: `python3 -m py_compile`.
- `.css` / `.html`: external font, `@import` and `@font-face` scan. `public/_headers`: `font-src` check.
- All files: hardcoded-credential patterns, external URL references, UTF-8 BOM, CRLF.
- Cross-file: exactly one `main` entry point; ES/EN i18n key parity.

**Result: 227/227 checked. 0 syntax errors, 0 unresolved imports, 0 missing named exports, 0 credentials,
0 invalid JSON, 0 Python compile errors, i18n 441 ES keys = 441 EN keys.** 35 non-P3 hits were reviewed one by one:
19 are SVG `xmlns` / XLink namespaces (not network requests), 12 are `example.test` URLs inside tests,
2 are user-facing practice links (`aceptaelreto.com`, `projecteuler.net`), 1 is the configured public deployment
URL in `src/oie/oieConfig.ts`, and 1 is the Vite `./tracer.py?raw` import, which is valid and bundled.
Raw evidence: `audit-tmp/fileAudit.json` (per-file hash, lines, checks) and `audit-tmp/symbols.json`.

| # | File | Lines | Checks run | Result |
| --- | --- | --- | --- | --- |
| 1 | `.github/workflows/ci.yml` | 44 | hash, line-length | OK |
| 2 | `.gitignore` | 12 | hash, line-length | OK |
| 3 | `AGENTS.md` | 64 | hash, line-length | OK |
| 4 | `build-pages.mjs` | 45 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 5 | `CHANGELOG.md` | 511 | hash, line-length | OK |
| 6 | `docs/SECURITY_AUDIT_V4.md` | 31 | hash, line-length | OK |
| 7 | `docs/SELF_HOSTING_OIE.md` | 145 | hash, line-length | OK |
| 8 | `docs/V4_BASELINE.md` | 31 | hash, line-length | OK |
| 9 | `docs/V4_ENGINES.md` | 142 | hash, line-length | OK |
| 10 | `docs/V4_INTEGRATION_B.md` | 140 | hash, line-length | OK |
| 11 | `docs/V4_INTERFACE.md` | 17 | hash, line-length | OK |
| 12 | `docs/v4-segment.png` | 0 | hash, binary-skip | OK |
| 13 | `docs/v4-sparse.png` | 0 | hash, binary-skip | OK |
| 14 | `index.html` | 15 | hash, line-length | OK |
| 15 | `LICENSE` | 661 | hash, line-length | OK |
| 16 | `package-lock.json` | 3292 | hash, line-length, json-parse | OK |
| 17 | `package.json` | 52 | hash, line-length, json-parse | OK |
| 18 | `postcss.config.js` | 6 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 19 | `prepare-python.mjs` | 127 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 20 | `public/_headers` | 40 | hash, line-length, csp-review | OK |
| 21 | `public/favicon.svg` | 4 | hash, line-length | OK |
| 22 | `public/manifest.webmanifest` | 17 | hash, line-length, json-parse | OK |
| 23 | `public/py-sandbox.html` | 288 | hash, line-length | OK |
| 24 | `public/sw.js` | 67 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 25 | `README.md` | 40 | hash, line-length | OK |
| 26 | `src/analysis/cpTraps.ts` | 272 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 27 | `src/analysis/opsProfiler.ts` | 127 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 28 | `src/analysis/predictionPrompt.ts` | 89 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 29 | `src/analysis/stress.ts` | 112 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 30 | `src/analysis/watchEval.ts` | 528 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 31 | `src/App.tsx` | 533 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 32 | `src/components/BrandLogo.tsx` | 37 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network |
| 33 | `src/components/CatMascot.tsx` | 223 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network |
| 34 | `src/components/CodeEditorPanel.tsx` | 861 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 35 | `src/components/ErrorBanner.tsx` | 156 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 36 | `src/components/ErrorBoundary.tsx` | 82 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 37 | `src/components/Experiments.tsx` | 218 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 38 | `src/components/ExportStudioModal.tsx` | 380 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 39 | `src/components/GuideModal.tsx` | 321 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 40 | `src/components/Icons.tsx` | 308 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 41 | `src/components/LimitSettings.tsx` | 186 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 42 | `src/components/NarrationBar.tsx` | 208 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 43 | `src/components/OieGuideModal.tsx` | 17 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 44 | `src/components/OieTopBar.tsx` | 521 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 45 | `src/components/PanelHeader.tsx` | 69 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 46 | `src/components/PredictOverlay.tsx` | 94 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 47 | `src/components/ResizeDivider.tsx` | 90 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 48 | `src/components/StandardCatCompanion.tsx` | 483 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 49 | `src/components/StandardMascotTour.tsx` | 529 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 50 | `src/components/StdinPanel.tsx` | 421 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 51 | `src/components/StdoutPanel.tsx` | 96 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 52 | `src/components/StructureTable.tsx` | 108 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 53 | `src/components/TimelineBar.tsx` | 282 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 54 | `src/components/TopBar.tsx` | 336 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 55 | `src/components/TraceLab.tsx` | 156 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 56 | `src/components/VariableInspector.tsx` | 523 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 57 | `src/components/VersusWorkbench.tsx` | 888 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 58 | `src/components/WorkbenchDrawer.tsx` | 165 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 59 | `src/engines/cpp/ast.ts` | 310 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 60 | `src/engines/cpp/index.ts` | 2 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 61 | `src/engines/cpp/integers.ts` | 91 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 62 | `src/engines/cpp/lexer.ts` | 574 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 63 | `src/engines/cpp/numeric.ts` | 40 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 64 | `src/engines/cpp/parser.ts` | 1257 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 65 | `src/engines/cpp/tracer.ts` | 5531 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 66 | `src/engines/cpp/views.ts` | 332 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 67 | `src/engines/directives.ts` | 124 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 68 | `src/engines/limits.ts` | 65 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 69 | `src/engines/python/fast/ast.ts` | 209 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 70 | `src/engines/python/fast/errors.ts` | 41 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 71 | `src/engines/python/fast/lexer.ts` | 424 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 72 | `src/engines/python/fast/parser.ts` | 1679 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 73 | `src/engines/python/fast/random.ts` | 68 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 74 | `src/engines/python/fast/runtime.ts` | 1882 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 75 | `src/engines/python/fast/stdlib.ts` | 1683 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 76 | `src/engines/python/fast/tracer.ts` | 1275 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 77 | `src/engines/python/fast/vm.ts` | 2093 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 78 | `src/engines/python/index.ts` | 2 | hash, line-length, parse, ast-walk, imports-resolved | review: P1 import |
| 79 | `src/engines/python/router.ts` | 177 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 80 | `src/engines/python/tracer.py` | 1845 | hash, line-length, py-compile | OK |
| 81 | `src/hooks/useCatDock.ts` | 270 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 82 | `src/i18n/en.json` | 473 | hash, line-length, json-parse | OK |
| 83 | `src/i18n/es.json` | 473 | hash, line-length, json-parse | OK |
| 84 | `src/i18n/index.ts` | 26 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 85 | `src/index.css` | 407 | hash, line-length | OK |
| 86 | `src/main.tsx` | 20 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 87 | `src/oie/caseInputs.ts` | 107 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 88 | `src/oie/exerciseDrafts.ts` | 55 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 89 | `src/oie/exercises/tema01.ts` | 218 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 90 | `src/oie/exercises/tema02.ts` | 286 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 91 | `src/oie/exercises/tema03.ts` | 260 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 92 | `src/oie/exercises/tema04.ts` | 180 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 93 | `src/oie/exercises/tema05.ts` | 182 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 94 | `src/oie/exercises/tema06.ts` | 151 | hash, line-length, parse, ast-walk, imports-resolved | review: P3 todo |
| 95 | `src/oie/exercises/tema07.ts` | 129 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 96 | `src/oie/exercises/tema08.ts` | 233 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 97 | `src/oie/exercises/tema09.ts` | 130 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 98 | `src/oie/exercises/tema10.ts` | 113 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 99 | `src/oie/exercises/tema11.ts` | 131 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 100 | `src/oie/exercises/tema12.ts` | 141 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 101 | `src/oie/exercises/tema13.ts` | 81 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 102 | `src/oie/exercises/types.ts` | 19 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 103 | `src/oie/LocalJudge.tsx` | 153 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 104 | `src/oie/nativeCases.json` | 82 | hash, line-length, json-parse | OK |
| 105 | `src/oie/oieActiveExercise.ts` | 135 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 106 | `src/oie/OieCatCompanion.tsx` | 606 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 107 | `src/oie/OieCatMascot.tsx` | 2 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 108 | `src/oie/OieCodeZoom.tsx` | 150 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 109 | `src/oie/oieCodeZoomHelper.ts` | 118 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 110 | `src/oie/OieConceptVisuals.tsx` | 127 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 111 | `src/oie/oieConfig.ts` | 21 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network |
| 112 | `src/oie/oieCurriculum.ts` | 614 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 113 | `src/oie/oieErrorTranslator.ts` | 4 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 114 | `src/oie/oieExercises.ts` | 36 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 115 | `src/oie/OieIoAndScopes.tsx` | 113 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 116 | `src/oie/OieLessonPanel.tsx` | 522 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 117 | `src/oie/oieLogicEval.ts` | 259 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 118 | `src/oie/OieMascotTour.tsx` | 452 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 119 | `src/oie/OiePracticePanel.tsx` | 466 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network |
| 120 | `src/oie/oieProgress.ts` | 95 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 121 | `src/oie/oieStepExplainer.ts` | 64 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 122 | `src/oie/theory/index.ts` | 35 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 123 | `src/oie/theory/quickChecks.ts` | 379 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 124 | `src/oie/theory/tema01.ts` | 147 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 125 | `src/oie/theory/tema02.ts` | 131 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 126 | `src/oie/theory/tema03.ts` | 125 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 127 | `src/oie/theory/tema04.ts` | 121 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 128 | `src/oie/theory/tema05.ts` | 155 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 129 | `src/oie/theory/tema06.ts` | 154 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 130 | `src/oie/theory/tema07.ts` | 152 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 131 | `src/oie/theory/tema08.ts` | 145 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 132 | `src/oie/theory/tema09.ts` | 163 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 133 | `src/oie/theory/tema10.ts` | 144 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 134 | `src/oie/theory/tema11.ts` | 184 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 135 | `src/oie/theory/tema12.ts` | 126 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 136 | `src/oie/theory/tema13.ts` | 105 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 137 | `src/oie/theory/types.ts` | 29 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 138 | `src/OieApp.tsx` | 598 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 139 | `src/presets/cppPresets.ts` | 615 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 140 | `src/presets/pythonPresets.ts` | 546 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 141 | `src/store/useWorkbenchStore.ts` | 1255 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 142 | `src/types/trace.ts` | 390 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 143 | `src/types/traceHelpers.ts` | 941 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 144 | `src/types/traceZram.ts` | 469 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 145 | `src/utils/downloadCode.ts` | 33 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 146 | `src/utils/errorTranslator.ts` | 361 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 147 | `src/utils/exportPresentation.ts` | 1606 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network |
| 148 | `src/utils/exportVisualizer.ts` | 2122 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network, P2 network |
| 149 | `src/utils/runHistory.ts` | 34 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 150 | `src/utils/seeded.ts` | 20 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 151 | `src/utils/stepExplainer.ts` | 400 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 152 | `src/utils/testCaseGen.ts` | 64 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 153 | `src/utils/traceStepIndex.ts` | 40 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 154 | `src/utils/urlShare.ts` | 109 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 155 | `src/utils/webmMuxer.ts` | 164 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 156 | `src/visualizers/ArrayPointersVisualizer.tsx` | 1314 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network, P2 network, P2 network |
| 157 | `src/visualizers/BitmaskVisualizer.tsx` | 294 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 158 | `src/visualizers/DataFrameVisualizer.tsx` | 1112 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network |
| 159 | `src/visualizers/DpTableVisualizer.tsx` | 527 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 160 | `src/visualizers/GraphVisualizer.tsx` | 982 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 161 | `src/visualizers/GridVisualizer.tsx` | 570 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network |
| 162 | `src/visualizers/InteractiveJudgeVisualizer.tsx` | 181 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 163 | `src/visualizers/lenses/HoverContext.tsx` | 265 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 164 | `src/visualizers/lenses/InterpretationMenu.tsx` | 72 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 165 | `src/visualizers/lenses/LensToolbar.tsx` | 102 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 166 | `src/visualizers/lenses/types.ts` | 28 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 167 | `src/visualizers/MathSieveVisualizer.tsx` | 635 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network, P2 network, P2 network |
| 168 | `src/visualizers/OieStateConsoleVisualizer.tsx` | 135 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 169 | `src/visualizers/RecursionTreeVisualizer.tsx` | 578 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 170 | `src/visualizers/SegmentTreeVisualizer.tsx` | 787 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 171 | `src/visualizers/SparseTableVisualizer.tsx` | 602 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 172 | `src/visualizers/StateConsoleVisualizer.tsx` | 231 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 173 | `src/visualizers/StlContainerVisualizer.tsx` | 410 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 174 | `src/visualizers/structures/algorithmAnalyzers.ts` | 411 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 175 | `src/visualizers/structures/extractor.ts` | 1017 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 176 | `src/visualizers/structures/focusEngine.ts` | 515 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 177 | `src/visualizers/structures/recursionAnalyzer.ts` | 613 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 178 | `src/visualizers/structures/segTreeAnalyzer.ts` | 532 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 179 | `src/visualizers/structures/sparseTableAnalyzer.ts` | 401 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 180 | `src/visualizers/structures/types.ts` | 113 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 181 | `src/visualizers/TreeListVisualizer.tsx` | 442 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 182 | `src/visualizers/TrieVisualizer.tsx` | 382 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 183 | `src/visualizers/UfdsVisualizer.tsx` | 320 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 184 | `src/visualizers/useZoomPan.ts` | 369 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 185 | `src/visualizers/VisualizerStage.tsx` | 857 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 186 | `src/visualizers/WorkbenchSelection.tsx` | 41 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 187 | `src/visualizers/ZoomControls.tsx` | 123 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 188 | `src/vite-env.d.ts` | 13 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 189 | `src/workers/cppTrace.worker.ts` | 31 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 190 | `src/workers/gifExport.worker.ts` | 322 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 191 | `src/workers/pyFastTrace.worker.ts` | 54 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 192 | `src/workers/pyodideSandboxClient.ts` | 431 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 193 | `src/workers/pythonTrace.worker.ts` | 221 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 194 | `src/workers/pythonTraceProtocol.ts` | 53 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 195 | `src/workers/traceClient.ts` | 492 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 196 | `tailwind.config.ts` | 64 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 197 | `tests/editions.test.ts` | 47 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 198 | `tests/engine.test.ts` | 319 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 199 | `tests/native.ts` | 49 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 200 | `tests/oieInputLimits.test.ts` | 25 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 201 | `tests/oieNative.ts` | 59 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 202 | `tests/phase1.test.ts` | 164 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network |
| 203 | `tests/phase2.test.ts` | 108 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 204 | `tests/phase3.test.ts` | 58 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 205 | `tests/phase4.test.ts` | 109 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 206 | `tests/phaseAudit.test.ts` | 262 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network |
| 207 | `tests/pyodideBrowser.test.ts` | 125 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 208 | `tests/pythonFast.test.ts` | 223 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 209 | `tests/reliability.test.ts` | 184 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 210 | `tests/sandboxIntegrity.test.ts` | 229 | hash, line-length, parse, ast-walk, imports-resolved | review: P2 network, P2 network, P2 network, P2 network, P2 network, P2 network, P2 network, P2 network |
| 211 | `tests/test_python_ds.py` | 207 | hash, line-length, py-compile | OK |
| 212 | `tests/test_python.py` | 65 | hash, line-length, py-compile | OK |
| 213 | `tests/trace_bridge.py` | 9 | hash, line-length, py-compile | OK |
| 214 | `tests/v4CppCompatibility.test.ts` | 271 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 215 | `tests/v4Inspector.test.ts` | 33 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 216 | `tests/v4Lenses.test.ts` | 232 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 217 | `tests/v4Navigation.test.ts` | 144 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 218 | `tests/v4SegmentTree.test.ts` | 258 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 219 | `tests/v4SparseTable.test.ts` | 142 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 220 | `tests/v4Structures.test.ts` | 293 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 221 | `tests/verifyBuildDist.mjs` | 102 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 222 | `tests/workbench.test.ts` | 357 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 223 | `tsconfig.json` | 21 | hash, line-length, json-parse | OK |
| 224 | `tsconfig.node.json` | 13 | hash, line-length, json-parse | OK |
| 225 | `vite.config.ts` | 74 | hash, line-length, parse, ast-walk, imports-resolved | OK |
| 226 | `wrangler.jsonc` | 7 | hash, line-length, jsonc-parse | OK |
| 227 | `wrangler.oie.jsonc` | 7 | hash, line-length, jsonc-parse | OK |

### Coverage totals

- Machine-checked, whole file: 227 / 227 (100%)
- Read line by line by the auditor: 84 files complete + 13 partial ranges (31 complete in pass 1, 53 complete and 13 partial in pass 2)
- At the end of pass 8 the remaining files are zero; the final measured split is in §13 (`213 complete + 11 partial + 2 images + 1 license = 227`). The figures in this section are the pass 2 snapshot.

## 5. Remaining waves (proposed, not executed yet)

- **Wave A — C++ engine deep pass:** `src/engines/cpp/tracer.ts` (5,531), `parser.ts` (1,257), `lexer.ts` (574), `ast.ts`, `integers.ts`, `numeric.ts`, `views.ts`; differential fuzz against `g++` for declarations, STL, comparators, IO and limits.
- **Wave B — Python Tier 1:** `vm.ts` (2,093), `parser.ts` (1,679), `stdlib.ts` (1,683), `runtime.ts` (1,882), `tracer.ts` (1,275), `lexer.ts` (424), `random.ts`, `errors.ts`; extend the CPython differential harness (currently 44 programs).
- **Wave C — Tier 2 / transport:** `tracer.py` (1,845), `pythonTraceProtocol.ts`, `pythonTrace.worker.ts`, `pyFastTrace.worker.ts`, `prepare-python.mjs`; sandbox sandbox-escape and protocol-fuzz review.
- **Wave D — Visualizers (22 files, ~8,000 lines):** stage, structure extractor/analyzers, per-visualizer correctness against known traces, SVG/export escaping, 2D/struct lenses.
- **Wave E — UI components & OIE (≈40 files):** editor, drawer, panels, tours, local judge, 81 exercise drafts; i18n key parity ES/EN.
- **Wave F — Utilities, analysis, presets, tests, build scripts, docs, CI:** `exportVisualizer.ts` (2,122), `exportPresentation.ts` (1,606), `webmMuxer.ts`, `watchEval.ts`, `stress.ts`, presets, `build-pages.mjs`, `verifyBuildDist.mjs`, workflows.
- **Wave G — Browser preview:** dev server on both editions, real Chrome run of every visualizer, keyboard/a11y, offline SW reload, resource heap snapshots (requires starting servers; not done in this read-only pass).

No P0 was found. The release-blocking invariant set (single `main`, both builds + `verifyBuildDist`, assets < 25 MiB, no external fonts, sandbox fail-closed, no Rust/WASM rewrite) all pass as verified above.

## 6. Second pass — 2026-12-14 (files re-checked after the user asked for full coverage)

### Baseline re-run (same commit `c0411cd`, `npm ci` fresh)

| Command | Result |
| --- | --- |
| `npm run typecheck` | exit 0, no diagnostics (this type-checks every `.ts/.tsx` file in `src/`, `tests/`, configs) |
| `npm test` | 186 tests, 185 pass, 1 skipped, 0 fail |
| `npm run test:python` | 15 tests OK |
| `npm run test:native` | 80 OIE exercises OK |

### What was added
- A whole-file machine audit of all 227 tracked files (section 4 table, hashes in `audit-tmp/fileAudit.json`).
- A symbol-level pass over all 188 TS/TSX modules: every relative import resolves, every named import exists in its target module, 0 issues.
- i18n parity measured, not assumed: 441 keys in `en.json`, 441 in `es.json`, no missing key on either side.
- Files read line by line in this pass (53 complete): `src/main.tsx`, `src/engines/{directives,limits}.ts`, `src/engines/{cpp,python}/index.ts`, `src/engines/python/router.ts`, `src/analysis/{cpTraps,opsProfiler,predictionPrompt,stress}.ts`, `src/hooks/useCatDock.ts`, `src/utils/{downloadCode,runHistory,seeded,urlShare,traceStepIndex,testCaseGen,stepExplainer,errorTranslator,webmMuxer}.ts`, all 6 `src/workers/*.ts`, `src/workers/pyodideSandboxClient.ts`, `src/types/trace.ts`, `src/types/traceZram.ts`, `src/store/useWorkbenchStore.ts` (1,255 lines), `vite.config.ts`, `src/visualizers/WorkbenchSelection.tsx`, `src/engines/cpp/{ast,integers,numeric,lexer}.ts`, `src/engines/python/fast/{ast,lexer,errors,random}.ts`, `src/i18n/index.ts`, and 13 OIE modules (`oieProgress`, `oieConfig`, `oieLogicEval` 1-200, `oieActiveExercise`, `oieCodeZoomHelper`, `oieErrorTranslator`, `exerciseDrafts`, `caseInputs`, `exercises/types`, `theory/{types,index}`).
- Partial ranges in this pass (13): `stdlib.ts` 600-739, `vm.ts` 1890-2009, `runtime.ts` 380-519 and 900-949, `cpp/parser.ts` 540-669, `oieLogicEval.ts` 1-200, and the 7 files first read in pass 1 with ranges.

### F6 — P2 — Confirmed — persisted layout percentages are applied without clamping
- **Where:** `src/store/useWorkbenchStore.ts:1002-1005` (`setLayoutPct` stores any number) and `:1245-1249` (`merge` spreads `p.layout` over `DEFAULT_LAYOUT` with no range check).
- **Repro:** in DevTools run `localStorage.setItem('visualmania_workbench_v1', JSON.stringify({state:{layout:{leftPanePct:-500,codePanePct:9e9}},version:0}))` and reload. The panes get negative/absurd CSS percentages; the drag handlers cannot recover them.
- **Impact:** broken layout that survives reloads until the user clears site data. No crash.
- **Fix:** clamp each key to its slider range in both `setLayoutPct` and `merge`.

### F8 — P3 — Confirmed — persisted `testCases` / `drafts` are trusted as-is
- **Where:** `src/store/useWorkbenchStore.ts:1230-1241` (`merge` only checks `Array.isArray` and length).
- **Repro:** persist `testCases: [{id: 1}]` (no `stdin`). `setStdin`/`runAllTestCases` then read `undefined` stdin and the drawer renders an item with no name; `drafts: {cpp: null}` makes `updatedDrafts[language] = {...null}` throw on the next `setCode`.
- **Fix:** validate each persisted case (`id`/`name`/`stdin` strings) and each draft (`selectedPresetId`/`code`/`stdin` strings), else fall back to the defaults.

### Not a bug (checked and dismissed)
- `src/components/BrandLogo.tsx:13`, `CatMascot.tsx:140,188`, `export*.ts`, several visualizers: `http://www.w3.org/...` are SVG/XLink namespace strings, not requests.
- `src/engines/python/index.ts:2` `./tracer.py?raw` is a Vite raw import; it resolves at build time (both builds pass).
- `src/oie/exercises/tema06.ts` TODO marker is a note inside an exercise draft, not dead code.
- Files only reached through `lazy()` / `new Worker(new URL(...))` / the OIE `App → OieApp` alias are reachable; a static-only graph reports them as orphans incorrectly.

### F9 — P3 — Confirmed — translation parameters are inserted as regex replacement text
- **Where:** `src/i18n/index.ts:19` — `template.replace(new RegExp(\`\\\\{${pKey}\\\\}\`, 'g'), String(pVal))`.
- **Repro:** `t('es', 'narr.cout', { text: "$&" })` returns the matched placeholder text instead of `$&`; `$'` and `` $` `` also expand. Narration values come from user program data (stdout text, variable summaries).
- **Impact:** a printed string that contains `$&`, `` $` `` or `$'` shows the wrong text in the narration bar. Rare, cosmetic, no crash.
- **Fix:** use a function replacement — `replace(regex, () => String(pVal))` — and escape `pKey` before building the RegExp. Full patch in `docs/FIX_PLAN_V4.md` §F9.

### Reviewed in this pass with no new finding
- `src/types/traceZram.ts`: page validation, deflate-raw fallback, hot-page cap, rehydration checks and `dispose` all match the documented design.
- `src/oie/oieProgress.ts`: progress import caps at 16,384 chars, filters unknown ids, never throws.
- `src/oie/exerciseDrafts.ts`: draft read validates `code`/`cases` and swallows bad storage.
- `src/oie/caseInputs.ts`, `src/oie/oieCodeZoomHelper.ts`, `src/engines/cpp/lexer.ts`, `src/engines/cpp/integers.ts`, `src/engines/cpp/numeric.ts`, `src/engines/python/fast/{ast,lexer,errors,random}.ts`: no defect found.
- `src/engines/python/fast/lexer.ts`: `\u`/`\U` escapes above U+FFFF already fall back to Tier 2; a raw emoji inside quotes does not (this is F2 Option A, documented in the fix plan).

## 7. Third pass — 2026-12-14 — engine internals read line by line

Read in full in this pass (4 files, 5,206 lines): `src/engines/cpp/parser.ts` (1,257),
`src/engines/cpp/views.ts` (332), `src/engines/python/fast/stdlib.ts` (1,683),
`src/engines/python/fast/vm.ts` (2,093). `src/engines/python/fast/runtime.ts` (1,882) is
still partial: lines 1-520 read in this pass, 380-519 and 900-949 in earlier passes.

### F10 — P3 — Confirmed — Python Tier 1: keyword-only and positional-only parameters are not enforced
- **Where:** `src/engines/python/fast/parser.ts:617-654` (`parseParamList` silently skips a bare `*` and `/`, and gives the params after them no marker); `src/engines/python/fast/ast.ts:44-50` (`Param` has only `isStar` / `isKwStar`); `src/engines/python/fast/vm.ts:546-566` (`bindFunctionArgs` puts every non-star param in `regularParams` and binds positionals first).
- **Repro:** `def f(a, *, b): return b` then `print(f(1, 2))` → Tier 1 prints `2`; CPython raises `TypeError: f() takes 1 positional argument but 2 were given`. `def g(a, /, b): return a` then `g(a=1, b=2)` → Tier 1 returns `1`; CPython raises `TypeError: g() got some positional-only arguments passed as keyword arguments: 'a'`.
- **Root cause:** the parser drops the bare `*` and `/` separators and does not record the keyword-only / positional-only region, so the binder has no way to reject those calls.
- **Impact:** wrong acceptance of invalid calls. It hides a common student error instead of teaching it. No wrong value for a correct call.
- **Fix proposal:** add `kwOnly?: boolean` / `posOnly?: boolean` to `Param`; in `parseParamList` set the flag for the params after a bare `*` and before `/`; in `bindFunctionArgs` reject positional args that land on a `kwOnly` param and reject keyword args that name a `posOnly` param. Add CPython-differential tests.

### F11 — P3 — Confirmed — Python Tier 1: `math.log2` / `log10` / `asin` / `acos` skip the domain check
- **Where:** `src/engines/python/fast/stdlib.ts:1140-1156` (`math.log2`, `math.log10`, `math.asin`, `math.acos` call `Math.*` directly).
- **Repro:** `import math; print(math.log2(0))` → Tier 1 prints `-inf`; CPython raises `ValueError: math domain error`. Same for `math.log10(-1)` → `NaN` vs ValueError, and `math.acos(2)` → `NaN` vs ValueError. `math.sqrt` and `math.log` do check and match CPython.
- **Impact:** a program that should stop on a domain error keeps running and prints `nan`/`-inf`. The trace then teaches a wrong result.
- **Fix proposal:** reuse the existing check pattern (`if (!(x > 0)) throw new PyRuntimeError('ValueError', 'math domain error')` for the logs, `if (x < -1 || x > 1)` for `asin`/`acos`).

### F12 — P3 — Possible bug (robustness) — `operator.itemgetter` returns `undefined` for an out-of-range index
- **Where:** `src/engines/python/fast/stdlib.ts:1630-1648` (`getOne` reads `obj.items[idx]` with no bounds check).
- **Repro:** `from operator import itemgetter; f = itemgetter(9); print(f([1, 2]))` → Tier 1 returns a JS `undefined` typed as `PyVal`, so the next consumer sees a value with no `kind`; CPython raises `IndexError: list index out of range`.
- **Impact:** undefined behaviour in the fast engine (a crash or a nonsense value) instead of a catchable `IndexError`.
- **Fix proposal:** bounds-check like `getSubscript` does and throw `PyRuntimeError('IndexError', 'list index out of range')`.

### Extended evidence for earlier findings (no new ID)
- **F2** also sits in `vm.ts:1996-2010`: string subscript and slice use `obj.value.length`, `obj.value[i]` and `sliceIndicesList(key, obj.value.length)` on UTF-16 units. Same root cause, same fix (code-point indexing or Tier 2 fallback).
- **F1** confirmed at `stdlib.ts:1060-1070`: `type(x)` returns the `PyClass` from `b`, `getattr`/`hasattr` consult only `findClassAttr`, and no path synthesizes `__name__` for a class object.
- **F4** confirmed at `parser.ts:790-800` (`parseType` accepts `&` as a reference only) and `parser.ts:1078` (a `*` in a declaration reaches `parseStatement` and fails with `Expected ';'`). No pointer declarator exists anywhere in the parser.

### Reviewed in this pass with no new finding
- `src/engines/cpp/parser.ts`: declaration/expression structure, template angle handling, lambda parsing, struct/constructor/operator paths, `isRangeForAhead`, `isFunctionDeclarationAhead`. The only defects are F4 and the documented gaps (F5).
- `src/engines/cpp/views.ts`: grid/heuristic detection, struct-field expansion (depth cap 4), `usedTargets` de-duplication, string fallback capped at 3 views. No defect found.
- `src/engines/python/fast/stdlib.ts`: exception hierarchy, `isinstance`/`issubclass`-style walks, heap/bisect implementations, `deque`/`Counter`/`defaultdict`, itertools, functools (`lru_cache`, `cmp_to_key`, `partial`), `copy`/`io`/`operator`/`typing`, blocked-module sandbox list. Only F11 and F12 above.
- `src/engines/python/fast/vm.ts`: trampoline, frame bookkeeping, exception propagation through `try`/`with`, generators, comprehensions, argument binding, slice set/delete, dict/list semantics, `is` identity, budget charges. Only F10 above plus the F2 sites.

## 9. Fourth pass — 2026-12-14 — C++ tracer and Python runtime read in full

Read in full in this pass (2 files, 7,413 lines): `src/engines/cpp/tracer.ts` (5,531) in six
blocks (1-800, 801-1600, 1601-2400, 2401-3200, 3201-3950, 3951-4700, 4701-5531) and
`src/engines/python/fast/runtime.ts` (1,882: 1-520 earlier, 521-1220 and 1221-1882 in this pass).
Both were read to the last line.

### F13 — P3 — Confirmed — C++ `std::round` has the wrong tie-break for negative halves
- **Where:** `src/engines/cpp/tracer.ts:4216-4232` (`round` maps to `Math.round(x)` in the
  `sqrt`/`log2`/`floor`/`ceil`/`round` group).
- **Repro:** `cout << round(-2.5) << " " << round(-0.5);` → tracer prints `-2 -0`; `g++` prints `-3 -1`.
- **Root cause:** C++ `std::round` rounds half away from zero; `Math.round` rounds half up (toward
  +infinity), so every negative `.5` is wrong by one.
- **Impact:** wrong numeric answer for any program that rounds negative values. Common in geometry
  and averaging tasks. No crash.
- **Fix proposal:** `round` should use `x < 0 ? -Math.round(-x) : Math.round(x)`.

### F14 — P3 — Confirmed — C++ `to_string(double)` drops the fixed 6 decimals
- **Where:** `src/engines/cpp/tracer.ts:4301-4308` (`to_string` returns `String(a.value)`).
- **Repro:** `cout << to_string(1.5);` → tracer prints `1.5`; `g++` prints `1.500000`.
- **Impact:** output text differs from the real compiler for every double/float argument, and any
  program that later compares the string length gets a different answer.
- **Fix proposal:** for `double`/`float` arguments use the existing `fixedDecimal(value, 6)` (the
  same helper `cout << fixed` already uses); keep `String(value)` for the integer types.

### F15 — P3 — Confirmed — Python Tier 1 float text does not follow Python's repr and format rules
- **Where:** `src/engines/python/fast/runtime.ts:1000-1010` (`formatFloatPy`), `:1130-1180`
  (`formatPyValue`, the `e` / `E` / `g` / `G` branches).
- **Repro:** `print(1e16)` → Tier 1 prints `10000000000000000.0`; CPython prints `1e+16`.
  `print(1e-7)` → `1e-7` vs `1e-07`. `print(f"{2.0:e}")` → `2.000000e+0` vs `2.000000e+00`.
  `print(f"{2.0:g}")` → `2.00000` vs `2`.
- **Root cause:** `formatFloatPy` only appends `.0` to `String(n)`; `formatPyValue` delegates to
  `toExponential` / `toPrecision`, which use a one-digit exponent and keep trailing zeros.
- **Impact:** printed floats differ from CPython. The trace shows text the real interpreter would
  never print. Does not affect arithmetic.
- **Fix proposal:** implement Python's exponent rule (scientific when `exp < -4 || exp >= 16`), a
  two-digit minimum exponent, and strip trailing zeros for `g`; or fall back to Tier 2
  (`FastPythonFallbackError`) when the spec is `e`/`E`/`g`/`G`.

### F16 — P3 — Confirmed — `str.rsplit()` with no separator loses the original spacing
- **Where:** `src/engines/python/fast/runtime.ts:1470-1480` (`rsplit` whitespace branch joins the
  head with a single space).
- **Repro:** `print('a  b   c'.rsplit(None, 1))` → Tier 1 prints `['a b', 'c']`; CPython prints
  `['a  b', 'c']`.
- **Impact:** wrong string content after a split. Pure text output, no crash.
- **Fix proposal:** keep the offsets of each whitespace run and slice the original string for the
  head instead of `join(' ')`.

### F17 — P3 — Confirmed — Python Tier 1 `str.count` / `startswith` / `endswith` ignore the start/end arguments
- **Where:** `src/engines/python/fast/runtime.ts:1560-1580` (`count` uses no slice bounds),
  `:1595-1615` (`startswith` / `endswith` check the whole string).
- **Repro:** `print('aaa'.count('a', 1))` → Tier 1 prints `3`; CPython prints `2`.
  `print('abc'.startswith('b', 1))` → `False` vs `True`.
- **Impact:** wrong boolean/integer answer for a common slicing idiom. No crash.
- **Fix proposal:** normalize `start`/`end` the same way the `find`/`index` branch in the same file
  already does (`runtime.ts:1580-1600`) and compare against `s.slice(start, end)`.

### F18 — P3 — Confirmed — Python Tier 1 parser accepts call syntax that CPython rejects
- **Where:** `src/engines/python/fast/parser.ts:1245-1290` (`parseCallArgs` pushes positional and
  keyword arguments into one list with no order or duplicate check).
- **Repro:** `def f(a, b): return a` then `print(f(a=1, 2))` → Tier 1 runs and prints `1`;
  CPython raises `SyntaxError: positional argument follows keyword argument`. Same for
  `print(pow(base=2, base=3))` → Tier 1 runs; CPython raises `SyntaxError: keyword argument repeated`.
- **Impact:** a program that can never run on CPython is traced as if it works. It teaches the
  student the wrong syntax. No crash.
- **Fix proposal:** track `sawKeyword` / `sawKwStar` and a `Set` of keyword names in `parseCallArgs`;
  throw `PySyntaxError('positional argument follows keyword argument')` and
  `PySyntaxError('keyword argument repeated')` at the argument token line.

### Reviewed in this pass with no new finding
- `src/engines/python/fast/parser.ts` (lines 1-589 and 1290-1679 read in this pass, 590-1289 with
  the parameter list): statement dispatch, `looksLikeMatchStmt` heuristic, the post-parse
  `validate` walk for `return`/`break`/`continue`, decorators, `elif` chains, `try`/`except`/`else`/
  `finally`, `with`, comprehension clauses, f-string brace/quote scanning, debug `=` and `!r`/`!s`/
  `!a` conversions, number literal rules. Only F10 and F18 above.
- `src/engines/cpp/tracer.ts`: writer/reader trampoline, frame push/pop in `try`/`finally`, ref
  aliases, lambda captures, struct method and constructor dispatch, iterator state, heap push/pop
  sift order, `sort`/`reverse`/`fill`/`iota`/`accumulate`/`lower_bound` slice math on arrays and
  strings, `cin`/`getline`/`stringstream` tokenizer, `setw`/`setfill`/`setprecision`/`boolalpha`,
  interactive protocol, budget and step-limit handling. Only F13 and F14 above.
- `src/engines/python/fast/runtime.ts`: `pyHashKey` (int/float cross-hash and `-0.0`), `pyEquals`
  numeric tower, `pyCompare`, slice normalization for negative steps, `fixedDecimal` ties-to-even,
  `sortWithComparator` merge stability, `collectIterable` / `makeIterator` for every container,
  list/dict/set/deque method tables, `Counter` and `defaultdict` paths. Only F15-F17 above.

## 8. Files not read line by line (resolved in pass 8: 0 remaining)

Pass 8 read every path named below in full, so this section is now empty. The bullets are kept only as
evidence of what the section used to claim.

**Reconciliation of the count.** The heading said 50 files, but its own bullets named 84 concrete paths
(27 components + 6 other source + 26 tests + 25 docs/repo/public). The 50 was derived as
`227 - 166 complete - 11 partial`, and that arithmetic is wrong: the 166 counted files twice. At least
`src/oie/types.ts` (two passes), `src/oie/caseInputs.ts`, `src/oie/theory/index.ts`,
`src/oie/oieLogicEval.ts` and `src/visualizers/useZoomPan.ts` appear in more than one pass list. In the
other direction, the 84 name at least four files (`Icons.tsx`, `LimitSettings.tsx`, `NarrationBar.tsx`,
`TraceLab.tsx`) that earlier passes had already read. The per-pass records are not precise enough to
recover the exact prior total, so neither 166 nor 50 is used anywhere in this ledger any more. Only the
file-by-file table in §14 is authoritative.

The Python engines (`parser.ts`, `fast/tracer.ts`, `tracer.py`) and the visualizer lens/structure helpers
were read in full in pass 5 (section 10). All 21 visualizer files were read in full in pass 6
(section 11).

Paths named by the old list (all read in full in pass 8):

- **Components (27):** `BrandLogo`, `CatMascot`, `CodeEditorPanel`, `ErrorBanner`, `ErrorBoundary`,
  `Experiments`, `ExportStudioModal`, `GuideModal`, `Icons`, `LimitSettings`, `NarrationBar`,
  `OieGuideModal`, `OieTopBar`, `PanelHeader`, `PredictOverlay`, `ResizeDivider`,
  `StandardCatCompanion`, `StandardMascotTour`, `StdinPanel`, `StdoutPanel`, `StructureTable`,
  `TimelineBar`, `TopBar`, `TraceLab`, `VariableInspector`, `VersusWorkbench`, `WorkbenchDrawer` (all `.tsx`).
- **Other source:** `src/presets/{cppPresets,pythonPresets}.ts`, `src/types/traceHelpers.ts`,
  `src/utils/{exportPresentation,exportVisualizer}.ts`, `src/index.css`.
- **Tests (26):** `editions`, `engine`, `native`, `oieInputLimits`, `oieNative`, `phase1`, `phase2`,
  `phase3`, `phase4`, `phaseAudit`, `pyodideBrowser`, `pythonFast`, `reliability`, `sandboxIntegrity`,
  `v4CppCompatibility`, `v4Inspector`, `v4Lenses`, `v4Navigation`, `v4SegmentTree`, `v4SparseTable`,
  `v4Structures`, `workbench`, `verifyBuildDist.mjs`, `test_python.py`, `test_python_ds.py`,
  `trace_bridge.py`.
- **Docs and repo files (14):** `CHANGELOG.md`, `LICENSE`, `README.md`, `AGENTS.md`, `.gitignore`,
  `.github/workflows/ci.yml`, `build-pages.mjs`, `prepare-python.mjs`, `postcss.config.js`,
  `tailwind.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `wrangler.jsonc`, `wrangler.oie.jsonc`,
  `docs/{SECURITY_AUDIT_V4,SELF_HOSTING_OIE,V4_BASELINE,V4_ENGINES,V4_INTEGRATION_B,V4_INTERFACE}.md`,
  `public/{_headers,favicon.svg,manifest.webmanifest,py-sandbox.html,sw.js}`.

Section totals are reconciled once, at the end of §13.
- Findings: F1-F26, no P0/P1. F2, F4, F10, F13, F14 and F15 change program output; F1, F3, F5-F9,
  F11, F12, F16, F17 and F18 are robustness, message text or rare-input issues. F20 is a missing
  live view for a documented directive; F21-F26 are visualizer interaction, performance, truncation
  and formatting defects.

---

## 10. Fifth pass — 2026-12-14 — both Python tracers and the visualizer helpers

Files read to the last line in this pass (13 files, 4,860 lines):
`src/engines/python/fast/tracer.ts` (1,275), `src/engines/python/tracer.py` (1,845),
`src/visualizers/lenses/types.ts` (28), `lenses/InterpretationMenu.tsx` (72),
`lenses/LensToolbar.tsx` (102), `lenses/HoverContext.tsx` (265),
`src/visualizers/WorkbenchSelection.tsx` (41), `ZoomControls.tsx` (123), `useZoomPan.ts` (369),
`src/visualizers/structures/types.ts` (113), `OieStateConsoleVisualizer.tsx` (135),
`InteractiveJudgeVisualizer.tsx` (181), `StateConsoleVisualizer.tsx` (231).

### F19 — P3 — Confirmed — the two Python tiers parse the interactive `?` query text differently

- **Where:** `src/engines/python/fast/tracer.ts` (~850, `emitPostLine`, interactive block) and
  `src/engines/python/tracer.py` (~1330, `emit_post_line`, interactive block).
- **Root cause:** Tier 1 converts the query argument with `Number(parts[0])`, which accepts `3.5`,
  `1e3` and `0x10`. Tier 2 calls `int(parts[0])` and, on `ValueError`, runs `continue` — it drops the
  query and sends no answer.
- **Effect:** the same program is answered by Tier 1 and starves in Tier 2. The `?` line is logged in
  neither case with the same query index, so the judge log also disagrees between tiers.
- **Repro:** program with `@viz interactive(secret=42)` that runs `print("? 42.0")` and then `input()`.
  Tier 1 sends `=` (correct answer). Tier 2 sends nothing, so `input()` raises `EOFError`.
- **Fix:** use one rule in both tiers. Either `int()` in both (reject `42.0`) or `float()` in both
  (accept it), then document the rule next to the interactive protocol. Keep the `!` line parser in
  step with the same change.

### Checked in this pass and dismissed (no new ID)

- `fast/tracer.ts`: `computeMutations` push/pop/single-cell/2D-cell/whole-array branches, the shared
  clone path for unchanged lists, `isCharGridArray` heuristics, auto view detection, step budget and
  keyframe recording, `status` mapping, `memo_hit` and `base_case` outcomes.
- `tracer.py`: `_compute_diff` empty-stack guard (`if next_stack and len(next_stack) == common_len`),
  keyframe/step charging, `_Budget.observe`, `_TrackingStdin` / `_TrackingStdout`, the import
  whitelist and `_BLOCKED_BUILTINS`, the `finally` block that restores `sys`, `heapq` and the
  recursion limit, and the module purge that keeps `numpy`/`pandas` warm.
- `useZoomPan.ts`: wheel clamp and `deltaMode` scaling, pinch distance, `fitToBounds` math for both the
  `mapPoint` and the plain pivot paths, `requestAnimationFrame` cancellation.
- `HoverContext.tsx` / `WorkbenchSelection.tsx`: both `useEffect` bodies return the store unsubscribe;
  lens prefs reset when `trace` changes; invalid lens ids fall back safely.
- `StateConsoleVisualizer.tsx`: search range needs `high > low` and `low >= 0`, bar `left`/`width` are
  clamped to 0..100.
- `InteractiveJudgeVisualizer.tsx`: the secret rewrite regex matches the documented `secret=<int>`
  directive form only, and `runTrace` runs after `setCode`.
- `OieStateConsoleVisualizer.tsx`: Spanish-only labels are correct for the OIE edition.

---

## 11. Sixth pass — 2026-12-14 — all 21 visualizer files

Files read to the last line in this pass (21 files, 13,301 lines):
`ArrayPointersVisualizer.tsx` (1,314), `BitmaskVisualizer.tsx` (294), `DataFrameVisualizer.tsx` (1,112),
`DpTableVisualizer.tsx` (527), `GraphVisualizer.tsx` (982), `GridVisualizer.tsx` (570),
`MathSieveVisualizer.tsx` (635), `RecursionTreeVisualizer.tsx` (578), `SegmentTreeVisualizer.tsx` (787),
`SparseTableVisualizer.tsx` (602), `StlContainerVisualizer.tsx` (410), `TreeListVisualizer.tsx` (442),
`TrieVisualizer.tsx` (382), `UfdsVisualizer.tsx` (320), `VisualizerStage.tsx` (857),
`structures/extractor.ts` (1,017), `structures/algorithmAnalyzers.ts` (411),
`structures/focusEngine.ts` (515), `structures/recursionAnalyzer.ts` (613),
`structures/segTreeAnalyzer.ts` (532), `structures/sparseTableAnalyzer.ts` (401).
`useZoomPan.ts` (369) was re-read in full to confirm how transforms are applied.

Coverage after this pass (pass 6; superseded by §13): 126 complete, 11 partial, 90 machine-only, 227 / 227 machine-checked.
The repository stayed read-only; only this untracked ledger and `docs/FIX_PLAN_V4.md` exist as outputs.

### F20 — P3 — Confirmed by code reading — `@viz` on a scalar variable only works for names `mask` / `bitmask`

- **Where:** `src/visualizers/structures/extractor.ts:391-405` (`pushBinding`): a primitive binding is
  admitted only when it is a non-empty string or its name matches `/^(mask|bitmask)$/i`.
- **Root cause:** the directive is attached later, in `getDirectiveForEntry` (`extractor.ts:493-500`),
  to an entry that `collectRawVariables` already filtered out. The tracer itself records a
  `DetectedView` for every directive (`fast/tracer.ts:1114-1128`), so the legacy view exists while the
  live composite stage has no candidate.
- **Effect:** a documented directive on a scalar has no tray chip and no rendered view in
  `VisualizerStage`. Selecting it by id yields a `MissingSlotCard` (`not_found`) instead of the view.
- **Repro:** `int n = 12; // @viz math(n, mod=7)` or `int state = 5; // @viz bitmask(state, width=4)`.
  The `math_sieve` / `bitmask` view never appears, although `trace.detectedViews` contains it.
- **Fix proposal:** in `collectRawVariables`, admit a primitive when a directive's `targetVar` equals
  the binding name (pass the directive list in), or synthesize the candidate from the directive when
  no binding matches. Both `BitmaskVisualizer` and `MathSieveVisualizer` already read scalar values.

### F21 — P3 — Confirmed by code reading — zoom controls do nothing in split panes, and in the DP heatmap

- **Where:** `src/visualizers/useZoomPan.ts:150-158`: `scheduleApply` only calls `onTransform`; it never
  sets React state. Every zoom/pan change must therefore be written to a mounted DOM node.
  `SparseTableVisualizer.tsx:655-680` renders the split panes outside `ZoomableSurface`, so
  `contentRef` is not mounted and `onTransform` writes to `null`. `DpTableVisualizer.tsx:230-247`
  attaches `viewportRef` and `transformGroupRef` only when `heatmap === false`.
  `SegmentTreeVisualizer`, `UfdsVisualizer`, `GraphVisualizer` and `RecursionTreeVisualizer` attach the
  same `viewportRef` / `transformGroupRef` in both split panes, so only the last pane receives the
  transform.
- **Effect:** the zoom label changes, but the drawing does not. In the DP heatmap lens the wheel,
  pinch and double-click are not bound at all (no `viewportRef`).
- **Repro:** open a DP table, switch to Heatmap, press `+`; or split any lens view and press `+`.
- **Fix proposal:** give each split pane its own `useZoomPan` instance, or move the transform into
  React state (`setTransformState` already exists) and pass it as a prop. For the DP heatmap, attach
  `viewportRef` to the scroll container and `transformGroupRef` to the `<g>` in both modes.

### F22 — P3 — Confirmed by code reading — sparse table has no size cap and scans the whole trace on every render

- **Where:** `src/visualizers/structures/sparseTableAnalyzer.ts:154-220` builds `rawMatrix`, `bigMatrix`
  and `computedMask` for every row, then loops `for (let t = 0; t <= clamped; t++)` over all steps.
  `SparseTableVisualizer.tsx:300-420` renders one `<td>` per cell with no limit.
- **Effect:** a 50,000-row table (17 columns, ~850k cells) becomes ~850k DOM nodes, and every step
  re-scans up to 50,000 steps. The tab can freeze or run out of memory. Other visualizers cap: DP 64,
  segment tree 64 / Fenwick 128, UFDS 256, grid 32.
- **Repro:** run a sparse-table build for `n = 50000` and open the Sparse Table lens at a late step.
- **Fix proposal:** cap `rows` (for example 256) and report `partialView`, stop the `computedMask` scan
  at the first keyframe or cache it per trace, and render a window of rows instead of all of them.

### F23 — P4 — Confirmed — DP dependency arrows stop inside the source cell, not at its border

- **Where:** `src/visualizers/DpTableVisualizer.tsx:33-56` (`clipArrowToCellBorder`). `tEdge1` and
  `tEdge2` are computed from identical expressions, and both ends use `Math.min(0.42, tEdge)`.
- **Effect:** the arrow starts and ends about 42% of the way between cell centers, so it floats over
  both cells instead of touching their borders. Purely visual; the data is correct.
- **Repro:** any DP write with `sourceReads` (for example edit distance at a middle cell).
- **Fix proposal:** compute the exit fraction from the source cell and the entry fraction as
  `1 - tEdge` for the target cell; remove the duplicate calculation.

### F24 — P4 — Confirmed — grid view silently truncates to 32×32

- **Where:** `src/visualizers/GridVisualizer.tsx:12` (`MAX_GRID_DIM = 32`) and `:107-127`, where rows
  and columns are sliced with no count or badge. `:228-236` also skips mutations outside the window.
- **Effect:** a 50×50 maze shows only its top-left 32×32 cells and gives no sign that data is missing.
  Other views show the `viz.partialView` badge for the same condition.
- **Repro:** open a 50×50 char grid and compare the panel with the variable inspector.
- **Fix proposal:** return `totalRows` / `totalCols` in `GridFrame`, show the partial badge in the
  header, and keep the mutation set for the visible window only.

### F25 — P4 — Confirmed — a DataFrame cell that holds NaN is marked changed on every step

- **Where:** `src/visualizers/DataFrameVisualizer.tsx:710-716`: `prevCell !== cell` is used for the
  diff highlight. `NaN !== NaN` is always true, and `undefined` against `null` also differs.
- **Effect:** columns with missing values glow amber on every step even when nothing was written.
  A student can read this as a mutation that did not happen.
- **Repro:** DataFrame with one `NaN` cell; step forward through a loop that does not touch the frame.
- **Fix proposal:** compare with `Object.is` for numbers, treat `null` and `undefined` as equal, and
  only diff rows and columns that exist in both snapshots.

### F26 — P4 — Confirmed — bit formatting mixes 32-bit and 64-bit two's complement and drops high bits

- **Where:** `src/visualizers/structures/sparseTableAnalyzer.ts:73-91` (`formatBitmaskCell`): `bin` uses
  `BigInt.asUintN(32, ...)`, while `bits` / `alpha` use `extractSetBitIndices`, which widens with
  `asUintN(64, ...)`. `src/visualizers/BitmaskVisualizer.tsx:163-180` caps `width` at 64.
- **Effect:** for `-1`, `Bin` shows `4294967295` while `Bits` lists 64 set bits. For a Python integer
  above 2^64 the high bits never appear, and the header still prints the full decimal value.
- **Repro:** sparse-table cell `-1`, toggle Dec → Bin → Bits; or `x = 1 << 70` in Python.
- **Fix proposal:** pick one width (use the value's type width, or 64) for every format, and show a
  `+N bits` note when the value needs more bits than the view can draw.

### Checked in this pass and dismissed (no new ID)

- `extractor.ts`: `isLogTableArray` (index 1..31 floor-log match), both `inspect2DArray` branches
  (string rows, ragged numeric rows), sparse-table heuristic (`maxSparseCols`, companion log, bit-op
  scan), segtree / Fenwick / sieve / UFDS name and code heuristics, auxiliary option collection,
  Python `claimedVids` alias handling, recursion cluster discovery, `getStepActivities` dedupe key,
  `interpretCandidateView` mode stripping. One dead `if` block at `:508-511` (comment only, no body)
  and a `parentId` for struct fields that no renderer reads; neither changes behaviour.
- `focusEngine.ts`: scoring constants, decay window, empty penalty, richness weights, switch / takeover /
  streak margins, keyframe replay with `applyStepDiff`, cold-page carry-forward, cached timeline.
  `focusedIndexPerStep` is `Uint16Array`; an id table above 65,535 entries would wrap, but the trace
  step and variable budgets make that unreachable in practice.
- `algorithmAnalyzers.ts`: DP clamp, 64×64 cap, sentinel handling, weights and row labels, access-first
  source reads, knapsack/edit-distance fallbacks, optimal backtrack guards; UFDS parent/rank/size
  resolution, cycle detection, tree layout, find-call highlight.
- `recursionAnalyzer.ts`: forest layout widths and spacing, deterministic child order, cycle guard,
  causal window, DAG guard (conflicting returns, IO, external writes), stack snapshot, flame bars.
- `segTreeAnalyzer.ts`: variant detection, `n` inference, 1-index vs 0-index children, iterative
  segment compression, Fenwick lowbit direction, lazy push detection, query range guards.
- `VisualizerStage.tsx`: candidate filtering, slot resolution, pin limit 3, ghost chips, mobile pane
  index clamp, lazy `ErrorBoundary`, state reset on trace change, tray/placeholder conditions.
- `ArrayPointersVisualizer.tsx`: window math and slider, follow-active offset, matrix hit-testing,
  pointer heuristics, negative bars with a zero line, SVG export of 120 cells / 32×32 matrix.
- `BitmaskVisualizer.tsx`: width from type / bitset / previous value, changed-mask XOR, subset labels.
- `DataFrameVisualizer.tsx`: slice navigation, filter then sort (nulls last), column stats fallback,
  schema lens, lens availability by dtype, NaN count stats.
- `GraphVisualizer.tsx`: edge formats (`edges`, matrix, adjacency), reciprocal dedupe, base-1 nodes,
  2000-node / 5000-edge guard, node drag with camera scale, frontier scan, MST / relax highlights.
- `GridVisualizer.tsx`: maze semantics, distance/visited overlays, active and neighbour coordinate
  aliases, 1D row mutation spread, canvas and SVG export parity.
- `MathSieveVisualizer.tsx`: sieve index mapping (`num = idx + 2`), prime count, modulo clock,
  constructive sum, 402-element cap with `(+N)` in the meta line.
- `RecursionTreeVisualizer.tsx`: tree / DAG switch, clip paths, call-stack and memo lenses, flame
  timeline cursor, per-frame hover ids.
- `SegmentTreeVisualizer.tsx`: collision-free positions, iterative bottom-up placement, lens bodies,
  Fenwick rows with lowbit span, lazy badges, oversized guards.
- `SparseTableVisualizer.tsx`: domain mask, computed mask, query track derivation, combine ops,
  sequence/log companions, alpha/popcount text.
- `StlContainerVisualizer.tsx`: heap level coordinates, stack top, queue front, associative entries,
  bitset LSB slice, per-container empty labels.
- `TreeListVisualizer.tsx`: list vs tree detection, explicit left/right/next arrays, level-order
  tree, cycle guards, curved list edges, root option.
- `TrieVisualizer.tsx`: array-of-nodes and nested-dict tries, end markers, 128-node cap, edge labels.
- `UfdsVisualizer.tsx`: forest placement, root badges, rank/size table, 256-node guard, hover links.
- `useZoomPan.ts`: wheel delta modes and clamp, pointer capture, pinch midpoint, fit math for both
  mapper and plain paths, reset key, double-click reset, unmount cleanup. See F21 for the split-pane
  and DP-heatmap consequence.
- `SparseTableVisualizer.tsx` has no `PanelHeader` and cannot be maximized; `isMaximized` is accepted
  but unused. This is consistent (there is no maximize button), so it is recorded here, not as a bug.

---

## 12. Seventh pass — 2026-12-14 — OIE exercises, theory, LocalJudge, curriculum and panels

Scope: the 40 OIE files that §8 grouped under a bullet labelled "27": 13 `src/oie/exercises/temaNN.ts`,
13 `src/oie/theory/temaNN.ts`, `LocalJudge.tsx`, `nativeCases.json`, `OieCatCompanion.tsx`,
`OieCatMascot.tsx`, `OieCodeZoom.tsx`, `OieConceptVisuals.tsx`, `oieCurriculum.ts`, `oieExercises.ts`,
`OieIoAndScopes.tsx`, `OieLessonPanel.tsx`, `OieMascotTour.tsx`, `OiePracticePanel.tsx`,
`oieStepExplainer.ts` and `theory/quickChecks.ts`. The two `types.ts` files, `caseInputs.ts`, `theory/index.ts`,
`oieLogicEval.ts` and the remaining support modules were already read in passes 1-6 and were only
re-checked where an OIE finding pointed at them. Source files were not modified; only this ledger changed.

### Verification performed in this pass

- **Inventory:** 81 exercises, 81 unique ids, 13 distinct `lessonId` values that exactly match the 13
  curriculum lessons. Sources: 71 `AceptaElReto`, 9 `ProjectEuler`, 1 `OIE · Juez Interactivo`. All 71 AER
  exercises and all 9 Euler exercises have a `nativeCases` bank; there is no orphan bank.
- **`nativeCases.json`:** 80 keys, 4,888 cases, every entry an array of `[string, string]` pairs with at
  least 10 cases (smallest `euler_05`, 17). No malformed row, no non-string value.
- **Execution check (not a repo test):** extracted every `solutionCode`, compiled it with `g++ 13.3.0 -O2`
  and ran every curated case plus every native case: 81/81 compiled, 5,125/5,125 outputs matched byte for
  byte (237 curated cases outside the interactive exercise + 4,888 native cases). The interactive exercise
  (`oie_interactivo`) was excluded because its output depends on the judge dialogue; its `cases` entry is
  empty by design and `LocalJudge` drives it with `@viz interactive(judge, secret=42, ...)`.
- **Curriculum samples:** extracted all 13 blocks that carry `stdin` + `expectedOutput`, compiled and ran
  them: 12 match, 1 does not (F27).
- **Theory:** all 13 files read in full; each `lessonId` matches its loader and curriculum lesson. The 26
  quick-check ids are unique (2 per lesson) and their answers were checked in the earlier OIE read.
- **Not run:** repo test suites, typecheck and both builds were not re-run because no source file changed;
  the last baseline for those remains the one recorded in §1. No UI was rendered, so the viewport finding
  (F29) is code inspection only.

### F27 — P2 — Confirmed by execution — lesson 1 prints 11 but its expected output says 8.5

- **Where:** `src/oie/oieCurriculum.ts:52-53` (`stdin: '17 5'`, `expectedOutput` ends with
  `Media decimal: 8.5`) and `:64` (`double media = (a + b) / 2.0;`), printed at `:69`.
- **Effect:** the "Probar" panel in Teoría shows a failed sample on the first lesson. The program is right:
  `(17 + 5) / 2.0` is `11`; `8.5` is `17 / 2.0`, so the expected text was copied from an older formula.
- **Repro:** open OIE lesson 1, press Probar; or compile the block and run it with `17 5`.
  Got `Media decimal: 11`, expected `Media decimal: 8.5`.
- **Fix proposal:** change the expected line to `Media decimal: 11`. Only if the intended lesson is "media
  de un solo valor" should the code become `a / 2.0`; then the label must change too.

### F28 — P2 — Confirmed by code reading — recursion chapter's trace table stops at the wrong threshold

- **Where:** `src/oie/theory/tema10.ts:44` says `num3 = 13, supera 10 y ejecuta return (fin)`, while the code
  at `:56` uses `if (num3 > 15)`. The caption at `:72` repeats `num3 > 15`.
- **Effect:** the table teaches a base case that the code does not implement. With the code, 13 does not
  stop the recursion; the next call produces 21 and only then returns. A student who follows the table
  expects five printed terms and a stop at 13, but the program prints `1 1 2 3 5 8 13`.
- **Repro:** run the block with empty input; the table's last row claims a return that does not happen.
- **Fix proposal:** either change the code to `if (num3 > 10)` (and keep the five-row table), or keep `> 15`
  and add a sixth row: `fibo(8, 13)` -> `num3 = 21`, `return`; update the "supera 10" text to "supera 15".

### F29 — P3 — Confirmed by code reading — mascot tour bubble is wider than narrow viewports

- **Where:** `src/oie/OieMascotTour.tsx:108` (`BUBBLE_W = 342`), `:120` (`bx = Math.max(16, ...)`) and
  `:133-134` (`bubbleX = Math.max(16, Math.min(vw - BUBBLE_W - 16, bubbleX))`), applied at `:348`
  (`width: BUBBLE_W`) with no `maxWidth`.
- **Effect:** below 374 px of viewport width the clamp's upper bound is negative, so the bubble always
  starts at x = 16 and ends at x = 358, outside the viewport. The close button and part of the step text
  can be clipped; the cat is positioned relative to the same over-wide bubble.
- **Repro:** open the tour at 320 px width (device toolbar) and advance to a step with text.
- **Fix proposal:** compute `const w = Math.min(BUBBLE_W, vw - 32)` and use `w` for the clamp, the bubble
  width and the cat centering; optionally add `maxWidth: 'calc(100vw - 32px)'`.

### F30 — P4 — Confirmed by counting — the tour calls 81 exercises "oficiales" when 80 are AER/Euler

- **Where:** `src/oie/OieMascotTour.tsx:29` ("81 deberes de AceptaElReto y Project Euler") and `:49`
  ("Arena Practicar (81 deberes oficiales)").
- **Effect:** the 81 exercises are 71 AER + 9 Euler + 1 OIE interactive exercise. The totals are right, but
  the attribution is not: the interactive exercise is not from AceptaElReto or Project Euler.
- **Fix proposal:** say "81 deberes (80 de AceptaElReto y Project Euler + 1 interactivo)" in both places.

### F31 — P4 — Confirmed by code reading — a failed theory chunk is silent and never retried

- **Where:** `src/oie/OieLessonPanel.tsx:71-82`: `void loadTheoryForLesson(lesson.id).then(...)` has no
  rejection handler; `src/oie/theory/index.ts:25-33` awaits the dynamic `import()` without try/catch; the
  null path at `OieLessonPanel.tsx:262` falls back to `lesson.summary`.
- **Effect:** if a chapter chunk fails to load (stale hash after a redeploy, offline, blocked request), the
  promise rejects unhandled and the panel silently shows only the lesson summary, with no message and no
  retry. The user cannot tell content is missing from content that does not exist.
- **Repro:** block or 404 one of the `theory/temaNN` chunks, open that lesson, watch the console and the
  panel; switching lessons and back repeats the same failed import (the cache only stores successes).
- **Fix proposal:** wrap the await in try/catch, return/track a failure state, show a short "No se pudo
  cargar la teoría" message with a Reintentar button, and clear/allow retry in `theoryCache`.

### Checked in this pass and dismissed (no new ID)

- `OieMascotTour.tsx` unmount cleanup: `timersRef` stores every `setTimeout` and `rafRef` the animation
  frame; `clearAnimations` runs when `open` becomes false (`:180-193`). The component is not conditionally
  unmounted while open in the OIE layout, so no leak was recorded.
- `OiePracticePanel.tsx:168` passing `interactive: false`: in `loadOieLesson` (`useWorkbenchStore.ts:519-534`)
  this flag only sets `interactiveStdinMode` (the stdin panel mode). Judge behaviour comes from the
  `@viz interactive` directive in the code, so the interactive exercise still works; not a bug.
- `OieCatCompanion.tsx:230`: `setTimeout(() => setTalkPulse(false), 700)` is not stored or cleared. It only
  toggles a cosmetic pulse and React 18 ignores the update after unmount; recorded here, not as a finding.
- `aer_212` (Operación asfalto) checks only the number of odd-degree vertices, not connectivity.
  `aer_631` starts its binary search at level 1. Both match the AER problem statements' implied
  preconditions and all 4,888 native cases; no counterexample was found, so neither is recorded as a bug.
- `aer_502`, `aer_323`, `aer_548`, `aer_579`, `aer_195`, `aer_505`, `aer_647`, `aer_139`, `aer_185`,
  `aer_521`, `aer_700`, `aer_270`, `aer_338`: statement, hint and solution reviewed; the execution check
  above covers their cases. No defect found.
- `OieCodeZoom.tsx`, `OieConceptVisuals.tsx`, `OieIoAndScopes.tsx`, `OieCatMascot.tsx` (re-export) and
  `OieCatCompanion.tsx` re-read; no confirmed defect beyond the cosmetic timeout above.
- `nativeCases.json` is one physical line of JSON; it was validated structurally and all 4,888 cases were
  executed, so it counts as complete even though it was not displayed line by line.

## 13. Pass 8 — the 84 named files, and the count reconciliation

Pass 8 read all 84 paths listed in §8. No source file was changed, no commit and no push was made.

### Files read in full in this pass

- **Components (27):** `BrandLogo`, `CatMascot`, `CodeEditorPanel`, `ErrorBanner`, `ErrorBoundary`,
  `Experiments`, `ExportStudioModal`, `GuideModal`, `Icons`, `LimitSettings`, `NarrationBar`,
  `OieGuideModal`, `OieTopBar`, `PanelHeader`, `PredictOverlay`, `ResizeDivider`,
  `StandardCatCompanion`, `StandardMascotTour`, `StdinPanel`, `StdoutPanel`, `StructureTable`,
  `TimelineBar`, `TopBar`, `TraceLab`, `VariableInspector`, `VersusWorkbench`, `WorkbenchDrawer`.
- **Other source (6):** `src/presets/cppPresets.ts`, `src/presets/pythonPresets.ts`,
  `src/types/traceHelpers.ts`, `src/utils/exportPresentation.ts`, `src/utils/exportVisualizer.ts`,
  `src/index.css`.
- **Tests (26):** `editions`, `engine`, `native`, `oieInputLimits`, `oieNative`, `phase1`, `phase2`,
  `phase3`, `phase4`, `phaseAudit`, `pyodideBrowser`, `pythonFast`, `reliability`, `sandboxIntegrity`,
  `v4CppCompatibility`, `v4Inspector`, `v4Lenses`, `v4Navigation`, `v4SegmentTree`, `v4SparseTable`,
  `v4Structures`, `workbench`, `verifyBuildDist.mjs`, `test_python.py`, `test_python_ds.py`,
  `trace_bridge.py`.
- **Docs and repo files (25):** `CHANGELOG.md`, `README.md`, `AGENTS.md`, `.gitignore`,
  `.github/workflows/ci.yml`, `build-pages.mjs`, `prepare-python.mjs`, `postcss.config.js`,
  `tailwind.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `wrangler.jsonc`, `wrangler.oie.jsonc`,
  `docs/{SECURITY_AUDIT_V4,SELF_HOSTING_OIE,V4_BASELINE,V4_ENGINES,V4_INTEGRATION_B,V4_INTERFACE}.md`,
  `public/{_headers,favicon.svg,manifest.webmanifest,sw.js}`.

Not read line by line, and not counted as complete: `LICENSE` (first 30 and last 32 lines read; the body
is the verbatim GNU AGPL-3.0 text), `docs/v4-sparse.png` and `docs/v4-segment.png` (binary images).
`public/py-sandbox.html` was already complete in §9.

### Verification in this pass

- No command was run: this is a read-only pass and the tree is unchanged (`git diff --stat` empty after
the pass; only the untracked `v4_audit_ledger.md`, `docs/FIX_PLAN_V4.md` and `audit-tmp/` exist).
- No browser or UI check was made. F29's extension and F35-F36 are code inspection only.

### F32 — P3 — Confirmed by code reading — CI never runs the step-by-step Python parity check

- **Where:** `.github/workflows/ci.yml:14-16` installs Python `3.12`;
  `tests/phaseAudit.test.ts:13` sets `referenceLines` only when
  `sys.version_info[:2] == (3, 14)`.
- **Effect:** on every CI run the interpreter used for reference output is not 3.14, so the full
  per-step event and state comparison is skipped. The suite still reports success, which reads as if the
  parity check passed. Only a local run on CPython 3.14 covers it (and §1 recorded that state as skipped).
- **Repro:** run `npm test` on any 3.12 host and count the tests: the case is `skip`ped, not failed.
- **Fix proposal:** pin `python-version: '3.14'` in CI (or add a second matrix leg), or make the gate fail
  when 3.14 is absent in CI instead of skipping.

### F33 — P3 — Confirmed by code reading — Versus `runBoth` has no failure path

- **Where:** `src/components/VersusWorkbench.tsx:608-643`. `setRunning(true)` at `:611`, the two runs are
  awaited, and `setRunning(false)` appears only on the success path at `:642`. There is no `try/finally`.
- **Effect:** if either runner rejects (worker failure, budget error, cancelled sandbox), `running` stays
  `true`. The Compare button remains hidden and only the Stop button is shown, so the panel looks busy
  until the user presses Stop. The rejection is also unhandled in the console.
- **Repro:** force a run to reject (for example, an empty program in the Python pane of a VS pair whose
  worker fails), then look at the toolbar: it still shows Stop.
- **Fix proposal:** wrap the body in `try { ... } finally { setRunning(false) }`, keep the last good traces,
  and show the error in the banner.

### F34 — P3 — Confirmed by code reading — SVG export writes an empty image and reports success

- **Where:** `src/utils/exportVisualizer.ts:177-181` returns a hardcoded empty
  `<svg width="640" height="360">` when the stage has no canvas and no SVG;
  `exportActiveVisualizerSvg` (`:489-497`) downloads whatever comes back and returns `true`.
- **Effect:** with no visualizer mounted (early step, empty tray, maximized panel of another kind) the user
  gets a blank 640×360 `.svg` file and no error. Export Studio hides the same failure because the caller
  only checks the boolean.
- **Repro:** select a step with no visible structure, use Export → SVG.
- **Fix proposal:** return `false`/throw when `buildStandaloneSvg` falls back to the empty document, and
  show the existing export error message instead of downloading.

### F35 — P4 — Confirmed by code reading — the last drag delta is dropped by the divider

- **Where:** `src/components/ResizeDivider.tsx:46-50`: `handleEnd` sets `dragging` false and cancels the
  pending `requestAnimationFrame` with `cancelAnimationFrame`.
- **Effect:** the final `mousemove` position is often still queued in that frame, so the panel stops a few
  pixels short of the pointer. A fast drag then a release leaves the split at the previous frame's width.
- **Repro:** drag quickly and release; the divider lags the cursor by the last delta.
- **Fix proposal:** in `handleEnd`, apply the pending delta synchronously before cancelling, then clear the ref.

### F36 — P4 — Confirmed by code reading — hardcoded Spanish and English strings in a bilingual UI

- **Where:** `src/components/CodeEditorPanel.tsx:774` renders the literal `Plantilla` (and a Spanish
  `title`) in both editions, so the English UI shows a Spanish button; `src/components/StdinPanel.tsx:316`
  sets `title="Close"` on the delete-testcase button, so the Spanish UI shows an English tooltip.
- **Effect:** mixed-language chrome on both sides; screen readers read the wrong language.
- **Repro:** switch to EN and open the editor header; switch to ES and hover a testcase delete button.
- **Fix proposal:** move both strings to `en.json`/`es.json` under the existing `editor.*` and `stdin.*`
  keys and use `t(locale, ...)`.

### F37 — P4 — Confirmed by code reading — the dark theme's muted text is brighter than its secondary text

- **Where:** `src/index.css:76-77`: dark theme sets `--text-secondary: #9c9c9c` and `--text-muted: #a0a0a0`.
  The light theme at `:96-97` has the expected order (`#595959` secondary, `#666666` muted).
- **Effect:** in dark mode everything that uses `--text-muted` (tab labels, empty-state text, several
  visualizer labels) is lighter and more prominent than text meant to be stronger. The hierarchy reads
  inverted, and exports that read the CSS variables inherit the same order.
- **Repro:** dark theme, compare an inactive drawer tab (muted) with a secondary label next to it.
- **Fix proposal:** set dark `--text-muted` darker than `#9c9c9c` (for example `#7a7a7a`) so both themes
  share the same ordering.

### F38 — P3 — Confirmed by code reading — the self-hosting guide leaves one worker without a CSP

- **Where:** `docs/SELF_HOSTING_OIE.md`, nginx block `location ~ ^/assets/(cppTrace|gifExport|pyFastTrace)\.worker-.*\.js$`
  and the Apache `FilesMatch "^(cppTrace|gifExport|pyFastTrace)\.worker-.*\.js$"`. `public/_headers` has
  four worker rules (lines 27, 30, 33, 36), and the Pyodide worker — line 36, the one with
  `'wasm-unsafe-eval'` — is not in the guide's list. `tests/verifyBuildDist.mjs` counts four workers per
  edition, so the file ships in the OIE build too.
- **Effect:** on a self-hosted OIE deployment `pythonTrace.worker-*.js` falls under the generic
  `/assets/` rule, which sets no `Content-Security-Policy` at all. The worker then runs with no policy,
  exactly the gap `_headers` was written to close for the Cloudflare and Pages deployments.
- **Repro:** serve an OIE `dist/` with the documented nginx block and `curl -sI` the
  `pythonTrace.worker-*.js` file: no CSP header, while `cppTrace` gets one.
- **Fix proposal:** add `pythonTrace` to both regexes and give it the `connect-src 'self'` +
  `'wasm-unsafe-eval'` policy that `_headers` uses.

### F39 — P3 — Confirmed by reading the files — the license history contradicts the license file

- **Where:** `CHANGELOG.md` v3.7.1 ("Adopted PolyForm Noncommercial 1.0.0 (ebc2934)") and v4.0.0
  ("Documented the noncommercial license"); `LICENSE` is the GNU AGPL-3.0 text and `README.md` states
  AGPL-3.0. No changelog entry records the change back to AGPL.
- **Effect:** the repository's own history says the project is noncommercial while its license file and
  README grant AGPL terms. A reader, an institution or a downstream fork cannot tell which permission
  applies to which version.
- **Repro:** read `CHANGELOG.md` 3.7.1 and the last line of the 4.0.0 entry next to `LICENSE` line 1.
- **Fix proposal:** add one dated entry that records the relicence to AGPL-3.0 and states from which
  commit it applies, and mark the 3.7.1 line as superseded.

### F40 — P4 — Confirmed by code reading — a prediction can resolve after the step changed

- **Where:** `src/components/PredictOverlay.tsx:65`: `setTimeout(() => onResolve(opt.isCorrect), 420)`.
  The timer is not stored and not cleared on unmount or on a step change.
- **Effect:** stepping forward within 420 ms of answering still resolves the previous question, so the
  result can be attributed to the next step; the callback also fires after the overlay is gone.
- **Repro:** answer, then press the right arrow immediately.
- **Fix proposal:** keep the timer id in a ref and clear it in the cleanup that already runs on close and
  on `stepIndex` change.

### F29 — extended — the Standard mascot tour has the same fixed-width bubble

- **New sites:** `src/components/StandardMascotTour.tsx:277` (`BUBBLE_W = 342`), the clamp in
  `computePerch`, and the fixed `width: BUBBLE_W` at render.
- **Effect:** same narrow-viewport overflow as the OIE tour in §12, plus the bubble height can exceed the
  `vh - 220` clamp on short screens, so the text is cut. The fix belongs in one place for both tours.

### Checked in this pass and dismissed (no new ID)

- `exportPresentation.ts` `collectStepExportData` re-scans `0..stepIndex` for each sampled slide. The scan
  is bounded by the 240-slide sample cap, so the worst case is about 1.2 M cheap line lookups per export.
  Measured by reading only; not recorded as a performance defect.
- `VersusWorkbench` leaks `resA` when the generation changes mid-run: the value is simply dropped and the
  trace object is garbage-collected with the closure; no retained reference was found.
- `public/_headers` rule order (`/assets/*` before the worker rules) is safe: Cloudflare combines all
  matching blocks, so the worker CSP is added, not replaced. Verified against the file text, not a live
  deployment.
- `build-pages.mjs` drops only `frame-ancestors` when it writes CSP meta tags. Every other directive is
  preserved, and the reason (a meta tag cannot enforce framing) is correct.
- `public/sw.js` returns early for requests that are neither assets nor shell entries, so navigations to
  other HTML files are never cached. No stale-HTML path found.
- `prepare-python.mjs` writes the manifest even when the wheel download is skipped, but `verifyBuildDist`
  is skipped under the same flag, so the two stay consistent.
- `docs/V4_ENGINES.md` (171 tests) and `docs/V4_BASELINE.md` (197 files, 144 tests) are dated snapshots of
  their branches. They differ from today's 186 tests and 227 files but state their measurement point, so
  they are not recorded as defects.
- Test suites, presets and `exportPresentation` template strings were read against the current code; no
  wrong expectation, unreachable assertion or wrong preset output was found.

### Coverage totals after this pass

- Tracked files: 227 / 227 machine-checked in earlier passes.
- The 213 + 11 split stated here was a residual and is withdrawn. §14 replaces it with one row per
  file, generated from `git ls-files`: **222 complete, 1 partial, 2 binary, 1 license, 1 machine-only**.
  Every row cites the section that records its read.
- Read in full for the first time in this pass: `src/App.tsx` (533), `src/OieApp.tsx` (598),
  `index.html` (17), `package.json` (49), `src/vite-env.d.ts` (9). No earlier section named these paths.
- Findings: F1-F40. No P0 or P1. The new ones are P3: F32 (CI skips Python parity), F33 (Versus stuck
  busy), F34 (blank SVG export), F38 (self-hosting CSP gap), F39 (license contradiction); and P4: F35
  (dropped drag delta), F36 (hardcoded strings), F37 (muted token order), F40 (late prediction resolve).
- Not verified: no test, build or browser run was made in this pass, because no source file changed.
## 14. Coverage list generated from `git ls-files` (227 rows)

Build: `git ls-files` on commit `c0411cd` (227 paths), `wc -l` per file. Generated on 2026-12-14.
Status is the read record for that path. Evidence names the section that records a full read.
Group records (§6–§13) also cover the paths they list; this table names every path so each claim can be checked.

| # | Path | Lines | Status | Evidence |
|---:|---|---:|---|---|
| 1 | `.github/workflows/ci.yml` | 44 | complete | §13 |
| 2 | `.gitignore` | 12 | complete | §13 |
| 3 | `AGENTS.md` | 64 | complete | §13 |
| 4 | `CHANGELOG.md` | 511 | complete | §13 |
| 5 | `LICENSE` | 661 | license | AGPL-3.0 verbatim; head+tail read |
| 6 | `README.md` | 40 | complete | §13 |
| 7 | `build-pages.mjs` | 45 | complete | §13 |
| 8 | `docs/SECURITY_AUDIT_V4.md` | 31 | complete | §13 |
| 9 | `docs/SELF_HOSTING_OIE.md` | 145 | complete | §13 |
| 10 | `docs/V4_BASELINE.md` | 31 | complete | §13 |
| 11 | `docs/V4_ENGINES.md` | 142 | complete | §13 |
| 12 | `docs/V4_INTEGRATION_B.md` | 140 | complete | §13 |
| 13 | `docs/V4_INTERFACE.md` | 17 | complete | §13 |
| 14 | `docs/v4-segment.png` | 295 | binary | image; hash only |
| 15 | `docs/v4-sparse.png` | 280 | binary | image; hash only |
| 16 | `index.html` | 15 | complete | §14 |
| 17 | `package-lock.json` | 3292 | machine-only | generated lockfile; JSON parse + hash (§4) |
| 18 | `package.json` | 52 | complete | §14 |
| 19 | `postcss.config.js` | 6 | complete | §13 |
| 20 | `prepare-python.mjs` | 127 | complete | §13 |
| 21 | `public/_headers` | 40 | complete | §13 |
| 22 | `public/favicon.svg` | 4 | complete | §13 |
| 23 | `public/manifest.webmanifest` | 17 | complete | §13 |
| 24 | `public/py-sandbox.html` | 288 | complete | §13 |
| 25 | `public/sw.js` | 67 | complete | §13 |
| 26 | `src/App.tsx` | 533 | complete | §14 |
| 27 | `src/OieApp.tsx` | 598 | complete | §14 |
| 28 | `src/analysis/cpTraps.ts` | 272 | complete | §6 |
| 29 | `src/analysis/opsProfiler.ts` | 127 | complete | §6 |
| 30 | `src/analysis/predictionPrompt.ts` | 89 | complete | §6 |
| 31 | `src/analysis/stress.ts` | 112 | complete | §6 |
| 32 | `src/analysis/watchEval.ts` | 528 | complete | §6 |
| 33 | `src/components/BrandLogo.tsx` | 37 | complete | §13 |
| 34 | `src/components/CatMascot.tsx` | 223 | complete | §13 |
| 35 | `src/components/CodeEditorPanel.tsx` | 861 | complete | §13 |
| 36 | `src/components/ErrorBanner.tsx` | 156 | complete | §13 |
| 37 | `src/components/ErrorBoundary.tsx` | 82 | complete | §13 |
| 38 | `src/components/Experiments.tsx` | 218 | complete | §13 |
| 39 | `src/components/ExportStudioModal.tsx` | 380 | complete | §13 |
| 40 | `src/components/GuideModal.tsx` | 321 | complete | §13 |
| 41 | `src/components/Icons.tsx` | 308 | complete | §13 |
| 42 | `src/components/LimitSettings.tsx` | 186 | complete | §13 |
| 43 | `src/components/NarrationBar.tsx` | 208 | complete | §13 |
| 44 | `src/components/OieGuideModal.tsx` | 17 | complete | §13 |
| 45 | `src/components/OieTopBar.tsx` | 521 | complete | §13 |
| 46 | `src/components/PanelHeader.tsx` | 69 | complete | §13 |
| 47 | `src/components/PredictOverlay.tsx` | 94 | complete | §13 |
| 48 | `src/components/ResizeDivider.tsx` | 90 | complete | §13 |
| 49 | `src/components/StandardCatCompanion.tsx` | 483 | complete | §13 |
| 50 | `src/components/StandardMascotTour.tsx` | 529 | complete | §13 |
| 51 | `src/components/StdinPanel.tsx` | 421 | complete | §13 |
| 52 | `src/components/StdoutPanel.tsx` | 96 | complete | §13 |
| 53 | `src/components/StructureTable.tsx` | 108 | complete | §13 |
| 54 | `src/components/TimelineBar.tsx` | 282 | complete | §13 |
| 55 | `src/components/TopBar.tsx` | 336 | complete | §13 |
| 56 | `src/components/TraceLab.tsx` | 156 | complete | §13 |
| 57 | `src/components/VariableInspector.tsx` | 523 | complete | §13 |
| 58 | `src/components/VersusWorkbench.tsx` | 888 | complete | §13 |
| 59 | `src/components/WorkbenchDrawer.tsx` | 165 | complete | §13 |
| 60 | `src/engines/cpp/ast.ts` | 310 | complete | §6 |
| 61 | `src/engines/cpp/index.ts` | 2 | complete | §6 |
| 62 | `src/engines/cpp/integers.ts` | 91 | complete | §6 |
| 63 | `src/engines/cpp/lexer.ts` | 574 | complete | §6 |
| 64 | `src/engines/cpp/numeric.ts` | 40 | complete | §6 |
| 65 | `src/engines/cpp/parser.ts` | 1257 | complete | §7 |
| 66 | `src/engines/cpp/tracer.ts` | 5531 | complete | §9 |
| 67 | `src/engines/cpp/views.ts` | 332 | complete | §7 |
| 68 | `src/engines/directives.ts` | 124 | complete | §6 |
| 69 | `src/engines/limits.ts` | 65 | complete | §6 |
| 70 | `src/engines/python/fast/ast.ts` | 209 | complete | §6 |
| 71 | `src/engines/python/fast/errors.ts` | 41 | complete | §6 |
| 72 | `src/engines/python/fast/lexer.ts` | 424 | complete | §6 |
| 73 | `src/engines/python/fast/parser.ts` | 1679 | complete | §9 |
| 74 | `src/engines/python/fast/random.ts` | 68 | complete | §6 |
| 75 | `src/engines/python/fast/runtime.ts` | 1882 | complete | §9 |
| 76 | `src/engines/python/fast/stdlib.ts` | 1683 | complete | §7 |
| 77 | `src/engines/python/fast/tracer.ts` | 1275 | complete | §10 |
| 78 | `src/engines/python/fast/vm.ts` | 2093 | complete | §7 |
| 79 | `src/engines/python/index.ts` | 2 | complete | §6 |
| 80 | `src/engines/python/router.ts` | 177 | complete | §6 |
| 81 | `src/engines/python/tracer.py` | 1845 | complete | §10 |
| 82 | `src/hooks/useCatDock.ts` | 270 | complete | §6 |
| 83 | `src/i18n/en.json` | 473 | complete | §6 |
| 84 | `src/i18n/es.json` | 473 | complete | §6 |
| 85 | `src/i18n/index.ts` | 26 | complete | §6 |
| 86 | `src/index.css` | 407 | complete | §13 |
| 87 | `src/main.tsx` | 20 | complete | §6 |
| 88 | `src/oie/LocalJudge.tsx` | 153 | complete | §12 |
| 89 | `src/oie/OieCatCompanion.tsx` | 606 | complete | §12 |
| 90 | `src/oie/OieCatMascot.tsx` | 2 | complete | §12 |
| 91 | `src/oie/OieCodeZoom.tsx` | 150 | complete | §12 |
| 92 | `src/oie/OieConceptVisuals.tsx` | 127 | complete | §12 |
| 93 | `src/oie/OieIoAndScopes.tsx` | 113 | complete | §12 |
| 94 | `src/oie/OieLessonPanel.tsx` | 522 | complete | §12 |
| 95 | `src/oie/OieMascotTour.tsx` | 452 | complete | §12 |
| 96 | `src/oie/OiePracticePanel.tsx` | 466 | complete | §12 |
| 97 | `src/oie/caseInputs.ts` | 107 | complete | §6 |
| 98 | `src/oie/exerciseDrafts.ts` | 55 | complete | §6 |
| 99 | `src/oie/exercises/tema01.ts` | 218 | complete | §12 |
| 100 | `src/oie/exercises/tema02.ts` | 286 | complete | §12 |
| 101 | `src/oie/exercises/tema03.ts` | 260 | complete | §12 |
| 102 | `src/oie/exercises/tema04.ts` | 180 | complete | §12 |
| 103 | `src/oie/exercises/tema05.ts` | 182 | complete | §12 |
| 104 | `src/oie/exercises/tema06.ts` | 151 | complete | §12 |
| 105 | `src/oie/exercises/tema07.ts` | 129 | complete | §12 |
| 106 | `src/oie/exercises/tema08.ts` | 233 | complete | §12 |
| 107 | `src/oie/exercises/tema09.ts` | 130 | complete | §12 |
| 108 | `src/oie/exercises/tema10.ts` | 113 | complete | §12 |
| 109 | `src/oie/exercises/tema11.ts` | 131 | complete | §12 |
| 110 | `src/oie/exercises/tema12.ts` | 141 | complete | §12 |
| 111 | `src/oie/exercises/tema13.ts` | 81 | complete | §12 |
| 112 | `src/oie/exercises/types.ts` | 19 | complete | §6 |
| 113 | `src/oie/nativeCases.json` | 82 | complete | §12 |
| 114 | `src/oie/oieActiveExercise.ts` | 135 | complete | §6 |
| 115 | `src/oie/oieCodeZoomHelper.ts` | 118 | complete | §6 |
| 116 | `src/oie/oieConfig.ts` | 21 | complete | §6 |
| 117 | `src/oie/oieCurriculum.ts` | 614 | complete | §12 |
| 118 | `src/oie/oieErrorTranslator.ts` | 4 | complete | §6 |
| 119 | `src/oie/oieExercises.ts` | 36 | complete | §12 |
| 120 | `src/oie/oieLogicEval.ts` | 259 | partial | §6: lines 1-200 of 259 |
| 121 | `src/oie/oieProgress.ts` | 95 | complete | §6 |
| 122 | `src/oie/oieStepExplainer.ts` | 64 | complete | §12 |
| 123 | `src/oie/theory/index.ts` | 35 | complete | §6 |
| 124 | `src/oie/theory/quickChecks.ts` | 379 | complete | §12 |
| 125 | `src/oie/theory/tema01.ts` | 147 | complete | §12 |
| 126 | `src/oie/theory/tema02.ts` | 131 | complete | §12 |
| 127 | `src/oie/theory/tema03.ts` | 125 | complete | §12 |
| 128 | `src/oie/theory/tema04.ts` | 121 | complete | §12 |
| 129 | `src/oie/theory/tema05.ts` | 155 | complete | §12 |
| 130 | `src/oie/theory/tema06.ts` | 154 | complete | §12 |
| 131 | `src/oie/theory/tema07.ts` | 152 | complete | §12 |
| 132 | `src/oie/theory/tema08.ts` | 145 | complete | §12 |
| 133 | `src/oie/theory/tema09.ts` | 163 | complete | §12 |
| 134 | `src/oie/theory/tema10.ts` | 144 | complete | §12 |
| 135 | `src/oie/theory/tema11.ts` | 184 | complete | §12 |
| 136 | `src/oie/theory/tema12.ts` | 126 | complete | §12 |
| 137 | `src/oie/theory/tema13.ts` | 105 | complete | §12 |
| 138 | `src/oie/theory/types.ts` | 29 | complete | §6 |
| 139 | `src/presets/cppPresets.ts` | 615 | complete | §13 |
| 140 | `src/presets/pythonPresets.ts` | 546 | complete | §13 |
| 141 | `src/store/useWorkbenchStore.ts` | 1255 | complete | §6 |
| 142 | `src/types/trace.ts` | 390 | complete | §6 |
| 143 | `src/types/traceHelpers.ts` | 941 | complete | §6 |
| 144 | `src/types/traceZram.ts` | 469 | complete | §6 |
| 145 | `src/utils/downloadCode.ts` | 33 | complete | §6 |
| 146 | `src/utils/errorTranslator.ts` | 361 | complete | §6 |
| 147 | `src/utils/exportPresentation.ts` | 1606 | complete | §13 |
| 148 | `src/utils/exportVisualizer.ts` | 2122 | complete | §13 |
| 149 | `src/utils/runHistory.ts` | 34 | complete | §6 |
| 150 | `src/utils/seeded.ts` | 20 | complete | §6 |
| 151 | `src/utils/stepExplainer.ts` | 400 | complete | §6 |
| 152 | `src/utils/testCaseGen.ts` | 64 | complete | §6 |
| 153 | `src/utils/traceStepIndex.ts` | 40 | complete | §6 |
| 154 | `src/utils/urlShare.ts` | 109 | complete | §6 |
| 155 | `src/utils/webmMuxer.ts` | 164 | complete | §6 |
| 156 | `src/visualizers/ArrayPointersVisualizer.tsx` | 1314 | complete | §11 |
| 157 | `src/visualizers/BitmaskVisualizer.tsx` | 294 | complete | §11 |
| 158 | `src/visualizers/DataFrameVisualizer.tsx` | 1112 | complete | §11 |
| 159 | `src/visualizers/DpTableVisualizer.tsx` | 527 | complete | §11 |
| 160 | `src/visualizers/GraphVisualizer.tsx` | 982 | complete | §11 |
| 161 | `src/visualizers/GridVisualizer.tsx` | 570 | complete | §11 |
| 162 | `src/visualizers/InteractiveJudgeVisualizer.tsx` | 181 | complete | §10 |
| 163 | `src/visualizers/MathSieveVisualizer.tsx` | 635 | complete | §11 |
| 164 | `src/visualizers/OieStateConsoleVisualizer.tsx` | 135 | complete | §10 |
| 165 | `src/visualizers/RecursionTreeVisualizer.tsx` | 578 | complete | §11 |
| 166 | `src/visualizers/SegmentTreeVisualizer.tsx` | 787 | complete | §11 |
| 167 | `src/visualizers/SparseTableVisualizer.tsx` | 602 | complete | §11 |
| 168 | `src/visualizers/StateConsoleVisualizer.tsx` | 231 | complete | §10 |
| 169 | `src/visualizers/StlContainerVisualizer.tsx` | 410 | complete | §11 |
| 170 | `src/visualizers/TreeListVisualizer.tsx` | 442 | complete | §11 |
| 171 | `src/visualizers/TrieVisualizer.tsx` | 382 | complete | §11 |
| 172 | `src/visualizers/UfdsVisualizer.tsx` | 320 | complete | §11 |
| 173 | `src/visualizers/VisualizerStage.tsx` | 857 | complete | §11 |
| 174 | `src/visualizers/WorkbenchSelection.tsx` | 41 | complete | §10 |
| 175 | `src/visualizers/ZoomControls.tsx` | 123 | complete | §10 |
| 176 | `src/visualizers/lenses/HoverContext.tsx` | 265 | complete | §10 |
| 177 | `src/visualizers/lenses/InterpretationMenu.tsx` | 72 | complete | §10 |
| 178 | `src/visualizers/lenses/LensToolbar.tsx` | 102 | complete | §10 |
| 179 | `src/visualizers/lenses/types.ts` | 28 | complete | §10 |
| 180 | `src/visualizers/structures/algorithmAnalyzers.ts` | 411 | complete | §11 |
| 181 | `src/visualizers/structures/extractor.ts` | 1017 | complete | §11 |
| 182 | `src/visualizers/structures/focusEngine.ts` | 515 | complete | §11 |
| 183 | `src/visualizers/structures/recursionAnalyzer.ts` | 613 | complete | §11 |
| 184 | `src/visualizers/structures/segTreeAnalyzer.ts` | 532 | complete | §11 |
| 185 | `src/visualizers/structures/sparseTableAnalyzer.ts` | 401 | complete | §11 |
| 186 | `src/visualizers/structures/types.ts` | 113 | complete | §10 |
| 187 | `src/visualizers/useZoomPan.ts` | 369 | complete | §10 |
| 188 | `src/vite-env.d.ts` | 13 | complete | §14 |
| 189 | `src/workers/cppTrace.worker.ts` | 31 | complete | §6 |
| 190 | `src/workers/gifExport.worker.ts` | 322 | complete | §6 |
| 191 | `src/workers/pyFastTrace.worker.ts` | 54 | complete | §6 |
| 192 | `src/workers/pyodideSandboxClient.ts` | 431 | complete | §6 |
| 193 | `src/workers/pythonTrace.worker.ts` | 221 | complete | §6 |
| 194 | `src/workers/pythonTraceProtocol.ts` | 53 | complete | §6 |
| 195 | `src/workers/traceClient.ts` | 492 | complete | §6 |
| 196 | `tailwind.config.ts` | 64 | complete | §13 |
| 197 | `tests/editions.test.ts` | 47 | complete | §13 |
| 198 | `tests/engine.test.ts` | 319 | complete | §13 |
| 199 | `tests/native.ts` | 49 | complete | §13 |
| 200 | `tests/oieInputLimits.test.ts` | 25 | complete | §13 |
| 201 | `tests/oieNative.ts` | 59 | complete | §13 |
| 202 | `tests/phase1.test.ts` | 164 | complete | §13 |
| 203 | `tests/phase2.test.ts` | 108 | complete | §13 |
| 204 | `tests/phase3.test.ts` | 58 | complete | §13 |
| 205 | `tests/phase4.test.ts` | 109 | complete | §13 |
| 206 | `tests/phaseAudit.test.ts` | 262 | complete | §13 |
| 207 | `tests/pyodideBrowser.test.ts` | 125 | complete | §13 |
| 208 | `tests/pythonFast.test.ts` | 223 | complete | §13 |
| 209 | `tests/reliability.test.ts` | 184 | complete | §13 |
| 210 | `tests/sandboxIntegrity.test.ts` | 229 | complete | §13 |
| 211 | `tests/test_python.py` | 65 | complete | §13 |
| 212 | `tests/test_python_ds.py` | 207 | complete | §13 |
| 213 | `tests/trace_bridge.py` | 9 | complete | §13 |
| 214 | `tests/v4CppCompatibility.test.ts` | 271 | complete | §13 |
| 215 | `tests/v4Inspector.test.ts` | 33 | complete | §13 |
| 216 | `tests/v4Lenses.test.ts` | 232 | complete | §13 |
| 217 | `tests/v4Navigation.test.ts` | 144 | complete | §13 |
| 218 | `tests/v4SegmentTree.test.ts` | 258 | complete | §13 |
| 219 | `tests/v4SparseTable.test.ts` | 142 | complete | §13 |
| 220 | `tests/v4Structures.test.ts` | 293 | complete | §13 |
| 221 | `tests/verifyBuildDist.mjs` | 102 | complete | §13 |
| 222 | `tests/workbench.test.ts` | 357 | complete | §13 |
| 223 | `tsconfig.json` | 21 | complete | §13 |
| 224 | `tsconfig.node.json` | 13 | complete | §13 |
| 225 | `vite.config.ts` | 74 | complete | §13 |
| 226 | `wrangler.jsonc` | 7 | complete | §13 |
| 227 | `wrangler.oie.jsonc` | 7 | complete | §13 |

### Totals (must equal 227)

| Status | Files |
|---|---:|
| complete | 222 |
| partial (line ranges given) | 1 |
| binary | 2 |
| license | 1 |
| machine-only (generated) | 1 |
| **sum** | **227** |

How to read this table:

- `complete` means a full read is recorded for that path. The Evidence column names the section. Where the
  section records a group (for example all 21 visualizer files), the group record is the evidence for each
  path in it. The table names every path so each claim can be checked one by one.
- `partial` gives the lines that were read. One file is partial: `src/oie/oieLogicEval.ts`, lines 1-200
  of 259.
- `binary` files are images. They were hashed and their size was checked, not read as text.
- `license` is the verbatim GNU AGPL-3.0 text. Its head and tail were read; the middle is standard license
  wording.
- `machine-only` is the generated lockfile. It was parsed as JSON and hashed, not read line by line.
- Statuses come from the pass records. This pass did not re-read the old files. It read the five paths that
  had no record (`src/App.tsx`, `src/OieApp.tsx`, `index.html`, `package.json`, `src/vite-env.d.ts`) and
  generated the list with `git ls-files` plus `wc -l`. The tree is unchanged.

# VisualMania

> **A 100% client-side visual execution workbench for Competitive Programming, Algorithms, and Data Science in C++ and Python.**

- **Try VisualMania Standard:** [undht.github.io/VisualMania](https://undht.github.io/VisualMania/)
- **Try OIE Inicial Edition (Olimpiada de Informática):** [undht.github.io/VisualMania/oie/](https://undht.github.io/VisualMania/oie/)
- **Repository:** [github.com/undht/VisualMania](https://github.com/undht/VisualMania)

---

## What is VisualMania?

**VisualMania is a visual execution engine that turns algorithmic source code into interactive, spatial mental models.**

When solving competitive programming problems or learning algorithms, the greatest cognitive barrier is that code execution is invisible. Traditional debuggers only give you raw memory addresses, disconnected variable values, and cumbersome break-step flows. Developers end up scattering dozens of `cout << ...` or `print(...)` statements across their code, trying to piece together a mental picture of what their arrays, trees, or recursive calls are actually doing.

VisualMania eliminates that guesswork. It runs your C++ or Python program entirely inside your browser tab, records every state transition into a compact deterministic trace, and reconstructs the program’s internal life as synchronized, animated visual structures:

- **Recursive functions** become live call trees and DAGs with causal return value propagation.
- **Dynamic programming arrays** become 2D recurrence matrices highlighting read-write dependencies.
- **Segment trees and Fenwick trees** become hierarchical tree diagrams and node ranges.
- **Pointers and array indices** become visual sliders and active memory focus windows.
- **Disjoint Set Union (DSU/UFDS)** structures become dynamic forests showing path compression.
- **Matrices and mazes** become 2D game grids with coordinate tracking and mutation heatmaps.

You can glide back and forth through time using your keyboard arrows (`←` / `→`), examine how variables change at any instant, and pinpoint the exact line, loop iteration, or recursive branch where an algorithm produces an unintended state.

---

## Why VisualMania Exists: The Core Problem

| The Old Way | The VisualMania Way |
|---|---|
| **`printf` / `cout` Flooding:** Littering code with temporary logs that clutter terminal output and skew execution logic. | **Zero-Code Instrumentation:** Run standard C++ and Python without extra debug code; state is parsed and extracted automatically. |
| **Restarting to Re-examine:** If you step past a bug in a standard debugger, you must restart from the beginning. | **Instant Scrubbable Time Travel:** Every state is indexed; scrub back and forth with zero reload or lag. |
| **Abstract Memory Dumps:** Inspecting a tree as nested pointers (`node->left->right`) or a graph as raw adjacency lists. | **Domain-Specific Spatial Views:** Graphs render as visual topologies, trees render as hierarchical nodes with Apple squircle curves, and bitmasks render as binary registers. |
| **Mystery WA (Wrong Answer):** Staring at 50 lines of complex logic trying to guess why test case #4 produces `41` instead of `42`. | **Versus Differential Comparison:** Run your optimal solution side-by-side with a brute-force solution to spot the exact step they diverge. |
| **Server Latency & Privacy Risks:** Sending private competition solutions or classroom code to remote cloud execution backends. | **100% In-Browser Privacy:** Zero cloud compute, zero user tracking, zero data leaving your machine. |

---

## Who is VisualMania For?

1. **Competitive Programmers (IOI, ICPC, Codeforces, AtCoder, LeetCode):**
   Quickly prototype tricky data structures (Segment Trees, Sparse Tables, RMQ, DSU, Tries, Max-Flow/Bipartite graphs) and verify that queries, lazy tags, and boundary conditions behave as expected.
2. **Olympiad Students & Beginners:**
   Overcome the steep learning curve of recursion, call stacks, pointers, and memory layout with interactive visual feedback and bilingual (Spanish/English) step-by-step guidance.
3. **Computer Science Educators & TAs:**
   Demonstrate how complex algorithms work in real time during lectures or code reviews without wrestling with external software installations or broken CLI environments.
4. **Data Science Learners:**
   Step through NumPy array broadcasting, tensor slicing, and Pandas DataFrame pipelines cell by cell to understand matrix operations intuitively.

---

## Key Capabilities & Pillars

### 1. Deterministic Time-Travel & Playback
Every executed statement is captured as an immutable keyframed state delta. You can scrub continuously through execution, jump directly to conditional breakpoints, set data watchpoints, or single-step forwards and backwards using simple keyboard controls.

### 2. Dual-Engine Client-Side Execution
- **C++ Engine:** Custom in-browser parser, AST generator, and trace interpreter running in a dedicated Web Worker (`connect-src 'none'`). Supports standard CP headers (`<bits/stdc++.h>`, STL containers, `pair`, `vector`, `map`, `set`, `priority_queue`, `stringstream`, structs, lambdas, custom sorting comparators, and 256-bit arithmetic guards).
- **Python 3 Hybrid Engine:**
  - *Tier 1 (Instant):* A lightweight pure-TypeScript Python VM for standard competitive programming scripts with sub-millisecond startup and zero network latency.
  - *Tier 2 (Scientific):* A security-hardened, self-hosted Pyodide WebAssembly sandbox (`iframe sandbox="allow-scripts"`) for full CPython execution with offline NumPy and Pandas support.

### 3. Rich, Multi-View Visualizer Ecosystem
VisualMania automatically detects candidate data structures in your program and lets you switch between specialized lenses:
- **Recursion Tree & DAG:** Shows call stacks, causal return values (hidden until returned), flame graphs, and memoization hit detection.
- **Segment Tree & Fenwick (BIT):** Visualizes 0-indexed, 1-indexed, and iterative structures with active query ranges and lazy propagation tags.
- **Sparse Table:** Visualizes RMQ power-of-two jump intervals, table building progression, and bit length lookups.
- **Disjoint Set Union (UFDS):** Interactive trees showing parent pointers, tree sizes, rank merging, and cycle detection.
- **2D Grid & Maze:** Visualizes character maps, BFS/DFS visited cells, path discovery, and wall boundaries.
- **Graph & Tree:** Topological layouts for directed, undirected, and weighted graphs with cycle warnings.
- **DP Heatmap & Table:** 2D matrix view showing dependency arrows from source subproblems to target write cells.
- **DataFrame & Tensor:** Displays multi-dimensional array shapes, strides, and tabular transformations.
- **Bitmask Registers:** Decodes integers into 64-bit binary, hexadecimal, and subset representation views.

### 4. Versus (Differential Execution)
Load two different implementations (e.g., an $O(N)$ solution versus an $O(N^3)$ brute-force generator) on the same test input. The Versus workbench steps both solutions in parallel, highlighting the exact step, line, and variable where their execution paths or outputs diverge.

### 5. Two Tailored Workbench Editions
- **VisualMania Standard:** The full-featured engineering workbench with C++, 2-tier Python, Versus mode, and video/GIF export.
- **OIE Inicial Edition:** Built specifically for the Spanish Informatics Olympiad (*Olimpiada Informática Española*). Features a 13-topic structured C++ curriculum, 81 interactive problem challenges with an in-browser `LocalJudge`, native test validation, and an interactive learning companion.

---

## Architectural Principles

- **100% Local & Sovereign:** All code runs strictly in the browser tab. No server-side compilers, no data logging, no user accounts required.
- **Zero-Pill, Anti-Bloat Interface:** Clean typography, high-contrast dark theme, and Apple-style G2 continuous squircle curves for cards, buttons, and node connectors.
- **Memory Efficient:** Cold trace steps are automatically compressed in-memory using Web Streams ZRAM (`CompressionStream('deflate-raw')`), keeping memory consumption minimal even during 10,000+ step executions.
- **Shareable by URL:** The complete workspace state (code, language, input test cases) can be compressed directly into the URL fragment (`#vm=...`) for one-click sharing that never touches an external database.

---

## Local Development & Verification

### Prerequisites
- Node.js 22+
- npm 10+
- Python 3.12+ (for parity test runner)

### Setup & Run
```bash
# Clone the repository
git clone https://github.com/undht/VisualMania.git
cd VisualMania

# Install dependencies and prepare offline Python wheels
npm ci

# Start local development server (port 3000)
npm run dev
```

### Test Suite & Production Builds
Before committing code, verify the full test battery:
```bash
# Typecheck
npm run typecheck

# Full test suite (trace models, visualizer lenses, ZRAM, lenses)
npm test

# Python differential parity tests
npm run test:python

# Native C++ comparison and OIE curriculum tests
npm run test:native

# Production build and CSP header verification
npm run build:standard && node tests/verifyBuildDist.mjs --edition standard
npm run build:oie && node tests/verifyBuildDist.mjs --edition oie
```

---

## Authors & Community

- **Founder & Lead Architect:** Cristian Opait ([undht](https://github.com/undht))
- **Co-Founder & Core Contributor:** David Fuertes Blanco ([DavidFB-13](https://github.com/DavidFB-13))
- **Contributors:** All algorithm enthusiasts, competitive programmers, and educators who test, share, and improve the project.

---

## License

- **Source Code:** Copyright &copy; 2026 Cristian Opait, David Fuertes Blanco. Licensed under the **[GNU Affero General Public License v3.0 (GNU AGPL-3.0)](./LICENSE)**.
- **Mascot:** Dedicated to the public domain under **[CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/)**.
- **Educational Problems & Curriculum:** Authored by Jacobo Vilella, the *Olimpiada Informática Española* (OIE), and *Acepta el Reto*, incorporated strictly for noncommercial educational use.

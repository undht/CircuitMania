# CircuitMania — Contributor & Agent Guide

## 1. Project Overview

- **Mission:** A **100% client-side**, low-RAM, fast step-by-step code and block visualization workbench for **Arduino Uno** and **ElectroLab** hardware.
- **Core Capabilities:**
  - Bidirectional **Scratch/HelloBlocks-style Blocks ↔ Arduino C++** conversion (including unattached free-floating workspace stacks).
  - Step-by-step hardware execution tracing with **Copy-on-Write (CoW)** snapshots showing exact command timing, waveforms, pin states, and signal routes on interactive SVG board models.
  - In-browser **Intel HEX** compilation, `.ino` / `.hex` export, and **Web Serial** hardware flashing.
- **License:** GNU Affero General Public License v3.0 (`AGPL-3.0-only`). Keep `LICENSE` unchanged.

## 2. Tech Stack & Structure

- **Frontend:** Vite 6, React 18, strict TypeScript, Tailwind CSS 3, Zustand 5 (`localStorage` key `circuitmania_workbench_v1`), lazy-loaded **CodeMirror 6** (`@codemirror/lang-cpp`).
- **Pure Logic (`src/hardware/`):**
  - `types.ts` — Shared board, block, trace, pin, and compiler data structures.
  - `blocksToCode.ts` / `codeToBlocks.ts` — Lossless bidirectional AST/block conversion.
  - `simulator.ts` — Deterministic step-by-step execution tracer with microsecond timing and CoW snapshots.
  - `compiler.ts` & `webSerial.ts` — Browser-side AVR Intel HEX emitter and Web Serial STK500v1 interface.
  - `presets.ts` — Blank custom starter code by default plus selectable Arduino Uno and ElectroLab templates.
  - `engine.test.ts` — `node:test` unit suite covering parser, codegen, simulation, timing, and compilation.
- **UI Workbench (`src/workbench/`):**
  - `BlockEditor.tsx` & `blockCatalog.ts` — Interlocking puzzle-piece block editor with top concave cutouts, bottom tabs, 2D free-floating stacks, and 2-group HelloBlocks category rail.
  - `CodeEditor.tsx` — Lazy-loaded CodeMirror 6 C++ editor with active execution line highlight.
  - `ArduinoBoardSvg.tsx` & `ElectroLabBoardSvg.tsx` — Interactive hardware board visualizers.
  - `TimingAnalyzer.tsx`, `InspectorPanel.tsx`, `TimelineBar.tsx`, `TopBar.tsx`, `CompileFlashModal.tsx`, `CircuitBrandLogo.tsx`, `ErrorBoundary.tsx`, `useCircuitStore.ts`.

## 3. Verification Commands

```bash
npm ci
npm run typecheck
npm test
npm run build
```

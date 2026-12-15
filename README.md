# CircuitMania

https://undht.github.io/CircuitMania/
A fast, lightweight, 100% client-side step-by-step code and block visualizer for **Arduino Uno** and **ElectroLab** boards. Build programs with Scratch/HelloBlocks-style puzzle blocks or Arduino C++ code, convert seamlessly in both directions, trace live electrical paths and command durations on the board, and compile or flash over USB right from the browser.

## Features

- **Bidirectional Blocks ↔ C++ Sync:** Build with interlocking puzzle blocks (supporting free-floating unattached stacks, inline editors, and 20+ hardware & logic categories) or write Arduino C++ directly in CodeMirror 6, switching between Blocks, Split, and Code views anytime.
- **Interactive Board Visualizers:** Live SVG models for **Arduino Uno** and **ElectroLab** showing active pins, copper signal paths, LEDs, RGB channels, PWM levels, buzzer tones, servo angles, OLED/LCD displays, and interactive pushbuttons, potentiometers, and sensors.
- **Step-by-Step Timing & Signal Analyzer:** Scrub through every command step on the timeline to inspect exact microsecond/millisecond durations, waveform traces, pin state changes, variable values, and Serial Monitor output.
- **In-Browser Compilation & USB Flashing:** Compile sketches directly in the browser to verifiable **Intel HEX** firmware, download `.hex` or `.ino` files, or connect directly to hardware via **Web Serial** (STK500v1).
- **Zero-Backend & Low-RAM Architecture:** Runs completely locally in the browser with copy-on-write trace snapshots and lazy-loaded code editor / compiler panels.

## Development

```bash
npm ci
npm run dev        # Start Vite dev server on http://localhost:3000
npm test           # Run hardware simulation, parser, and compiler unit tests
npm run typecheck  # Strict TypeScript check
npm run build      # Typecheck + production bundle into dist/
```

## Project Structure

- `src/hardware/` — Pure TypeScript engines: block-to-C++ generator, C++-to-block parser, step-by-step board simulator, Intel HEX compiler, Web Serial uploader, presets, and unit tests.
- `src/workbench/` — Modular React UI: Scratch/HelloBlocks-style puzzle canvas (`BlockEditor`), CodeMirror C++ editor, Arduino Uno & ElectroLab interactive SVG boards, timing waveform analyzer, inspector, timeline bar, and compile/flash modal.

## License

Licensed under the **GNU Affero General Public License v3.0** (`AGPL-3.0-only`). See [LICENSE](./LICENSE) for the full license text.

import React from 'react';
import { Moon, Play, Sun, Upload, Wrench } from 'lucide-react';
import { getPresetsForBoard } from '../hardware/presets';
import { CircuitBrandLogo } from './CircuitBrandLogo';
import { useCircuitStore } from './useCircuitStore';

const ARDUINO_TEMPLATES = getPresetsForBoard('arduino-uno');
const ELECTROLAB_TEMPLATES = getPresetsForBoard('electrolab');

export const TopBar: React.FC = React.memo(function TopBar() {
  const board = useCircuitStore((s) => s.board);
  const theme = useCircuitStore((s) => s.theme);
  const presetId = useCircuitStore((s) => s.presetId);

  const setBoard = useCircuitStore((s) => s.setBoard);
  const toggleTheme = useCircuitStore((s) => s.toggleTheme);
  const selectPreset = useCircuitStore((s) => s.selectPreset);
  const runCompileAndTrace = useCircuitStore((s) => s.runCompileAndTrace);
  const openCompileModal = useCircuitStore((s) => s.openCompileModal);
  const openToolsModal = useCircuitStore((s) => s.openToolsModal);

  return (
    <header className="shrink-0 h-12 px-3.5 border-b border-subtle bg-panel flex items-center justify-between gap-4 select-none">
      {/* Zone 1: VisualMania-style CircuitMania Logo + Target Hardware Board */}
      <div className="flex items-center gap-3.5 shrink-0">
        <CircuitBrandLogo />

        <div
          role="group"
          aria-label="Target hardware board"
          className="hidden sm:inline-flex items-center bg-elevated border border-subtle rounded p-0.5 shrink-0"
        >
          <button
            type="button"
            aria-pressed={board === 'arduino-uno'}
            onClick={() => setBoard('arduino-uno')}
            className={`h-7 px-3 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              board === 'arduino-uno'
                ? 'bg-panel text-primary font-semibold shadow-sm'
                : 'text-secondary hover:text-primary'
            }`}
          >
            Arduino Uno
          </button>
          <button
            type="button"
            aria-pressed={board === 'electrolab'}
            onClick={() => setBoard('electrolab')}
            className={`h-7 px-3 rounded-sm text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              board === 'electrolab'
                ? 'bg-panel text-primary font-semibold shadow-sm'
                : 'text-secondary hover:text-primary'
            }`}
          >
            ElectroLab
          </button>
        </div>
      </div>

      {/* Zone 2: Optional Template Selector (defaults to user's own blank sketch) */}
      <div className="hidden md:flex items-center gap-2 min-w-0 justify-center">
        <select
          id="sketch-preset-select"
          aria-label="Select a template"
          value={presetId}
          onChange={(e) => selectPreset(e.target.value)}
          className="h-8 min-w-[14rem] max-w-[21rem] truncate rounded bg-elevated border border-subtle px-2.5 text-xs font-medium text-primary cursor-pointer hover:border-active transition-colors"
        >
          <option value="">Select a template…</option>
          <option value="__blank__">New blank sketch (your own code)</option>
          <optgroup label="Arduino Uno Templates">
            {ARDUINO_TEMPLATES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </optgroup>
          <optgroup label="ElectroLab Templates">
            {ELECTROLAB_TEMPLATES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* Zone 3: Tools, Run Trace, Upload to Board & Theme Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={openToolsModal}
          title="Matrix 8×8, LCD Custom Char, and RGB Color Tools"
          className="h-8 px-2.5 rounded bg-panel border border-subtle text-primary text-xs font-medium hover:bg-hover inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Wrench className="w-3.5 h-3.5 text-accent-primary" />
          <span className="hidden xl:inline">Tools</span>
        </button>

        <button
          type="button"
          onClick={runCompileAndTrace}
          title="Trace sketch step-by-step (Ctrl+Enter)"
          className="h-8 px-3 rounded bg-panel border border-subtle text-primary text-xs font-semibold hover:bg-hover inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Play className="w-3.5 h-3.5 text-accent-run fill-current" />
          <span className="hidden sm:inline">Run Trace</span>
        </button>

        <button
          type="button"
          onClick={openCompileModal}
          className="h-8 px-3.5 rounded bg-accent-run text-white text-xs font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-opacity"
        >
          <Upload className="w-3.5 h-3.5" />
          <span className="sm:hidden">Upload</span>
          <span className="hidden sm:inline">Compile &amp; Upload</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to daylight mode' : 'Switch to dark mode'}
          className="h-8 w-8 rounded bg-panel border border-subtle text-secondary hover:text-primary hover:bg-hover flex items-center justify-center shrink-0 transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
});

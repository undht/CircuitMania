import React, { Suspense, lazy, useEffect, useLayoutEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Blocks,
  Code2,
  Columns2,
  Redo2,
  RefreshCw,
  Undo2,
} from 'lucide-react';
import { getPresetsForBoard } from './hardware/presets';
import { formatDurationUs, type EditorViewMode } from './hardware/types';
import { ArduinoBoardSvg } from './workbench/ArduinoBoardSvg';
import { BlockEditor } from './workbench/BlockEditor';
import { InspectorPanel } from './workbench/InspectorPanel';
import { TimelineBar } from './workbench/TimelineBar';
import { TopBar } from './workbench/TopBar';
import { useCircuitStore } from './workbench/useCircuitStore';

// Lazy-load CodeMirror 6 (~350 KB), Compile/Flash modal, and ElectroLab SVG so initial startup stays ultra-lean on Chromebooks
const CodeEditor = lazy(() =>
  import('./workbench/CodeEditor').then((m) => ({ default: m.CodeEditor }))
);
const CompileFlashModal = lazy(() =>
  import('./workbench/CompileFlashModal').then((m) => ({ default: m.CompileFlashModal }))
);
const HardwareToolsModal = lazy(() =>
  import('./workbench/HardwareToolsModal').then((m) => ({ default: m.HardwareToolsModal }))
);
const ElectroLabBoardSvg = lazy(() =>
  import('./workbench/ElectroLabBoardSvg').then((m) => ({ default: m.ElectroLabBoardSvg }))
);

type MobilePane = 'editor' | 'board' | 'inspector';

const CodePaneFallback: React.FC = () => (
  <div className="h-full flex items-center justify-center bg-panel text-xs text-muted">
    Loading C++ editor…
  </div>
);

/**
 * Isolated playback & global shortcut engine — keeps stepIndex ticks out of App shell re-renders.
 */
const PlaybackEngine: React.FC = React.memo(function PlaybackEngine() {
  const isPlaying = useCircuitStore((s) => s.isPlaying);
  const playSpeed = useCircuitStore((s) => s.playSpeed);
  const stepIndex = useCircuitStore((s) => s.stepIndex);
  const activeDurationUs = useCircuitStore((s) => s.trace.steps[s.stepIndex]?.durationUs ?? 1000);

  useEffect(() => {
    if (!isPlaying) return;
    const baseMs = activeDurationUs >= 100_000 ? 850 : activeDurationUs >= 10_000 ? 520 : 340;
    const delayMs = Math.max(85, Math.round(baseMs / playSpeed));
    const id = window.setTimeout(() => {
      useCircuitStore.getState().stepForward();
    }, delayMs);
    return () => window.clearTimeout(id);
  }, [isPlaying, stepIndex, playSpeed, activeDurationUs]);

  // Auto-pause step playback when Chromebook tab is backgrounded (0% idle CPU)
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && useCircuitStore.getState().isPlaying) {
        useCircuitStore.getState().setPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.cm-editor'));

      // Ctrl/Cmd+Z & Ctrl/Cmd+Shift+Z / Ctrl+Y for block undo/redo outside text inputs
      if (!inEditable && (e.ctrlKey || e.metaKey)) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            useCircuitStore.getState().redoBlockEdit();
          } else {
            useCircuitStore.getState().undoBlockEdit();
          }
          return;
        }
        if (e.key.toLowerCase() === 'y') {
          e.preventDefault();
          useCircuitStore.getState().redoBlockEdit();
          return;
        }
      }

      if (inEditable) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        useCircuitStore.getState().stepForward();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        useCircuitStore.getState().stepBackward();
      } else if (e.key === ' ') {
        e.preventDefault();
        useCircuitStore.getState().togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return null;
});

/**
 * Isolated Hardware Stage so step ticks only re-render the SVG board, not the entire workbench shell.
 */
const HardwareStage: React.FC<{ mobilePane: MobilePane }> = React.memo(function HardwareStage({
  mobilePane,
}) {
  const board = useCircuitStore((s) => s.board);
  const activeStep = useCircuitStore((s) => s.trace.steps[s.stepIndex] ?? null);
  const totalDurationUs = useCircuitStore((s) => s.trace.totalDurationUs);
  const inputs = useCircuitStore((s) => s.inputs);
  const compileResult = useCircuitStore((s) => s.compileResult);
  const flashPulseAt = useCircuitStore((s) => s.flashPulseAt);
  const toggleButtonInput = useCircuitStore((s) => s.toggleButtonInput);

  return (
    <>
      <div
        className={`${
          mobilePane === 'inspector' ? 'hidden lg:flex' : 'flex'
        } shrink-0 h-10 px-3.5 border-b border-subtle bg-elevated items-center justify-between gap-2 text-xs`}
      >
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span className="font-semibold text-primary whitespace-nowrap">
            {board === 'arduino-uno' ? 'Arduino Uno R3' : 'ElectroLab'}
          </span>
          <span className="text-muted" aria-hidden="true">·</span>
          <span className="text-secondary font-code text-[11px] truncate">
            {board === 'arduino-uno' ? 'ATmega328P' : 'ATmega328P-PU'} · {compileResult.clockMHz} MHz
          </span>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-[11px] font-code text-secondary tabular-nums whitespace-nowrap shrink-0">
          <span>Flash {compileResult.flashBytes.toLocaleString()} B</span>
          <span aria-hidden="true">·</span>
          <span>SRAM {compileResult.sramBytes} B</span>
          <span aria-hidden="true">·</span>
          <span>Cycle {formatDurationUs(totalDurationUs)}</span>
        </div>
      </div>

      <div
        className={`${
          mobilePane === 'board' ? 'flex-1' : 'hidden lg:flex'
        } lg:flex-[1.25] min-h-0 workbench-dot-grid overflow-hidden items-center justify-center pane-contain`}
      >
        {board === 'arduino-uno' ? (
          <ArduinoBoardSvg
            step={activeStep}
            inputs={inputs}
            flashPulseAt={flashPulseAt}
            onToggleButton={toggleButtonInput}
          />
        ) : (
          <Suspense
            fallback={
              <div className="text-xs text-muted">Loading ElectroLab board…</div>
            }
          >
            <ElectroLabBoardSvg
              step={activeStep}
              inputs={inputs}
              flashPulseAt={flashPulseAt}
              onToggleButton={toggleButtonInput}
            />
          </Suspense>
        )}
      </div>
    </>
  );
});

const ToastBanner: React.FC = React.memo(function ToastBanner() {
  const toast = useCircuitStore((s) => s.toast);
  const clearToast = useCircuitStore((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(clearToast, 2600);
    return () => window.clearTimeout(id);
  }, [toast, clearToast]);

  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 right-4 z-40 px-3.5 py-2 rounded-md border border-active bg-panel text-xs font-medium text-primary shadow-md"
    >
      {toast}
    </div>
  );
});

export default function App() {
  const board = useCircuitStore((s) => s.board);
  const theme = useCircuitStore((s) => s.theme);
  const viewMode = useCircuitStore((s) => s.viewMode);
  const presetId = useCircuitStore((s) => s.presetId);
  const codeDirtyForBlocks = useCircuitStore((s) => s.codeDirtyForBlocks);
  const canUndo = useCircuitStore((s) => s.undoStack.length > 0);
  const canRedo = useCircuitStore((s) => s.redoStack.length > 0);
  const compileModalOpen = useCircuitStore((s) => s.compileModalOpen);
  const toolsModalOpen = useCircuitStore((s) => s.toolsModalOpen);

  const setBoard = useCircuitStore((s) => s.setBoard);
  const setViewMode = useCircuitStore((s) => s.setViewMode);
  const selectPreset = useCircuitStore((s) => s.selectPreset);
  const syncCodeToBlocks = useCircuitStore((s) => s.syncCodeToBlocks);
  const undoBlockEdit = useCircuitStore((s) => s.undoBlockEdit);
  const redoBlockEdit = useCircuitStore((s) => s.redoBlockEdit);

  const [mobilePane, setMobilePane] = useState<MobilePane>('editor');
  const [leftWidthPct, setLeftWidthPct] = useState(54);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startPct = leftWidthPct;
    const vw = window.innerWidth;
    const onMove = (ev: PointerEvent) => {
      const deltaPct = ((ev.clientX - startX) / vw) * 100;
      setLeftWidthPct(Math.max(36, Math.min(68, startPct + deltaPct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="h-dvh w-full flex flex-col bg-canvas text-primary overflow-hidden">
      <PlaybackEngine />
      <TopBar />

      {/* Mobile Compact Toolbar (< 1024px) */}
      <div className="lg:hidden shrink-0 px-2.5 py-1.5 border-b border-subtle bg-elevated flex items-center justify-between gap-2">
        <div
          className="inline-flex bg-panel border border-subtle rounded p-0.5 shrink-0"
          role="tablist"
          aria-label="Mobile workspace panes"
        >
          {(
            [
              ['editor', 'Blocks'],
              ['board', 'Board'],
              ['inspector', 'Timing'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mobilePane === id}
              onClick={() => setMobilePane(id)}
              className={`h-7 px-2.5 rounded-sm text-xs font-medium whitespace-nowrap ${
                mobilePane === id ? 'bg-control text-primary font-semibold' : 'text-secondary'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1.5 min-w-0">
          <div className="sm:hidden inline-flex bg-panel border border-subtle rounded p-0.5 shrink-0">
            <button
              type="button"
              aria-pressed={board === 'arduino-uno'}
              onClick={() => setBoard('arduino-uno')}
              className={`h-7 px-2 rounded-sm text-[11px] font-medium ${
                board === 'arduino-uno' ? 'bg-control text-primary font-semibold' : 'text-secondary'
              }`}
            >
              Uno
            </button>
            <button
              type="button"
              aria-pressed={board === 'electrolab'}
              onClick={() => setBoard('electrolab')}
              className={`h-7 px-2 rounded-sm text-[11px] font-medium ${
                board === 'electrolab' ? 'bg-control text-primary font-semibold' : 'text-secondary'
              }`}
            >
              ELab
            </button>
          </div>
          <select
            aria-label="Select a template"
            value={presetId}
            onChange={(e) => selectPreset(e.target.value)}
            className="hidden sm:block h-7 max-w-[12rem] truncate rounded bg-panel border border-subtle px-2 text-xs text-primary"
          >
            <option value="">Select a template…</option>
            <option value="__blank__">New blank sketch</option>
            <optgroup label="Arduino Uno">
              {getPresetsForBoard('arduino-uno').map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </optgroup>
            <optgroup label="ElectroLab">
              {getPresetsForBoard('electrolab').map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      </div>

      {/* Main Split Workbench */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* LEFT COLUMN: Scratch Blocks / Split / Lazy C++ Code Workspace */}
        <section
          aria-label="Blocks and code workspace"
          style={{ '--left-pane': `${leftWidthPct}%` } as React.CSSProperties}
          className={`${
            mobilePane === 'editor' ? 'flex' : 'hidden'
          } lg:flex flex-col min-h-0 min-w-0 flex-1 lg:flex-none lg:w-[var(--left-pane)] border-r border-subtle overflow-hidden bg-panel`}
        >
          {/* Workspace Mode Switcher + Block Undo/Redo Header */}
          <div className="shrink-0 h-10 px-3 border-b border-subtle bg-elevated flex items-center justify-between gap-2 select-none">
            <div className="flex items-center gap-2 min-w-0">
              <div
                role="group"
                aria-label="Editor view mode"
                className="inline-flex items-center bg-canvas border border-subtle rounded p-0.5 shrink-0"
              >
                {(
                  [
                    ['blocks', 'Blocks', Blocks],
                    ['split', 'Blocks + Code', Columns2],
                    ['code', 'C++ Code', Code2],
                  ] as Array<[EditorViewMode, string, typeof Blocks]>
                ).map(([mode, label, Icon]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={viewMode === mode}
                    onClick={() => setViewMode(mode)}
                    className={`h-7 px-2.5 rounded-sm text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                      viewMode === mode
                        ? 'bg-panel text-primary font-semibold shadow-sm'
                        : 'text-secondary hover:text-primary'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {viewMode !== 'code' && (
                <div className="hidden sm:inline-flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={!canUndo}
                    onClick={undoBlockEdit}
                    aria-label="Undo block edit"
                    title="Undo (Ctrl+Z)"
                    className="h-7 w-7 rounded text-secondary hover:text-primary hover:bg-hover disabled:opacity-35 flex items-center justify-center"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!canRedo}
                    onClick={redoBlockEdit}
                    aria-label="Redo block edit"
                    title="Redo (Ctrl+Shift+Z)"
                    className="h-7 w-7 rounded text-secondary hover:text-primary hover:bg-hover disabled:opacity-35 flex items-center justify-center"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {codeDirtyForBlocks ? (
              <button
                type="button"
                onClick={syncCodeToBlocks}
                className="h-7 px-2.5 rounded bg-accent-primary text-white text-[11px] font-semibold hover:opacity-90 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Convert Code → Blocks</span>
              </button>
            ) : (
              <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-secondary whitespace-nowrap shrink-0">
                <ArrowLeftRight className="w-3 h-3 text-muted" />
                <span>Blocks &amp; C++ synced</span>
              </div>
            )}
          </div>

          <div className="flex-1 flex flex-col min-h-0 w-full overflow-hidden">
            {viewMode === 'blocks' && <BlockEditor />}
            {viewMode === 'code' && (
              <Suspense fallback={<CodePaneFallback />}>
                <CodeEditor />
              </Suspense>
            )}
            {viewMode === 'split' && (
              <div className="h-full grid grid-rows-[1.25fr_1fr] min-h-0">
                <div className="min-h-0 border-b border-subtle overflow-hidden">
                  <BlockEditor />
                </div>
                <div className="min-h-0 overflow-hidden">
                  <Suspense fallback={<CodePaneFallback />}>
                    <CodeEditor />
                  </Suspense>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Desktop Resize Handle */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize editor and hardware board panes"
          onPointerDown={startResize}
          className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize bg-canvas hover:bg-accent-primary/35 transition-colors items-center justify-center"
        >
          <span className="w-0.5 h-8 rounded bg-subtle" />
        </div>

        {/* RIGHT COLUMN: Live Hardware Board + Timing/Inspector Deck */}
        <section
          aria-label="Hardware board and timing visualizer"
          className={`${
            mobilePane === 'board' || mobilePane === 'inspector' ? 'flex' : 'hidden'
          } lg:flex flex-col min-h-0 min-w-0 flex-1 overflow-hidden`}
        >
          <HardwareStage mobilePane={mobilePane} />

          <div
            className={`${
              mobilePane === 'inspector' ? 'flex-1' : 'hidden lg:flex'
            } lg:flex-1 min-h-0 overflow-hidden flex-col pane-contain`}
          >
            <InspectorPanel />
          </div>
        </section>
      </main>

      <TimelineBar />

      {compileModalOpen && (
        <Suspense fallback={null}>
          <CompileFlashModal />
        </Suspense>
      )}

      {toolsModalOpen && (
        <Suspense fallback={null}>
          <HardwareToolsModal />
        </Suspense>
      )}

      <ToastBanner />
    </div>
  );
}

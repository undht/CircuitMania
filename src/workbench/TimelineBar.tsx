import React from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
} from 'lucide-react';
import { formatDurationUs } from '../hardware/types';
import { useCircuitStore } from './useCircuitStore';

export const TimelineBar: React.FC = React.memo(function TimelineBar() {
  const trace = useCircuitStore((s) => s.trace);
  const stepIndex = useCircuitStore((s) => s.stepIndex);
  const isPlaying = useCircuitStore((s) => s.isPlaying);
  const playSpeed = useCircuitStore((s) => s.playSpeed);
  const loopCycles = useCircuitStore((s) => s.loopCycles);

  const setStepIndex = useCircuitStore((s) => s.setStepIndex);
  const stepForward = useCircuitStore((s) => s.stepForward);
  const stepBackward = useCircuitStore((s) => s.stepBackward);
  const resetTraceStep = useCircuitStore((s) => s.resetTraceStep);
  const togglePlay = useCircuitStore((s) => s.togglePlay);
  const setPlaySpeed = useCircuitStore((s) => s.setPlaySpeed);
  const setLoopCycles = useCircuitStore((s) => s.setLoopCycles);

  const totalSteps = trace.steps.length;
  const step = trace.steps[stepIndex] ?? null;
  const maxIdx = Math.max(0, totalSteps - 1);

  return (
    <footer className="shrink-0 border-t border-subtle bg-panel px-3 py-2 flex flex-col gap-2">
      {/* Narration & Timing Summary Line */}
      <div className="flex items-center justify-between gap-3 text-xs min-w-0 flex-wrap">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {step ? (
            <>
              <span className="font-code text-[11px] font-semibold text-accent-primary whitespace-nowrap shrink-0">
                {step.phase === 'loop' ? `loop #${step.loopIteration}` : step.phase}
              </span>
              <span className="text-muted" aria-hidden="true">·</span>
              <span className="text-primary font-medium truncate">{step.narration}</span>
            </>
          ) : (
            <span className="text-secondary">
              Your blank sketch is ready — snap blocks on the left, write C++ code, or select a template above.
            </span>
          )}
        </div>

        {step && (
          <div className="flex items-center gap-2 font-code text-[11px] text-secondary tabular-nums whitespace-nowrap shrink-0">
            <span>Step {stepIndex + 1}/{totalSteps}</span>
            <span aria-hidden="true">·</span>
            <span className="text-primary font-semibold">+{formatDurationUs(step.durationUs)}</span>
            <span aria-hidden="true">·</span>
            <span>t = {formatDurationUs(step.endTimeUs)}</span>
          </div>
        )}
      </div>

      {/* Transport & Scrubber Controls */}
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={resetTraceStep}
            aria-label="Reset to first step"
            title="Reset to Step 1"
            className="h-8 w-8 rounded bg-elevated border border-subtle text-secondary hover:text-primary hover:bg-hover flex items-center justify-center"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setStepIndex(0)}
            disabled={stepIndex <= 0}
            aria-label="Jump to start"
            className="hidden sm:flex h-8 w-8 rounded bg-elevated border border-subtle text-secondary hover:text-primary hover:bg-hover items-center justify-center disabled:opacity-40"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={stepBackward}
            disabled={stepIndex <= 0}
            aria-label="Previous step"
            title="Previous Step (Left Arrow)"
            className="h-8 w-8 rounded bg-elevated border border-subtle text-primary hover:bg-hover flex items-center justify-center disabled:opacity-40"
          >
            <StepBack className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={togglePlay}
            disabled={totalSteps === 0}
            aria-label={isPlaying ? 'Pause step playback' : 'Play step playback'}
            className="h-8 px-3 rounded bg-accent-primary text-white text-xs font-semibold hover:opacity-90 flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap transition-opacity"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isPlaying ? 'Pause' : 'Play'}</span>
          </button>
          <button
            type="button"
            onClick={stepForward}
            disabled={stepIndex >= maxIdx}
            aria-label="Next step"
            title="Next Step (Right Arrow)"
            className="h-8 w-8 rounded bg-elevated border border-subtle text-primary hover:bg-hover flex items-center justify-center disabled:opacity-40"
          >
            <StepForward className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setStepIndex(maxIdx)}
            disabled={stepIndex >= maxIdx}
            aria-label="Jump to last step"
            className="hidden sm:flex h-8 w-8 rounded bg-elevated border border-subtle text-secondary hover:text-primary hover:bg-hover items-center justify-center disabled:opacity-40"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Timeline Scrubber */}
        <input
          type="range"
          min={0}
          max={maxIdx}
          disabled={totalSteps === 0}
          value={Math.min(stepIndex, maxIdx)}
          onChange={(e) => setStepIndex(Number(e.target.value))}
          aria-label="Execution step scrubber"
          className="cm-scrubber flex-1 h-4 disabled:opacity-40"
        />

        {/* Speed & Loop Cycle Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          <label className="sr-only" htmlFor="play-speed-select">Playback speed</label>
          <select
            id="play-speed-select"
            aria-label="Playback speed"
            value={playSpeed}
            onChange={(e) => setPlaySpeed(Number(e.target.value))}
            className="h-8 px-2 rounded bg-elevated border border-subtle text-xs font-code text-primary tabular-nums cursor-pointer"
          >
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>

          <label className="sr-only" htmlFor="loop-cycles-select">Loop cycles traced</label>
          <select
            id="loop-cycles-select"
            aria-label="Loop cycles traced"
            value={loopCycles}
            onChange={(e) => setLoopCycles(Number(e.target.value))}
            className="hidden sm:block h-8 px-2 rounded bg-elevated border border-subtle text-xs font-code text-primary tabular-nums cursor-pointer"
          >
            <option value={1}>1 loop</option>
            <option value={2}>2 loops</option>
            <option value={3}>3 loops</option>
          </select>
        </div>
      </div>
    </footer>
  );
});

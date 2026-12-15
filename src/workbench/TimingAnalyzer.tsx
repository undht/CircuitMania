import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BLOCK_CATEGORY_META,
  formatDurationUs,
  type TraceResult,
} from '../hardware/types';
import { useCircuitStore } from './useCircuitStore';

interface TimingAnalyzerProps {
  trace: TraceResult;
  stepIndex: number;
  onSelectStep: (idx: number) => void;
}

const COMMAND_ROW_H = 38;
const PIN_ROW_H = 32;
// Keep backing canvas width safely under low-end Chromebook GPU texture limits (4096px)
const MAX_TRACK_PX = 3840;

const SAMPLE_COLORS: Record<string, string> = {
  high: '#10b981',
  pwm: '#7c3aed',
  tone: '#d97706',
  serial: '#0d9488',
  analog: '#9333ea',
  low: '#94a3b8',
};

function findStepAtX(offsets: Float32Array, widths: Float32Array, x: number): number {
  const n = widths.length;
  if (n === 0) return 0;
  if (x <= 0) return 0;
  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const start = offsets[mid];
    const end = start + widths[mid];
    if (x < start) {
      hi = mid - 1;
    } else if (x >= end) {
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  return Math.max(0, Math.min(n - 1, lo));
}

export const TimingAnalyzer: React.FC<TimingAnalyzerProps> = React.memo(function TimingAnalyzer({
  trace,
  stepIndex,
  onSelectStep,
}) {
  const theme = useCircuitStore((s) => s.theme);
  const [scaleMode, setScaleMode] = useState<'log' | 'linear'>('log');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Precompute compact typed-array geometry (zero per-step object allocations)
  const layout = useMemo(() => {
    const n = trace.steps.length;
    const widths = new Float32Array(n);
    const offsets = new Float32Array(n);
    if (n === 0) {
      return { widths, offsets, totalPx: 0 };
    }

    let rawTotal = 0;
    if (scaleMode === 'linear') {
      const totalUs = Math.max(1, trace.totalDurationUs);
      for (let i = 0; i < n; i++) {
        const w = Math.max(24, (trace.steps[i].durationUs / totalUs) * 760);
        widths[i] = w;
        rawTotal += w;
      }
    } else {
      for (let i = 0; i < n; i++) {
        const weight = Math.log10(Math.max(1, trace.steps[i].durationUs) + 10);
        const w = Math.max(38, Math.round(weight * 22));
        widths[i] = w;
        rawTotal += w;
      }
    }

    const scale = rawTotal > MAX_TRACK_PX ? MAX_TRACK_PX / rawTotal : 1;
    let cursor = 0;
    for (let i = 0; i < n; i++) {
      const scaledW = Math.max(10, widths[i] * scale);
      offsets[i] = cursor;
      widths[i] = scaledW;
      cursor += scaledW;
    }

    return { widths, offsets, totalPx: Math.max(464, Math.ceil(cursor)) };
  }, [trace.steps, trace.totalDurationUs, scaleMode]);

  const totalHeight = COMMAND_ROW_H + trace.activePins.length * PIN_ROW_H;

  // Draw all commands & pin waveforms once into a single Canvas (0 redraws during playback ticks!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || trace.steps.length === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = layout.totalPx;
    const cssH = totalHeight;
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);

    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const cs = getComputedStyle(document.documentElement);
    const bgPanel = cs.getPropertyValue('--bg-panel').trim() || (theme === 'dark' ? '#1f232a' : '#ffffff');
    const borderSubtle = cs.getPropertyValue('--border-subtle').trim() || (theme === 'dark' ? '#303642' : '#d8dee8');
    const textPrimary = cs.getPropertyValue('--text-primary').trim() || (theme === 'dark' ? '#eceff4' : '#171c26');
    const textMuted = cs.getPropertyValue('--text-muted').trim() || (theme === 'dark' ? '#7c8799' : '#697586');

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = bgPanel;
    ctx.fillRect(0, 0, cssW, cssH);

    const { widths, offsets } = layout;
    const steps = trace.steps;

    // 1. Command Waterfall Row
    ctx.textBaseline = 'middle';
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const x = offsets[i];
      const w = widths[i];
      const meta = BLOCK_CATEGORY_META[s.category];

      // Subtle top accent strip by category
      ctx.fillStyle = meta.color;
      ctx.fillRect(x, 0, w, 2);

      // Vertical cell separator
      ctx.fillStyle = borderSubtle;
      ctx.fillRect(x + w - 1, 0, 1, COMMAND_ROW_H);

      if (w >= 26) {
        const label = s.targetPin ? s.targetPin : s.commandName;
        const dur = formatDurationUs(s.durationUs);
        const maxChars = Math.max(2, Math.floor((w - 8) / 6));
        ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = textPrimary;
        ctx.fillText(label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label, x + 5, 13);

        ctx.font = '400 9.5px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
        ctx.fillStyle = textMuted;
        ctx.fillText(dur.length > maxChars ? dur.slice(0, maxChars) : dur, x + 5, 27);
      }
    }

    // Command row bottom divider
    ctx.fillStyle = borderSubtle;
    ctx.fillRect(0, COMMAND_ROW_H - 1, cssW, 1);

    // 2. Pin Waveform Channels
    for (let row = 0; row < trace.activePins.length; row++) {
      const pinKey = trace.activePins[row];
      const samples = trace.waveforms[pinKey] ?? [];
      const rowTop = COMMAND_ROW_H + row * PIN_ROW_H;
      const rowBottom = rowTop + PIN_ROW_H;

      for (let i = 0; i < samples.length; i++) {
        const sample = samples[i];
        const x = offsets[i];
        const w = widths[i];
        const fillH =
          sample.kind === 'low'
            ? 4
            : Math.max(8, Math.round(sample.level * (PIN_ROW_H - 6)));
        const barY = rowBottom - 2 - fillH;

        ctx.globalAlpha = sample.kind === 'low' ? 0.35 : 0.9;
        ctx.fillStyle = SAMPLE_COLORS[sample.kind] ?? '#94a3b8';
        ctx.fillRect(x + 1, barY, Math.max(1, w - 2), fillH);
        ctx.globalAlpha = 1;

        ctx.fillStyle = borderSubtle;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x + w - 1, rowTop, 1, PIN_ROW_H);
        ctx.globalAlpha = 1;
      }

      // Row divider
      ctx.fillStyle = borderSubtle;
      ctx.fillRect(0, rowBottom - 1, cssW, 1);
    }
  }, [trace, layout, totalHeight, theme]);

  const handleCanvasClick = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const idx = findStepAtX(layout.offsets, layout.widths, x);
      onSelectStep(idx);
    },
    [layout, onSelectStep]
  );

  const handleCanvasMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const idx = findStepAtX(layout.offsets, layout.widths, e.clientX - rect.left);
      setHoverIdx((prev) => (prev === idx ? prev : idx));
    },
    [layout]
  );

  if (trace.steps.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-secondary p-4 text-center">
        Add blocks or C++ code on the left (or choose Select a template above) to see live pin waveforms and microsecond command timing.
      </div>
    );
  }

  const clampedIdx = Math.max(0, Math.min(stepIndex, trace.steps.length - 1));
  const playheadX = layout.offsets[clampedIdx] ?? 0;
  const playheadW = layout.widths[clampedIdx] ?? 38;
  const inspectedStep = hoverIdx !== null ? trace.steps[hoverIdx] : trace.steps[clampedIdx];

  return (
    <div className="h-full flex flex-col min-h-0 overflow-hidden bg-panel">
      {/* Header bar */}
      <div className="shrink-0 px-3 py-1.5 border-b border-subtle flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-secondary font-code tabular-nums min-w-0 truncate">
          <span className="font-sans font-semibold text-primary">Signal &amp; Duration Timeline</span>
          <span aria-hidden="true">·</span>
          <span>{trace.steps.length} cmds</span>
          <span aria-hidden="true">·</span>
          <span>{formatDurationUs(trace.totalDurationUs)}</span>
          {inspectedStep && (
            <>
              <span className="hidden md:inline" aria-hidden="true">·</span>
              <span className="hidden md:inline text-primary truncate">
                #{inspectedStep.index + 1} {inspectedStep.codeSnippet}
              </span>
            </>
          )}
        </div>
        <div className="inline-flex bg-elevated border border-subtle rounded p-0.5 shrink-0" role="group" aria-label="Timeline width scaling">
          <button
            type="button"
            aria-pressed={scaleMode === 'log'}
            onClick={() => setScaleMode('log')}
            className={`h-5 px-2 rounded-sm text-[11px] font-medium whitespace-nowrap ${
              scaleMode === 'log' ? 'bg-control text-primary' : 'text-secondary hover:text-primary'
            }`}
          >
            Readable
          </button>
          <button
            type="button"
            aria-pressed={scaleMode === 'linear'}
            onClick={() => setScaleMode('linear')}
            className={`h-5 px-2 rounded-sm text-[11px] font-medium whitespace-nowrap ${
              scaleMode === 'linear' ? 'bg-control text-primary' : 'text-secondary hover:text-primary'
            }`}
          >
            True Time
          </button>
        </div>
      </div>

      {/* Scrollable multi-channel logic analyzer (Single Canvas + GPU Playhead) */}
      <div className="flex-1 overflow-auto min-h-0">
        <div className="flex items-start" style={{ width: layout.totalPx + 96 }}>
          {/* Sticky left channel labels */}
          <div className="w-24 shrink-0 sticky left-0 z-20 bg-elevated border-r border-subtle select-none">
            <div
              className="px-2.5 border-b border-subtle text-[11px] font-semibold text-secondary flex items-center"
              style={{ height: COMMAND_ROW_H }}
            >
              Command
            </div>
            {trace.activePins.map((pinKey) => {
              const sample = trace.waveforms[pinKey]?.[clampedIdx];
              return (
                <div
                  key={pinKey}
                  className="px-2.5 border-b border-subtle/70 font-code text-[11px] font-semibold text-primary flex items-center justify-between"
                  style={{ height: PIN_ROW_H }}
                >
                  <span>{pinKey}</span>
                  <span className="text-[10px] text-muted font-normal">
                    {sample?.label ?? '0'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Right single-canvas waveform track with GPU-composited playhead overlay */}
          <div
            className="relative shrink-0"
            style={{ width: layout.totalPx, height: totalHeight }}
          >
            <canvas
              ref={canvasRef}
              data-testid="timing-waveform-canvas"
              onClick={handleCanvasClick}
              onMouseMove={handleCanvasMove}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ width: layout.totalPx, height: totalHeight }}
              className="block cursor-pointer"
              aria-label={`Interactive timing waveform across ${trace.steps.length} steps and ${trace.activePins.length} pins. Click any column to jump to that step.`}
            />

            {/* Single GPU-composited playhead band — moves with zero Canvas or DOM redraws */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 left-0 z-10 border-l-2 border-accent-primary bg-accent-primary/15"
              style={{
                width: `${playheadW}px`,
                transform: `translate3d(${playheadX}px, 0, 0)`,
                willChange: 'transform',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
});

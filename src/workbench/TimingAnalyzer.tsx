import React, { useMemo, useState } from 'react';
import {
  BLOCK_CATEGORY_META,
  formatDurationUs,
  type TraceResult,
} from '../hardware/types';

interface TimingAnalyzerProps {
  trace: TraceResult;
  stepIndex: number;
  onSelectStep: (idx: number) => void;
}

export const TimingAnalyzer: React.FC<TimingAnalyzerProps> = React.memo(function TimingAnalyzer({
  trace,
  stepIndex,
  onSelectStep,
}) {
  const [scaleMode, setScaleMode] = useState<'log' | 'linear'>('log');

  const stepWidths = useMemo(() => {
    if (trace.steps.length === 0) return [];
    if (scaleMode === 'linear') {
      const total = Math.max(1, trace.totalDurationUs);
      return trace.steps.map((s) => Math.max(24, (s.durationUs / total) * 760));
    }
    return trace.steps.map((s) => {
      const weight = Math.log10(Math.max(1, s.durationUs) + 10);
      return Math.max(38, Math.round(weight * 22));
    });
  }, [trace.steps, trace.totalDurationUs, scaleMode]);

  const totalTrackPx = useMemo(
    () => stepWidths.reduce((acc, w) => acc + w, 0),
    [stepWidths]
  );

  if (trace.steps.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-xs text-secondary p-4 text-center">
        Add blocks or C++ code on the left (or choose Select a template above) to see live pin waveforms and microsecond command timing.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0 overflow-hidden bg-panel">
      {/* Header bar */}
      <div className="shrink-0 px-3 py-1.5 border-b border-subtle flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 text-secondary font-code tabular-nums min-w-0 truncate">
          <span className="font-sans font-semibold text-primary">Signal &amp; Duration Timeline</span>
          <span aria-hidden="true">·</span>
          <span>{trace.steps.length} commands</span>
          <span aria-hidden="true">·</span>
          <span>Total {formatDurationUs(trace.totalDurationUs)}</span>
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

      {/* Scrollable multi-channel logic analyzer */}
      <div className="flex-1 overflow-auto min-h-0">
        <div className="min-w-full" style={{ width: Math.max(560, totalTrackPx + 96) }}>
          {/* Row 1: Command Execution Waterfall */}
          <div className="flex items-stretch border-b border-subtle">
            <div className="w-24 shrink-0 px-2.5 py-2 bg-elevated border-r border-subtle text-[11px] font-semibold text-secondary flex items-center sticky left-0 z-10">
              Command
            </div>
            <div className="flex items-stretch flex-1">
              {trace.steps.map((s, idx) => {
                const w = stepWidths[idx] ?? 40;
                const isSelected = idx === stepIndex;
                const meta = BLOCK_CATEGORY_META[s.category];
                return (
                  <button
                    key={s.index}
                    type="button"
                    onClick={() => onSelectStep(idx)}
                    style={{
                      width: w,
                      backgroundColor: isSelected ? meta.bg : undefined,
                      borderBottomColor: isSelected ? meta.color : 'transparent',
                    }}
                    title={`Step ${idx + 1}: ${s.codeSnippet} (${formatDurationUs(s.durationUs)})`}
                    className={`shrink-0 px-1.5 py-1.5 border-r border-subtle/60 border-b-2 text-left transition-colors hover:bg-hover ${
                      isSelected ? 'ring-1 ring-inset ring-accent-primary' : ''
                    }`}
                  >
                    <div className="font-code text-[10px] font-semibold text-primary truncate">
                      {s.targetPin ? `${s.targetPin}` : s.commandName}
                    </div>
                    <div className="font-code text-[9.5px] text-muted tabular-nums truncate">
                      {formatDurationUs(s.durationUs)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pin Waveform Rows */}
          {trace.activePins.map((pinKey) => {
            const samples = trace.waveforms[pinKey] ?? [];
            return (
              <div key={pinKey} className="flex items-stretch border-b border-subtle/70">
                <div className="w-24 shrink-0 px-2.5 py-1.5 bg-elevated border-r border-subtle font-code text-[11px] font-semibold text-primary flex items-center justify-between sticky left-0 z-10">
                  <span>{pinKey}</span>
                  <span className="text-[10px] text-muted font-normal">
                    {samples[stepIndex]?.label ?? '0'}
                  </span>
                </div>
                <div className="flex items-stretch flex-1 h-8">
                  {samples.map((sample, idx) => {
                    const w = stepWidths[idx] ?? 40;
                    const isSelected = idx === stepIndex;
                    const barColor =
                      sample.kind === 'high'
                        ? '#10b981'
                        : sample.kind === 'pwm'
                          ? '#7c3aed'
                          : sample.kind === 'tone'
                            ? '#d97706'
                            : sample.kind === 'serial'
                              ? '#0d9488'
                              : sample.kind === 'analog'
                                ? '#9333ea'
                                : '#94a3b8';
                    const fillHeightPct =
                      sample.kind === 'low' ? 14 : Math.max(28, Math.round(sample.level * 86));

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => onSelectStep(idx)}
                        style={{ width: w }}
                        aria-label={`${pinKey} at step ${idx + 1}: ${sample.label}`}
                        className={`shrink-0 relative border-r border-subtle/40 flex items-end p-0.5 hover:bg-hover/60 ${
                          isSelected ? 'bg-accent-primary/12' : ''
                        }`}
                      >
                        <div
                          className="w-full rounded-t-[2px] transition-all"
                          style={{
                            height: `${fillHeightPct}%`,
                            backgroundColor: barColor,
                            opacity: sample.kind === 'low' ? 0.35 : 0.9,
                          }}
                        />
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-y-0 left-0 w-0.5 bg-accent-primary"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});

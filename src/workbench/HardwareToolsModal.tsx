import React, { useEffect, useState } from 'react';
import { Check, Copy, Grid3X3, Palette, Plus, Tv, X } from 'lucide-react';
import { createUniqueBlockId, useCircuitStore } from './useCircuitStore';

type ToolTab = 'matrix' | 'lcd' | 'color';

export const HardwareToolsModal: React.FC = () => {
  const open = useCircuitStore((s) => s.toolsModalOpen);
  const closeToolsModal = useCircuitStore((s) => s.closeToolsModal);
  const updateProgram = useCircuitStore((s) => s.updateProgram);
  const showToast = useCircuitStore((s) => s.showToast);

  const [tab, setTab] = useState<ToolTab>('matrix');
  const [copied, setCopied] = useState(false);

  // 8x8 Matrix state (8 rows x 8 cols)
  const [matrixGrid, setMatrixGrid] = useState<boolean[][]>(() =>
    Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => false))
  );

  // LCD 5x8 Custom Character state
  const [lcdGrid, setLcdGrid] = useState<boolean[][]>(() =>
    Array.from({ length: 8 }, () => Array.from({ length: 5 }, () => false))
  );
  const [lcdText, setLcdText] = useState('Hello ElectroLab');

  // RGB & NeoPixel Color Picker state
  const [rgb, setRgb] = useState<[number, number, number]>([0, 180, 255]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeToolsModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, closeToolsModal]);

  if (!open) return null;

  const copyText = (text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const matrixByteRows = matrixGrid.map((row) =>
    row.reduce((acc, on, x) => (on ? acc | (1 << (7 - x)) : acc), 0)
  );
  const matrixHexLiteral = `{ ${matrixByteRows.map((b) => `0x${b.toString(16).toUpperCase().padStart(2, '0')}`).join(', ')} }`;

  const lcdByteRows = lcdGrid.map((row) =>
    row.reduce((acc, on, x) => (on ? acc | (1 << (4 - x)) : acc), 0)
  );
  const lcdByteLiteral = `byte customChar[8] = {\n  ${lcdByteRows
    .map((b) => `0b${b.toString(2).padStart(5, '0')}`)
    .join(',\n  ')}\n};`;

  const hexColor = `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`;

  const insertMatrixIntoSetup = () => {
    const pixelBlocks: Array<{
      id: string;
      kind: 'matrixPixel';
      x: string;
      y: string;
      state: 'HIGH';
    }> = [];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        if (matrixGrid[y][x]) {
          pixelBlocks.push({
            id: createUniqueBlockId('matP'),
            kind: 'matrixPixel',
            x: String(x),
            y: String(y),
            state: 'HIGH',
          });
        }
      }
    }
    if (pixelBlocks.length === 0) {
      showToast('Draw at least one pixel on the 8×8 matrix first');
      return;
    }
    updateProgram((prev) => {
      const hasInit = prev.setup.some((b) => b.kind === 'matrixInit');
      const initBlock = hasInit
        ? []
        : [{ id: createUniqueBlockId('matI'), kind: 'matrixInit' as const, addr: '0x70' }];
      return {
        ...prev,
        setup: [...prev.setup, ...initBlock, ...pixelBlocks],
      };
    });
    showToast(`Inserted ${pixelBlocks.length} matrixPixel() block(s) into setup()`);
    closeToolsModal();
  };

  const insertLcdTextIntoLoop = () => {
    updateProgram((prev) => ({
      ...prev,
      loop: [
        ...prev.loop,
        {
          id: createUniqueBlockId('lcdP'),
          kind: 'lcdPrint',
          col: '0',
          row: '0',
          text: `"${lcdText.replace(/"/g, '\\"')}"`,
        },
      ],
    }));
    showToast('Inserted lcdPrint() block into loop()');
    closeToolsModal();
  };

  const insertRgbIntoLoop = (target: 'rgb' | 'neopixel') => {
    updateProgram((prev) => ({
      ...prev,
      loop: [
        ...prev.loop,
        target === 'rgb'
          ? {
              id: createUniqueBlockId('rgb'),
              kind: 'rgbLed',
              pinR: '9',
              pinG: '10',
              pinB: '11',
              r: String(rgb[0]),
              g: String(rgb[1]),
              b: String(rgb[2]),
            }
          : {
              id: createUniqueBlockId('neoS'),
              kind: 'neoSet',
              index: '0',
              r: String(rgb[0]),
              g: String(rgb[1]),
              b: String(rgb[2]),
            },
      ],
    }));
    showToast(
      target === 'rgb' ? 'Inserted RGB LED block into loop()' : 'Inserted NeoPixel block into loop()'
    );
    closeToolsModal();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hardware-tools-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeToolsModal();
      }}
    >
      <div className="w-full max-w-xl rounded-lg border border-active bg-panel text-primary shadow-2xl flex flex-col max-h-[88vh] overflow-hidden">
        <div className="px-4 py-3 border-b border-subtle bg-elevated flex items-center justify-between gap-3">
          <h2 id="hardware-tools-title" className="text-sm font-semibold m-0">
            ElectroLab &amp; Arduino Visual Tools
          </h2>
          <button
            type="button"
            onClick={closeToolsModal}
            aria-label="Close hardware tools"
            className="h-7 w-7 rounded text-secondary hover:text-primary hover:bg-hover flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pt-2.5 border-b border-subtle flex items-center gap-1" role="tablist">
          {(
            [
              ['matrix', 'LED Matrix 8×8', Grid3X3],
              ['lcd', 'LCD Custom Char', Tv],
              ['color', 'RGB Color Picker', Palette],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-t border-b-2 inline-flex items-center gap-1.5 transition-colors ${
                tab === id
                  ? 'border-accent-primary text-primary'
                  : 'border-transparent text-secondary hover:text-primary'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          {tab === 'matrix' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-secondary">
                  Click cells to design an 8×8 LED Matrix pattern:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setMatrixGrid(Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => false)))
                    }
                    className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs hover:bg-hover"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMatrixGrid(Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => true)))
                    }
                    className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs hover:bg-hover"
                  >
                    Fill
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMatrixGrid((g) => g.map((r) => r.map((v) => !v)))
                    }
                    className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs hover:bg-hover"
                  >
                    Invert
                  </button>
                </div>
              </div>

              <div className="flex justify-center py-1">
                <div className="grid grid-cols-8 gap-1.5 p-3 rounded-lg bg-slate-900 border border-subtle">
                  {matrixGrid.map((row, y) =>
                    row.map((on, x) => (
                      <button
                        key={`${x}-${y}`}
                        type="button"
                        aria-label={`Matrix pixel ${x},${y}`}
                        onClick={() =>
                          setMatrixGrid((g) =>
                            g.map((r, ry) => (ry === y ? r.map((v, rx) => (rx === x ? !v : v)) : r))
                          )
                        }
                        className={`w-6 h-6 rounded-full border transition-colors ${
                          on
                            ? 'bg-rose-500 border-rose-300 shadow-[0_0_8px_rgba(244,63,94,0.85)]'
                            : 'bg-slate-800 border-slate-700 hover:border-slate-500'
                        }`}
                      />
                    ))
                  )}
                </div>
              </div>

              <div className="p-2 rounded bg-canvas border border-subtle font-code text-[11px] text-secondary flex items-center justify-between gap-2">
                <span className="truncate">{matrixHexLiteral}</span>
                <button
                  type="button"
                  onClick={() => copyText(matrixHexLiteral)}
                  className="h-6 px-2 rounded bg-elevated border border-subtle text-primary inline-flex items-center gap-1 shrink-0"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>Copy Bytes</span>
                </button>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={insertMatrixIntoSetup}
                  className="h-8 px-3.5 rounded bg-accent-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:brightness-110"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert Pixels into setup()</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'lcd' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-secondary">
                  5×8 LCD Custom Character Designer &amp; Line Preview:
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setLcdGrid(Array.from({ length: 8 }, () => Array.from({ length: 5 }, () => false)))
                    }
                    className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs hover:bg-hover"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLcdGrid(Array.from({ length: 8 }, () => Array.from({ length: 5 }, () => true)))
                    }
                    className="h-7 px-2.5 rounded bg-elevated border border-subtle text-xs hover:bg-hover"
                  >
                    Fill
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-center gap-6 flex-wrap">
                <div className="grid grid-cols-5 gap-1 p-2.5 rounded bg-emerald-950 border border-emerald-700/60">
                  {lcdGrid.map((row, y) =>
                    row.map((on, x) => (
                      <button
                        key={`${x}-${y}`}
                        type="button"
                        aria-label={`LCD pixel ${x},${y}`}
                        onClick={() =>
                          setLcdGrid((g) =>
                            g.map((r, ry) => (ry === y ? r.map((v, rx) => (rx === x ? !v : v)) : r))
                          )
                        }
                        className={`w-5 h-5 rounded-sm border transition-colors ${
                          on
                            ? 'bg-lime-300 border-lime-100'
                            : 'bg-emerald-900/70 border-emerald-800 hover:border-emerald-500'
                        }`}
                      />
                    ))
                  )}
                </div>

                <div className="flex flex-col gap-2 min-w-[210px] flex-1">
                  <label className="text-xs text-secondary font-medium">
                    16×2 LCD Text Helper:
                  </label>
                  <input
                    type="text"
                    maxLength={16}
                    value={lcdText}
                    onChange={(e) => setLcdText(e.target.value)}
                    className="h-8 px-2.5 rounded bg-elevated border border-subtle text-xs font-code text-primary"
                  />
                  <div className="p-2 rounded bg-emerald-950 border border-emerald-700/60 font-code text-xs text-lime-200 tracking-wider">
                    {(lcdText || ' ').padEnd(16, ' ').slice(0, 16)}
                  </div>
                </div>
              </div>

              <pre className="m-0 p-2.5 rounded bg-canvas border border-subtle font-code text-[11px] text-secondary overflow-x-auto">
                {lcdByteLiteral}
              </pre>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => copyText(lcdByteLiteral)}
                  className="h-8 px-3 rounded bg-elevated border border-subtle text-xs font-medium inline-flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy Custom Char Array</span>
                </button>
                <button
                  type="button"
                  onClick={insertLcdTextIntoLoop}
                  className="h-8 px-3.5 rounded bg-accent-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:brightness-110"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert lcdPrint() into loop()</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'color' && (
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-4 flex-wrap">
                <input
                  type="color"
                  aria-label="Pick RGB color"
                  value={hexColor}
                  onChange={(e) => {
                    const hex = e.target.value.replace('#', '');
                    setRgb([
                      parseInt(hex.slice(0, 2), 16),
                      parseInt(hex.slice(2, 4), 16),
                      parseInt(hex.slice(4, 6), 16),
                    ]);
                  }}
                  className="w-16 h-16 rounded border border-subtle bg-transparent cursor-pointer"
                />
                <div className="flex-1 min-w-[200px] flex flex-col gap-2">
                  {(['Red', 'Green', 'Blue'] as const).map((label, idx) => (
                    <div key={label} className="flex items-center gap-2 text-xs">
                      <span className="w-11 text-secondary">{label}</span>
                      <input
                        type="range"
                        min={0}
                        max={255}
                        value={rgb[idx]}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setRgb((prev) =>
                            idx === 0 ? [val, prev[1], prev[2]] : idx === 1 ? [prev[0], val, prev[2]] : [prev[0], prev[1], val]
                          );
                        }}
                        className="cm-scrubber flex-1 h-4"
                      />
                      <span className="w-8 text-right font-code tabular-nums">{rgb[idx]}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {[
                  [255, 0, 0],
                  [255, 140, 0],
                  [255, 220, 0],
                  [0, 220, 100],
                  [0, 180, 255],
                  [140, 60, 255],
                  [255, 40, 160],
                  [255, 255, 255],
                ].map(([r, g, b], i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Preset color ${r},${g},${b}`}
                    onClick={() => setRgb([r, g, b])}
                    className="w-7 h-7 rounded-full border border-subtle"
                    style={{ backgroundColor: `rgb(${r},${g},${b})` }}
                  />
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => insertRgbIntoLoop('rgb')}
                  className="h-8 px-3 rounded bg-elevated border border-subtle text-xs font-medium hover:bg-hover inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert RGB LED Block</span>
                </button>
                <button
                  type="button"
                  onClick={() => insertRgbIntoLoop('neopixel')}
                  className="h-8 px-3.5 rounded bg-accent-primary text-white text-xs font-semibold hover:brightness-110 inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Insert NeoPixel Block</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

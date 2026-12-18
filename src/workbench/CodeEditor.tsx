import React, { useEffect, useRef } from 'react';
import { Compartment, EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { RefreshCw, AlertTriangle } from 'lucide-react';
import { useCircuitStore } from './useCircuitStore';

const setHighlightLines = StateEffect.define<{ activeLine: number | null; errorLines: number[] }>();

const activeLineDeco = Decoration.line({ class: 'cm-trace-active-line' });
const errorLineDeco = Decoration.line({ class: 'cm-trace-error-line' });

const traceHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setHighlightLines)) {
        const builder = new RangeSetBuilder<Decoration>();
        const { activeLine, errorLines } = eff.value;
        const lineDecos: Array<{ line: number; deco: Decoration }> = [];
        const maxLines = tr.state.doc.lines;

        if (activeLine && activeLine >= 1 && activeLine <= maxLines) {
          lineDecos.push({ line: activeLine, deco: activeLineDeco });
        }
        for (const errLine of errorLines) {
          if (errLine >= 1 && errLine <= maxLines) {
            lineDecos.push({ line: errLine, deco: errorLineDeco });
          }
        }
        lineDecos.sort((a, b) => a.line - b.line);
        for (const item of lineDecos) {
          const lineObj = tr.state.doc.line(item.line);
          builder.add(lineObj.from, lineObj.from, item.deco);
        }
        return builder.finish();
      }
    }
    return decos.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

const lightSyntaxStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#0369a1', fontWeight: '600' },
  { tag: [tags.typeName, tags.className], color: '#7c3aed', fontWeight: '600' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#1d4ed8' },
  { tag: [tags.number, tags.bool], color: '#b45309' },
  { tag: tags.string, color: '#047857' },
  { tag: tags.comment, color: '#64748b', fontStyle: 'italic' },
  { tag: tags.meta, color: '#be185d' },
  { tag: tags.operator, color: '#475569' },
]);

const darkSyntaxStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#56b6c2', fontWeight: '600' },
  { tag: [tags.typeName, tags.className], color: '#c678dd', fontWeight: '600' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#61afef' },
  { tag: [tags.number, tags.bool], color: '#e5c07b' },
  { tag: tags.string, color: '#98c379' },
  { tag: tags.comment, color: '#7f848e', fontStyle: 'italic' },
  { tag: tags.meta, color: '#e06c75' },
  { tag: tags.operator, color: '#9ca3af' },
]);

export const CodeEditor: React.FC = () => {
  const code = useCircuitStore((s) => s.code);
  const theme = useCircuitStore((s) => s.theme);
  const trace = useCircuitStore((s) => s.trace);
  const stepIndex = useCircuitStore((s) => s.stepIndex);
  const codeDirtyForBlocks = useCircuitStore((s) => s.codeDirtyForBlocks);
  const syncCodeToBlocks = useCircuitStore((s) => s.syncCodeToBlocks);
  const runCompileAndTrace = useCircuitStore((s) => s.runCompileAndTrace);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const syntaxCompRef = useRef<Compartment>(new Compartment());
  const isExternalSyncRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const pendingDocRef = useRef<string | null>(null);

  const flushPendingCode = () => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (pendingDocRef.current !== null) {
      const next = pendingDocRef.current;
      pendingDocRef.current = null;
      useCircuitStore.getState().updateCode(next);
    }
  };

  const activeStep = trace.steps[stepIndex] ?? null;
  const activeLine = activeStep?.line ?? null;
  const errorLines = trace.errors.map((e) => e.line);

  useEffect(() => {
    if (!hostRef.current) return;

    const runKeymap = keymap.of([
      {
        key: 'Mod-Enter',
        run: () => {
          flushPendingCode();
          useCircuitStore.getState().runCompileAndTrace();
          return true;
        },
      },
    ]);

    const initialStyle =
      useCircuitStore.getState().theme === 'dark' ? darkSyntaxStyle : lightSyntaxStyle;

    const state = EditorState.create({
      doc: code,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightActiveLine(),
        history(),
        cpp(),
        syntaxCompRef.current.of(syntaxHighlighting(initialStyle)),
        traceHighlightField,
        runKeymap,
        keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !isExternalSyncRef.current) {
            pendingDocRef.current = update.state.doc.toString();
            if (debounceTimerRef.current !== null) {
              window.clearTimeout(debounceTimerRef.current);
            }
            debounceTimerRef.current = window.setTimeout(() => {
              debounceTimerRef.current = null;
              if (pendingDocRef.current !== null) {
                const next = pendingDocRef.current;
                pendingDocRef.current = null;
                useCircuitStore.getState().updateCode(next);
              }
            }, 180);
          }
        }),
        EditorView.domEventHandlers({
          click: (_ev, view) => {
            const pos = view.state.selection.main.head;
            const clickedLine = view.state.doc.lineAt(pos).number;
            const st = useCircuitStore.getState();
            const match = st.trace.steps.find((s) => s.line === clickedLine);
            if (match) {
              st.setPlaying(false);
              st.setStepIndex(match.index);
            }
          },
        }),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      pendingDocRef.current = null;
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // Reconfigure CodeMirror syntax palette on light/dark theme change
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const style = theme === 'dark' ? darkSyntaxStyle : lightSyntaxStyle;
    view.dispatch({
      effects: syntaxCompRef.current.reconfigure(syntaxHighlighting(style)),
    });
  }, [theme]);

  // Push external code changes (from block edits or preset changes) into CodeMirror
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== code) {
      isExternalSyncRef.current = true;
      view.dispatch({
        changes: { from: 0, to: current.length, insert: code },
      });
      isExternalSyncRef.current = false;
    }
  }, [code]);

  // Update active execution line + error line decorations
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: setHighlightLines.of({
        activeLine,
        errorLines,
      }),
    });
  }, [activeLine, errorLines.join(',')]);

  return (
    <div className="h-full flex flex-col bg-panel min-h-0 overflow-hidden">
      <div className="shrink-0 h-8 px-3 border-b border-subtle bg-elevated/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="font-semibold text-primary whitespace-nowrap">Arduino / C++ Sketch</span>
          <span className="text-muted text-[11px] font-code truncate">
            {activeLine ? `· Line ${activeLine}` : '· Ready'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <label
            className="h-6 px-2 rounded border border-subtle text-[11px] font-medium bg-panel text-primary hover:bg-hover inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            title="Import an .ino or .cpp sketch file"
          >
            <span>Import .ino</span>
            <input
              type="file"
              accept=".ino,.cpp,.c,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void file.text().then((txt) => {
                  useCircuitStore.getState().updateCode(txt);
                  useCircuitStore.getState().syncCodeToBlocks();
                  useCircuitStore.getState().showToast(`Imported ${file.name}`);
                });
              }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              flushPendingCode();
              syncCodeToBlocks();
            }}
            className="h-6 px-2 rounded border border-subtle text-[11px] font-medium bg-panel text-primary hover:bg-hover inline-flex items-center gap-1 whitespace-nowrap"
            title="Convert current C++ sketch into Hello Blocks"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Sync to Blocks</span>
          </button>
        </div>
      </div>

      {trace.errors.length > 0 && (
        <div className="shrink-0 px-3 py-2 border-b border-accent-danger/40 bg-accent-danger/10 text-xs text-primary flex items-start justify-between gap-2">
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-accent-danger shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="font-semibold text-accent-danger">
                Line {trace.errors[0].line}: {trace.errors[0].message}
              </div>
              {codeDirtyForBlocks && (
                <div className="text-[11px] text-secondary mt-0.5">
                  Fix the syntax error and click Run Trace to sync back to blocks.
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              flushPendingCode();
              runCompileAndTrace();
            }}
            className="h-6 px-2 rounded bg-panel border border-subtle text-primary text-[11px] font-medium hover:bg-hover shrink-0"
          >
            Re-check
          </button>
        </div>
      )}

      <div
        ref={hostRef}
        className="cm-circuit-host flex-1 min-h-0 overflow-hidden"
        aria-label="Arduino C++ code editor"
      />
    </div>
  );
};

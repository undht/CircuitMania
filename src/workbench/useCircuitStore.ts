import { create } from 'zustand';
import { blocksToCode } from '../hardware/blocksToCode';
import { codeToBlocks } from '../hardware/codeToBlocks';
import { compileSketch } from '../hardware/compiler';
import { compileViaHexi } from '../hardware/hexiCompiler';
import { getBlankSketchCode, SKETCH_PRESETS } from '../hardware/presets';
import { DEFAULT_BOARD_INPUTS, simulateProgram } from '../hardware/simulator';
import type {
  BlockProgram,
  BoardInputs,
  BoardType,
  CompileResult,
  EditorViewMode,
  FloatingBlockStack,
  ProgramBlock,
  TraceResult,
} from '../hardware/types';

export type ThemeMode = 'dark' | 'light';

const MAX_UNDO_HISTORY = 16;

interface WorkspaceSnapshot {
  program: BlockProgram;
  floatingStacks: FloatingBlockStack[];
}

interface CircuitState {
  board: BoardType;
  theme: ThemeMode;
  viewMode: EditorViewMode;
  presetId: string;
  code: string;
  program: BlockProgram;
  floatingStacks: FloatingBlockStack[];
  undoStack: WorkspaceSnapshot[];
  redoStack: WorkspaceSnapshot[];
  codeDirtyForBlocks: boolean;
  inputs: BoardInputs;
  loopCycles: number;
  trace: TraceResult;
  stepIndex: number;
  isPlaying: boolean;
  playSpeed: number;
  compileResult: CompileResult;
  compileModalOpen: boolean;
  toolsModalOpen: boolean;
  realCompiling: boolean;
  realCompileSource: 'avr-gcc' | 'simulator';
  realCompileError: string | null;
  flashPulseAt: number;
  toast: string | null;

  // Actions
  setBoard: (board: BoardType) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setViewMode: (mode: EditorViewMode) => void;
  selectPreset: (presetId: string) => void;
  resetToBlankSketch: () => void;
  updateCode: (nextCode: string) => void;
  syncCodeToBlocks: () => void;
  updateProgram: (updater: (prev: BlockProgram) => BlockProgram) => void;
  updateWorkspace: (
    updater: (prev: WorkspaceSnapshot) => WorkspaceSnapshot
  ) => void;
  undoBlockEdit: () => void;
  redoBlockEdit: () => void;
  runCompileAndTrace: () => void;
  setStepIndex: (index: number) => void;
  stepForward: () => void;
  stepBackward: () => void;
  resetTraceStep: () => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  setPlaySpeed: (speed: number) => void;
  setLoopCycles: (cycles: number) => void;
  setAnalogInput: (pin: string, value: number) => void;
  toggleButtonInput: (pin: string) => void;
  openCompileModal: () => void;
  compileWithAvrBackend: () => Promise<void>;
  closeCompileModal: () => void;
  openToolsModal: () => void;
  closeToolsModal: () => void;
  triggerVirtualFlash: () => void;
  showToast: (msg: string) => void;
  clearToast: () => void;
}

const initialBoard: BoardType = 'arduino-uno';
const initialBlankCode = getBlankSketchCode(initialBoard);
const initialParsed = codeToBlocks(initialBlankCode);
const initialInputs: BoardInputs = {
  buttons: { ...DEFAULT_BOARD_INPUTS.buttons },
  analogs: { ...DEFAULT_BOARD_INPUTS.analogs },
};
const initialTrace = simulateProgram(initialParsed.program, initialBoard, initialInputs, 2, {
  blockLineMap: initialParsed.blockLineMap,
  lineBlockMap: initialParsed.lineBlockMap,
});

function pickShowcaseStepIndex(trace: TraceResult): number {
  const loopActive = trace.steps.find(
    (s) =>
      s.phase === 'loop' &&
      s.targetPin !== null &&
      s.signalRoute !== null &&
      s.signalRoute.kind !== 'digital-low'
  );
  if (loopActive) return loopActive.index;
  return Math.min(2, Math.max(0, trace.steps.length - 1));
}

const initialCompile = compileSketch(initialBlankCode, initialBoard, {
  parsed: initialParsed,
  light: true,
});

let blockUid = 1000;
let compileReqCounter = 0;
export function createUniqueBlockId(prefix: string): string {
  blockUid += 1;
  return `${prefix}_u${blockUid}`;
}

export function cloneProgramBlock(block: ProgramBlock): ProgramBlock {
  const newId = createUniqueBlockId(block.kind);
  if (block.kind === 'repeat' || block.kind === 'countLoop' || block.kind === 'whileLoop') {
    return { ...block, id: newId, body: block.body.map(cloneProgramBlock) };
  }
  if (block.kind === 'ifElse') {
    return {
      ...block,
      id: newId,
      thenBody: block.thenBody.map(cloneProgramBlock),
      elseBody: block.elseBody.map(cloneProgramBlock),
    };
  }
  return { ...block, id: newId };
}

function applyWorkspaceChange(
  st: CircuitState,
  nextSnap: WorkspaceSnapshot,
  undoStack: WorkspaceSnapshot[],
  redoStack: WorkspaceSnapshot[]
) {
  const programChanged = nextSnap.program !== st.program;
  if (!programChanged) {
    return {
      floatingStacks: nextSnap.floatingStacks,
      undoStack,
      redoStack,
    };
  }

  const gen = blocksToCode(nextSnap.program, st.board);
  const nextTrace = simulateProgram(nextSnap.program, st.board, st.inputs, st.loopCycles, {
    blockLineMap: gen.blockLineMap,
    lineBlockMap: gen.lineBlockMap,
  });
  const compiled = compileSketch(gen.code, st.board, {
    parsed: {
      program: nextSnap.program,
      errors: [],
      blockLineMap: gen.blockLineMap,
      lineBlockMap: gen.lineBlockMap,
    },
    light: true,
  });
  const nextStepIndex =
    st.trace.steps.length === 0 && nextTrace.steps.length > 0
      ? nextTrace.steps.length - 1
      : Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1));
  return {
    presetId: '',
    program: nextSnap.program,
    floatingStacks: nextSnap.floatingStacks,
    undoStack,
    redoStack,
    code: gen.code,
    codeDirtyForBlocks: false,
    trace: nextTrace,
    compileResult: compiled,
    stepIndex: nextStepIndex,
  };
}

export const useCircuitStore = create<CircuitState>((set, get) => ({
  board: initialBoard,
  theme: 'light',
  viewMode: 'blocks',
  presetId: '',
  code: initialBlankCode,
  program: initialParsed.program,
  floatingStacks: [],
  undoStack: [],
  redoStack: [],
  codeDirtyForBlocks: false,
  inputs: initialInputs,
  loopCycles: 2,
  trace: initialTrace,
  stepIndex: 0,
  isPlaying: false,
  playSpeed: 1,
  compileResult: initialCompile,
  compileModalOpen: false,
  toolsModalOpen: false,
  realCompiling: false,
  realCompileSource: 'simulator',
  realCompileError: null,
  flashPulseAt: 0,
  toast: null,

  setBoard: (board) => {
    const st = get();
    if (st.board === board) return;

    const nextProgram: BlockProgram =
      st.presetId === ''
        ? st.program
        : { globals: [], setup: [], loop: [] };
    const nextFloating = st.presetId === '' ? st.floatingStacks : [];
    const gen = blocksToCode(nextProgram, board);
    const nextInputs: BoardInputs = {
      buttons: { ...DEFAULT_BOARD_INPUTS.buttons },
      analogs: { ...DEFAULT_BOARD_INPUTS.analogs },
    };
    const nextTrace = simulateProgram(nextProgram, board, nextInputs, st.loopCycles, {
      blockLineMap: gen.blockLineMap,
      lineBlockMap: gen.lineBlockMap,
    });
    const nextCompile = compileSketch(gen.code, board, {
      parsed: {
        program: nextProgram,
        errors: [],
        blockLineMap: gen.blockLineMap,
        lineBlockMap: gen.lineBlockMap,
      },
      light: true,
    });
    set({
      board,
      presetId: '',
      code: gen.code,
      program: nextProgram,
      floatingStacks: nextFloating,
      undoStack: [],
      redoStack: [],
      codeDirtyForBlocks: false,
      inputs: nextInputs,
      trace: nextTrace,
      stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
      isPlaying: false,
      compileResult: nextCompile,
      toast: `Switched target to ${board === 'arduino-uno' ? 'Arduino Uno R3' : 'ElectroLab Trainer'}`,
    });
  },

  setTheme: (theme) => set({ theme }),
  toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),

  setViewMode: (mode) => {
    const st = get();
    if (mode !== 'code' && st.codeDirtyForBlocks) {
      const parsed = codeToBlocks(st.code);
      const nextTrace = simulateProgram(parsed.program, st.board, st.inputs, st.loopCycles, {
        blockLineMap: parsed.blockLineMap,
        lineBlockMap: parsed.lineBlockMap,
      });
      set({
        viewMode: mode,
        program: parsed.program,
        codeDirtyForBlocks: false,
        trace: { ...nextTrace, errors: parsed.errors },
        stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
      });
      return;
    }
    set({ viewMode: mode });
  },

  resetToBlankSketch: () => {
    const st = get();
    const blankCode = getBlankSketchCode(st.board);
    const parsed = codeToBlocks(blankCode);
    const nextInputs: BoardInputs = {
      buttons: { ...DEFAULT_BOARD_INPUTS.buttons },
      analogs: { ...DEFAULT_BOARD_INPUTS.analogs },
    };
    const nextTrace = simulateProgram(parsed.program, st.board, nextInputs, st.loopCycles, {
      blockLineMap: parsed.blockLineMap,
      lineBlockMap: parsed.lineBlockMap,
    });
    const nextCompile = compileSketch(blankCode, st.board, { parsed, light: true });
    set({
      presetId: '',
      code: blankCode,
      program: parsed.program,
      floatingStacks: [],
      undoStack: [],
      redoStack: [],
      codeDirtyForBlocks: false,
      inputs: nextInputs,
      trace: nextTrace,
      stepIndex: 0,
      isPlaying: false,
      compileResult: nextCompile,
      toast: 'Started a blank sketch',
    });
  },

  selectPreset: (presetId) => {
    if (!presetId) return;
    if (presetId === '__blank__') {
      get().resetToBlankSketch();
      return;
    }
    const preset = SKETCH_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const parsed = codeToBlocks(preset.code);
    const nextInputs: BoardInputs = {
      buttons: { ...DEFAULT_BOARD_INPUTS.buttons, ...(preset.defaultInputs?.buttons ?? {}) },
      analogs: { ...DEFAULT_BOARD_INPUTS.analogs, ...(preset.defaultInputs?.analogs ?? {}) },
    };
    const nextTrace = simulateProgram(parsed.program, preset.board, nextInputs, get().loopCycles, {
      blockLineMap: parsed.blockLineMap,
      lineBlockMap: parsed.lineBlockMap,
    });
    const nextCompile = compileSketch(preset.code, preset.board, { parsed, light: true });
    set({
      board: preset.board,
      presetId: preset.id,
      code: preset.code,
      program: parsed.program,
      floatingStacks: [],
      undoStack: [],
      redoStack: [],
      codeDirtyForBlocks: false,
      inputs: nextInputs,
      trace: { ...nextTrace, errors: parsed.errors },
      stepIndex: pickShowcaseStepIndex(nextTrace),
      isPlaying: false,
      compileResult: nextCompile,
      toast: `Loaded template: ${preset.title}`,
    });
  },

  updateCode: (nextCode) => {
    const st = get();
    const parsed = codeToBlocks(nextCode);
    const compiled = compileSketch(nextCode, st.board, { parsed, light: true });
    if (parsed.errors.length === 0) {
      const nextTrace = simulateProgram(parsed.program, st.board, st.inputs, st.loopCycles, {
        blockLineMap: parsed.blockLineMap,
        lineBlockMap: parsed.lineBlockMap,
      });
      set({
        presetId: '',
        code: nextCode,
        program: parsed.program,
        codeDirtyForBlocks: false,
        trace: { ...nextTrace, errors: [] },
        compileResult: compiled,
        stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
      });
    } else {
      set({
        presetId: '',
        code: nextCode,
        codeDirtyForBlocks: true,
        compileResult: compiled,
        trace: { ...st.trace, errors: parsed.errors },
      });
    }
  },

  syncCodeToBlocks: () => {
    const st = get();
    const parsed = codeToBlocks(st.code);
    const compiled = compileSketch(st.code, st.board, { parsed, light: true });
    const nextTrace = simulateProgram(parsed.program, st.board, st.inputs, st.loopCycles, {
      blockLineMap: parsed.blockLineMap,
      lineBlockMap: parsed.lineBlockMap,
    });
    set({
      program: parsed.program,
      codeDirtyForBlocks: false,
      trace: { ...nextTrace, errors: parsed.errors },
      compileResult: compiled,
      stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
      toast:
        parsed.errors.length === 0
          ? 'Code converted to blocks cleanly'
          : `Converted with ${parsed.errors.length} syntax issue(s)`,
    });
  },

  updateProgram: (updater) => {
    const st = get();
    const nextProgram = updater(st.program);
    if (nextProgram === st.program) return;
    const prevSnap: WorkspaceSnapshot = { program: st.program, floatingStacks: st.floatingStacks };
    const nextUndo =
      st.undoStack.length >= MAX_UNDO_HISTORY
        ? [...st.undoStack.slice(1), prevSnap]
        : [...st.undoStack, prevSnap];
    set(
      applyWorkspaceChange(
        st,
        { program: nextProgram, floatingStacks: st.floatingStacks },
        nextUndo,
        []
      )
    );
  },

  updateWorkspace: (updater) => {
    const st = get();
    const prevSnap: WorkspaceSnapshot = { program: st.program, floatingStacks: st.floatingStacks };
    const nextSnap = updater(prevSnap);
    if (nextSnap.program === st.program && nextSnap.floatingStacks === st.floatingStacks) return;
    const nextUndo =
      st.undoStack.length >= MAX_UNDO_HISTORY
        ? [...st.undoStack.slice(1), prevSnap]
        : [...st.undoStack, prevSnap];
    set(applyWorkspaceChange(st, nextSnap, nextUndo, []));
  },

  undoBlockEdit: () => {
    const st = get();
    if (st.undoStack.length === 0) return;
    const prevSnap = st.undoStack[st.undoStack.length - 1];
    const nextUndo = st.undoStack.slice(0, -1);
    const curSnap: WorkspaceSnapshot = { program: st.program, floatingStacks: st.floatingStacks };
    const nextRedo = [...st.redoStack.slice(-(MAX_UNDO_HISTORY - 1)), curSnap];
    set(applyWorkspaceChange(st, prevSnap, nextUndo, nextRedo));
  },

  redoBlockEdit: () => {
    const st = get();
    if (st.redoStack.length === 0) return;
    const nextSnap = st.redoStack[st.redoStack.length - 1];
    const nextRedo = st.redoStack.slice(0, -1);
    const curSnap: WorkspaceSnapshot = { program: st.program, floatingStacks: st.floatingStacks };
    const nextUndo = [...st.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), curSnap];
    set(applyWorkspaceChange(st, nextSnap, nextUndo, nextRedo));
  },

  runCompileAndTrace: () => {
    const st = get();
    const parsed = codeToBlocks(st.code);
    const compiled = compileSketch(st.code, st.board, { parsed });
    const nextTrace = simulateProgram(parsed.program, st.board, st.inputs, st.loopCycles, {
      blockLineMap: parsed.blockLineMap,
      lineBlockMap: parsed.lineBlockMap,
    });
    set({
      program: parsed.errors.length === 0 ? parsed.program : st.program,
      codeDirtyForBlocks: parsed.errors.length > 0,
      trace: { ...nextTrace, errors: parsed.errors },
      compileResult: compiled,
      stepIndex: 0,
      isPlaying: false,
      flashPulseAt: compiled.ok ? Date.now() : st.flashPulseAt,
      toast: compiled.ok
        ? `Compiled (${compiled.flashBytes} B Flash) · ${nextTrace.steps.length} steps traced`
        : `Compile failed with ${compiled.diagnostics.filter((d) => d.severity === 'error').length} error(s)`,
    });
  },

  setStepIndex: (index) =>
    set((s) => {
      const clamped = Math.max(0, Math.min(index, Math.max(0, s.trace.steps.length - 1)));
      if (clamped === s.stepIndex) return s;
      return { stepIndex: clamped };
    }),

  stepForward: () =>
    set((s) => {
      const maxIdx = Math.max(0, s.trace.steps.length - 1);
      if (s.stepIndex >= maxIdx) {
        return s.isPlaying ? { stepIndex: maxIdx, isPlaying: false } : s;
      }
      return { stepIndex: s.stepIndex + 1 };
    }),

  stepBackward: () =>
    set((s) => ({
      stepIndex: Math.max(0, s.stepIndex - 1),
      isPlaying: false,
    })),

  resetTraceStep: () => set({ stepIndex: 0, isPlaying: false }),

  togglePlay: () =>
    set((s) => {
      const maxIdx = Math.max(0, s.trace.steps.length - 1);
      if (!s.isPlaying && s.stepIndex >= maxIdx) {
        return { isPlaying: true, stepIndex: 0 };
      }
      return { isPlaying: !s.isPlaying };
    }),

  setPlaying: (playing) => set({ isPlaying: playing }),
  setPlaySpeed: (speed) => set({ playSpeed: speed }),

  setLoopCycles: (cycles) => {
    const st = get();
    const nextTrace = simulateProgram(st.program, st.board, st.inputs, cycles, {
      blockLineMap: st.trace.blockLineMap,
      lineBlockMap: st.trace.lineBlockMap,
    });
    set({
      loopCycles: cycles,
      trace: { ...nextTrace, errors: st.trace.errors },
      stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
    });
  },

  setAnalogInput: (pin, value) => {
    const st = get();
    const clamped = Math.max(0, Math.min(1023, Math.round(value)));
    if (st.inputs.analogs[pin] === clamped) return;
    const nextInputs: BoardInputs = {
      ...st.inputs,
      analogs: { ...st.inputs.analogs, [pin]: clamped },
    };
    const nextTrace = simulateProgram(st.program, st.board, nextInputs, st.loopCycles, {
      blockLineMap: st.trace.blockLineMap,
      lineBlockMap: st.trace.lineBlockMap,
    });
    set({
      inputs: nextInputs,
      trace: { ...nextTrace, errors: st.trace.errors },
      stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
    });
  },

  toggleButtonInput: (pin) => {
    const st = get();
    const nextInputs: BoardInputs = {
      ...st.inputs,
      buttons: { ...st.inputs.buttons, [pin]: !st.inputs.buttons[pin] },
    };
    const nextTrace = simulateProgram(st.program, st.board, nextInputs, st.loopCycles, {
      blockLineMap: st.trace.blockLineMap,
      lineBlockMap: st.trace.lineBlockMap,
    });
    set({
      inputs: nextInputs,
      trace: { ...nextTrace, errors: st.trace.errors },
      stepIndex: Math.min(st.stepIndex, Math.max(0, nextTrace.steps.length - 1)),
    });
  },

  openCompileModal: () => {
    const st = get();
    const compiled = compileSketch(st.code, st.board);
    set({
      compileResult: compiled,
      compileModalOpen: true,
      realCompiling: true,
      realCompileSource: 'simulator',
      realCompileError: null,
    });
    void get().compileWithAvrBackend();
  },

  compileWithAvrBackend: async () => {
    const reqSeq = ++compileReqCounter;
    const st = get();

    // 1. Try local/AI Studio Express avr-gcc backend if available
    try {
      const resp = await fetch('./api/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: st.code, board: st.board }),
      });
      const text = await resp.text();
      let data: (Partial<CompileResult> & { error?: string }) | null = null;
      try {
        data = JSON.parse(text) as Partial<CompileResult> & { error?: string };
      } catch {
        data = null;
      }
      if (reqSeq !== compileReqCounter) return;
      if (data && (resp.ok || 'diagnostics' in data)) {
        set((cur) => ({
          realCompiling: false,
          realCompileSource: 'avr-gcc',
          realCompileError: null,
          compileResult: {
            ...cur.compileResult,
            ok: Boolean(data.ok),
            flashBytes: typeof data.flashBytes === 'number' ? data.flashBytes : cur.compileResult.flashBytes,
            flashMaxBytes:
              typeof data.flashMaxBytes === 'number' ? data.flashMaxBytes : cur.compileResult.flashMaxBytes,
            sramBytes: typeof data.sramBytes === 'number' ? data.sramBytes : cur.compileResult.sramBytes,
            sramMaxBytes:
              typeof data.sramMaxBytes === 'number' ? data.sramMaxBytes : cur.compileResult.sramMaxBytes,
            diagnostics: Array.isArray(data.diagnostics) ? data.diagnostics : cur.compileResult.diagnostics,
            hexLines: Array.isArray(data.hexLines) ? data.hexLines : cur.compileResult.hexLines,
            assemblyPreview: Array.isArray(data.assemblyPreview)
              ? data.assemblyPreview
              : cur.compileResult.assemblyPreview,
            binarySize: typeof data.binarySize === 'number' ? data.binarySize : cur.compileResult.binarySize,
            compiledAt: typeof data.compiledAt === 'string' ? data.compiledAt : cur.compileResult.compiledAt,
          },
        }));
        return;
      }
    } catch {
      // Fall through to browser-based cloud AVR compiler
    }

    // 2. Fallback for static hosting (GitHub Pages / Cloudflare Pages): compile directly via CORS cloud AVR compiler
    try {
      const hexiResult = await compileViaHexi(st.code, st.board);
      if (reqSeq !== compileReqCounter) return;
      set({
        realCompiling: false,
        realCompileSource: 'avr-gcc',
        realCompileError: null,
        compileResult: hexiResult,
      });
    } catch (err) {
      if (reqSeq !== compileReqCounter) return;
      const msg = err instanceof Error ? err.message : 'Unable to compile AVR firmware.';
      set({
        realCompiling: false,
        realCompileSource: 'simulator',
        realCompileError: msg,
      });
    }
  },

  closeCompileModal: () => {
    compileReqCounter += 1;
    set((s) => ({
      compileModalOpen: false,
      realCompiling: false,
      compileResult:
        s.compileResult.hexLines.length > 0 || s.compileResult.assemblyPreview.length > 0
          ? {
              ...s.compileResult,
              hexLines: [],
              assemblyPreview: [],
            }
          : s.compileResult,
    }));
  },

  openToolsModal: () => set({ toolsModalOpen: true }),
  closeToolsModal: () => set({ toolsModalOpen: false }),

  triggerVirtualFlash: () => {
    const st = get();
    const compiled = compileSketch(st.code, st.board);
    const nextTrace = simulateProgram(st.program, st.board, st.inputs, st.loopCycles, {
      blockLineMap: st.trace.blockLineMap,
      lineBlockMap: st.trace.lineBlockMap,
    });
    set({
      compileResult: compiled,
      trace: { ...nextTrace, errors: st.trace.errors },
      compileModalOpen: false,
      stepIndex: 0,
      isPlaying: true,
      flashPulseAt: Date.now(),
      toast: `Flashed ${compiled.binarySize} B binary to virtual ${compiled.boardLabel}`,
    });
  },

  showToast: (msg) => set({ toast: msg }),
  clearToast: () => set({ toast: null }),
}));

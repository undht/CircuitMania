export type OieLeftTab = 'lesson' | 'visualizer' | 'variables' | 'lab';
export type OieLessonMode = 'learn' | 'practice';

export interface OieNavEntry {
  tab: OieLeftTab;
  lessonId: string;
  lessonMode: OieLessonMode;
  exerciseId?: string;
  exerciseTitle?: string;
}

const DEFAULT_MAX_DEPTH = 16;

export function isSameNavEntry(a: OieNavEntry, b: OieNavEntry): boolean {
  return (
    a.tab === b.tab &&
    a.lessonId === b.lessonId &&
    a.lessonMode === b.lessonMode &&
    (a.exerciseId ?? '') === (b.exerciseId ?? '')
  );
}

/**
 * Pushes the previous view onto the navigation stack, deduplicating consecutive
 * identical entries and capping depth so `.pop()` always returns to a distinct view.
 */
export function pushNavEntry(
  stack: readonly OieNavEntry[],
  entry: OieNavEntry,
  maxDepth = DEFAULT_MAX_DEPTH
): OieNavEntry[] {
  const top = stack[stack.length - 1];
  if (top && isSameNavEntry(top, entry)) {
    // Refresh exerciseTitle if it became available after lazy load
    if (entry.exerciseTitle && top.exerciseTitle !== entry.exerciseTitle) {
      return [...stack.slice(0, -1), { ...top, exerciseTitle: entry.exerciseTitle }];
    }
    return [...stack];
  }
  const next = [...stack, entry];
  return next.length > maxDepth ? next.slice(next.length - maxDepth) : next;
}

/**
 * Pops the top entry off the navigation stack (browser-like `.pop()` back navigation).
 */
export function popNavEntry(stack: readonly OieNavEntry[]): {
  entry: OieNavEntry | null;
  nextStack: OieNavEntry[];
} {
  if (stack.length === 0) return { entry: null, nextStack: [] };
  return {
    entry: stack[stack.length - 1],
    nextStack: stack.slice(0, -1),
  };
}

/**
 * Formats a clear Spanish button label describing where `.pop()` will return the student.
 */
export function formatBackLabel(entry: OieNavEntry | null): string | null {
  if (!entry) return null;
  if (entry.tab === 'lesson' && entry.lessonMode === 'practice') {
    if (entry.exerciseTitle) return `Volver al problema: ${entry.exerciseTitle}`;
    return 'Volver al problema';
  }
  if (entry.tab === 'lesson') return 'Volver a la lección';
  if (entry.tab === 'visualizer') return 'Volver al visualizador';
  if (entry.tab === 'variables') return 'Volver a Variables';
  return 'Volver a Memoria e historial';
}

import type { OieExercise } from './exercises/types';
import type { OieQuickCheck } from './theory/quickChecks';

/**
 * Lightweight static manifest of exercise IDs grouped by lesson so the main OIE
 * bundle doesn't eagerly pull ~130 KB of problem statements and starter code.
 * Individual topic exercise banks and quick-checks load lazily on demand.
 */
export const OIE_EXERCISE_IDS_BY_LESSON: Record<string, readonly string[]> = {
  oie_01_expresiones: ['aer_293', 'aer_340', 'aer_117', 'aer_191', 'aer_216', 'aer_274', 'aer_332', 'aer_583'],
  oie_02_condicionales: ['aer_217', 'aer_313', 'aer_355', 'aer_427', 'aer_180', 'aer_304', 'aer_114', 'aer_241', 'aer_397'],
  oie_03_bucles: ['aer_369', 'aer_158', 'aer_359', 'aer_165', 'aer_170', 'aer_119', 'aer_205', 'aer_190', 'aer_221'],
  oie_04_anidados: ['aer_360', 'aer_297', 'aer_265', 'aer_151', 'aer_262', 'aer_150', 'aer_162'],
  oie_05_char_string: ['aer_467', 'aer_372', 'aer_522', 'aer_123', 'aer_252', 'aer_401'],
  oie_06_vectores: ['aer_337', 'aer_168', 'aer_172', 'aer_194', 'aer_171', 'aer_212'],
  oie_07_matrices: ['aer_263', 'aer_101', 'aer_196', 'aer_176', 'aer_619'],
  oie_08_funciones: ['euler_01', 'euler_02', 'euler_03', 'euler_04', 'euler_05', 'euler_06', 'euler_07', 'euler_09', 'euler_10'],
  oie_09_ordenacion: ['aer_356', 'aer_195', 'aer_579', 'aer_249', 'aer_419'],
  oie_10_recursividad: ['aer_167', 'aer_104', 'aer_183', 'aer_136'],
  oie_11_busqueda_binaria: ['aer_502', 'aer_548', 'aer_631', 'aer_323', 'oie_interactivo'],
  oie_12_set_pair: ['aer_139', 'aer_185', 'aer_521', 'aer_505', 'aer_647'],
  oie_13_map: ['aer_270', 'aer_338', 'aer_700'],
};

export const OIE_ALL_EXERCISE_IDS: readonly string[] = Object.values(OIE_EXERCISE_IDS_BY_LESSON).flat();

export function getExerciseIdsForLesson(lessonId: string): readonly string[] {
  return OIE_EXERCISE_IDS_BY_LESSON[lessonId] ?? [];
}

const EXERCISE_LOADERS: Record<string, () => Promise<OieExercise[]>> = {
  oie_01_expresiones: () => import('./exercises/tema01').then((m) => m.TEMA_01_EXERCISES),
  oie_02_condicionales: () => import('./exercises/tema02').then((m) => m.TEMA_02_EXERCISES),
  oie_03_bucles: () => import('./exercises/tema03').then((m) => m.TEMA_03_EXERCISES),
  oie_04_anidados: () => import('./exercises/tema04').then((m) => m.TEMA_04_EXERCISES),
  oie_05_char_string: () => import('./exercises/tema05').then((m) => m.TEMA_05_EXERCISES),
  oie_06_vectores: () => import('./exercises/tema06').then((m) => m.TEMA_06_EXERCISES),
  oie_07_matrices: () => import('./exercises/tema07').then((m) => m.TEMA_07_EXERCISES),
  oie_08_funciones: () => import('./exercises/tema08').then((m) => m.TEMA_08_EXERCISES),
  oie_09_ordenacion: () => import('./exercises/tema09').then((m) => m.TEMA_09_EXERCISES),
  oie_10_recursividad: () => import('./exercises/tema10').then((m) => m.TEMA_10_EXERCISES),
  oie_11_busqueda_binaria: () => import('./exercises/tema11').then((m) => m.TEMA_11_EXERCISES),
  oie_12_set_pair: () => import('./exercises/tema12').then((m) => m.TEMA_12_EXERCISES),
  oie_13_map: () => import('./exercises/tema13').then((m) => m.TEMA_13_EXERCISES),
};

const exerciseCache = new Map<string, OieExercise[]>();

export function getCachedExercisesForLesson(lessonId: string): OieExercise[] | null {
  return exerciseCache.get(lessonId) ?? null;
}

export async function loadExercisesForLesson(lessonId: string): Promise<OieExercise[]> {
  const cached = exerciseCache.get(lessonId);
  if (cached) return cached;
  const loader = EXERCISE_LOADERS[lessonId];
  if (!loader) return [];
  const list = await loader();
  exerciseCache.set(lessonId, list);
  return list;
}

let quickChecksPromise: Promise<typeof import('./theory/quickChecks')> | null = null;

export async function loadQuickChecksForLesson(lessonId: string): Promise<OieQuickCheck[]> {
  if (!quickChecksPromise) {
    quickChecksPromise = import('./theory/quickChecks');
  }
  const mod = await quickChecksPromise;
  return mod.getQuickChecksForLesson(lessonId);
}

import { MCQQuestion } from '../types';

export type McqSetLabel = 'A' | 'B' | 'C' | 'D';

export const MCQ_SET_LABELS: McqSetLabel[] = ['A', 'B', 'C', 'D'];

export interface GeneratedMcqSet {
  setLabel: McqSetLabel;
  versionCode: string;
  /** Questions in this set's display order (exact same questions across all 4 sets). */
  questions: MCQQuestion[];
  /** 1-based original question number from Set A for traceability in answer keys. */
  originalNumbers: number[];
}

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleArrayWithRng<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function cloneQuestion(q: MCQQuestion): MCQQuestion {
  return {
    ...q,
    options: [q.options[0], q.options[1], q.options[2], q.options[3]],
  };
}

function shuffleQuestionOptions(q: MCQQuestion, rng: () => number): MCQQuestion {
  const order = shuffleArrayWithRng([0, 1, 2, 3], rng);
  const newOptions = order.map((idx) => q.options[idx] ?? '') as [string, string, string, string];
  const mappedCorrect = order.indexOf(q.correctIndex);
  return {
    ...q,
    options: newOptions,
    correctIndex: mappedCorrect >= 0 ? mappedCorrect : 0,
  };
}

/**
 * Converts a single MCQ list into 4 separate Paper Sets (A, B, C, D).
 * Every set contains the exact same MCQs; Set A keeps original order while
 * Sets B, C, and D shuffle the question sequence into distinct permutations.
 */
export function buildFourMcqSets(
  sourceQuestions: MCQQuestion[],
  options?: {
    shuffleSeed?: number;
    shuffleOptions?: boolean;
  },
): GeneratedMcqSet[] {
  const n = sourceQuestions.length;
  const seedBase = Math.max(1, Math.floor(options?.shuffleSeed ?? 1));
  const shouldShuffleOptions = Boolean(options?.shuffleOptions);
  const baseIndices = Array.from({ length: n }, (_, i) => i);

  const usedSignatures = new Set<string>([baseIndices.join(',')]);
  const usedFirstIndices = new Set<number>(n > 0 ? [baseIndices[0]] : []);

  const pickDistinctOrder = (setOffset: number): number[] => {
    if (n <= 1) return [...baseIndices];
    let bestCandidate = [...baseIndices];

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const rng = createSeededRng(seedBase * 7919 + setOffset * 104729 + attempt * 997);
      const candidate = shuffleArrayWithRng(baseIndices, rng);
      const signature = candidate.join(',');

      // Prefer a permutation that wasn't used AND starts with a different Q#1 when n >= 4
      const firstFresh = n < 4 || !usedFirstIndices.has(candidate[0]);
      if (!usedSignatures.has(signature) && firstFresh) {
        usedSignatures.add(signature);
        usedFirstIndices.add(candidate[0]);
        return candidate;
      }
      bestCandidate = candidate;
    }

    // Fallback: rotate by offset if random attempts collided on very small lists (e.g. n = 2 or 3)
    if (usedSignatures.has(bestCandidate.join(','))) {
      const shift = Math.max(1, setOffset % n);
      bestCandidate = [...baseIndices.slice(shift), ...baseIndices.slice(0, shift)];
    }
    usedSignatures.add(bestCandidate.join(','));
    if (bestCandidate.length > 0) usedFirstIndices.add(bestCandidate[0]);
    return bestCandidate;
  };

  const versionCodes: Record<McqSetLabel, string> = {
    A: '0101',
    B: '0202',
    C: '0303',
    D: '0404',
  };

  return MCQ_SET_LABELS.map((setLabel, setIdx) => {
    const order = setIdx === 0 ? [...baseIndices] : pickDistinctOrder(setIdx);
    const optRng = createSeededRng(seedBase * 3571 + (setIdx + 1) * 5381);

    const questions = order.map((origIdx) => {
      const cloned = cloneQuestion(sourceQuestions[origIdx]);
      if (!shouldShuffleOptions || setIdx === 0) {
        return cloned;
      }
      return shuffleQuestionOptions(cloned, optRng);
    });

    return {
      setLabel,
      versionCode: versionCodes[setLabel],
      questions,
      originalNumbers: order.map((origIdx) => origIdx + 1),
    };
  });
}

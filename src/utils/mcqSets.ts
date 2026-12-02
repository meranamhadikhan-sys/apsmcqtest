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

function getQuestionScenarioKey(q: MCQQuestion): string {
  const text = (q.scenarioText ?? '').trim();
  if (!text) return '';
  const id = (q.scenarioId ?? '').trim();
  return id || `scen:${text}`;
}

export interface McqRenderSegment {
  type: 'general' | 'scenario';
  scenarioNumber?: number;
  scenarioTitle?: string;
  scenarioText?: string;
  items: Array<{ q: MCQQuestion; index: number }>;
}

export function groupMcqsForRender(questions: MCQQuestion[]): McqRenderSegment[] {
  const segments: McqRenderSegment[] = [];
  let scenarioCounter = 0;
  let activeKey = '';

  questions.forEach((q, index) => {
    const scenText = (q.scenarioText ?? '').trim();
    const key = getQuestionScenarioKey(q);

    if (!key || !scenText) {
      activeKey = '';
      const last = segments[segments.length - 1];
      if (last && last.type === 'general') {
        last.items.push({ q, index });
      } else {
        segments.push({ type: 'general', items: [{ q, index }] });
      }
      return;
    }

    const last = segments[segments.length - 1];
    if (last && last.type === 'scenario' && key === activeKey) {
      last.items.push({ q, index });
    } else {
      scenarioCounter += 1;
      activeKey = key;
      segments.push({
        type: 'scenario',
        scenarioNumber: scenarioCounter,
        scenarioTitle: (q.scenarioTitle ?? '').trim() || undefined,
        scenarioText: scenText,
        items: [{ q, index }],
      });
    }
  });

  return segments;
}

/**
 * Converts a single MCQ list into 4 separate Paper Sets (A, B, C, D).
 * Every set contains the exact same MCQs; Set A keeps original order while
 * Sets B, C, and D shuffle the question sequence into distinct permutations.
 *
 * When Scenario-Based MCQ sets exist (e.g. FBISE 50/50 STEM papers):
 * - All standalone General MCQs stay in the first section (shuffled only among themselves).
 * - Each Scenario Set (e.g. 4 linked MCQs sharing a scenario passage) stays grouped intact
 *   under its scenario passage; Scenario Set order and/or question order inside each set
 *   are shuffled across Sets B, C, and D without ever breaking or mixing scenario groups.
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

  // Partition into General indices and contiguous Scenario Blocks
  const generalIndices: number[] = [];
  const scenarioBlocks: number[][] = [];
  let activeScenarioKey = '';

  for (let i = 0; i < n; i += 1) {
    const key = getQuestionScenarioKey(sourceQuestions[i]);
    if (!key) {
      generalIndices.push(i);
      activeScenarioKey = '';
    } else if (scenarioBlocks.length > 0 && key === activeScenarioKey) {
      scenarioBlocks[scenarioBlocks.length - 1].push(i);
    } else {
      scenarioBlocks.push([i]);
      activeScenarioKey = key;
    }
  }

  const hasScenarioBlocks = scenarioBlocks.length > 0;
  const usedSignatures = new Set<string>([baseIndices.join(',')]);
  const usedFirstIndices = new Set<number>(n > 0 ? [baseIndices[0]] : []);

  const pickDistinctOrder = (setOffset: number): number[] => {
    if (n <= 1) return [...baseIndices];

    if (!hasScenarioBlocks) {
      let bestCandidate = [...baseIndices];

      for (let attempt = 0; attempt < 24; attempt += 1) {
        const rng = createSeededRng(seedBase * 7919 + setOffset * 104729 + attempt * 997);
        const candidate = shuffleArrayWithRng(baseIndices, rng);
        const signature = candidate.join(',');

        const firstFresh = n < 4 || !usedFirstIndices.has(candidate[0]);
        if (!usedSignatures.has(signature) && firstFresh) {
          usedSignatures.add(signature);
          usedFirstIndices.add(candidate[0]);
          return candidate;
        }
        bestCandidate = candidate;
      }

      if (usedSignatures.has(bestCandidate.join(','))) {
        const shift = Math.max(1, setOffset % n);
        bestCandidate = [...baseIndices.slice(shift), ...baseIndices.slice(0, shift)];
      }
      usedSignatures.add(bestCandidate.join(','));
      if (bestCandidate.length > 0) usedFirstIndices.add(bestCandidate[0]);
      return bestCandidate;
    }

    // Scenario-aware permutation:
    // 1) Keep General MCQs first, shuffled among generalIndices only
    // 2) Keep each Scenario block intact, shuffling block sequence & questions inside each block
    let bestCandidate: number[] = [];

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const rng = createSeededRng(seedBase * 7919 + setOffset * 104729 + attempt * 997);
      const shuffledGeneral =
        generalIndices.length > 1
          ? shuffleArrayWithRng(generalIndices, rng)
          : [...generalIndices];

      const blockIndices = Array.from({ length: scenarioBlocks.length }, (_, i) => i);
      const shuffledBlockOrder =
        scenarioBlocks.length > 1
          ? shuffleArrayWithRng(blockIndices, rng)
          : blockIndices;

      const shuffledScenarioMcqs = shuffledBlockOrder.flatMap((blockIdx) => {
        const block = scenarioBlocks[blockIdx];
        return block.length > 1 ? shuffleArrayWithRng(block, rng) : [...block];
      });

      const candidate = [...shuffledGeneral, ...shuffledScenarioMcqs];
      const signature = candidate.join(',');
      const firstGeneralFresh =
        generalIndices.length < 4 ||
        candidate.length === 0 ||
        !usedFirstIndices.has(candidate[0]);

      if (!usedSignatures.has(signature) && firstGeneralFresh) {
        usedSignatures.add(signature);
        if (candidate.length > 0) usedFirstIndices.add(candidate[0]);
        return candidate;
      }
      bestCandidate = candidate;
    }

    if (usedSignatures.has(bestCandidate.join(','))) {
      const gShift = generalIndices.length > 1 ? setOffset % generalIndices.length : 0;
      const rotatedGeneral =
        gShift > 0
          ? [...generalIndices.slice(gShift), ...generalIndices.slice(0, gShift)]
          : [...generalIndices];
      const bShift = scenarioBlocks.length > 1 ? setOffset % scenarioBlocks.length : 0;
      const rotatedBlocks =
        bShift > 0
          ? [...scenarioBlocks.slice(bShift), ...scenarioBlocks.slice(0, bShift)]
          : [...scenarioBlocks];
      bestCandidate = [...rotatedGeneral, ...rotatedBlocks.flat()];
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

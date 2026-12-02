import React, { useEffect, useRef, useState } from 'react';
import { Check, Layers, Pencil, Plus, Printer, RefreshCw, Trash2, X } from 'lucide-react';
import {
  CURRICULUM_BOARD_LABEL,
  DIFFICULTIES,
  DifficultyTier,
  EXAM_BOARDS,
  EXAM_TYPE_PRESETS,
  ExamBoard,
  GRADE_LABELS,
  GradeLevel,
  MAX_TOPIC_LENGTH,
  MCQQuestion,
  MCQTest,
  SUBJECT_GROUPS,
  SubjectName,
  SubjectiveQuestion,
  SystemSettings,
  TestDeliveryOverride,
  getResultModeShortLabel,
  getSyllabusChapters,
} from '../types';
import {
  getActiveEditionBoard,
  getActiveEditionClass,
  getBoardEditionLabel,
  getEditionAllowedGrades,
  isBoardRestricted,
} from '../config/appEdition';
import { useAuth } from '../context/AuthContext';
import {
  generateMCQsFromServer,
  publishMCQTest,
  recordTeacherActivity,
  updateMCQTestContent,
} from '../services/mcqService';
import {
  FBISE_PATTERN_MODES,
  FbisePatternMode,
  formatDurationHoursMin,
  getFbiseMcqSplit,
  getOfficialPattern,
} from '../data/fbisePatterns';
import {
  buildFbiseExclusionPromptBlock,
  getFbiseExclusionProfile,
  getSummativeFbiseChapters,
  isFbiseExcludedChapter,
} from '../data/fbiseExclusions';
import { PrintablePaperModal } from './PrintablePaperModal';
import { McqFourSetsModal } from './McqFourSetsModal';

function isoToDateTimeLocal(iso: string | undefined): string {
  if (!iso || !iso.trim()) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface TestGeneratorPanelProps {
  creatorUid: string;
  creatorName: string;
  creatorRole: 'teacher' | 'admin';
  defaultSubject?: SubjectName | 'All';
  defaultGrade?: GradeLevel | 'All';
  lockedGrade?: GradeLevel;
  systemSettings: SystemSettings;
  editingTest?: MCQTest | null;
  onCancelEdit?: () => void;
  onPublished?: () => void;
}

export function TestGeneratorPanel({
  creatorUid,
  creatorName,
  creatorRole,
  defaultSubject,
  defaultGrade,
  lockedGrade,
  systemSettings,
  editingTest = null,
  onCancelEdit,
  onPublished,
}: TestGeneratorPanelProps) {
  const { firebaseUser, userProfile } = useAuth();
  const panelRootRef = useRef<HTMLDivElement | null>(null);
  const activeEdition = getActiveEditionClass();
  const editionGrades = getEditionAllowedGrades(activeEdition);
  const activeBoardEdition = getActiveEditionBoard();
  const isRestrictedBoard = isBoardRestricted(activeBoardEdition);
  const initialBoard: ExamBoard = activeBoardEdition === 'punjab_ptb' ? 'punjab_ptb' : 'fbise_nbf';
  const effectiveLockedGrade: GradeLevel | undefined =
    lockedGrade ?? (editionGrades.length === 1 ? editionGrades[0] : undefined);
  const initialGrade: GradeLevel =
    effectiveLockedGrade ??
    (defaultGrade && defaultGrade !== 'All' && editionGrades.includes(defaultGrade)
      ? defaultGrade
      : editionGrades[0]);
  const initialSubject: SubjectName =
    defaultSubject && defaultSubject !== 'All' ? defaultSubject : 'Physics';
  const initialPattern = getOfficialPattern(initialBoard, initialGrade, initialSubject, 'reformed_50_50');

  const [board, setBoard] = useState<ExamBoard>(initialBoard);
  const [patternMode, setPatternMode] = useState<FbisePatternMode>('reformed_50_50');
  const [paperHeaderStyle, setPaperHeaderStyle] = useState<
    'fbise_official' | 'apsacs_official' | 'standard'
  >(initialBoard === 'punjab_ptb' ? 'standard' : 'fbise_official');
  const [schoolName, setSchoolName] = useState('');
  const [examLabel, setExamLabel] = useState('');
  const examLabelInputRef = useRef<HTMLInputElement | null>(null);
  const [paperDate, setPaperDate] = useState('');
  const [grade, setGrade] = useState<GradeLevel>(initialGrade);
  const [subject, setSubject] = useState<SubjectName>(initialSubject);
  const [selectedChapters, setSelectedChapters] = useState<string[]>([]);
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('Standard');
  const [questionCount, setQuestionCount] = useState<number>(initialPattern.mcqCount);
  const [shortQuestionCount, setShortQuestionCount] = useState<number>(initialPattern.shortCount);
  const [longQuestionCount, setLongQuestionCount] = useState<number>(initialPattern.longCount);
  const [includeShortOr, setIncludeShortOr] = useState(initialPattern.shortHasOr);
  const [includeLongOr, setIncludeLongOr] = useState(initialPattern.longHasOr);
  const [shortChoiceNote, setShortChoiceNote] = useState(initialPattern.shortChoiceNote);
  const [longChoiceNote, setLongChoiceNote] = useState(initialPattern.longChoiceNote);
  const [marksPerQuestion, setMarksPerQuestion] = useState<number>(initialPattern.mcqMarks);
  const [negativeMarking, setNegativeMarking] = useState<boolean>(false);
  const [negativeMarksPerWrong, setNegativeMarksPerWrong] = useState<number>(1);
  const [marksPerShort, setMarksPerShort] = useState<number>(initialPattern.shortMarks);
  const [marksPerLong, setMarksPerLong] = useState<number>(initialPattern.longMarks);
  const [longMarksList, setLongMarksList] = useState<number[] | undefined>(
    initialPattern.longMarksList,
  );
  const [includePbaChapters, setIncludePbaChapters] = useState(false);
  const [durationMinutes, setDurationMinutes] = useState<number>(initialPattern.totalTimeMinutes);
  const [sectionATimeMinutes, setSectionATimeMinutes] = useState<number>(
    initialPattern.sectionATimeMinutes,
  );
  const [patternLabel, setPatternLabel] = useState<string>(initialPattern.titleTag);
  const [title, setTitle] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<TestDeliveryOverride>('inherit');
  const [scheduledReleaseAt, setScheduledReleaseAt] = useState('');
  const [scheduledEndAt, setScheduledEndAt] = useState('');
  const [allowedGrades, setAllowedGrades] = useState<GradeLevel[]>([initialGrade]);
  const [publishToStudents, setPublishToStudents] = useState(true);
  const [questions, setQuestions] = useState<MCQQuestion[]>([]);
  const [shortQuestions, setShortQuestions] = useState<SubjectiveQuestion[]>([]);
  const [longQuestions, setLongQuestions] = useState<SubjectiveQuestion[]>([]);
  const [generating, setGenerating] = useState(false);
  const [generationProgress, setGenerationProgress] = useState<string | null>(null);
  const [replacingTarget, setReplacingTarget] = useState<{
    type: 'mcq' | 'short' | 'long';
    index: number;
  } | null>(null);
  const [addingTarget, setAddingTarget] = useState<string | null>(null);
  const [lastRemovedItem, setLastRemovedItem] = useState<{
    kind: 'mcq' | 'short' | 'long';
    index: number;
    label: string;
    item: MCQQuestion | SubjectiveQuestion;
  } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showFourSetsModal, setShowFourSetsModal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const loadedEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!editingTest) {
      if (loadedEditIdRef.current !== null) {
        loadedEditIdRef.current = null;
      }
      return;
    }
    if (loadedEditIdRef.current === editingTest.id) return;
    loadedEditIdRef.current = editingTest.id;

    const testBoard: ExamBoard = editingTest.board === 'punjab_ptb' ? 'punjab_ptb' : 'fbise_nbf';
    setBoard(testBoard);
    setGrade(editingTest.grade);
    setSubject(editingTest.subject);
    setDifficulty(editingTest.difficulty);
    setTopic(editingTest.topic || '');
    setSelectedChapters([]);
    setTitle(editingTest.title || '');
    setSchoolName(editingTest.schoolName || '');
    setExamLabel(editingTest.examLabel || '');
    setPaperDate(editingTest.paperDate || '');
    setDurationMinutes(editingTest.durationMinutes || 15);
    setMarksPerQuestion(editingTest.marksPerQuestion ?? 1);
    setNegativeMarking(Boolean(editingTest.negativeMarking));
    setNegativeMarksPerWrong(
      editingTest.negativeMarking ? (editingTest.negativeMarksPerWrong ?? 1) : 1,
    );
    setQuestions((editingTest.questions ?? []).map((q) => ({ ...q, options: [...q.options] as [string, string, string, string] })));
    setShortQuestions((editingTest.shortQuestions ?? []).map((q) => ({ ...q })));
    setLongQuestions((editingTest.longQuestions ?? []).map((q) => ({ ...q })));
    setQuestionCount((editingTest.questions ?? []).length);
    setShortQuestionCount((editingTest.shortQuestions ?? []).length);
    setLongQuestionCount((editingTest.longQuestions ?? []).length);
    setShortChoiceNote(editingTest.shortChoiceNote || '');
    setLongChoiceNote(editingTest.longChoiceNote || '');
    setSectionATimeMinutes(editingTest.sectionATimeMinutes ?? initialPattern.sectionATimeMinutes);
    setPatternLabel(editingTest.patternLabel || '');
    setDeliveryMode(editingTest.deliveryMode || 'inherit');
    setPublishToStudents(Boolean(editingTest.isActive));
    setAllowedGrades(
      editingTest.allowedGrades && editingTest.allowedGrades.length > 0
        ? [...editingTest.allowedGrades]
        : [editingTest.grade],
    );
    setScheduledReleaseAt(isoToDateTimeLocal(editingTest.scheduledReleaseAt));
    setScheduledEndAt(isoToDateTimeLocal(editingTest.scheduledEndAt));
    setErrorMsg(null);
    setSuccessMsg(null);

    requestAnimationFrame(() => {
      panelRootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [editingTest, initialPattern.sectionATimeMinutes]);

  const activeOfficialPattern = getOfficialPattern(board, grade, subject, patternMode);
  const activeMcqSplit = getFbiseMcqSplit(
    board,
    grade,
    subject,
    patternMode,
    activeOfficialPattern.mcqCount,
  );
  const plannedMcqSplit = getFbiseMcqSplit(
    board,
    grade,
    subject,
    patternMode,
    questionCount,
  );

  function applyPatternToForm(
    targetBoard: ExamBoard,
    targetGrade: GradeLevel,
    targetSubject: SubjectName,
    targetMode: FbisePatternMode,
  ) {
    const p = getOfficialPattern(targetBoard, targetGrade, targetSubject, targetMode);
    setQuestionCount(p.mcqCount);
    setMarksPerQuestion(p.mcqMarks);
    setShortQuestionCount(p.shortCount);
    setMarksPerShort(p.shortMarks);
    setIncludeShortOr(p.shortHasOr);
    setShortChoiceNote(p.shortChoiceNote);
    setLongQuestionCount(p.longCount);
    setMarksPerLong(p.longMarks);
    setLongMarksList(p.longMarksList);
    setIncludeLongOr(p.longHasOr);
    setLongChoiceNote(p.longChoiceNote);
    setDurationMinutes(p.totalTimeMinutes);
    setSectionATimeMinutes(p.sectionATimeMinutes);
    setPatternLabel(p.titleTag);
    setErrorMsg(null);
  }

  const chaptersForSelection = getSyllabusChapters(board, grade, subject);
  const exclusionProfile = board === 'fbise_nbf' ? getFbiseExclusionProfile(grade, subject) : null;
  const summativeChapters = getSummativeFbiseChapters(board, grade, subject, chaptersForSelection);
  const excludedWholeChapterCount = chaptersForSelection.length - summativeChapters.length;
  const visibleChapters =
    board === 'fbise_nbf' && !includePbaChapters && excludedWholeChapterCount > 0
      ? summativeChapters
      : chaptersForSelection;

  const activeBoardMeta = EXAM_BOARDS.find((b) => b.value === board) ?? EXAM_BOARDS[0];
  const hasAnyPaperContent =
    questions.length > 0 || shortQuestions.length > 0 || longQuestions.length > 0;

  const activeLongMarksList =
    longMarksList && longMarksList.length === longQuestionCount ? longMarksList : undefined;
  const plannedLongTotalMarks = activeLongMarksList
    ? activeLongMarksList.reduce((acc, m) => acc + m, 0)
    : longQuestionCount * marksPerLong;

  const plannedTotalMarks =
    Math.round(
      (questionCount * marksPerQuestion +
        shortQuestionCount * marksPerShort +
        plannedLongTotalMarks) *
        100,
    ) / 100;

  async function handleGenerate() {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (questionCount + shortQuestionCount + longQuestionCount < 1) {
      setErrorMsg('Please set at least 1 MCQ, Short Question, or Long Question.');
      return;
    }

    const fbiseExclusionClause =
      board === 'fbise_nbf'
        ? buildFbiseExclusionPromptBlock(board, grade, subject, selectedChapters)
        : undefined;

    setGenerating(true);
    setGenerationProgress(null);
    try {
      const res = await generateMCQsFromServer(
        {
          board,
          grade,
          subject,
          topic: topic.trim(),
          selectedChapters: selectedChapters.length > 0 ? selectedChapters : undefined,
          syllabusChapters: visibleChapters,
          difficulty,
          questionCount,
          ...(plannedMcqSplit.scenarioCount > 0
            ? {
                generalMcqCount: plannedMcqSplit.generalCount,
                scenarioMcqCount: plannedMcqSplit.scenarioCount,
                mcqsPerScenario: plannedMcqSplit.mcqsPerScenario,
              }
            : {}),
          shortQuestionCount,
          longQuestionCount,
          includeShortOr,
          includeLongOr,
          shortMarks: marksPerShort,
          longMarks: marksPerLong,
          ...(activeLongMarksList ? { longMarksList: activeLongMarksList } : {}),
          ...(fbiseExclusionClause ? { fbiseExclusionClause } : {}),
        },
        (done, total, stageLabel) => {
          if (stageLabel) {
            setGenerationProgress(stageLabel);
          } else if (total > 8) {
            setGenerationProgress(`${done} / ${total} ready...`);
          }
        },
      );
      const nextLongQuestions = activeLongMarksList
        ? res.longQuestions.map((lq, i) => ({
            ...lq,
            marks: activeLongMarksList[i] ?? lq.marks,
          }))
        : res.longQuestions;
      setTitle(res.title);
      setQuestions(res.questions);
      setShortQuestions(res.shortQuestions);
      setLongQuestions(nextLongQuestions);

      if (creatorRole === 'teacher') {
        const teacherEmail = firebaseUser?.email || userProfile?.email || '';
        if (teacherEmail) {
          void recordTeacherActivity({
            teacherId: creatorUid,
            teacherName: creatorName,
            teacherEmail,
            action: 'paper_generated',
            paperTitle: res.title || `${grade} ${subject} Paper`,
            grade,
            subject,
            board,
            mcqCount: res.questions.length,
            shortCount: res.shortQuestions.length,
            longCount: nextLongQuestions.length,
            testId: '',
          }).catch(() => {});
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate paper.');
    } finally {
      setGenerating(false);
      setGenerationProgress(null);
    }
  }

  async function handleRegenerateSingleItem(type: 'mcq' | 'short' | 'long', index: number) {
    if (replacingTarget || generating) return;
    setErrorMsg(null);
    setReplacingTarget({ type, index });

    const fbiseExclusionClause =
      board === 'fbise_nbf'
        ? buildFbiseExclusionPromptBlock(board, grade, subject, selectedChapters)
        : undefined;

    const avoidPrompts =
      type === 'mcq'
        ? questions.slice(-45).map((q) => q.prompt.slice(0, 120)).filter(Boolean)
        : type === 'short'
          ? shortQuestions
              .slice(-30)
              .flatMap((q) => [q.prompt.slice(0, 110), ...(q.orPrompt ? [q.orPrompt.slice(0, 110)] : [])])
              .filter(Boolean)
          : longQuestions
              .slice(-20)
              .flatMap((q) => [q.prompt.slice(0, 110), ...(q.orPrompt ? [q.orPrompt.slice(0, 110)] : [])])
              .filter(Boolean);

    try {
      const targetMcq = type === 'mcq' ? questions[index] : undefined;
      const targetShort = type === 'short' ? shortQuestions[index] : undefined;
      const targetLong = type === 'long' ? longQuestions[index] : undefined;
      const targetScenarioText = (targetMcq?.scenarioText ?? '').trim();
      const targetScenarioTitle = (targetMcq?.scenarioTitle ?? '').trim();
      const res = await generateMCQsFromServer({
        board,
        grade,
        subject,
        topic: topic.trim(),
        selectedChapters: selectedChapters.length > 0 ? selectedChapters : undefined,
        syllabusChapters: visibleChapters,
        difficulty,
        questionCount: type === 'mcq' ? 1 : 0,
        shortQuestionCount: type === 'short' ? 1 : 0,
        longQuestionCount: type === 'long' ? 1 : 0,
        ...(type === 'mcq' && targetScenarioText
          ? {
              mcqGenerationMode: 'scenario_set' as const,
              scenarioPassage: targetScenarioText,
              ...(targetScenarioTitle ? { scenarioTitle: targetScenarioTitle } : {}),
            }
          : type === 'mcq'
            ? { mcqGenerationMode: 'general_only' as const }
            : {}),
        includeShortOr: targetShort?.orPrompt !== undefined,
        includeLongOr: targetLong?.orPrompt !== undefined,
        shortMarks: targetShort?.marks ?? marksPerShort,
        longMarks: targetLong?.marks ?? marksPerLong,
        ...(fbiseExclusionClause ? { fbiseExclusionClause } : {}),
        ...(avoidPrompts.length > 0 ? { avoidPrompts } : {}),
      });

      if (type === 'mcq') {
        const replacement = res.questions[0];
        if (!replacement) {
          throw new Error('Could not generate a replacement MCQ. Please try again.');
        }
        const mergedReplacement: MCQQuestion = targetScenarioText
          ? {
              ...replacement,
              scenarioId: targetMcq?.scenarioId || 'scen-1',
              ...(targetScenarioTitle ? { scenarioTitle: targetScenarioTitle } : {}),
              scenarioText: targetScenarioText,
            }
          : replacement;
        setQuestions((prev) => prev.map((item, i) => (i === index ? mergedReplacement : item)));
      } else if (type === 'short') {
        const replacement = res.shortQuestions[0];
        if (!replacement) {
          throw new Error('Could not generate a replacement Short Question. Please try again.');
        }
        setShortQuestions((prev) =>
          prev.map((item, i) =>
            i === index ? { ...replacement, marks: item.marks || replacement.marks } : item,
          ),
        );
      } else {
        const replacement = res.longQuestions[0];
        if (!replacement) {
          throw new Error('Could not generate a replacement Long Question. Please try again.');
        }
        setLongQuestions((prev) =>
          prev.map((item, i) =>
            i === index ? { ...replacement, marks: item.marks || replacement.marks } : item,
          ),
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to replace this question. Please try again.',
      );
    } finally {
      setReplacingTarget(null);
    }
  }

  function handleUpdateQuestion(idx: number, patch: Partial<MCQQuestion>) {
    setQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    );
  }

  function handleUpdateScenarioGroup(
    startIdx: number,
    patch: { scenarioTitle?: string; scenarioText?: string },
  ) {
    setQuestions((prev) => {
      const target = prev[startIdx];
      if (!target) return prev;
      const targetKey = (target.scenarioId ?? '').trim() || (target.scenarioText ?? '').trim();
      if (!targetKey) return prev;
      return prev.map((q, i) => {
        if (i < startIdx) return q;
        const qKey = (q.scenarioId ?? '').trim() || (q.scenarioText ?? '').trim();
        if (qKey !== targetKey) return q;
        return { ...q, ...patch };
      });
    });
  }

  function handleUpdateOption(qIdx: number, optIdx: number, value: string) {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts = [...q.options] as [string, string, string, string];
        nextOpts[optIdx] = value;
        return { ...q, options: nextOpts };
      }),
    );
  }

  function handleAddManualQuestion(
    insertAfterIdx?: number,
    scenarioMeta?: { scenarioId?: string; scenarioTitle?: string; scenarioText?: string },
  ) {
    if (questions.length >= 200) return;
    setQuestions((prev) => {
      const refMcq =
        typeof insertAfterIdx === 'number' && insertAfterIdx >= 0 && insertAfterIdx < prev.length
          ? prev[insertAfterIdx]
          : undefined;
      const effectiveScenarioText = (scenarioMeta?.scenarioText ?? refMcq?.scenarioText ?? '').trim();
      const effectiveScenarioTitle = (scenarioMeta?.scenarioTitle ?? refMcq?.scenarioTitle ?? '').trim();
      const effectiveScenarioId = (scenarioMeta?.scenarioId ?? refMcq?.scenarioId ?? '').trim();
      const newMcq: MCQQuestion = {
        prompt: '',
        options: ['', '', '', ''],
        correctIndex: 0,
        explanation: '',
        topicTag: refMcq?.topicTag || topic.trim() || subject,
        ...(effectiveScenarioText
          ? {
              scenarioId: effectiveScenarioId || 'scen-1',
              ...(effectiveScenarioTitle ? { scenarioTitle: effectiveScenarioTitle } : {}),
              scenarioText: effectiveScenarioText,
            }
          : {}),
      };
      if (typeof insertAfterIdx === 'number' && insertAfterIdx >= 0 && insertAfterIdx < prev.length) {
        return [...prev.slice(0, insertAfterIdx + 1), newMcq, ...prev.slice(insertAfterIdx + 1)];
      }
      return [...prev, newMcq];
    });
    if (!title.trim()) {
      setTitle(`${grade} ${subject} Paper`);
    }
  }

  function handleRemoveQuestion(idx: number) {
    setQuestions((prev) => {
      const target = prev[idx];
      if (target) {
        setLastRemovedItem({
          kind: 'mcq',
          index: idx,
          label: `MCQ ${idx + 1}`,
          item: target,
        });
      }
      return prev.filter((_, i) => i !== idx);
    });
  }

  function handleAddManualShortQuestion(insertAfterIdx?: number) {
    if (shortQuestions.length >= 50) return;
    const newShort: SubjectiveQuestion = {
      prompt: '',
      suggestedAnswer: '',
      marks: marksPerShort,
      topicTag: topic.trim() || subject,
    };
    setShortQuestions((prev) => {
      if (typeof insertAfterIdx === 'number' && insertAfterIdx >= 0 && insertAfterIdx < prev.length) {
        return [...prev.slice(0, insertAfterIdx + 1), newShort, ...prev.slice(insertAfterIdx + 1)];
      }
      return [...prev, newShort];
    });
    if (!title.trim()) {
      setTitle(`${grade} ${subject} Paper`);
    }
  }

  function handleUpdateShortQuestion(idx: number, patch: Partial<SubjectiveQuestion>) {
    setShortQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    );
  }

  function handleRemoveShortQuestion(idx: number) {
    setShortQuestions((prev) => {
      const target = prev[idx];
      if (target) {
        setLastRemovedItem({
          kind: 'short',
          index: idx,
          label: `Short Part ${idx + 1}`,
          item: target,
        });
      }
      return prev.filter((_, i) => i !== idx);
    });
  }

  function handleAddManualLongQuestion(insertAfterIdx?: number) {
    if (longQuestions.length >= 25) return;
    const newLong: SubjectiveQuestion = {
      prompt: '',
      suggestedAnswer: '',
      marks: marksPerLong,
      topicTag: topic.trim() || subject,
    };
    setLongQuestions((prev) => {
      if (typeof insertAfterIdx === 'number' && insertAfterIdx >= 0 && insertAfterIdx < prev.length) {
        return [...prev.slice(0, insertAfterIdx + 1), newLong, ...prev.slice(insertAfterIdx + 1)];
      }
      return [...prev, newLong];
    });
    if (!title.trim()) {
      setTitle(`${grade} ${subject} Paper`);
    }
  }

  function handleUpdateLongQuestion(idx: number, patch: Partial<SubjectiveQuestion>) {
    setLongQuestions((prev) =>
      prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    );
  }

  function handleRemoveLongQuestion(idx: number) {
    setLongQuestions((prev) => {
      const target = prev[idx];
      if (target) {
        setLastRemovedItem({
          kind: 'long',
          index: idx,
          label: `Long Part ${idx + 1}`,
          item: target,
        });
      }
      return prev.filter((_, i) => i !== idx);
    });
  }

  function handleUndoRemove() {
    if (!lastRemovedItem) return;
    const { kind, index, item } = lastRemovedItem;
    if (kind === 'mcq') {
      setQuestions((prev) => {
        const pos = Math.min(Math.max(index, 0), prev.length);
        return [...prev.slice(0, pos), item as MCQQuestion, ...prev.slice(pos)];
      });
    } else if (kind === 'short') {
      setShortQuestions((prev) => {
        const pos = Math.min(Math.max(index, 0), prev.length);
        return [...prev.slice(0, pos), item as SubjectiveQuestion, ...prev.slice(pos)];
      });
    } else {
      setLongQuestions((prev) => {
        const pos = Math.min(Math.max(index, 0), prev.length);
        return [...prev.slice(0, pos), item as SubjectiveQuestion, ...prev.slice(pos)];
      });
    }
    setLastRemovedItem(null);
  }

  async function handleAddAiQuestion(
    mode: 'general_mcq' | 'scenario_mcq' | 'short' | 'long',
    options?: {
      insertAfterIdx?: number;
      targetKey?: string;
      scenarioId?: string;
      scenarioTitle?: string;
      scenarioText?: string;
    },
  ) {
    if (addingTarget || replacingTarget || generating) return;
    const spinnerKey = options?.targetKey || mode;
    setErrorMsg(null);
    setAddingTarget(spinnerKey);

    const fbiseExclusionClause =
      board === 'fbise_nbf'
        ? buildFbiseExclusionPromptBlock(board, grade, subject, selectedChapters)
        : undefined;

    const avoidPrompts =
      mode === 'general_mcq' || mode === 'scenario_mcq'
        ? questions.slice(-35).map((q) => q.prompt.slice(0, 80)).filter(Boolean)
        : mode === 'short'
          ? shortQuestions
              .slice(-25)
              .flatMap((q) => [q.prompt.slice(0, 80), ...(q.orPrompt ? [q.orPrompt.slice(0, 80)] : [])])
              .filter(Boolean)
          : longQuestions
              .slice(-20)
              .flatMap((q) => [q.prompt.slice(0, 80), ...(q.orPrompt ? [q.orPrompt.slice(0, 80)] : [])])
              .filter(Boolean);

    try {
      const scenText = (options?.scenarioText ?? '').trim();
      const scenTitle = (options?.scenarioTitle ?? '').trim();
      const res = await generateMCQsFromServer({
        board,
        grade,
        subject,
        topic: topic.trim(),
        selectedChapters: selectedChapters.length > 0 ? selectedChapters : undefined,
        syllabusChapters: visibleChapters,
        difficulty,
        questionCount: mode === 'general_mcq' || mode === 'scenario_mcq' ? 1 : 0,
        shortQuestionCount: mode === 'short' ? 1 : 0,
        longQuestionCount: mode === 'long' ? 1 : 0,
        ...(mode === 'scenario_mcq' && scenText
          ? {
              mcqGenerationMode: 'scenario_set' as const,
              scenarioPassage: scenText,
              ...(scenTitle ? { scenarioTitle: scenTitle } : {}),
            }
          : mode === 'general_mcq'
            ? { mcqGenerationMode: 'general_only' as const }
            : {}),
        includeShortOr: mode === 'short' ? includeShortOr : false,
        includeLongOr: mode === 'long' ? includeLongOr : false,
        shortMarks: marksPerShort,
        longMarks: marksPerLong,
        ...(fbiseExclusionClause ? { fbiseExclusionClause } : {}),
        ...(avoidPrompts.length > 0 ? { avoidPrompts } : {}),
      });

      if (mode === 'general_mcq' || mode === 'scenario_mcq') {
        const added = res.questions[0];
        if (!added) throw new Error('Could not generate a new MCQ. Please try again.');
        const mergedAdded: MCQQuestion =
          mode === 'scenario_mcq' && scenText
            ? {
                ...added,
                scenarioId: options?.scenarioId || 'scen-1',
                ...(scenTitle ? { scenarioTitle: scenTitle } : {}),
                scenarioText: scenText,
              }
            : added;
        setQuestions((prev) => {
          const idx = options?.insertAfterIdx;
          if (typeof idx === 'number' && idx >= 0 && idx < prev.length) {
            return [...prev.slice(0, idx + 1), mergedAdded, ...prev.slice(idx + 1)];
          }
          return [...prev, mergedAdded];
        });
      } else if (mode === 'short') {
        const added = res.shortQuestions[0];
        if (!added) throw new Error('Could not generate a new Short Question. Please try again.');
        setShortQuestions((prev) => [...prev, { ...added, marks: added.marks || marksPerShort }]);
      } else {
        const added = res.longQuestions[0];
        if (!added) throw new Error('Could not generate a new Long Question. Please try again.');
        setLongQuestions((prev) => [...prev, { ...added, marks: added.marks || marksPerLong }]);
      }
      if (!title.trim() && res.title) {
        setTitle(res.title);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to generate a new question. Please try again.',
      );
    } finally {
      setAddingTarget(null);
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!hasAnyPaperContent) {
      setErrorMsg('Generate or add at least one MCQ, Short Question, or Long Question before publishing.');
      return;
    }

    const incompleteMcq = questions.some(
      (q) => !q.prompt.trim() || q.options.some((opt) => !opt.trim()),
    );
    if (incompleteMcq) {
      setErrorMsg('Every MCQ must have a question stem and four non-empty options.');
      return;
    }

    const incompleteShort = shortQuestions.some((q) => !q.prompt.trim());
    if (incompleteShort) {
      setErrorMsg('Every Short Question must have a non-empty question prompt.');
      return;
    }

    const incompleteLong = longQuestions.some((q) => !q.prompt.trim());
    if (incompleteLong) {
      setErrorMsg('Every Long Question must have a non-empty question prompt.');
      return;
    }

    let scheduledIso = '';
    if (scheduledReleaseAt.trim()) {
      const parsedStart = new Date(scheduledReleaseAt);
      if (Number.isNaN(parsedStart.getTime())) {
        setErrorMsg('Please select a valid Start Date & Time or clear it to start immediately.');
        return;
      }
      scheduledIso = parsedStart.toISOString();
    }

    let scheduledEndIso = '';
    if (scheduledEndAt.trim()) {
      const parsedEnd = new Date(scheduledEndAt);
      if (Number.isNaN(parsedEnd.getTime())) {
        setErrorMsg('Please select a valid Closing / End Date & Time or clear it.');
        return;
      }
      if (scheduledIso && parsedEnd.getTime() <= new Date(scheduledIso).getTime()) {
        setErrorMsg('Closing / End Date & Time must be later than the Start Date & Time.');
        return;
      }
      if (publishToStudents && parsedEnd.getTime() <= Date.now()) {
        setErrorMsg('Closing / End Date & Time cannot already be in the past when publishing to students.');
        return;
      }
      scheduledEndIso = parsedEnd.toISOString();
    }

    const effectiveAllowedGrades: GradeLevel[] =
      allowedGrades.length > 0 ? allowedGrades : [grade];

    setPublishing(true);
    try {
      const effectiveSchoolName =
        schoolName.trim() ||
        (paperHeaderStyle === 'apsacs_official'
          ? 'Army Public Schools & Colleges System'
          : '');

      if (editingTest) {
        await updateMCQTestContent(editingTest.id, {
          title: title.trim() || `${grade} ${subject} Assessment`,
          board,
          schoolName: effectiveSchoolName,
          examLabel: examLabel.trim(),
          paperDate: paperDate.trim(),
          grade,
          subject,
          topic: topic.trim(),
          difficulty,
          durationMinutes,
          marksPerQuestion,
          negativeMarking,
          negativeMarksPerWrong: negativeMarking ? negativeMarksPerWrong : 0,
          questions,
          shortQuestions,
          longQuestions,
          shortChoiceNote: shortChoiceNote.trim(),
          longChoiceNote: longChoiceNote.trim(),
          sectionATimeMinutes,
          patternLabel,
          isActive: publishToStudents,
          scheduledReleaseAt: scheduledIso,
          scheduledEndAt: scheduledEndIso,
          allowedGrades: effectiveAllowedGrades,
        });

        const summaryParts: string[] = [];
        if (questions.length > 0) summaryParts.push(`${questions.length} MCQs`);
        if (shortQuestions.length > 0) summaryParts.push(`${shortQuestions.length} Short`);
        if (longQuestions.length > 0) summaryParts.push(`${longQuestions.length} Long`);
        setSuccessMsg(
          `Saved changes to "${title.trim() || editingTest.title}" (${summaryParts.join(' + ')}).`,
        );
        loadedEditIdRef.current = null;
        setQuestions([]);
        setShortQuestions([]);
        setLongQuestions([]);
        setTitle('');
        setSelectedChapters([]);
        setTopic('');
        setScheduledReleaseAt('');
        setScheduledEndAt('');
        onPublished?.();
        return;
      }

      const createdTest = await publishMCQTest({
        title: title.trim() || `${grade} ${subject} Assessment`,
        board,
        schoolName: effectiveSchoolName,
        examLabel: examLabel.trim(),
        paperDate: paperDate.trim(),
        grade,
        subject,
        topic: topic.trim(),
        difficulty,
        durationMinutes,
        marksPerQuestion,
        negativeMarking,
        negativeMarksPerWrong: negativeMarking ? negativeMarksPerWrong : 0,
        questions,
        shortQuestions,
        longQuestions,
        shortChoiceNote: shortChoiceNote.trim(),
        longChoiceNote: longChoiceNote.trim(),
        sectionATimeMinutes,
        patternLabel,
        deliveryMode,
        isActive: publishToStudents,
        scheduledReleaseAt: scheduledIso,
        scheduledEndAt: scheduledEndIso,
        allowedGrades: effectiveAllowedGrades,
        createdBy: creatorUid,
        createdByName: creatorName,
        createdByRole: creatorRole,
      });

      if (creatorRole === 'teacher') {
        const teacherEmail = firebaseUser?.email || userProfile?.email || '';
        if (teacherEmail) {
          void recordTeacherActivity({
            teacherId: creatorUid,
            teacherName: creatorName,
            teacherEmail,
            action: publishToStudents ? 'paper_published' : 'paper_saved_draft',
            paperTitle: createdTest.title,
            grade,
            subject,
            board,
            mcqCount: questions.length,
            shortCount: shortQuestions.length,
            longCount: longQuestions.length,
            testId: createdTest.id,
          }).catch(() => {});
        }
      }
      const summaryParts: string[] = [];
      if (questions.length > 0) summaryParts.push(`${questions.length} MCQs`);
      if (shortQuestions.length > 0) summaryParts.push(`${shortQuestions.length} Short`);
      if (longQuestions.length > 0) summaryParts.push(`${longQuestions.length} Long`);
      const summaryLabel = summaryParts.join(' + ');
      const classLabel = effectiveAllowedGrades.join(', ');

      const negNote = negativeMarking ? ` · Negative Marking: -${negativeMarksPerWrong}/wrong` : '';
      setSuccessMsg(
        !publishToStudents
          ? `Saved "${title.trim() || `${grade} ${subject}`}" (${summaryLabel}${negNote}) as Paused / Print-Only (hidden from students).`
          : scheduledIso
            ? `Published "${title.trim() || `${grade} ${subject}`}" (${summaryLabel}${negNote}) for ${classLabel} — Starts ${new Date(scheduledIso).toLocaleString()}${scheduledEndIso ? `, closes ${new Date(scheduledEndIso).toLocaleString()}` : ''}.`
            : `Published "${title.trim() || `${grade} ${subject}`}" (${summaryLabel}${negNote}) for ${classLabel}${scheduledEndIso ? ` — Active until ${new Date(scheduledEndIso).toLocaleString()}` : ' — Active immediately'}.`,
      );
      setQuestions([]);
      setShortQuestions([]);
      setLongQuestions([]);
      setTitle('');
      setSelectedChapters([]);
      setTopic('');
      setScheduledReleaseAt('');
      setScheduledEndAt('');
      onPublished?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish test.');
    } finally {
      setPublishing(false);
    }
  }

  const effectiveResolvedMode =
    deliveryMode !== 'inherit' ? deliveryMode : systemSettings.resultMode;
  const effectiveModeLabel = getResultModeShortLabel(effectiveResolvedMode);

  const generateButtonSummary = (() => {
    const parts: string[] = [];
    if (questionCount > 0) parts.push(`${questionCount} MCQs`);
    if (shortQuestionCount > 0) parts.push(`${shortQuestionCount} Short`);
    if (longQuestionCount > 0) parts.push(`${longQuestionCount} Long`);
    if (shortQuestionCount === 0 && longQuestionCount === 0) {
      return `Generate ${grade} ${subject} Paper`;
    }
    return `Generate Paper (${parts.join(' · ')})`;
  })();

  const publishButtonSummary = (() => {
    const parts: string[] = [];
    if (questions.length > 0) parts.push(`${questions.length} MCQs`);
    if (shortQuestions.length > 0) parts.push(`${shortQuestions.length} Short`);
    if (longQuestions.length > 0) parts.push(`${longQuestions.length} Long`);
    return parts.join(' + ');
  })();

  return (
    <div ref={panelRootRef} className="space-y-6">
      {editingTest && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <Pencil className="w-3.5 h-3.5" />
              Editing Published Paper ({editingTest.grade} · {editingTest.subject})
            </div>
            <p className="text-xs text-amber-800 mt-0.5">
              Edit any question, option, correct answer, or click <strong>Replace with AI</strong> below, then click <strong>Save Updated Paper</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              loadedEditIdRef.current = null;
              setQuestions([]);
              setShortQuestions([]);
              setLongQuestions([]);
              setTitle('');
              setErrorMsg(null);
              onCancelEdit?.();
            }}
            className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-lg inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancel Edit
          </button>
        </div>
      )}

      {/* Configuration Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Paper &amp; Assessment Builder ({board === 'punjab_ptb' ? 'Punjab Board · PTB / PCTB' : 'Federal Board · FBISE / NBF'})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {board === 'punjab_ptb'
                ? 'Punjab Curriculum & Textbook Board (PTB / PCTB / PECTAA) books loaded — select chapters below.'
                : 'National Book Foundation (NBF / FBISE) books loaded — selecting Class & Subject auto-syncs Section A, B & C.'}
            </p>
          </div>
          <div className="text-xs text-slate-600 tabular-nums">
            Active Policy: <span className="font-semibold text-slate-900">{effectiveModeLabel}</span>
          </div>
        </div>

        <div className="mb-5">
          <label className="block text-xs font-semibold text-slate-700 mb-2">
            Examination Board / Textbook Syllabus
          </label>
          {isRestrictedBoard ? (
            <div className="px-4 py-3 rounded-lg border border-blue-200 bg-blue-50/70 text-blue-950 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">{getBoardEditionLabel(activeBoardEdition)}</div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  {activeBoardEdition === 'punjab_ptb'
                    ? 'Punjab Board (BISE · PTB / PCTB) exclusive edition — all papers & chapters follow Punjab Textbook Board.'
                    : 'Federal Board (FBISE · National Book Foundation — NBF) exclusive edition — all papers & chapters follow FBISE syllabus.'}
                </div>
              </div>
              <span className="px-2.5 py-1 text-[11px] font-bold bg-white border border-blue-200 text-blue-800 rounded shrink-0">
                Board Locked
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {EXAM_BOARDS.map((b) => {
                const isSelected = board === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    onClick={() => {
                      setBoard(b.value);
                      setSelectedChapters([]);
                      setTopic('');
                      setPaperHeaderStyle((prev) => {
                        if (b.value === 'punjab_ptb') return prev === 'apsacs_official' ? 'standard' : prev;
                        if (prev === 'apsacs_official') return prev;
                        return 'fbise_official';
                      });
                      applyPatternToForm(b.value, grade, subject, patternMode);
                    }}
                    className={`text-left px-4 py-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-blue-50 border-blue-700 text-blue-950'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-semibold">{b.shortLabel}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{b.label}</div>
                    </div>
                    <span
                      className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${
                        isSelected ? 'border-blue-700' : 'border-slate-400'
                      }`}
                    >
                      {isSelected && <span className="w-2 h-2 rounded-full bg-blue-700" />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Official Federal Board (FBISE / APSACS Unified) Pattern Selector + Auto-Synced Breakdown */}
        <div className="mb-5 p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-slate-900">
                {board === 'punjab_ptb'
                  ? 'Punjab Board (PTB / PCTB) Pattern Track (Auto-Applied on Class / Subject Change)'
                  : 'Official FBISE / APSACS Pattern Track (Same Marks & Sections for Both)'}
              </span>
              <span className="ml-2 text-[11px] text-slate-500">
                {board === 'punjab_ptb'
                  ? 'Punjab BISE / PCTB Textbook Alignment'
                  : 'Verified from fbise.edu.pk — APSACS uses the exact same FBISE pattern (only first-page logo/header changes below)'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => applyPatternToForm(board, grade, subject, patternMode)}
                className="text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 rounded cursor-pointer transition-colors"
              >
                Reset to {grade} {subject} Official ({activeOfficialPattern.totalMarks} Marks)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {FBISE_PATTERN_MODES.map((m) => {
              const isActive = patternMode === m.value;
              const previewPattern = getOfficialPattern(board, grade, subject, m.value);
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => {
                    setPatternMode(m.value);
                    applyPatternToForm(board, grade, subject, m.value);
                  }}
                  className={`text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-blue-800 text-white border-blue-900 shadow-xs'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-blue-50 hover:border-blue-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold leading-tight">{m.shortLabel}</span>
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded tabular-nums ${
                        isActive ? 'bg-blue-950/60 text-blue-100' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {previewPattern.totalMarks} Marks
                    </span>
                  </div>
                  <div
                    className={`text-[10px] mt-1 tabular-nums ${
                      isActive ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    Sec-A: {previewPattern.mcqCount}×{previewPattern.mcqMarks} · Sec-B: {previewPattern.shortCount}×{previewPattern.shortMarks} · Sec-C: {previewPattern.longMarksList ? previewPattern.longMarksList.join('+') : `${previewPattern.longCount}×${previewPattern.longMarks}`}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] text-slate-700">
            <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase font-semibold text-slate-500">Section-A (Q.1)</div>
              <div className="font-bold text-slate-900 tabular-nums">
                {activeOfficialPattern.mcqCount} MCQs = {activeOfficialPattern.sectionAMarks} Marks ({activeOfficialPattern.sectionATimeMinutes} Min)
              </div>
              {activeMcqSplit.scenarioCount > 0 && (
                <div className="text-[10px] font-semibold text-indigo-700 mt-0.5 tabular-nums">
                  {activeMcqSplit.generalCount} General + {activeMcqSplit.scenarioCount} Scenario ({activeMcqSplit.scenarioSetsCount} × 4 MCQs)
                </div>
              )}
            </div>
            <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase font-semibold text-slate-500">Section-B (Q.2)</div>
              <div className="font-bold text-slate-900 tabular-nums">
                {activeOfficialPattern.shortCount} × {activeOfficialPattern.shortMarks} = {activeOfficialPattern.sectionBMarks} Marks (with OR)
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase font-semibold text-slate-500">
                Section-C (Q.3{activeOfficialPattern.longCount > 1 ? `–Q.${2 + activeOfficialPattern.longCount}` : ''})
              </div>
              <div className="font-bold text-slate-900 tabular-nums">
                {activeOfficialPattern.longMarksList
                  ? `${activeOfficialPattern.longMarksList.join('+')} = ${activeOfficialPattern.sectionCMarks} Marks`
                  : `${activeOfficialPattern.longCount} × ${activeOfficialPattern.longMarks} = ${activeOfficialPattern.sectionCMarks} Marks`}{' '}
                (with OR)
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded px-2.5 py-1.5">
              <div className="text-[10px] uppercase font-semibold text-slate-500">B &amp; C Subjective Time</div>
              <div className="font-bold text-slate-900 tabular-nums">
                {formatDurationHoursMin(activeOfficialPattern.subjectiveTimeMinutes)} ({activeOfficialPattern.sectionBMarks + activeOfficialPattern.sectionCMarks} Marks)
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 mb-5">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Class / Grade {editingTest ? '(Locked while editing)' : ''}
            </label>
            <select
              value={effectiveLockedGrade ?? grade}
              disabled={Boolean(effectiveLockedGrade) || Boolean(editingTest)}
              onChange={(e) => {
                if (effectiveLockedGrade || editingTest) return;
                const nextGrade = e.target.value as GradeLevel;
                setGrade(nextGrade);
                setAllowedGrades([nextGrade]);
                setSelectedChapters([]);
                setTopic('');
                applyPatternToForm(board, nextGrade, subject, patternMode);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-700"
            >
              {(effectiveLockedGrade ? [effectiveLockedGrade] : editionGrades).map((g) => (
                <option key={g} value={g}>
                  {GRADE_LABELS[g]}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Subject {editingTest ? '(Locked while editing)' : ''}
            </label>
            <select
              value={subject}
              disabled={Boolean(editingTest)}
              onChange={(e) => {
                if (editingTest) return;
                const nextSubject = e.target.value as SubjectName;
                setSubject(nextSubject);
                setSelectedChapters([]);
                setTopic('');
                applyPatternToForm(board, grade, nextSubject, patternMode);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-700"
            >
              {SUBJECT_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.subjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Difficulty Tier
            </label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as DifficultyTier)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              MCQs (Up to 200)
            </label>
            <input
              type="number"
              min={0}
              max={200}
              value={questionCount}
              onChange={(e) => {
                if (e.target.value === '') {
                  setQuestionCount(0);
                  return;
                }
                const val = Number(e.target.value);
                setQuestionCount(Number.isNaN(val) ? 0 : Math.min(200, Math.max(0, Math.floor(val))));
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Short Questions (Up to 50)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              value={shortQuestionCount}
              onChange={(e) => {
                if (e.target.value === '') {
                  setShortQuestionCount(0);
                  return;
                }
                const val = Number(e.target.value);
                setShortQuestionCount(Number.isNaN(val) ? 0 : Math.min(50, Math.max(0, Math.floor(val))));
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Long Questions (Up to 25)
            </label>
            <input
              type="number"
              min={0}
              max={25}
              value={longQuestionCount}
              onChange={(e) => {
                if (e.target.value === '') {
                  setLongQuestionCount(0);
                  setLongMarksList(undefined);
                  return;
                }
                const val = Number(e.target.value);
                setLongQuestionCount(Number.isNaN(val) ? 0 : Math.min(25, Math.max(0, Math.floor(val))));
                setLongMarksList(undefined);
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            />
          </div>
        </div>

        {/* Official FBISE Assessment Framework Compliance Notice */}
        {board === 'fbise_nbf' && exclusionProfile && (
          <div className="mb-5 p-3 rounded-lg bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-950 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-emerald-900">
                FBISE Official Assessment Framework Active ({grade} {subject})
              </div>
              {excludedWholeChapterCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextVal = !includePbaChapters;
                    setIncludePbaChapters(nextVal);
                    if (!nextVal) {
                      setSelectedChapters((prev) =>
                        prev.filter((ch) => !isFbiseExcludedChapter(board, grade, subject, ch)),
                      );
                    }
                  }}
                  className="text-[11px] font-semibold text-emerald-800 bg-white hover:bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded cursor-pointer transition-colors"
                >
                  {includePbaChapters
                    ? `Hide ${excludedWholeChapterCount} Lab/PBA-Only Units`
                    : `Show ${excludedWholeChapterCount} Lab/PBA-Only Units`}
                </button>
              )}
            </div>
            <p className="text-[11px] text-emerald-900 leading-relaxed">
              Only <strong>Summative for Written Theory</strong> SLOs are included. Formative &amp; Practical-Only (PBA / Domain N/G/X) topics are automatically excluded from generated MCQs &amp; subjective questions.
              {excludedWholeChapterCount > 0 && !includePbaChapters && (
                <span>
                  {' '}
                  Excluded non-exam units hidden from theory list:{' '}
                  <strong>{exclusionProfile.excludedWholeChapters.join(', ')}</strong>.
                </span>
              )}
            </p>
          </div>
        )}

        {/* Multi-Chapter Selector */}
        <div className="mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-semibold text-slate-700">
              {activeBoardMeta.shortLabel} · {grade} {subject} Chapters ({board === 'punjab_ptb' ? 'PTB / PCTB Textbook Units' : 'NBF Written Theory Units'} — click to select)
              {selectedChapters.length > 0 && (
                <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold tabular-nums">
                  {selectedChapters.length} Selected
                </span>
              )}
            </label>
            <div className="flex items-center gap-3">
              {selectedChapters.length < visibleChapters.length && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChapters([...visibleChapters]);
                    setTopic(
                      excludedWholeChapterCount > 0 && !includePbaChapters
                        ? `All ${visibleChapters.length} Summative Theory Chapters`
                        : `All ${visibleChapters.length} Chapters (Full Book)`,
                    );
                  }}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Select All
                </button>
              )}
              {(selectedChapters.length > 0 || topic) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedChapters([]);
                    setTopic('');
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  Clear (Full Syllabus)
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {visibleChapters.map((ch) => {
              const originalIdx = chaptersForSelection.indexOf(ch);
              const selected = selectedChapters.includes(ch);
              const isPbaOnlyUnit = isFbiseExcludedChapter(board, grade, subject, ch);
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    const isAlreadySelected = selectedChapters.includes(ch);
                    const nextSelected = isAlreadySelected
                      ? selectedChapters.filter((item) => item !== ch)
                      : visibleChapters.filter(
                          (item) => item === ch || selectedChapters.includes(item),
                        );
                    setSelectedChapters(nextSelected);
                    if (nextSelected.length === 0) {
                      setTopic('');
                    } else if (nextSelected.length === visibleChapters.length) {
                      setTopic(
                        excludedWholeChapterCount > 0 && !includePbaChapters
                          ? `All ${visibleChapters.length} Summative Theory Chapters`
                          : `All ${visibleChapters.length} Chapters (Full Book)`,
                      );
                    } else {
                      const formatted = nextSelected
                        .map((item) => `Ch ${chaptersForSelection.indexOf(item) + 1}: ${item}`)
                        .join(', ');
                      if (formatted.length <= MAX_TOPIC_LENGTH) {
                        setTopic(formatted);
                      } else {
                        const shortNums = nextSelected
                          .map((item) => `Ch ${chaptersForSelection.indexOf(item) + 1}`)
                          .join(', ');
                        const combined = `${shortNums} (${nextSelected.join(', ')})`;
                        setTopic(combined.slice(0, MAX_TOPIC_LENGTH));
                      }
                    }
                  }}
                  aria-pressed={selected}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    selected
                      ? 'bg-blue-700 border-blue-700 text-white shadow-xs'
                      : isPbaOnlyUnit
                        ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {selected && <Check className="w-3 h-3 shrink-0" />}
                  <span>
                    Ch {originalIdx + 1}: {ch}
                    {isPbaOnlyUnit ? ' (PBA/Formative)' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Selected Chapters / Custom Topic Focus
            </label>
            <input
              type="text"
              maxLength={MAX_TOPIC_LENGTH}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={`Full ${grade} ${subject} syllabus or click chapters above...`}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Marks per MCQ
            </label>
            <select
              value={marksPerQuestion}
              onChange={(e) => setMarksPerQuestion(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            >
              <option value={0.5}>0.5 Mark / MCQ</option>
              <option value={0.75}>0.75 Mark / MCQ</option>
              <option value={1}>1 Mark / MCQ</option>
              <option value={1.5}>1.5 Marks / MCQ</option>
              <option value={2}>2 Marks / MCQ</option>
              <option value={3}>3 Marks / MCQ</option>
              <option value={5}>5 Marks / MCQ</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Time Limit (Minutes) · Total: {plannedTotalMarks} Marks
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 15)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
            />
          </div>
        </div>

        {(shortQuestionCount > 0 || longQuestionCount > 0) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5 p-4 bg-blue-50/60 border border-blue-200/80 rounded-lg">
            {shortQuestionCount > 0 && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Marks per Short Question ({shortQuestionCount} × {marksPerShort} = {shortQuestionCount * marksPerShort} Marks)
                  </label>
                  <select
                    value={marksPerShort}
                    onChange={(e) => setMarksPerShort(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                  >
                    <option value={2}>2 Marks / Short Q</option>
                    <option value={3}>3 Marks / Short Q</option>
                    <option value={4}>4 Marks / Short Q</option>
                    <option value={5}>5 Marks / Short Q</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-teal-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeShortOr}
                    onChange={(e) => setIncludeShortOr(e.target.checked)}
                    className="w-4 h-4 accent-teal-700"
                  />
                  Include &ldquo;OR&rdquo; Choice on Short Questions (Ya Yeh / Ya Woh)
                </label>

                <input
                  type="text"
                  maxLength={200}
                  value={shortChoiceNote}
                  onChange={(e) => setShortChoiceNote(e.target.value)}
                  placeholder="Optional note (e.g. Attempt any 6 out of 9 short questions)"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {longQuestionCount > 0 && (
              <div className="space-y-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Marks per Long Question (
                    {activeLongMarksList
                      ? `${activeLongMarksList.join(' + ')} = ${plannedLongTotalMarks} Marks`
                      : `${longQuestionCount} × ${marksPerLong} = ${plannedLongTotalMarks} Marks`}
                    )
                  </label>
                  <select
                    value={marksPerLong}
                    onChange={(e) => {
                      setMarksPerLong(Number(e.target.value));
                      setLongMarksList(undefined);
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
                  >
                    <option value={5}>5 Marks / Long Q</option>
                    <option value={6}>6 Marks / Long Q</option>
                    <option value={7}>7 Marks / Long Q</option>
                    <option value={8}>8 Marks / Long Q</option>
                    <option value={10}>10 Marks / Long Q</option>
                    <option value={11}>11 Marks / Long Q</option>
                    <option value={12}>12 Marks / Long Q</option>
                    <option value={13}>13 Marks / Long Q</option>
                    <option value={15}>15 Marks / Long Q</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-indigo-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLongOr}
                    onChange={(e) => setIncludeLongOr(e.target.checked)}
                    className="w-4 h-4 accent-indigo-700"
                  />
                  Include &ldquo;OR&rdquo; Choice on Long Questions (Ya Yeh / Ya Woh)
                </label>

                <input
                  type="text"
                  maxLength={200}
                  value={longChoiceNote}
                  onChange={(e) => setLongChoiceNote(e.target.value)}
                  placeholder="Optional note (e.g. Attempt any 3 long questions)"
                  className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}
          </div>
        )}

        {/* Paper Header Metadata (First-Page Logo Style, School Name, Exam Term/Type, Paper Date) */}
        <div className="mb-5 pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-slate-700">
              First-Page Logo / Header Style &amp; Details (Same Pattern — Only Header / Logo Changes)
            </label>
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => {
                  setPaperHeaderStyle('fbise_official');
                  if (examLabel === 'Pre-Board Examination (Cold & Warm Region)') {
                    setExamLabel('');
                  }
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  paperHeaderStyle === 'fbise_official'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {board === 'punjab_ptb' ? 'Punjab Board Official (OMR)' : 'FBISE Official Header'}
              </button>
              {board !== 'punjab_ptb' && activeBoardEdition !== 'punjab_ptb' && (
                <button
                  type="button"
                  onClick={() => {
                    setPaperHeaderStyle('apsacs_official');
                    if (!examLabel.trim()) {
                      setExamLabel('Pre-Board Examination (Cold & Warm Region)');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    paperHeaderStyle === 'apsacs_official'
                      ? 'bg-emerald-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  APSACS Monogram &amp; First Page
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPaperHeaderStyle('standard');
                  if (examLabel === 'Pre-Board Examination (Cold & Warm Region)') {
                    setExamLabel('');
                  }
                }}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  paperHeaderStyle === 'standard'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Standard School Header
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                {paperHeaderStyle === 'apsacs_official' ? 'APSACS Campus / System Name' : 'School / Academy Name'}
              </label>
              <input
                type="text"
                maxLength={140}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder={
                  paperHeaderStyle === 'apsacs_official'
                    ? 'Army Public Schools & Colleges System'
                    : 'e.g. City Grammar High School'
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Paper / Exam Type (Term, Send-Up, Test)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      examLabelInputRef.current?.focus();
                      examLabelInputRef.current?.select();
                    }}
                    className="text-[11px] font-semibold text-blue-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>
                  {examLabel && (
                    <button
                      type="button"
                      onClick={() => {
                        setExamLabel('');
                        examLabelInputRef.current?.focus();
                      }}
                      className="text-[11px] font-medium text-slate-500 hover:text-red-600 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <input
                ref={examLabelInputRef}
                type="text"
                maxLength={80}
                list="exam-type-presets-list"
                value={examLabel}
                onChange={(e) => setExamLabel(e.target.value)}
                placeholder="Type or edit any Exam / Test name..."
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <datalist id="exam-type-presets-list">
                {EXAM_TYPE_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
              <div className="flex flex-wrap gap-1 mt-1.5">
                {['First Term', 'Second Term', 'Send-Up', 'Pre-Board', 'Monthly Assessment'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setExamLabel(tag)}
                    className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer transition-colors ${
                      examLabel === tag
                        ? 'bg-blue-700 border-blue-700 text-white font-medium'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    examLabelInputRef.current?.focus();
                    examLabelInputRef.current?.select();
                  }}
                  className="px-2 py-0.5 text-[11px] rounded border border-blue-300 bg-blue-50 text-blue-800 hover:bg-blue-100 font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  Custom / Edit
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-[11px] font-semibold text-slate-600">
                  Paper Date
                </label>
                <button
                  type="button"
                  onClick={() => setPaperDate(new Date().toISOString().slice(0, 10))}
                  className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  Today
                </button>
              </div>
              <input
                type="date"
                value={paperDate}
                onChange={(e) => setPaperDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Student Class Permission, Scheduled Window & Admin Delivery Override */}
        <div className="space-y-4 mb-5 pt-4 border-t border-slate-100">
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publishToStudents}
                  onChange={(e) => setPublishToStudents(e.target.checked)}
                  className="w-4 h-4 accent-blue-700"
                />
                Allow Students in Permitted Class(es) to See &amp; Attempt This Paper Online
              </label>
              <span className="text-[11px] font-medium text-slate-500">
                {publishToStudents
                  ? 'Visible only to selected classes during the scheduled window'
                  : 'Paused / Print-Only (completely hidden from student login)'}
              </span>
            </div>

            {publishToStudents && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-[11px] font-semibold text-slate-700 mr-1">
                  Permitted Classes:
                </span>
                {(effectiveLockedGrade ? [effectiveLockedGrade] : editionGrades).map((g) => {
                  const checked = effectiveLockedGrade ? g === effectiveLockedGrade : allowedGrades.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      disabled={Boolean(effectiveLockedGrade)}
                      onClick={() => {
                        if (effectiveLockedGrade) return;
                        setAllowedGrades((prev) => {
                          if (prev.includes(g)) {
                            return prev.length > 1 ? prev.filter((item) => item !== g) : prev;
                          }
                          return [...prev, g];
                        });
                      }}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer disabled:cursor-default transition-colors inline-flex items-center gap-1 ${
                        checked
                          ? 'bg-blue-700 border-blue-700 text-white'
                          : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                      {GRADE_LABELS[g]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Paper Start Date &amp; Time
                </label>
                {scheduledReleaseAt && (
                  <button
                    type="button"
                    onClick={() => setScheduledReleaseAt('')}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Start Now
                  </button>
                )}
              </div>
              <input
                type="datetime-local"
                value={scheduledReleaseAt}
                onChange={(e) => setScheduledReleaseAt(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                {scheduledReleaseAt
                  ? `Unlocks at ${new Date(scheduledReleaseAt).toLocaleString()}.`
                  : 'Leave blank to unlock immediately upon publishing.'}
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Paper End / Closing Time (Auto-Hide)
                </label>
                {scheduledEndAt && (
                  <button
                    type="button"
                    onClick={() => setScheduledEndAt('')}
                    className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <input
                type="datetime-local"
                value={scheduledEndAt}
                onChange={(e) => setScheduledEndAt(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="flex flex-wrap gap-1 mt-1.5">
                {[
                  { label: `+${durationMinutes}m`, mins: durationMinutes },
                  { label: '+1 Hr', mins: 60 },
                  { label: '+3 Hrs', mins: 180 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      const base = scheduledReleaseAt ? new Date(scheduledReleaseAt) : new Date();
                      const baseMs = Number.isNaN(base.getTime()) ? Date.now() : base.getTime();
                      const end = new Date(baseMs + preset.mins * 60_000);
                      const pad = (n: number) => String(n).padStart(2, '0');
                      setScheduledEndAt(
                        `${end.getFullYear()}-${pad(end.getMonth() + 1)}-${pad(end.getDate())}T${pad(end.getHours())}:${pad(end.getMinutes())}`,
                      );
                    }}
                    className="px-2 py-0.5 text-[10.5px] font-semibold bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 border border-slate-200 rounded cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const base = scheduledReleaseAt ? new Date(scheduledReleaseAt) : new Date();
                    const d = Number.isNaN(base.getTime()) ? new Date() : base;
                    const pad = (n: number) => String(n).padStart(2, '0');
                    setScheduledEndAt(
                      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`,
                    );
                  }}
                  className="px-2 py-0.5 text-[10.5px] font-semibold bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-800 border border-slate-200 rounded cursor-pointer"
                >
                  Today 11:59 PM
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                {scheduledEndAt
                  ? `Auto-hides from students after ${new Date(scheduledEndAt).toLocaleString()}.`
                  : 'If left blank: scheduled papers auto-close after Start + Duration, and immediate papers auto-close after 12 hours.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Result &amp; Answer Check Mode
              </label>
              <select
                value={deliveryMode}
                disabled={Boolean(editingTest)}
                onChange={(e) => setDeliveryMode(e.target.value as TestDeliveryOverride)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-100 disabled:text-slate-600"
              >
                <option value="inherit">
                  Follow Global Admin Setting ({getResultModeShortLabel(systemSettings.resultMode)})
                </option>
                <option value="instant">Option 1: Instant Result (After Submit)</option>
                <option value="admin_review">Option 2: Admin Controlled Release (Later)</option>
                <option value="instant_per_question">
                  Option 3: Live Check on Next (Red Wrong / Green Right)
                </option>
              </select>
              <p className="text-[11px] text-slate-500 mt-1">
                {effectiveResolvedMode === 'instant_per_question'
                  ? 'Pressing Next locks each MCQ and shows Red (Wrong) / Green (Right) immediately; wrong picks stay wrong in final score.'
                  : effectiveResolvedMode === 'admin_review'
                    ? 'Scores stay held until Admin/Teacher releases results.'
                    : 'Final score and status appear right after submitting the test.'}
              </p>
            </div>
          </div>

          {/* Negative Marking Configuration */}
          <div className={`p-3.5 rounded-lg border transition-colors ${negativeMarking ? 'bg-rose-50/70 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Negative Marking on Wrong MCQ Answers (Publish Option)
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                  {negativeMarking ? (
                    <>
                      <strong className="text-emerald-700">Correct: +{marksPerQuestion}</strong> ·{' '}
                      <strong className="text-rose-700">Wrong: -{negativeMarksPerWrong}</strong> ·{' '}
                      <strong className="text-slate-700">Unanswered: 0</strong>{' '}
                      <span className="text-slate-500">
                        (e.g. 25 Right + 25 Wrong = {Math.round((25 * marksPerQuestion - 25 * negativeMarksPerWrong) * 100) / 100} Marks)
                      </span>
                    </>
                  ) : (
                    <>No marks deducted for wrong answers (Correct: +{marksPerQuestion}, Wrong: 0, Skipped: 0).</>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="inline-flex p-0.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setNegativeMarking(false)}
                    className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                      !negativeMarking
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    No Negative Marking
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNegativeMarking(true);
                      if (negativeMarksPerWrong <= 0) setNegativeMarksPerWrong(1);
                    }}
                    className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                      negativeMarking
                        ? 'bg-rose-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Yes (−{negativeMarksPerWrong}/Wrong)
                  </button>
                </div>

                {negativeMarking && (
                  <select
                    value={negativeMarksPerWrong}
                    onChange={(e) => setNegativeMarksPerWrong(Number(e.target.value))}
                    aria-label="Negative marks deducted per wrong MCQ"
                    className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-rose-300 text-rose-900 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 tabular-nums"
                  >
                    <option value={0.25}>-0.25 / Wrong</option>
                    <option value={0.5}>-0.5 / Wrong</option>
                    <option value={1}>-1 / Wrong (Standard)</option>
                    <option value={2}>-2 / Wrong</option>
                  </select>
                )}
              </div>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800">
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerate()}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${generating ? 'animate-spin' : ''}`} />
            {generating
              ? generationProgress || `Generating ${subject} Paper...`
              : generateButtonSummary}
          </button>

          <button
            type="button"
            onClick={() => handleAddManualQuestion()}
            className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add MCQ
          </button>

          <button
            type="button"
            onClick={() => handleAddManualShortQuestion()}
            className="px-4 py-2.5 text-sm font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Short Q
          </button>

          <button
            type="button"
            onClick={() => handleAddManualLongQuestion()}
            className="px-4 py-2.5 text-sm font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Long Q
          </button>
        </div>
      </div>

      {/* Generated Question Review & Publish Form */}
      {hasAnyPaperContent && (
        <form onSubmit={handlePublish} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="px-3.5 py-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-blue-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              <strong>Review &amp; Edit Before Saving:</strong> Edit any question directly, click <strong>Replace with AI</strong> to swap it, click <strong>+ Add</strong> to insert a new question right below, or click <strong>Remove</strong>.
            </span>
          </div>

          {lastRemovedItem && (
            <div className="px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>{lastRemovedItem.label} removed.</strong> You can restore it or click <strong>+ Add</strong> inside any section to add a new question.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUndoRemove}
                  className="px-2.5 py-1 font-semibold bg-white border border-amber-400 text-amber-900 hover:bg-amber-100 rounded cursor-pointer"
                >
                  Undo Remove
                </button>
                <button
                  type="button"
                  onClick={() => setLastRemovedItem(null)}
                  className="text-amber-700 hover:text-amber-950 p-1 cursor-pointer"
                  aria-label="Dismiss notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-slate-200">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Paper / Assessment Title
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {editingTest && (
                <button
                  type="button"
                  onClick={() => {
                    loadedEditIdRef.current = null;
                    setQuestions([]);
                    setShortQuestions([]);
                    setLongQuestions([]);
                    setTitle('');
                    setErrorMsg(null);
                    onCancelEdit?.();
                  }}
                  className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}

              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowFourSetsModal(true)}
                  className="px-4 py-2.5 text-sm font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Layers className="w-4 h-4" />
                  4 MCQ Sets (A / B / C / D)
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPrintModal(true)}
                className="px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print / Export Paper
              </button>

              <button
                type="submit"
                disabled={publishing}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                {publishing
                  ? editingTest
                    ? 'Saving Changes...'
                    : 'Publishing...'
                  : editingTest
                    ? `Save Updated Paper (${publishButtonSummary})`
                    : `Publish Paper (${publishButtonSummary})`}
              </button>
            </div>
          </div>

          {questions.length > 0 && (
            <div className={`px-4 py-3 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${negativeMarking ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
              <div className="text-xs">
                <span className="font-bold text-slate-900">Negative Marking Setting Before Publishing: </span>
                <span className="text-slate-700 tabular-nums">
                  {negativeMarking
                    ? `Enabled (+${marksPerQuestion} Right, -${negativeMarksPerWrong} Wrong, 0 Skipped — 25 Right + 25 Wrong = ${Math.round((25 * marksPerQuestion - 25 * negativeMarksPerWrong) * 100) / 100})`
                    : `Disabled (+${marksPerQuestion} Right, 0 Wrong, 0 Skipped)`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setNegativeMarking(false)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                    !negativeMarking
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  No Negative Marking
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNegativeMarking(true);
                    if (negativeMarksPerWrong <= 0) setNegativeMarksPerWrong(1);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md border cursor-pointer ${
                    negativeMarking
                      ? 'bg-rose-700 border-rose-700 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-rose-50'
                  }`}
                >
                  Apply Negative (-{negativeMarksPerWrong}/Wrong)
                </button>
                {negativeMarking && (
                  <select
                    value={negativeMarksPerWrong}
                    onChange={(e) => setNegativeMarksPerWrong(Number(e.target.value))}
                    aria-label="Penalty per wrong answer"
                    className="px-2 py-1 text-xs font-semibold bg-white border border-rose-300 text-rose-900 rounded-md tabular-nums"
                  >
                    <option value={0.25}>-0.25</option>
                    <option value={0.5}>-0.5</option>
                    <option value={1}>-1</option>
                    <option value={2}>-2</option>
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Section A: MCQs */}
          {questions.length > 0 && (() => {
            const totalScenQuestions = questions.filter((item) => Boolean((item.scenarioText ?? '').trim())).length;
            const totalGeneralQuestions = questions.length - totalScenQuestions;
            let scenarioCounter = 0;

            return (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-700">
                    Section A — Multiple Choice Questions ({questions.length})
                  </h3>
                  {totalScenQuestions > 0 && (
                    <span className="text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 px-2.5 py-1 rounded-md tabular-nums">
                      {totalGeneralQuestions} General + {totalScenQuestions} Scenario-Based
                    </span>
                  )}
                </div>
                <div className="space-y-5">
                  {questions.map((q, qIdx) => {
                    const scenText = (q.scenarioText ?? '').trim();
                    const prevScenText = qIdx > 0 ? (questions[qIdx - 1]?.scenarioText ?? '').trim() : '';
                    const scenKey = (q.scenarioId ?? '').trim() || scenText;
                    const prevScenKey =
                      qIdx > 0
                        ? (questions[qIdx - 1]?.scenarioId ?? '').trim() || prevScenText
                        : '';
                    const isScenarioStart = Boolean(scenText) && (qIdx === 0 || scenKey !== prevScenKey);

                    const nextQ = qIdx + 1 < questions.length ? questions[qIdx + 1] : undefined;
                    const nextScenKey = nextQ
                      ? (nextQ.scenarioId ?? '').trim() || (nextQ.scenarioText ?? '').trim()
                      : '';
                    const isScenarioEnd = Boolean(scenText) && scenKey !== nextScenKey;

                    let scenarioEndIdx = qIdx;
                    let currentScenarioNum = 0;
                    if (isScenarioStart) {
                      scenarioCounter += 1;
                      currentScenarioNum = scenarioCounter;
                      while (scenarioEndIdx + 1 < questions.length) {
                        const candidateQ = questions[scenarioEndIdx + 1];
                        const candidateKey =
                          (candidateQ?.scenarioId ?? '').trim() || (candidateQ?.scenarioText ?? '').trim();
                        if (candidateKey === scenKey) {
                          scenarioEndIdx += 1;
                        } else {
                          break;
                        }
                      }
                    }

                    const scenarioAddKey = `scen:${scenKey || qIdx}`;

                    return (
                      <React.Fragment key={qIdx}>
                        {isScenarioStart && (
                          <div className="p-4 bg-indigo-50/70 border-2 border-indigo-300 rounded-xl space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">
                                Scenario {currentScenarioNum} — Linked MCQs (Q.{qIdx + 1} to Q.{scenarioEndIdx + 1})
                              </span>
                              <input
                                type="text"
                                maxLength={160}
                                value={q.scenarioTitle ?? ''}
                                onChange={(e) =>
                                  handleUpdateScenarioGroup(qIdx, { scenarioTitle: e.target.value })
                                }
                                placeholder={`Scenario ${currentScenarioNum} Title...`}
                                className="sm:w-72 px-2.5 py-1 text-xs font-semibold bg-white border border-indigo-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600 text-indigo-950"
                              />
                            </div>
                            <textarea
                              rows={3}
                              value={q.scenarioText ?? ''}
                              onChange={(e) =>
                                handleUpdateScenarioGroup(qIdx, { scenarioText: e.target.value })
                              }
                              placeholder="Enter scenario / case-study passage shared across these linked MCQs..."
                              className="w-full px-3 py-2 text-sm bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 text-slate-900"
                            />
                          </div>
                        )}
                        <div
                          className={`p-4 border rounded-lg space-y-3 ${
                            scenText
                              ? 'bg-indigo-50/25 border-indigo-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                              <span className="font-semibold text-slate-900">MCQ {qIdx + 1}</span>
                              <span aria-hidden="true">·</span>
                              <span>{q.topicTag || subject}</span>
                              {scenText && (
                                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-indigo-100 text-indigo-800 rounded">
                                  Scenario MCQ
                                </span>
                              )}
                            </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={replacingTarget !== null || addingTarget !== null || generating}
                          onClick={() => void handleRegenerateSingleItem('mcq', qIdx)}
                          className="text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 disabled:opacity-50 px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${
                              replacingTarget?.type === 'mcq' && replacingTarget.index === qIdx
                                ? 'animate-spin'
                                : ''
                            }`}
                          />
                          {replacingTarget?.type === 'mcq' && replacingTarget.index === qIdx
                            ? 'Replacing...'
                            : 'Replace with AI'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddManualQuestion(qIdx)}
                          title="Insert a new MCQ directly below"
                          className="text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 hover:bg-emerald-50 px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveQuestion(qIdx)}
                          className="text-xs text-red-600 hover:text-red-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={2}
                      required
                      value={q.prompt}
                      onChange={(e) => handleUpdateQuestion(qIdx, { prompt: e.target.value })}
                      placeholder="Enter question stem..."
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, optIdx) => {
                        const letter = String.fromCharCode(65 + optIdx);
                        const isCorrect = q.correctIndex === optIdx;
                        return (
                          <div
                            key={optIdx}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${
                              isCorrect
                                ? 'bg-emerald-50 border-emerald-300'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`correct-${qIdx}`}
                              checked={isCorrect}
                              onChange={() => handleUpdateQuestion(qIdx, { correctIndex: optIdx })}
                              title={`Mark option ${letter} as correct`}
                              className="accent-emerald-700 cursor-pointer"
                            />
                            <span className="text-xs font-mono font-semibold text-slate-500">
                              {letter}.
                            </span>
                            <input
                              type="text"
                              required
                              value={opt}
                              onChange={(e) => handleUpdateOption(qIdx, optIdx, e.target.value)}
                              placeholder={`Option ${letter}`}
                              className="flex-1 text-sm bg-transparent focus:outline-none text-slate-900"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      value={q.explanation}
                      onChange={(e) => handleUpdateQuestion(qIdx, { explanation: e.target.value })}
                      placeholder="Explanation shown when results are released..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 text-slate-700"
                    />
                  </div>
                        {isScenarioEnd && (
                          <div className="flex flex-wrap items-center justify-end gap-2 px-3 py-2 bg-indigo-50/50 border border-dashed border-indigo-300 rounded-lg">
                            <span className="text-xs text-indigo-900 font-medium mr-auto">
                              Need another MCQ in Scenario {scenarioCounter}?
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleAddManualQuestion(qIdx, {
                                  scenarioId: q.scenarioId || scenKey,
                                  scenarioTitle: q.scenarioTitle,
                                  scenarioText: q.scenarioText,
                                })
                              }
                              className="text-xs font-semibold text-indigo-900 bg-white border border-indigo-300 hover:bg-indigo-100 px-3 py-1.5 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Add Blank to Scenario {scenarioCounter}
                            </button>
                            <button
                              type="button"
                              disabled={addingTarget !== null || replacingTarget !== null || generating}
                              onClick={() =>
                                void handleAddAiQuestion('scenario_mcq', {
                                  insertAfterIdx: qIdx,
                                  targetKey: scenarioAddKey,
                                  scenarioId: q.scenarioId || scenKey,
                                  scenarioTitle: q.scenarioTitle,
                                  scenarioText: q.scenarioText,
                                })
                              }
                              className="text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 px-3 py-1.5 rounded-md inline-flex items-center gap-1 cursor-pointer"
                            >
                              {addingTarget === scenarioAddKey ? (
                                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              {addingTarget === scenarioAddKey
                                ? 'Generating...'
                                : `AI Add 1 to Scenario ${scenarioCounter}`}
                            </button>
                          </div>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <span className="text-xs text-slate-500">
                    Section A total: <strong className="text-slate-800">{questions.length} MCQs</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAddManualQuestion()}
                      className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Blank MCQ
                    </button>
                    <button
                      type="button"
                      disabled={addingTarget !== null || replacingTarget !== null || generating}
                      onClick={() => void handleAddAiQuestion('general_mcq')}
                      className="text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      {addingTarget === 'general_mcq' ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      {addingTarget === 'general_mcq' ? 'Generating MCQ...' : 'AI Add 1 MCQ'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Section B: Short Questions */}
          {shortQuestions.length > 0 && (
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-teal-800">
                  Question {questions.length > 0 ? 2 : 1} — Short Answer Questions ({shortQuestions.length})
                </h3>
                <input
                  type="text"
                  maxLength={200}
                  value={shortChoiceNote}
                  onChange={(e) => setShortChoiceNote(e.target.value)}
                  placeholder="Optional instruction (e.g. Attempt any 6 out of 9)..."
                  className="sm:w-80 px-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="space-y-4">
                {shortQuestions.map((sq, idx) => {
                  const hasOr = sq.orPrompt !== undefined;
                  return (
                    <div
                      key={idx}
                      className="p-4 bg-teal-50/40 border border-teal-200 rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                          <span className="font-semibold text-teal-900">Short Part {idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span>{sq.topicTag || subject}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateShortQuestion(idx, {
                                orPrompt: hasOr ? undefined : '',
                                orSuggestedAnswer: hasOr ? undefined : '',
                              })
                            }
                            className={`text-xs font-semibold px-2.5 py-1 rounded border cursor-pointer ${
                              hasOr
                                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-white border-teal-300 text-teal-800 hover:bg-teal-50'
                            }`}
                          >
                            {hasOr ? 'Remove "OR"' : '+ Add "OR" Choice'}
                          </button>
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                            <span>Marks:</span>
                            <input
                              type="number"
                              min={1}
                              max={10}
                              step={0.5}
                              value={sq.marks}
                              onChange={(e) =>
                                handleUpdateShortQuestion(idx, {
                                  marks: Math.max(1, Math.min(10, Number(e.target.value) || 3)),
                                })
                              }
                              className="w-16 px-2 py-1 text-xs bg-white border border-slate-300 rounded tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={replacingTarget !== null || addingTarget !== null || generating}
                            onClick={() => void handleRegenerateSingleItem('short', idx)}
                            className="text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 disabled:opacity-50 px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${
                                replacingTarget?.type === 'short' && replacingTarget.index === idx
                                  ? 'animate-spin'
                                  : ''
                              }`}
                            />
                            {replacingTarget?.type === 'short' && replacingTarget.index === idx
                              ? 'Replacing...'
                              : 'Replace with AI'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddManualShortQuestion(idx)}
                            title="Insert a new Short Question directly below"
                            className="text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 hover:bg-emerald-50 px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveShortQuestion(idx)}
                            className="text-xs text-red-600 hover:text-red-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        required
                        value={sq.prompt}
                        onChange={(e) => handleUpdateShortQuestion(idx, { prompt: e.target.value })}
                        placeholder="Enter short question prompt..."
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />

                      <textarea
                        rows={2}
                        value={sq.suggestedAnswer}
                        onChange={(e) =>
                          handleUpdateShortQuestion(idx, { suggestedAnswer: e.target.value })
                        }
                        placeholder="Model short answer / marking key (optional)..."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 text-slate-700"
                      />

                      {hasOr && (
                        <div className="pt-2 border-t border-teal-200/80 space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-widest text-teal-800">
                            — OR (Alternative Question) —
                          </div>
                          <textarea
                            rows={2}
                            value={sq.orPrompt ?? ''}
                            onChange={(e) => handleUpdateShortQuestion(idx, { orPrompt: e.target.value })}
                            placeholder="Enter alternative OR short question prompt..."
                            className="w-full px-3 py-2 text-sm bg-white border border-teal-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                          />
                          <textarea
                            rows={2}
                            value={sq.orSuggestedAnswer ?? ''}
                            onChange={(e) =>
                              handleUpdateShortQuestion(idx, { orSuggestedAnswer: e.target.value })
                            }
                            placeholder="Model answer for OR alternative (optional)..."
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-600 text-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-teal-200/70">
                <span className="text-xs text-slate-500">
                  Short section total: <strong className="text-teal-900">{shortQuestions.length} parts</strong>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddManualShortQuestion()}
                    className="text-xs font-semibold text-teal-900 bg-teal-50 border border-teal-300 hover:bg-teal-100 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Blank Short Q
                  </button>
                  <button
                    type="button"
                    disabled={addingTarget !== null || replacingTarget !== null || generating}
                    onClick={() => void handleAddAiQuestion('short')}
                    className="text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    {addingTarget === 'short' ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    {addingTarget === 'short' ? 'Generating Short Q...' : 'AI Add 1 Short Q'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Section C: Long Questions */}
          {longQuestions.length > 0 && (
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-indigo-800">
                  Question {(questions.length > 0 ? 1 : 0) + (shortQuestions.length > 0 ? 1 : 0) + 1} — Long / Descriptive Questions ({longQuestions.length})
                </h3>
                <input
                  type="text"
                  maxLength={200}
                  value={longChoiceNote}
                  onChange={(e) => setLongChoiceNote(e.target.value)}
                  placeholder="Optional instruction (e.g. Attempt any 3 long questions)..."
                  className="sm:w-80 px-2.5 py-1 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
              </div>
              <div className="space-y-4">
                {longQuestions.map((lq, idx) => {
                  const hasOr = lq.orPrompt !== undefined;
                  return (
                    <div
                      key={idx}
                      className="p-4 bg-indigo-50/40 border border-indigo-200 rounded-lg space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums">
                          <span className="font-semibold text-indigo-900">Long Part {idx + 1}</span>
                          <span aria-hidden="true">·</span>
                          <span>{lq.topicTag || subject}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateLongQuestion(idx, {
                                orPrompt: hasOr ? undefined : '',
                                orSuggestedAnswer: hasOr ? undefined : '',
                              })
                            }
                            className={`text-xs font-semibold px-2.5 py-1 rounded border cursor-pointer ${
                              hasOr
                                ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-white border-indigo-300 text-indigo-800 hover:bg-indigo-50'
                            }`}
                          >
                            {hasOr ? 'Remove "OR"' : '+ Add "OR" Choice'}
                          </button>
                          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                            <span>Marks:</span>
                            <input
                              type="number"
                              min={1}
                              max={25}
                              step={0.5}
                              value={lq.marks}
                              onChange={(e) =>
                                handleUpdateLongQuestion(idx, {
                                  marks: Math.max(1, Math.min(25, Number(e.target.value) || 8)),
                                })
                              }
                              className="w-16 px-2 py-1 text-xs bg-white border border-slate-300 rounded tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            disabled={replacingTarget !== null || addingTarget !== null || generating}
                            onClick={() => void handleRegenerateSingleItem('long', idx)}
                            className="text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 disabled:opacity-50 px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${
                                replacingTarget?.type === 'long' && replacingTarget.index === idx
                                  ? 'animate-spin'
                                  : ''
                              }`}
                            />
                            {replacingTarget?.type === 'long' && replacingTarget.index === idx
                              ? 'Replacing...'
                              : 'Replace with AI'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddManualLongQuestion(idx)}
                            title="Insert a new Long Question directly below"
                            className="text-xs font-semibold text-emerald-700 bg-white border border-emerald-200 hover:bg-emerald-50 px-2.5 py-1 rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveLongQuestion(idx)}
                            className="text-xs text-red-600 hover:text-red-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={3}
                        required
                        value={lq.prompt}
                        onChange={(e) => handleUpdateLongQuestion(idx, { prompt: e.target.value })}
                        placeholder="Enter long / descriptive question prompt..."
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />

                      <textarea
                        rows={3}
                        value={lq.suggestedAnswer}
                        onChange={(e) =>
                          handleUpdateLongQuestion(idx, { suggestedAnswer: e.target.value })
                        }
                        placeholder="Marking scheme / solution outline (optional)..."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600 text-slate-700"
                      />

                      {hasOr && (
                        <div className="pt-2 border-t border-indigo-200/80 space-y-2">
                          <div className="text-[11px] font-bold uppercase tracking-widest text-indigo-800">
                            — OR (Alternative Long Question) —
                          </div>
                          <textarea
                            rows={3}
                            value={lq.orPrompt ?? ''}
                            onChange={(e) => handleUpdateLongQuestion(idx, { orPrompt: e.target.value })}
                            placeholder="Enter alternative OR long / descriptive question prompt..."
                            className="w-full px-3 py-2 text-sm bg-white border border-indigo-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                          />
                          <textarea
                            rows={3}
                            value={lq.orSuggestedAnswer ?? ''}
                            onChange={(e) =>
                              handleUpdateLongQuestion(idx, { orSuggestedAnswer: e.target.value })
                            }
                            placeholder="Solution outline for OR alternative (optional)..."
                            className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600 text-slate-700"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-200/70">
                <span className="text-xs text-slate-500">
                  Long section total: <strong className="text-indigo-900">{longQuestions.length} parts</strong>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddManualLongQuestion()}
                    className="text-xs font-semibold text-indigo-900 bg-indigo-50 border border-indigo-300 hover:bg-indigo-100 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Blank Long Q
                  </button>
                  <button
                    type="button"
                    disabled={addingTarget !== null || replacingTarget !== null || generating}
                    onClick={() => void handleAddAiQuestion('long')}
                    className="text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 px-3 py-1.5 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                  >
                    {addingTarget === 'long' ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    {addingTarget === 'long' ? 'Generating Long Q...' : 'AI Add 1 Long Q'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>
      )}

      {showPrintModal && hasAnyPaperContent && (
        <PrintablePaperModal
          title={title.trim() || `${grade} ${subject} Paper`}
          board={board}
          schoolName={schoolName.trim()}
          examLabel={examLabel.trim()}
          paperDate={paperDate.trim()}
          grade={grade}
          subject={subject}
          topic={topic.trim()}
          durationMinutes={durationMinutes}
          sectionATimeMinutes={sectionATimeMinutes}
          patternLabel={patternLabel}
          marksPerQuestion={marksPerQuestion}
          negativeMarking={negativeMarking}
          negativeMarksPerWrong={negativeMarking ? negativeMarksPerWrong : 0}
          questions={questions}
          shortQuestions={shortQuestions}
          longQuestions={longQuestions}
          shortChoiceNote={shortChoiceNote.trim()}
          longChoiceNote={longChoiceNote.trim()}
          defaultPaperStyle={paperHeaderStyle}
          onExportAction={(format, exportedTitle) => {
            if (creatorRole !== 'teacher') return;
            const teacherEmail = firebaseUser?.email || userProfile?.email || '';
            if (!teacherEmail) return;
            void recordTeacherActivity({
              teacherId: creatorUid,
              teacherName: creatorName,
              teacherEmail,
              action: format === 'pdf' ? 'pdf_downloaded' : 'word_downloaded',
              paperTitle: exportedTitle || `${grade} ${subject} Paper`,
              grade,
              subject,
              board,
              mcqCount: questions.length,
              shortCount: shortQuestions.length,
              longCount: longQuestions.length,
              testId: '',
            }).catch(() => {});
          }}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {showFourSetsModal && questions.length > 0 && (
        <McqFourSetsModal
          title={title.trim() || `${grade} ${subject} Objective MCQs`}
          board={board}
          schoolName={schoolName.trim()}
          examLabel={examLabel.trim()}
          paperDate={paperDate.trim()}
          patternLabel={patternLabel}
          grade={grade}
          subject={subject}
          durationMinutes={sectionATimeMinutes || durationMinutes}
          marksPerQuestion={marksPerQuestion}
          negativeMarking={negativeMarking}
          negativeMarksPerWrong={negativeMarking ? negativeMarksPerWrong : 0}
          questions={questions}
          defaultPaperStyle={paperHeaderStyle}
          onExportAction={(format, exportedTitle) => {
            if (creatorRole !== 'teacher') return;
            const teacherEmail = firebaseUser?.email || userProfile?.email || '';
            if (!teacherEmail) return;
            void recordTeacherActivity({
              teacherId: creatorUid,
              teacherName: creatorName,
              teacherEmail,
              action: format === 'pdf' ? 'pdf_downloaded' : 'word_downloaded',
              paperTitle: exportedTitle || `${grade} ${subject} MCQs (Sets A-D)`,
              grade,
              subject,
              board,
              mcqCount: questions.length,
              shortCount: 0,
              longCount: 0,
              testId: editingTest?.id ?? '',
            }).catch(() => {});
          }}
          onClose={() => setShowFourSetsModal(false)}
        />
      )}
    </div>
  );
}

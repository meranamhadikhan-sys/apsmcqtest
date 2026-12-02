import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FileDown,
  FileText,
  Layers,
  Loader2,
  Printer,
  RotateCcw,
  Shuffle,
  Upload,
  X,
} from 'lucide-react';
import { getActiveEditionBoard } from '../config/appEdition';
import {
  formatDurationHoursMin,
  getBoardLevelCode,
  getRomanGradeNumeral,
} from '../data/fbisePatterns';
import {
  BOARD_PRINT_LABELS,
  EXAM_TYPE_PRESETS,
  ExamBoard,
  GRADE_LABELS,
  GradeLevel,
  MCQQuestion,
  SubjectName,
} from '../types';
import {
  APSACS_MONOGRAM_STORAGE_KEY,
  APSACS_MONOGRAM_SVG,
  getApsacsMonogramPngDataUrl,
  normalizeUploadedMonogramFile,
} from '../utils/apsacsMonogram';
import {
  GeneratedMcqSet,
  MCQ_SET_LABELS,
  McqSetLabel,
  buildFourMcqSets,
  groupMcqsForRender,
} from '../utils/mcqSets';
import {
  exportFourMcqSetsToWord,
  exportPaperToPdf,
} from '../utils/paperExport';

interface McqFourSetsModalProps {
  title: string;
  board?: ExamBoard;
  schoolName?: string;
  examLabel?: string;
  sessionLabel?: string;
  paperDate?: string;
  patternLabel?: string;
  grade: GradeLevel;
  subject: SubjectName;
  durationMinutes: number;
  marksPerQuestion?: number;
  negativeMarking?: boolean;
  negativeMarksPerWrong?: number;
  questions: MCQQuestion[];
  defaultPaperStyle?: 'fbise_official' | 'apsacs_official' | 'standard';
  initialCompactLayout?: boolean;
  initialPaperSize?: 'a4' | 'legal';
  initialTwoColumnMcqs?: boolean;
  initialShowOmrGrid?: boolean;
  initialShowMonogram?: boolean;
  initialCustomMonogramUrl?: string;
  onExportAction?: (format: 'pdf' | 'word', exportedTitle: string) => void | Promise<void>;
  onClose: () => void;
}

const URDU_SCRIPT_REGEX = /[\u0600-\u06FF]/;

function hasRtlScript(text?: string): boolean {
  return Boolean(text && URDU_SCRIPT_REGEX.test(text));
}

export function McqFourSetsModal({
  title,
  board = 'fbise_nbf',
  schoolName = '',
  examLabel = '',
  sessionLabel = 'SESSION 2026-2027',
  paperDate = '',
  patternLabel = '',
  grade,
  subject,
  durationMinutes,
  marksPerQuestion = 1,
  negativeMarking = false,
  negativeMarksPerWrong = 1,
  questions,
  defaultPaperStyle,
  initialCompactLayout = true,
  initialPaperSize = 'a4',
  initialTwoColumnMcqs,
  initialShowOmrGrid = true,
  initialShowMonogram = true,
  initialCustomMonogramUrl,
  onExportAction,
  onClose,
}: McqFourSetsModalProps) {
  const activeBoardEdition = getActiveEditionBoard();
  const isPunjabOnlyBoard = board === 'punjab_ptb' || activeBoardEdition === 'punjab_ptb';
  const isFbiseInitial = board === 'fbise_nbf' && !isPunjabOnlyBoard;
  const isApsacsInitial =
    !isPunjabOnlyBoard &&
    Boolean(
      defaultPaperStyle === 'apsacs_official' ||
        patternLabel?.toLowerCase().includes('apsacs') ||
        schoolName?.toLowerCase().includes('apsacs') ||
        schoolName?.toLowerCase().includes('army public'),
    );
  const resolvedDefaultStyle =
    isPunjabOnlyBoard && defaultPaperStyle === 'apsacs_official' ? 'standard' : defaultPaperStyle;
  const initialPaperStyle: 'fbise_official' | 'apsacs_official' | 'standard' =
    resolvedDefaultStyle ??
    (isApsacsInitial ? 'apsacs_official' : isFbiseInitial ? 'fbise_official' : 'standard');

  const [paperStyle, setPaperStyle] = useState<'fbise_official' | 'apsacs_official' | 'standard'>(
    initialPaperStyle,
  );
  const [viewMode, setViewMode] = useState<'all' | McqSetLabel | 'key'>('all');
  const [shuffleSeed, setShuffleSeed] = useState<number>(1);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(false);
  const [includeAnswerKey, setIncludeAnswerKey] = useState<boolean>(true);
  const [twoColumnMcqs, setTwoColumnMcqs] = useState<boolean>(
    initialTwoColumnMcqs ?? (initialPaperStyle === 'standard' && questions.length >= 10),
  );
  const [showOmrGrid, setShowOmrGrid] = useState<boolean>(initialShowOmrGrid);
  const [compactLayout, setCompactLayout] = useState<boolean>(initialCompactLayout);
  const [paperSize, setPaperSize] = useState<'a4' | 'legal'>(initialPaperSize);

  const [editTitle, setEditTitle] = useState(title);
  const [editSchoolName, setEditSchoolName] = useState(schoolName);
  const [editExamLabel, setEditExamLabel] = useState(
    examLabel || (isApsacsInitial ? 'Pre-Board Examination (Cold & Warm Region)' : ''),
  );
  const [editSessionLabel, setEditSessionLabel] = useState(sessionLabel || 'SESSION 2026-2027');
  const [editPaperDate, setEditPaperDate] = useState(paperDate);

  const [showMonogram, setShowMonogram] = useState<boolean>(initialShowMonogram);
  const [apsacsDefaultMonogramUrl, setApsacsDefaultMonogramUrl] = useState<string>(() =>
    isPunjabOnlyBoard || !APSACS_MONOGRAM_SVG
      ? ''
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(APSACS_MONOGRAM_SVG)}`,
  );
  const [customMonogramUrl, setCustomMonogramUrl] = useState<string>(() => {
    if (initialCustomMonogramUrl !== undefined) {
      return initialCustomMonogramUrl;
    }
    try {
      return localStorage.getItem(APSACS_MONOGRAM_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isPunjabOnlyBoard) return;
    let mounted = true;
    getApsacsMonogramPngDataUrl()
      .then((pngUrl) => {
        if (mounted) setApsacsDefaultMonogramUrl(pngUrl);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [isPunjabOnlyBoard]);

  const sets: GeneratedMcqSet[] = useMemo(
    () => buildFourMcqSets(questions, { shuffleSeed, shuffleOptions }),
    [questions, shuffleSeed, shuffleOptions],
  );

  const activeMonogramUrl = customMonogramUrl || (isPunjabOnlyBoard ? '' : apsacsDefaultMonogramUrl);
  const isApsacsStyle = !isPunjabOnlyBoard && paperStyle === 'apsacs_official';
  const isOfficialStyle = paperStyle === 'fbise_official' || isApsacsStyle;
  const romanGrade = getRomanGradeNumeral(grade);
  const boardLevelCode = getBoardLevelCode(grade);
  const isRtlSubject = subject === 'Urdu' || subject === 'Islamiat';
  const mcqTotalMarks = Math.round(questions.length * marksPerQuestion * 100) / 100;
  const marksPerQuestionPhrase =
    marksPerQuestion === 1
      ? 'one mark'
      : marksPerQuestion < 1
        ? `${marksPerQuestion} mark`
        : `${marksPerQuestion} marks`;
  const activeTitle = editTitle.trim() || `${grade} ${subject} Objective MCQs`;

  const formattedDate = (() => {
    const trimmed = editPaperDate.trim();
    if (!trimmed) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = new Date(`${trimmed}T00:00:00`);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
      }
    }
    return trimmed;
  })();

  const visibleSets =
    viewMode === 'all'
      ? sets
      : viewMode === 'key'
        ? []
        : sets.filter((s) => s.setLabel === viewMode);

  const showKeySection =
    viewMode === 'key' || (viewMode === 'all' && includeAnswerKey);

  async function handleMonogramUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExportError(null);
    try {
      const normalizedUrl = await normalizeUploadedMonogramFile(file);
      setCustomMonogramUrl(normalizedUrl);
      setShowMonogram(true);
      try {
        localStorage.setItem(APSACS_MONOGRAM_STORAGE_KEY, normalizedUrl);
      } catch {
        // Ignore storage quota warnings
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not load monogram image.');
    }
  }

  function handleResetMonogram() {
    setCustomMonogramUrl('');
    setShowMonogram(true);
    try {
      localStorage.removeItem(APSACS_MONOGRAM_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  async function handleDownloadPdf() {
    if (!sheetRef.current) return;
    setExportError(null);
    setExportingPdf(true);
    try {
      const suffix =
        viewMode === 'all'
          ? '_Sets_A_B_C_D'
          : viewMode === 'key'
            ? '_Sets_A_B_C_D_Answer_Key'
            : `_Set_${viewMode}`;
      await exportPaperToPdf(
        sheetRef.current,
        `${activeTitle}${suffix}`,
        compactLayout,
        paperSize,
      );
      if (onExportAction) {
        void Promise.resolve(onExportAction('pdf', `${activeTitle}${suffix}`)).catch(() => {});
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PDF export failed. Please try Print.');
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleDownloadWord() {
    setExportError(null);
    setExportingWord(true);
    try {
      const targetSets =
        viewMode === 'all' || viewMode === 'key'
          ? sets
          : sets.filter((s) => s.setLabel === viewMode);
      await exportFourMcqSetsToWord({
        title: activeTitle,
        board,
        schoolName: editSchoolName,
        examLabel: editExamLabel,
        sessionLabel: editSessionLabel,
        formattedDate,
        patternLabel,
        grade,
        subject,
        durationMinutes,
        marksPerQuestion,
        negativeMarking,
        negativeMarksPerWrong,
        sets: targetSets,
        paperStyle,
        paperSize,
        compactLayout,
        twoColumnMcqs,
        showOmrGrid,
        showMonogram,
        customMonogramUrl,
        includeAnswerKey: viewMode === 'key' || (viewMode === 'all' && includeAnswerKey),
      });
      if (onExportAction) {
        void Promise.resolve(onExportAction('word', `${activeTitle}_Sets_A_B_C_D`)).catch(() => {});
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Word export failed.');
    } finally {
      setExportingWord(false);
    }
  }

  const renderSetBadgeBox = (setItem: GeneratedMcqSet, compactBox = false) => (
    <div
      className={`border-2 border-slate-900 bg-slate-900 text-white text-center shrink-0 flex flex-col items-center justify-center rounded-xs ${
        compactBox ? 'px-2.5 py-1.5 min-w-[74px]' : 'px-3.5 py-2 min-w-[96px]'
      }`}
    >
      <span className="text-[8px] font-bold uppercase tracking-widest text-slate-300 leading-none">
        PAPER SET
      </span>
      <span
        className={`font-display font-extrabold tracking-wide leading-tight mt-0.5 ${
          compactBox ? 'text-base' : 'text-xl'
        }`}
      >
        SET {setItem.setLabel}
      </span>
      <span className="text-[8.5px] font-mono text-slate-300 leading-none mt-0.5">
        Ver: {setItem.versionCode}
      </span>
    </div>
  );

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-slate-900/55 flex flex-col overflow-y-auto print-only-sheet">
      <style>{`@media print { @page { size: ${paperSize === 'legal' ? 'legal' : 'A4'} portrait; margin: ${compactLayout ? '7mm 9mm' : '10mm 12mm'}; } }`}</style>

      {/* Toolbar */}
      <div className="no-print sticky top-0 z-10 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 space-y-2.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-700" />
              <h2 className="font-display font-semibold text-slate-900">
                4 MCQ Sets (A, B, C, D)
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded">
                Same Pattern &amp; Monogram ({questions.length} MCQs)
              </span>
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  viewMode === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All 4 Sets (A–D)
              </button>
              {MCQ_SET_LABELS.map((lbl) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => setViewMode(lbl)}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                    viewMode === lbl
                      ? 'bg-indigo-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Set {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setViewMode('key')}
                className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
                  viewMode === 'key'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Answer Key (A–D)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShuffleSeed((s) => s + 1)}
              className="px-3 py-2 text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Reshuffle Order
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={exportingPdf || exportingWord}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {exportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
              {exportingPdf
                ? 'Generating PDF...'
                : viewMode === 'all'
                  ? 'Download All 4 Sets PDF'
                  : viewMode === 'key'
                    ? 'Download Answer Key PDF'
                    : `Download Set ${viewMode} PDF`}
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              disabled={exportingWord || exportingPdf}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {exportingWord ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileText className="w-4 h-4" />
              )}
              {exportingWord
                ? 'Creating Word...'
                : viewMode === 'all' || viewMode === 'key'
                  ? 'Download Word (.docx)'
                  : `Set ${viewMode} Word`}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              Print
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              aria-label="Close 4 MCQ Sets modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Paper Format, Options & Monogram Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1.5 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200 font-semibold">
              <button
                type="button"
                onClick={() => {
                  setPaperStyle('fbise_official');
                  setTwoColumnMcqs(false);
                }}
                className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                  paperStyle === 'fbise_official' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                {isPunjabOnlyBoard ? 'Punjab Official' : 'FBISE Official'}
              </button>
              {!isPunjabOnlyBoard && (
                <button
                  type="button"
                  onClick={() => {
                    setPaperStyle('apsacs_official');
                    setTwoColumnMcqs(false);
                    if (!editExamLabel.trim()) {
                      setEditExamLabel('Pre-Board Examination (Cold & Warm Region)');
                    }
                  }}
                  className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                    paperStyle === 'apsacs_official' ? 'bg-emerald-900 text-white' : 'text-slate-600'
                  }`}
                >
                  APSACS Official
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaperStyle('standard')}
                className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                  paperStyle === 'standard' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }`}
              >
                Standard School
              </button>
            </div>

            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md border border-slate-200 font-semibold">
              <button
                type="button"
                onClick={() => setPaperSize('a4')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  paperSize === 'a4' ? 'bg-blue-700 text-white' : 'text-slate-600'
                }`}
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => setPaperSize('legal')}
                className={`px-2 py-0.5 rounded cursor-pointer ${
                  paperSize === 'legal' ? 'bg-blue-700 text-white' : 'text-slate-600'
                }`}
              >
                Legal
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={compactLayout}
                onChange={(e) => setCompactLayout(e.target.checked)}
                className="w-3.5 h-3.5 accent-blue-700"
              />
              Compact Fit
            </label>

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={twoColumnMcqs}
                onChange={(e) => setTwoColumnMcqs(e.target.checked)}
                className="w-3.5 h-3.5 accent-blue-700"
              />
              2-Col MCQs
            </label>

            {isOfficialStyle && (
              <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOmrGrid}
                  onChange={(e) => setShowOmrGrid(e.target.checked)}
                  className="w-3.5 h-3.5 accent-blue-700"
                />
                OMR Circles
              </label>
            )}

            {(isApsacsStyle || Boolean(customMonogramUrl)) && (
              <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showMonogram}
                  onChange={(e) => setShowMonogram(e.target.checked)}
                  className="w-3.5 h-3.5 accent-blue-700"
                />
                Show Monogram
              </label>
            )}

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="w-3.5 h-3.5 accent-indigo-700"
              />
              Shuffle Options (A–D)
            </label>

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAnswerKey}
                onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                className="w-3.5 h-3.5 accent-emerald-700"
              />
              Answer Key (A–D)
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isApsacsStyle || customMonogramUrl) && activeMonogramUrl && (
              <img
                src={activeMonogramUrl}
                alt="Paper Monogram"
                className="w-7 h-6 object-contain border border-slate-200 rounded bg-white p-0.5"
              />
            )}
            <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded cursor-pointer">
              <Upload className="w-3 h-3" />
              {customMonogramUrl ? 'Change Monogram' : 'Upload Monogram / Logo'}
              <input
                type="file"
                accept="image/*"
                onChange={handleMonogramUpload}
                className="hidden"
              />
            </label>
            {customMonogramUrl && (
              <button
                type="button"
                onClick={handleResetMonogram}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                {isPunjabOnlyBoard ? 'Remove Logo' : 'Default APSACS Crest'}
              </button>
            )}
          </div>
        </div>

        {/* Quick Edit Header Inputs */}
        <div className={`grid grid-cols-1 ${isApsacsStyle ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2 pt-1`}>
          <input
            type="text"
            maxLength={140}
            value={editSchoolName}
            onChange={(e) => setEditSchoolName(e.target.value)}
            placeholder={isApsacsStyle ? 'Army Public Schools & Colleges System' : 'School / Academy Name'}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div>
            <input
              type="text"
              maxLength={80}
              list="four-sets-exam-presets"
              value={editExamLabel}
              onChange={(e) => setEditExamLabel(e.target.value)}
              placeholder={isApsacsStyle ? 'Pre-Board Examination (Cold & Warm Region)' : 'Exam Type (Term, Send-Up, Monthly Test...)'}
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <datalist id="four-sets-exam-presets">
              {EXAM_TYPE_PRESETS.map((preset) => (
                <option key={preset} value={preset} />
              ))}
            </datalist>
          </div>
          {isApsacsStyle && (
            <input
              type="text"
              maxLength={40}
              value={editSessionLabel}
              onChange={(e) => setEditSessionLabel(e.target.value)}
              placeholder="SESSION 2026-2027"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          )}
          <input
            type="text"
            maxLength={160}
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            placeholder="Paper Title"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="date"
            value={editPaperDate}
            onChange={(e) => setEditPaperDate(e.target.value)}
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600 tabular-nums"
          />
        </div>

        {exportError && (
          <div className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md">
            {exportError}
          </div>
        )}
      </div>

      {/* Printable Sheet */}
      <div className="w-full overflow-x-auto px-2 sm:px-4 py-4 print:overflow-visible print:p-0">
        <div
          ref={sheetRef}
          className={`${
            paperSize === 'legal' ? 'w-[816px] max-w-[816px]' : 'w-[794px] max-w-[794px]'
          } mx-auto bg-white border border-slate-200 print:w-full print:max-w-none print:border-none print:my-0 print:p-0 ${
            compactLayout ? 'p-3 space-y-4 print:space-y-2' : 'p-6 sm:p-8 space-y-6 print:space-y-4'
          }`}
        >
          {visibleSets.map((setItem, setRenderIdx) => (
            <div
              key={setItem.setLabel}
              {...(setRenderIdx > 0 ? { 'data-pdf-page-break': 'true' } : {})}
              className={`${setRenderIdx > 0 ? 'break-before-page pt-2 print:pt-0' : ''} ${
                compactLayout ? 'space-y-1.5' : 'space-y-3'
              }`}
            >
              {/* Exact Same Header Pattern as Main Paper + Side SET Badge */}
              {isApsacsStyle ? (
                <div
                  data-pdf-block="true"
                  className={`${compactLayout ? 'pb-1.5 space-y-1.5' : 'pb-2.5 space-y-2'} text-slate-950`}
                >
                  <div className="grid grid-cols-[1.06fr_1fr] gap-4 items-start">
                    {/* APSACS Left Header Block (100% Identical Monogram + Subject + Instructions + Candidate) */}
                    <div className="flex flex-col justify-between h-full">
                      <div className="text-center space-y-0.5">
                        <div className="flex flex-col items-center justify-center">
                          {showMonogram && activeMonogramUrl && (
                            <img
                              src={activeMonogramUrl}
                              alt="APSACS Monogram"
                              className={`${compactLayout ? 'w-16 h-12' : 'w-20 h-[62px]'} object-contain mx-auto`}
                            />
                          )}
                          {(() => {
                            const trimmed = editSchoolName.trim();
                            const isGenericSystemName =
                              !trimmed ||
                              trimmed.toLowerCase() === 'army public schools & colleges system' ||
                              trimmed.toLowerCase() === 'apsacs';
                            if (showMonogram && !customMonogramUrl && isGenericSystemName) {
                              return null;
                            }
                            if (showMonogram && customMonogramUrl && !trimmed) {
                              return null;
                            }
                            return (
                              <div className="text-[7.5px] font-bold uppercase tracking-wider text-slate-900 leading-tight mt-0.5">
                                {trimmed
                                  ? trimmed.toUpperCase()
                                  : 'ARMY PUBLIC SCHOOLS & COLLEGES SYSTEM'}
                              </div>
                            );
                          })()}
                        </div>
                        <div className={`${compactLayout ? 'text-xs' : 'text-sm'} font-bold uppercase tracking-wide text-slate-950`}>
                          {boardLevelCode}
                        </div>
                        <div className={`${compactLayout ? 'text-sm' : 'text-base'} font-bold uppercase tracking-wide text-slate-950`}>
                          {subject.toUpperCase()}
                        </div>
                        <div className={`${compactLayout ? 'text-[11px]' : 'text-xs'} font-bold text-slate-900`}>
                          Section – A (Marks {mcqTotalMarks})
                        </div>
                        <div className={`${compactLayout ? 'text-[10.5px]' : 'text-[11.5px]'} font-semibold text-slate-900`}>
                          Time Allowed: {durationMinutes} Minutes
                        </div>
                        <p className={`${compactLayout ? 'text-[9px] leading-tight' : 'text-[10px] leading-snug'} font-medium text-slate-800 px-2 pt-0.5`}>
                          Section – A is compulsory. All parts of this section are to be answered on this page and handed over to the Centre Superintendent. Deleting/overwriting is not allowed. Do not use lead pencil.
                        </p>
                        {isRtlSubject && (
                          <p dir="rtl" className="text-[9.5px] font-medium text-slate-800 leading-snug px-2">
                            نوٹ: حصہ اول لازمی ہے، اس کے جوابات اسی صفحہ پر دے کر ناظم مرکز کے حوالے کردیں۔ کاٹ کر دوبارہ لکھنے کی اجازت نہیں۔ لیڈ پنسل کا استعمال ممنوع ہے۔
                          </p>
                        )}
                      </div>

                      <div className={`${compactLayout ? 'mt-2 space-y-1 text-[10.5px]' : 'mt-3 space-y-1.5 text-[11px]'} font-semibold text-slate-900`}>
                        <div className="flex items-baseline gap-1.5">
                          <span className="shrink-0">Candidate Name:</span>
                          <span className="flex-1 border-b border-slate-800 h-3" />
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="shrink-0">Class &amp; Section:</span>
                          <span className="flex-1 border-b border-slate-800 h-3" />
                        </div>
                      </div>
                    </div>

                    {/* APSACS Right Header Block (Version No + Roll Number OMR + Side SET Badge + Exam/Session + Invigilator) */}
                    <div className="flex flex-col justify-between h-full space-y-1.5">
                      {showOmrGrid ? (
                        <div className="flex items-start justify-center gap-2.5 text-slate-900">
                          {/* Version No 4-digit OMR */}
                          <div>
                            <div className="text-[9.5px] font-bold text-center mb-0.5">
                              Version No
                            </div>
                            <div className="grid grid-cols-4 border border-slate-800 mb-0.5">
                              {[0, 1, 2, 3].map((col) => (
                                <div
                                  key={col}
                                  className={`${compactLayout ? 'w-3.5 h-3.5' : 'w-4 h-4'} border-r last:border-r-0 border-slate-800`}
                                />
                              ))}
                            </div>
                            <div className={compactLayout ? 'space-y-[1px]' : 'space-y-0.5'}>
                              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                                <div key={digit} className="grid grid-cols-4 gap-0.5 px-0.5">
                                  {[0, 1, 2, 3].map((col) => (
                                    <span
                                      key={col}
                                      className={`${compactLayout ? 'w-[10.5px] h-[10.5px] text-[6.5px]' : 'w-3 h-3 text-[7px]'} rounded-full border border-slate-700 font-mono font-medium flex items-center justify-center mx-auto leading-none`}
                                    >
                                      {digit}
                                    </span>
                                  ))}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Roll Number 6-digit OMR */}
                          <div>
                            <div className="text-[9.5px] font-bold text-center mb-0.5">
                              Roll Number
                            </div>
                            <div className="grid grid-cols-6 border border-slate-800 mb-0.5">
                              {[0, 1, 2, 3, 4, 5].map((col) => (
                                <div
                                  key={col}
                                  className={`${compactLayout ? 'w-3.5 h-3.5' : 'w-4 h-4'} border-r last:border-r-0 border-slate-800`}
                                />
                              ))}
                            </div>
                            <div className={compactLayout ? 'space-y-[1px]' : 'space-y-0.5'}>
                              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                                <div key={digit} className="grid grid-cols-6 gap-0.5 px-0.5">
                                  {[0, 1, 2, 3, 4, 5].map((col) => (
                                    <span
                                      key={col}
                                      className={`${compactLayout ? 'w-[10.5px] h-[10.5px] text-[6.5px]' : 'w-3 h-3 text-[7px]'} rounded-full border border-slate-700 font-mono font-medium flex items-center justify-center mx-auto leading-none`}
                                    >
                                      {digit}
                                    </span>
                                  ))}
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* SET Badge on the right side */}
                          <div className="pt-0.5">{renderSetBadgeBox(setItem, true)}</div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div className="flex flex-col gap-1.5 text-[10.5px]">
                            <div className="flex items-center gap-1">
                              <span className="font-bold">Version No</span>
                              <div className="inline-flex">
                                {[0, 1, 2, 3].map((b) => (
                                  <span key={b} className="w-4 h-4 border border-slate-900 -ml-px first:ml-0" />
                                ))}
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="font-bold">Roll Number</span>
                              <div className="inline-flex">
                                {[0, 1, 2, 3, 4, 5].map((b) => (
                                  <span key={b} className="w-4 h-4 border border-slate-900 -ml-px first:ml-0" />
                                ))}
                              </div>
                            </div>
                          </div>
                          {renderSetBadgeBox(setItem, true)}
                        </div>
                      )}

                      <div className="text-center space-y-0.5 pt-1">
                        <div className={`${compactLayout ? 'text-[10px]' : 'text-[11px]'} font-bold uppercase tracking-wide text-slate-950`}>
                          {editExamLabel.trim()
                            ? editExamLabel.trim().toUpperCase()
                            : 'PRE-BOARD EXAMINATION (COLD & WARM REGION)'}
                        </div>
                        <div className={`${compactLayout ? 'text-[10px]' : 'text-[11px]'} font-bold uppercase tracking-wide text-slate-950`}>
                          {editSessionLabel.trim()
                            ? editSessionLabel.trim().toUpperCase()
                            : 'SESSION 2026-2027'}
                        </div>
                      </div>

                      <div className={`${compactLayout ? 'space-y-1 text-[10.5px]' : 'space-y-1.5 text-[11px]'} font-semibold text-slate-900 pt-0.5`}>
                        <div className="flex items-baseline gap-1.5">
                          <span className="shrink-0">Answer Sheet No.</span>
                          <span className="flex-1 border-b border-slate-800 h-3" />
                        </div>
                        <div className="flex items-baseline gap-1.5">
                          <span className="shrink-0">Sign. of Invigilator</span>
                          <span className="flex-1 border-b border-slate-800 h-3" />
                          {formattedDate && (
                            <span className="shrink-0 font-mono text-[9.5px] text-slate-700 ml-1">
                              ({formattedDate})
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : paperStyle === 'fbise_official' ? (
                <div
                  data-pdf-block="true"
                  className={`border-2 border-slate-900 ${compactLayout ? 'p-2 space-y-1' : 'p-3 space-y-2'}`}
                >
                  {/* Official Board Header + Side SET Badge */}
                  <div className={`grid grid-cols-[1fr_auto] items-center gap-3 border-b border-slate-900 ${compactLayout ? 'pb-1' : 'pb-1.5'}`}>
                    <div className="text-center">
                      {showMonogram && customMonogramUrl && (
                        <img
                          src={customMonogramUrl}
                          alt="School Monogram"
                          className={`${compactLayout ? 'w-12 h-10' : 'w-14 h-12'} object-contain mx-auto mb-0.5`}
                        />
                      )}
                      {editSchoolName.trim() && (
                        <div className={`font-display font-bold uppercase tracking-wide text-slate-950 ${compactLayout ? 'text-sm' : 'text-base'}`}>
                          {editSchoolName.trim()}
                        </div>
                      )}
                      <div className={`${compactLayout ? 'text-[11px]' : 'text-xs'} font-bold uppercase tracking-wider text-slate-950`}>
                        {board === 'punjab_ptb'
                          ? `Punjab Board (BISE · PTB) ${boardLevelCode} Examination`
                          : 'Federal Board of Intermediate and Secondary Education, Islamabad'}
                      </div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-900 mt-0.5">
                        {subject.toUpperCase()} {boardLevelCode}
                        {editExamLabel.trim() ? ` · ${editExamLabel.trim()}` : ' · Model Question Paper'}
                        {patternLabel ? ` (${patternLabel})` : ''}
                      </div>
                      {editTitle.trim() && editTitle.trim() !== `${grade} ${subject}` && (
                        <div className="text-[10px] font-medium text-slate-600 mt-0.5">
                          {editTitle.trim()}
                        </div>
                      )}
                    </div>
                    {renderSetBadgeBox(setItem, compactLayout)}
                  </div>

                  {/* Official Version No., Roll No. OMR Circles & Candidate / Invigilator Details */}
                  {showOmrGrid ? (
                    <div className={`grid grid-cols-[auto_auto_1fr] gap-2 border-b border-slate-300 ${compactLayout ? 'pb-1.5' : 'pb-2'} text-[11px] text-slate-900`}>
                      {/* Version No. 4-Digit Box + 0-9 OMR Circles */}
                      <div className={`border border-slate-800 ${compactLayout ? 'px-1.5 py-1' : 'px-2 py-1.5'}`}>
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-center mb-0.5">
                          Version No.
                        </div>
                        <div className="grid grid-cols-4 gap-0.5 mb-0.5">
                          {[0, 1, 2, 3].map((col) => (
                            <div
                              key={col}
                              className={`${compactLayout ? 'w-3.5 h-3.5' : 'w-4 h-4'} border border-slate-900 mx-auto`}
                            />
                          ))}
                        </div>
                        <div className={compactLayout ? 'space-y-[1px]' : 'space-y-0.5'}>
                          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                            <div key={digit} className="grid grid-cols-4 gap-0.5">
                              {[0, 1, 2, 3].map((col) => (
                                <span
                                  key={col}
                                  className={`${compactLayout ? 'w-[11px] h-[11px] text-[6.5px]' : 'w-3.5 h-3.5 text-[7.5px]'} rounded-full border border-slate-800 font-mono font-semibold flex items-center justify-center mx-auto leading-none`}
                                >
                                  {digit}
                                </span>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Roll No. 6-Digit Box + 0-9 OMR Circles */}
                      <div className={`border border-slate-800 ${compactLayout ? 'px-1.5 py-1' : 'px-2 py-1.5'}`}>
                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-center mb-0.5">
                          ROLL NO.
                        </div>
                        <div className="grid grid-cols-6 gap-0.5 mb-0.5">
                          {[0, 1, 2, 3, 4, 5].map((col) => (
                            <div
                              key={col}
                              className={`${compactLayout ? 'w-3.5 h-3.5' : 'w-4 h-4'} border border-slate-900 mx-auto`}
                            />
                          ))}
                        </div>
                        <div className={compactLayout ? 'space-y-[1px]' : 'space-y-0.5'}>
                          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
                            <div key={digit} className="grid grid-cols-6 gap-0.5">
                              {[0, 1, 2, 3, 4, 5].map((col) => (
                                <span
                                  key={col}
                                  className={`${compactLayout ? 'w-[11px] h-[11px] text-[6.5px]' : 'w-3.5 h-3.5 text-[7.5px]'} rounded-full border border-slate-800 font-mono font-semibold flex items-center justify-center mx-auto leading-none`}
                                >
                                  {digit}
                                </span>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Answer Sheet No., Candidate Name, Signatures, Date & OMR Bubble Instructions */}
                      <div className="flex flex-col justify-between gap-1 pl-0.5">
                        <div className={`${compactLayout ? 'space-y-1 text-[10.5px]' : 'space-y-1.5 text-[11px]'} font-medium`}>
                          <div className="flex items-baseline gap-1.5">
                            <span className="shrink-0 font-semibold">Answer Sheet No.</span>
                            <span className="flex-1 border-b border-slate-800 h-3" />
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="shrink-0 font-semibold">Name of Candidate:</span>
                            <span className="flex-1 border-b border-slate-800 h-3" />
                          </div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="shrink-0 font-semibold">Sign. of Candidate:</span>
                            <span className="flex-1 border-b border-slate-800 h-3" />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-baseline gap-1">
                              <span className="shrink-0 font-semibold">Sign. of Invigilator:</span>
                              <span className="flex-1 border-b border-slate-800 h-3" />
                            </div>
                            <div className="flex items-baseline gap-1">
                              <span className="shrink-0 font-semibold">Date:</span>
                              <span className="flex-1 border-b border-slate-800 text-center font-mono text-[10px]">
                                {formattedDate || ''}
                              </span>
                            </div>
                          </div>
                        </div>
                        <div className="border border-slate-400 bg-slate-50 px-2 py-1 text-[9px] leading-tight text-slate-800 space-y-0.5">
                          <div className="font-bold uppercase tracking-wide text-slate-950">
                            Instructions for Filling OMR Circles:
                          </div>
                          <div>
                            1. Use <strong>Blue / Black Ballpoint Pen</strong> only (Lead pencil is strictly prohibited).
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span>2. Fill circle completely:</span>
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <span className="w-2.5 h-2.5 rounded-full bg-slate-900 inline-block" /> Correct
                            </span>
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <span className="w-2.5 h-2.5 rounded-full border border-slate-700 inline-flex items-center justify-center text-[7px]">✕</span>
                              <span className="w-2.5 h-2.5 rounded-full border border-slate-700 inline-flex items-center justify-center text-[7px]">✓</span>
                              Wrong
                            </span>
                            <span>· Do not cut/overwrite.</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1 text-[11px] text-slate-900 border-b border-slate-300 pb-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold uppercase">Version No.</span>
                          <div className="inline-flex">
                            {[0, 1, 2, 3].map((box) => (
                              <span
                                key={box}
                                className="w-4 h-4 border border-slate-900 -ml-px first:ml-0 inline-block"
                              />
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold uppercase">ROLL NO.</span>
                          <div className="inline-flex">
                            {[0, 1, 2, 3, 4, 5].map((box) => (
                              <span
                                key={box}
                                className="w-4 h-4 border border-slate-900 -ml-px first:ml-0 inline-block"
                              />
                            ))}
                          </div>
                        </div>
                        <div className="font-medium">
                          Answer Sheet No.: ______________
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-medium">
                        <div>Name of Candidate: _______________</div>
                        <div>Sign. of Candidate: _______________</div>
                        <div>
                          Sign. Invigilator: ________ · Date: {formattedDate || '_______'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Paper Metadata Grid */}
                  <div className="grid grid-cols-4 gap-x-2 text-[11.5px] text-slate-800">
                    <div>
                      Examination: <strong className="text-slate-950">{boardLevelCode} ({GRADE_LABELS[grade]})</strong>
                    </div>
                    <div>
                      Subject: <strong className="text-slate-950">{subject}</strong>
                    </div>
                    <div className="tabular-nums">
                      Total Marks: <strong className="text-slate-950">{mcqTotalMarks}</strong>
                    </div>
                    <div className="tabular-nums text-right">
                      Total Time: <strong className="text-slate-950">{formatDurationHoursMin(durationMinutes)}</strong>
                      {formattedDate ? ` · ${formattedDate}` : ''}
                    </div>
                  </div>
                </div>
              ) : (
                <div
                  data-pdf-block="true"
                  className={`border-b-2 border-slate-900 ${compactLayout ? 'pb-2.5' : 'pb-4'}`}
                >
                  {(showMonogram && customMonogramUrl) || editSchoolName.trim() || editExamLabel.trim() ? (
                    <div
                      className={`grid grid-cols-[1fr_auto] items-center gap-3 border-b border-slate-200 ${
                        compactLayout ? 'mb-2 pb-1.5' : 'mb-3 pb-2.5'
                      }`}
                    >
                      <div className="text-center">
                        {showMonogram && customMonogramUrl && (
                          <img
                            src={customMonogramUrl}
                            alt="School Monogram"
                            className={`${compactLayout ? 'w-12 h-10' : 'w-14 h-12'} object-contain mx-auto mb-1`}
                          />
                        )}
                        {editSchoolName.trim() && (
                          <div className={`font-display font-bold uppercase tracking-wide text-slate-950 ${compactLayout ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'}`}>
                            {editSchoolName.trim()}
                          </div>
                        )}
                        {editExamLabel.trim() && (
                          <div className="text-xs sm:text-sm font-bold uppercase tracking-widest text-slate-800 mt-0.5">
                            {editExamLabel.trim()}
                          </div>
                        )}
                      </div>
                      {renderSetBadgeBox(setItem, compactLayout)}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-[1fr_auto] items-start gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-0.5">
                        {BOARD_PRINT_LABELS[board]}
                      </p>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h1 className={`font-display font-bold text-slate-900 ${compactLayout ? 'text-lg sm:text-xl' : 'text-2xl'}`}>
                          {activeTitle}
                        </h1>
                        <span className="text-xs font-mono text-slate-700 font-semibold tabular-nums">
                          Total Marks: {mcqTotalMarks} · Time: {durationMinutes} Minutes
                          {formattedDate ? ` · Date: ${formattedDate}` : ''}
                        </span>
                      </div>
                      <div className={`${compactLayout ? 'mt-1 text-xs' : 'mt-2 text-sm'} flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700`}>
                        <span>Class: <strong>{GRADE_LABELS[grade]}</strong></span>
                        <span>·</span>
                        <span>Subject: <strong>{subject}</strong></span>
                        {negativeMarking && (
                          <>
                            <span>·</span>
                            <span className="text-rose-800 font-semibold">
                              Negative: −{negativeMarksPerWrong}/wrong
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    {!(
                      (showMonogram && customMonogramUrl) ||
                      editSchoolName.trim() ||
                      editExamLabel.trim()
                    ) && renderSetBadgeBox(setItem, compactLayout)}
                  </div>

                  <div className={`${compactLayout ? 'mt-2.5 pt-2' : 'mt-4 pt-3'} grid grid-cols-2 gap-6 text-xs text-slate-600 border-t border-slate-200`}>
                    <div>Student Name: ______________________________________</div>
                    <div>
                      Roll No.: _____________________ {formattedDate ? `Date: ${formattedDate}` : 'Date: ____________'}
                    </div>
                  </div>
                </div>
              )}

              {/* Question 1 / Section A Header — Exact Same Pattern as Main Paper */}
              <section className={compactLayout ? 'space-y-1' : 'space-y-4'}>
                <div data-pdf-block="true" data-pdf-keep-with-next="true" className="space-y-0.5">
                  {isApsacsStyle ? (
                    <p className={`${compactLayout ? 'text-[11px]' : 'text-xs'} font-bold text-slate-950 leading-tight`}>
                      Q-1: Fill the relevant bubble for each part. Each part carries {marksPerQuestionPhrase}.
                      {negativeMarking ? ` (Negative Marking: −${negativeMarksPerWrong} per wrong answer)` : ''}
                    </p>
                  ) : paperStyle === 'fbise_official' ? (
                    <>
                      <div className={`bg-slate-100 border-y-2 border-slate-900 px-2.5 ${compactLayout ? 'py-0.5' : 'py-1'} flex items-center justify-between gap-2`}>
                        <h2 className="font-display text-xs font-bold uppercase tracking-wide text-slate-950">
                          Section – A (Marks {mcqTotalMarks}) · SET {setItem.setLabel}
                        </h2>
                        <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                          Time allowed: {durationMinutes} minutes
                        </span>
                      </div>
                      <p className={`${compactLayout ? 'text-[9.5px] leading-tight' : 'text-[10px] leading-snug'} font-medium text-slate-700`}>
                        <strong>Note:</strong> Section – A is compulsory. All parts of this section are to be answered on the separately provided OMR Answer Sheet / question paper itself. It should be completed in the first {durationMinutes} minutes and handed over to the Centre Superintendent. Deleting/overwriting is not allowed. Do not use lead pencil.
                      </p>
                      {isRtlSubject && (
                        <p
                          dir="rtl"
                          className={`${compactLayout ? 'text-[10px] leading-snug' : 'text-[11px] leading-normal'} font-medium text-slate-800 text-right`}
                        >
                          نوٹ: حصہ اول لازمی ہے، اس کے جوابات اسی صفحہ پر دے کر ناظم مرکز کے حوالے کردیں۔ کاٹ کر دوبارہ لکھنے کی اجازت نہیں۔ لیڈ پنسل کا استعمال ممنوع ہے۔
                        </p>
                      )}
                      <p className={`${compactLayout ? 'text-[10.5px]' : 'text-[11px]'} font-bold text-slate-900 leading-tight`}>
                        Q.1 Fill the relevant bubble / circle against each question according to curriculum. Each part carries {marksPerQuestionPhrase}.
                        {negativeMarking ? ` (Negative Marking: −${negativeMarksPerWrong} per wrong answer)` : ''}
                      </p>
                    </>
                  ) : (
                    <>
                      <div className={`flex items-baseline justify-between border-b border-slate-300 ${compactLayout ? 'pb-1' : 'pb-2'}`}>
                        <h2 className={`font-display font-bold uppercase tracking-wide text-slate-900 ${compactLayout ? 'text-sm' : 'text-base'}`}>
                          Question 1: Multiple Choice Questions (Objective) — SET {setItem.setLabel}
                        </h2>
                        <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                          ({setItem.questions.length} × {marksPerQuestion} = {mcqTotalMarks} Marks)
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-700 leading-snug">
                        Note: Choose the correct option (A, B, C, or D) for each statement below.
                      </p>
                    </>
                  )}
                </div>

                {/* MCQs Table (Official APSACS / FBISE) OR List (2-Col / Standard) */}
                {isOfficialStyle && !twoColumnMcqs ? (
                  <div className={`border ${isApsacsStyle ? 'border-slate-700 divide-y divide-slate-400' : 'border-slate-500 divide-y divide-slate-300'}`}>
                    <div
                      data-pdf-block="true"
                      data-pdf-keep-with-next="true"
                      className={`grid grid-cols-[2.1rem_minmax(0,1.75fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_6.3rem] ${
                        isApsacsStyle
                          ? 'bg-slate-50 border-b border-slate-700 text-[10px] font-bold text-slate-950'
                          : 'bg-slate-100 border-b border-slate-500 text-[9.5px] font-bold uppercase tracking-wider text-slate-800'
                      }`}
                    >
                      <div className="px-1 py-1 text-center border-r border-slate-400">
                        {isApsacsStyle ? 'Ser' : 'S#'}
                      </div>
                      <div className="px-2 py-1 border-r border-slate-400">Question</div>
                      <div className="px-1 py-1 text-center border-r border-slate-400">
                        {isApsacsStyle ? 'A' : '(A)'}
                      </div>
                      <div className="px-1 py-1 text-center border-r border-slate-400">
                        {isApsacsStyle ? 'B' : '(B)'}
                      </div>
                      <div className="px-1 py-1 text-center border-r border-slate-400">
                        {isApsacsStyle ? 'C' : '(C)'}
                      </div>
                      <div className="px-1 py-1 text-center border-r border-slate-400">
                        {isApsacsStyle ? 'D' : '(D)'}
                      </div>
                      <div className="px-1 py-1 text-center tracking-widest">A B C D</div>
                    </div>
                    {groupMcqsForRender(setItem.questions).map((seg, segIdx) => {
                      const segStartNum = (seg.items[0]?.index ?? 0) + 1;
                      const segEndNum = (seg.items[seg.items.length - 1]?.index ?? 0) + 1;
                      const scenIsRtl = isRtlSubject || hasRtlScript(seg.scenarioText);

                      return (
                        <React.Fragment key={`${setItem.setLabel}-seg-${segIdx}`}>
                          {seg.type === 'scenario' && seg.scenarioText && (
                            <div
                              data-pdf-block="true"
                              data-pdf-keep-with-next="true"
                              dir={scenIsRtl ? 'rtl' : undefined}
                              className={`break-inside-avoid ${compactLayout ? 'px-2.5 py-1.5' : 'px-3 py-2'} ${
                                isApsacsStyle ? 'bg-slate-100/90' : 'bg-indigo-50/50'
                              } ${scenIsRtl ? 'text-right' : ''}`}
                            >
                              <div className={`${compactLayout ? 'text-[10px]' : 'text-[11px]'} font-bold uppercase tracking-wide text-slate-900`}>
                                Scenario {seg.scenarioNumber} (Q.{segStartNum}–Q.{segEndNum})
                                {seg.scenarioTitle ? `: ${seg.scenarioTitle}` : ''}
                              </div>
                              <p className={`${compactLayout ? 'text-[10.5px] leading-[1.28]' : 'text-[12px] leading-snug'} font-medium text-slate-900 mt-0.5`}>
                                {seg.scenarioText}
                              </p>
                            </div>
                          )}
                          {seg.items.map(({ q, index: idx }) => {
                            const rowIsRtl =
                              isRtlSubject ||
                              hasRtlScript(q.prompt) ||
                              q.options.some((o) => hasRtlScript(o));
                            const totalOptionChars = q.options.reduce(
                              (sum, opt) => sum + opt.trim().length,
                              0,
                            );
                            const anyOptionTooLong =
                              q.options.some((opt) => opt.trim().length > 26) || totalOptionChars > 84;

                            return (
                              <div
                                key={`${setItem.setLabel}-${idx}`}
                                data-pdf-block="true"
                                className="break-inside-avoid grid grid-cols-[2.1rem_minmax(0,1.75fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_6.3rem] items-stretch"
                              >
                                <div className={`${compactLayout ? 'py-[3px]' : 'py-1.5'} px-1 border-r border-slate-300 font-mono text-[10px] font-bold text-slate-900 tabular-nums flex items-center justify-center ${isApsacsStyle ? 'bg-white' : 'bg-slate-50/40'}`}>
                                  {isApsacsStyle ? `${idx + 1}.` : `(${idx + 1})`}
                                </div>

                                {anyOptionTooLong ? (
                                  <div
                                    dir={rowIsRtl ? 'rtl' : undefined}
                                    className={`col-span-5 ${compactLayout ? 'px-2 py-[3px]' : 'px-2.5 py-1.5'} border-r border-slate-300 ${rowIsRtl ? 'text-right' : ''}`}
                                  >
                                    <p className={`${compactLayout ? 'text-[10.5px] leading-[1.24] mb-0.5' : 'text-[12.5px] leading-snug mb-1'} font-medium text-slate-950`}>
                                      {q.prompt}
                                    </p>
                                    <div
                                      className={`grid grid-cols-2 gap-x-2.5 ${
                                        compactLayout ? 'gap-y-0 text-[10px]' : 'gap-y-0.5 text-xs'
                                      } text-slate-800`}
                                    >
                                      {q.options.map((opt, optIdx) => {
                                        const letter = String.fromCharCode(65 + optIdx);
                                        return (
                                          <div key={optIdx} className="leading-tight flex items-baseline gap-1">
                                            <span dir="ltr" className="font-mono font-semibold text-slate-900 shrink-0">
                                              ({letter})
                                            </span>
                                            <span>{opt}</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <div
                                      dir={rowIsRtl ? 'rtl' : undefined}
                                      className={`${compactLayout ? 'px-2 py-[3px] text-[10.5px] leading-[1.24]' : 'px-2.5 py-1.5 text-[12.5px] leading-snug'} border-r border-slate-300 font-medium text-slate-950 flex items-center ${rowIsRtl ? 'justify-end text-right' : ''}`}
                                    >
                                      <span>{q.prompt}</span>
                                    </div>
                                    {[0, 1, 2, 3].map((optIdx) => (
                                      <div
                                        key={optIdx}
                                        dir={rowIsRtl ? 'rtl' : undefined}
                                        className={`${compactLayout ? 'px-1 py-[3px] text-[10px] leading-tight' : 'px-1.5 py-1.5 text-[11.5px] leading-snug'} border-r border-slate-300 text-slate-800 flex items-center justify-center text-center break-words`}
                                      >
                                        {q.options[optIdx] ?? ''}
                                      </div>
                                    ))}
                                  </>
                                )}

                                <div className={`${isApsacsStyle ? 'bg-white' : 'bg-slate-50/40'} px-1 py-1 flex items-center justify-center gap-1.5`}>
                                  {[0, 1, 2, 3].map((optIdx) => {
                                    const letter = String.fromCharCode(65 + optIdx);
                                    return (
                                      <span
                                        key={optIdx}
                                        className={`${compactLayout ? 'w-[14px] h-[14px] text-[7.5px]' : 'w-[16px] h-[16px] text-[8.5px]'} rounded-full border border-slate-800 bg-white font-mono font-bold text-slate-900 flex items-center justify-center leading-none shrink-0`}
                                      >
                                        {isApsacsStyle ? '' : letter}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </div>
                ) : (
                  <div className={compactLayout ? 'space-y-1.5' : 'space-y-3'}>
                    {groupMcqsForRender(setItem.questions).map((seg, segIdx) => {
                      const segStartNum = (seg.items[0]?.index ?? 0) + 1;
                      const segEndNum = (seg.items[seg.items.length - 1]?.index ?? 0) + 1;
                      const scenIsRtl = isRtlSubject || hasRtlScript(seg.scenarioText);

                      return (
                        <div key={`${setItem.setLabel}-lseg-${segIdx}`} className={compactLayout ? 'space-y-1' : 'space-y-2'}>
                          {seg.type === 'scenario' && seg.scenarioText && (
                            <div
                              data-pdf-block="true"
                              data-pdf-keep-with-next="true"
                              dir={scenIsRtl ? 'rtl' : undefined}
                              className={`break-inside-avoid border border-slate-400 rounded-md bg-slate-50 ${
                                compactLayout ? 'px-2.5 py-1.5' : 'px-3 py-2'
                              } ${scenIsRtl ? 'text-right' : ''}`}
                            >
                              <div className={`${compactLayout ? 'text-[10.5px]' : 'text-xs'} font-bold uppercase tracking-wide text-slate-900`}>
                                Scenario {seg.scenarioNumber} (Q.{segStartNum}–Q.{segEndNum})
                                {seg.scenarioTitle ? `: ${seg.scenarioTitle}` : ''}
                              </div>
                              <p className={`${compactLayout ? 'text-[10.5px] leading-[1.28]' : 'text-xs leading-snug'} font-medium text-slate-800 mt-0.5`}>
                                {seg.scenarioText}
                              </p>
                            </div>
                          )}
                          <ol
                            className={
                              twoColumnMcqs
                                ? `grid grid-cols-2 gap-x-4 ${compactLayout ? 'gap-y-1' : 'gap-y-3'}`
                                : compactLayout
                                  ? 'space-y-1'
                                  : 'space-y-3 print:space-y-2.5'
                            }
                          >
                            {seg.items.map(({ q, index: idx }) => {
                              const rowIsRtl =
                                isRtlSubject ||
                                hasRtlScript(q.prompt) ||
                                q.options.some((o) => hasRtlScript(o));
                              return (
                                <li
                                  key={`${setItem.setLabel}-${idx}`}
                                  data-pdf-block="true"
                                  dir={rowIsRtl ? 'rtl' : undefined}
                                  className={`break-inside-avoid ${rowIsRtl ? 'text-right' : ''}`}
                                >
                                  <p
                                    className={`${
                                      compactLayout
                                        ? 'text-[11px] leading-[1.25] mb-0.5'
                                        : 'text-sm leading-snug mb-1.5'
                                    } font-medium text-slate-900`}
                                  >
                                    <span
                                      dir="ltr"
                                      className={`font-mono font-semibold ${
                                        rowIsRtl ? 'ml-1' : 'mr-1'
                                      } tabular-nums inline-block`}
                                    >
                                      {idx + 1}.
                                    </span>
                                    {q.prompt}
                                  </p>
                                  <div
                                    className={`grid grid-cols-2 gap-x-3 ${
                                      compactLayout
                                        ? 'gap-y-0 px-3.5 text-[10.5px]'
                                        : 'gap-y-1 px-6 text-sm'
                                    } text-slate-800`}
                                  >
                                    {q.options.map((opt, optIdx) => {
                                      const letter = String.fromCharCode(65 + optIdx);
                                      return (
                                        <div key={optIdx} className="leading-tight flex items-start gap-1">
                                          {isOfficialStyle ? (
                                            <span
                                              dir="ltr"
                                              className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full border border-slate-900 text-[8px] font-mono font-bold shrink-0 mt-px"
                                            >
                                              {letter}
                                            </span>
                                          ) : (
                                            <span dir="ltr" className="font-mono font-semibold shrink-0">
                                              ({letter})
                                            </span>
                                          )}
                                          <span>{opt}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      );
                    })}
                  </div>
                )}

                {isApsacsStyle && (
                  <div
                    data-pdf-block="true"
                    className="pt-1.5 flex items-center justify-between text-[10.5px] font-medium text-slate-800"
                  >
                    <span>
                      Class: <strong className="font-bold text-slate-950">{romanGrade}</strong>
                    </span>
                    <span className="font-mono text-[10px] text-slate-600">
                      Section – A ({setItem.questions.length} MCQs · {mcqTotalMarks} Marks · SET {setItem.setLabel})
                    </span>
                    <span>
                      Subject: <strong className="font-bold text-slate-950">{subject}</strong>
                    </span>
                  </div>
                )}
              </section>

              <footer
                data-pdf-block="true"
                className="pt-1.5 mt-2 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-600 break-inside-avoid"
              >
                <span className="font-semibold uppercase tracking-wider">
                  *** End of Paper (SET {setItem.setLabel}) ***
                </span>
                <span>
                  Developed by <strong className="text-slate-900">Muhammad Asim Khan</strong> ·{' '}
                  <span className="font-mono font-semibold text-slate-900">03165552001</span>
                </span>
              </footer>
            </div>
          ))}

          {/* Combined 4-Set Answer Key */}
          {showKeySection && questions.length > 0 && (
            <div
              data-pdf-page-break={visibleSets.length > 0 ? 'true' : undefined}
              className={`${
                visibleSets.length > 0 ? 'break-before-page pt-3 border-t-2 border-slate-900' : ''
              } space-y-3`}
            >
              <div data-pdf-block="true" data-pdf-keep-with-next="true">
                <h2 className="font-display text-base sm:text-lg font-bold text-slate-950">
                  Teacher Answer Key — Sets A, B, C &amp; D
                </h2>
                <p className="text-xs text-slate-600">
                  {activeTitle} · {GRADE_LABELS[grade]} · {subject} ({questions.length} MCQs)
                  {shuffleOptions
                    ? ' · Note: Options A–D were also shuffled per set.'
                    : ' · Reference in parentheses shows original Set-A question number.'}
                </p>
              </div>

              <div className="border border-slate-400 rounded-sm overflow-hidden">
                <div
                  data-pdf-block="true"
                  data-pdf-keep-with-next="true"
                  className="grid grid-cols-5 bg-slate-100 border-b border-slate-400 text-xs font-bold text-slate-900 text-center"
                >
                  <div className="py-1.5 px-2 border-r border-slate-300">Q#</div>
                  <div className="py-1.5 px-2 border-r border-slate-300">SET A</div>
                  <div className="py-1.5 px-2 border-r border-slate-300">SET B</div>
                  <div className="py-1.5 px-2 border-r border-slate-300">SET C</div>
                  <div className="py-1.5 px-2">SET D</div>
                </div>
                {Array.from({ length: questions.length }, (_, qIdx) => (
                  <div
                    key={qIdx}
                    data-pdf-block="true"
                    className={`grid grid-cols-5 text-xs font-mono text-center border-b last:border-b-0 border-slate-200 ${
                      qIdx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'
                    }`}
                  >
                    <div className="py-1 px-2 font-bold text-slate-900 border-r border-slate-200 tabular-nums">
                      Q.{qIdx + 1}
                    </div>
                    {sets.map((s, sIdx) => {
                      const qItem = s.questions[qIdx];
                      const letter = qItem
                        ? String.fromCharCode(65 + (qItem.correctIndex ?? 0))
                        : '—';
                      const origNum = s.originalNumbers[qIdx];
                      return (
                        <div
                          key={s.setLabel}
                          className={`py-1 px-2 ${
                            sIdx < 3 ? 'border-r border-slate-200' : ''
                          } tabular-nums`}
                        >
                          <strong className="text-emerald-800">{letter}</strong>
                          {s.setLabel !== 'A' && (
                            <span className="text-[10px] text-slate-500 ml-1">(A-{origNum})</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

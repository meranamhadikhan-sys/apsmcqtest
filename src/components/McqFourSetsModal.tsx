import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FileDown,
  FileText,
  Layers,
  Loader2,
  Printer,
  Shuffle,
  X,
} from 'lucide-react';
import {
  BOARD_PRINT_LABELS,
  ExamBoard,
  GRADE_LABELS,
  GradeLevel,
  MCQQuestion,
  SubjectName,
} from '../types';
import {
  GeneratedMcqSet,
  MCQ_SET_LABELS,
  McqSetLabel,
  buildFourMcqSets,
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
  paperDate?: string;
  grade: GradeLevel;
  subject: SubjectName;
  durationMinutes: number;
  marksPerQuestion?: number;
  negativeMarking?: boolean;
  negativeMarksPerWrong?: number;
  questions: MCQQuestion[];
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
  paperDate = '',
  grade,
  subject,
  durationMinutes,
  marksPerQuestion = 1,
  negativeMarking = false,
  negativeMarksPerWrong = 1,
  questions,
  onExportAction,
  onClose,
}: McqFourSetsModalProps) {
  const [viewMode, setViewMode] = useState<'all' | McqSetLabel | 'key'>('all');
  const [shuffleSeed, setShuffleSeed] = useState<number>(1);
  const [shuffleOptions, setShuffleOptions] = useState<boolean>(false);
  const [includeAnswerKey, setIncludeAnswerKey] = useState<boolean>(true);
  const [twoColumnMcqs, setTwoColumnMcqs] = useState<boolean>(questions.length >= 10);
  const [compactLayout, setCompactLayout] = useState<boolean>(true);
  const [paperSize, setPaperSize] = useState<'a4' | 'legal'>('a4');

  const [editTitle, setEditTitle] = useState(title);
  const [editSchoolName, setEditSchoolName] = useState(schoolName);
  const [editExamLabel, setEditExamLabel] = useState(examLabel);
  const [editPaperDate, setEditPaperDate] = useState(paperDate);

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const sets: GeneratedMcqSet[] = useMemo(
    () => buildFourMcqSets(questions, { shuffleSeed, shuffleOptions }),
    [questions, shuffleSeed, shuffleOptions],
  );

  const isRtlSubject = subject === 'Urdu' || subject === 'Islamiat';
  const mcqTotalMarks = Math.round(questions.length * marksPerQuestion * 100) / 100;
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
        formattedDate,
        grade,
        subject,
        durationMinutes,
        marksPerQuestion,
        negativeMarking,
        negativeMarksPerWrong,
        sets: targetSets,
        paperSize,
        compactLayout,
        twoColumnMcqs,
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
                MCQs Only ({questions.length}) · Same Questions, Reordered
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

        {/* Options & Header Quick Edit */}
        <div className="flex flex-wrap items-center gap-4 pt-1.5 border-t border-slate-100 text-xs">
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
              checked={twoColumnMcqs}
              onChange={(e) => setTwoColumnMcqs(e.target.checked)}
              className="w-3.5 h-3.5 accent-blue-700"
            />
            2-Column MCQs
          </label>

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
              checked={shuffleOptions}
              onChange={(e) => setShuffleOptions(e.target.checked)}
              className="w-3.5 h-3.5 accent-indigo-700"
            />
            Also Shuffle Options (A–D)
          </label>

          <label className="inline-flex items-center gap-1.5 font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeAnswerKey}
              onChange={(e) => setIncludeAnswerKey(e.target.checked)}
              className="w-3.5 h-3.5 accent-emerald-700"
            />
            Include Answer Key (Sets A–D)
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
          <input
            type="text"
            maxLength={140}
            value={editSchoolName}
            onChange={(e) => setEditSchoolName(e.target.value)}
            placeholder="School / Academy Name"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <input
            type="text"
            maxLength={80}
            value={editExamLabel}
            onChange={(e) => setEditExamLabel(e.target.value)}
            placeholder="Exam Label (e.g. Monthly Test)"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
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
            compactLayout ? 'p-3.5 space-y-4' : 'p-6 sm:p-8 space-y-6'
          }`}
        >
          {visibleSets.map((setItem, setRenderIdx) => (
            <div
              key={setItem.setLabel}
              {...(setRenderIdx > 0 ? { 'data-pdf-page-break': 'true' } : {})}
              className={`${setRenderIdx > 0 ? 'break-before-page pt-2 print:pt-0' : ''} space-y-2.5`}
            >
              {/* Set Header */}
              <div
                data-pdf-block="true"
                data-pdf-keep-with-next="true"
                className="border-2 border-slate-900 rounded-sm overflow-hidden"
              >
                <div className="grid grid-cols-[1fr_auto] items-stretch">
                  <div className={`${compactLayout ? 'px-3 py-2' : 'px-4 py-3'} space-y-0.5`}>
                    {editSchoolName.trim() && (
                      <div className="font-display text-sm sm:text-base font-bold uppercase tracking-wide text-slate-950">
                        {editSchoolName.trim()}
                      </div>
                    )}
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      {BOARD_PRINT_LABELS[board]}
                    </div>
                    <div className="font-display text-sm sm:text-base font-bold text-slate-900">
                      {activeTitle}
                      {editExamLabel.trim() ? ` · ${editExamLabel.trim()}` : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-700 tabular-nums pt-0.5">
                      <span>
                        Class: <strong className="text-slate-950">{GRADE_LABELS[grade]}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Subject: <strong className="text-slate-950">{subject}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        MCQs: <strong className="text-slate-950">{setItem.questions.length}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Marks: <strong className="text-slate-950">{mcqTotalMarks}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Time: <strong className="text-slate-950">{durationMinutes} Min</strong>
                      </span>
                      {formattedDate && (
                        <>
                          <span>·</span>
                          <span>
                            Date: <strong className="text-slate-950">{formattedDate}</strong>
                          </span>
                        </>
                      )}
                    </div>
                    {negativeMarking && (
                      <div className="text-[10.5px] font-semibold text-rose-800">
                        Negative Marking: −{negativeMarksPerWrong} mark(s) per wrong MCQ
                      </div>
                    )}
                  </div>

                  <div className="bg-slate-900 text-white px-4 py-2 flex flex-col items-center justify-center min-w-[115px] text-center">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-300">
                      PAPER CODE
                    </span>
                    <span className="font-display text-2xl font-extrabold tracking-wide leading-tight">
                      SET {setItem.setLabel}
                    </span>
                    <span className="text-[10px] font-mono text-slate-300">
                      Ver: {setItem.versionCode}
                    </span>
                  </div>
                </div>

                <div className="border-t border-slate-900 bg-slate-50 px-3 py-1.5 flex flex-wrap items-center justify-between gap-3 text-[11px] font-semibold text-slate-800">
                  <span>Student Name: ____________________________________</span>
                  <span>Roll No.: _____________________</span>
                  <span className="font-mono">
                    Set: <strong className="text-slate-950">{setItem.setLabel}</strong>
                  </span>
                </div>
              </div>

              <div
                data-pdf-block="true"
                data-pdf-keep-with-next="true"
                className="text-[11px] font-semibold text-slate-700 border-b border-slate-300 pb-1 flex items-center justify-between gap-2"
              >
                <span>
                  Note: Objective Section (MCQs Only) — Choose the correct option (A, B, C, or D).
                </span>
                <span className="font-mono text-[10px] text-slate-600 shrink-0">
                  SET-{setItem.setLabel} ({setItem.questions.length} MCQs)
                </span>
              </div>

              {/* MCQs Grid / List */}
              <ol
                className={
                  twoColumnMcqs
                    ? `grid grid-cols-2 gap-x-4 ${compactLayout ? 'gap-y-1.5' : 'gap-y-3'}`
                    : compactLayout
                      ? 'space-y-1.5'
                      : 'space-y-3'
                }
              >
                {setItem.questions.map((q, idx) => {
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
                            ? 'text-[11px] leading-[1.26] mb-0.5'
                            : 'text-[13px] leading-snug mb-1'
                        } font-medium text-slate-950`}
                      >
                        <span
                          dir="ltr"
                          className={`font-mono font-bold ${
                            rowIsRtl ? 'ml-1' : 'mr-1'
                          } tabular-nums inline-block`}
                        >
                          {idx + 1}.
                        </span>
                        {q.prompt}
                      </p>
                      <div
                        className={`grid grid-cols-2 gap-x-2.5 ${
                          compactLayout
                            ? 'gap-y-0 px-3 text-[10px]'
                            : 'gap-y-0.5 px-5 text-xs'
                        } text-slate-800`}
                      >
                        {q.options.map((opt, optIdx) => {
                          const letter = String.fromCharCode(65 + optIdx);
                          return (
                            <div key={optIdx} className="leading-tight flex items-start gap-1">
                              <span dir="ltr" className="font-mono font-semibold shrink-0">
                                ({letter})
                              </span>
                              <span>{opt}</span>
                            </div>
                          );
                        })}
                      </div>
                    </li>
                  );
                })}
              </ol>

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

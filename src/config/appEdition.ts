import { ExamBoard, GRADE_LABELS, GradeLevel } from '../types';

export type EditionClass = GradeLevel | 'SSC' | 'HSSC' | 'All';
export type EditionBoard = ExamBoard | 'All';

/**
 * Set to 'All' in the full 4-class platform.
 * Change this single value to:
 *   'SSC'      -> locks the app exclusively to 9th & 10th (SSC-I & SSC-II)
 *   'HSSC'     -> locks the app exclusively to 1st Year & 2nd Year (HSSC-I & HSSC-II)
 *   '9th' | '10th' | '1st A' | '2nd Year' -> locks to a single class
 * You can also set VITE_APP_CLASS in Netlify / Vercel environment variables without editing code.
 */
export const BUILD_LOCKED_CLASS: EditionClass = 'All';

/**
 * Set to 'All' in the dual-board platform.
 * Change this single value to:
 *   'fbise_nbf'  -> locks the entire app exclusively to Federal Board (FBISE / NBF)
 *   'punjab_ptb' -> locks the entire app exclusively to Punjab Board (BISE / PTB / PCTB)
 * You can also set VITE_APP_BOARD in Netlify / Vercel environment variables without editing code.
 */
export const BUILD_LOCKED_BOARD: EditionBoard = 'fbise_nbf';

export interface ClassEditionMeta {
  grade: EditionClass;
  board?: EditionBoard;
  queryKey:
    | 'fbise-all'
    | 'punjab-all'
    | 'ssc'
    | 'hssc'
    | '9th'
    | '10th'
    | '1st-a'
    | '2nd-year'
    | 'all';
  slug: string;
  badge: string;
  title: string;
  urduTitle: string;
  description: string;
  urduDescription: string;
  zipFilename: string;
  accentGradient: string;
  borderClass: string;
}

export const CLASS_EDITIONS: ClassEditionMeta[] = [
  {
    grade: 'All',
    board: 'fbise_nbf',
    queryKey: 'fbise-all',
    slug: '/fbise',
    badge: 'Federal Board · All 4 Classes',
    title: 'Federal Board Only — All Classes (9th, 10th, 1st A & 2nd Year)',
    urduTitle: 'فیڈرل بورڈ پورٹل (صرف فیڈرل بورڈ — چاروں کلاسز)',
    description:
      'Dedicated All-Classes package strictly for Federal Board (FBISE / National Book Foundation — NBF) with zero Punjab Board content.',
    urduDescription:
      'صرف فیڈرل بورڈ (FBISE / NBF) کی چاروں کلاسز (9th تا 2nd Year) کے لیے مکمل علیحدہ زپ — اس میں پنجاب بورڈ بالکل شامل نہیں۔',
    zipFilename: 'meritexam-fbise-all-classes.zip',
    accentGradient: 'from-blue-700 to-indigo-800',
    borderClass: 'border-blue-300',
  },
  {
    grade: 'All',
    board: 'punjab_ptb',
    queryKey: 'punjab-all',
    slug: '/punjab',
    badge: 'Punjab Board · All 4 Classes',
    title: 'Punjab Board Only — All Classes (9th, 10th, 1st A & 2nd Year)',
    urduTitle: 'پنجاب بورڈ پورٹل (صرف پنجاب بورڈ — چاروں کلاسز)',
    description:
      'Dedicated All-Classes package strictly for Punjab Board (BISE / PTB / PCTB) with zero Federal Board / NBF content.',
    urduDescription:
      'صرف پنجاب بورڈ (BISE / PTB / PCTB) کی چاروں کلاسز (9th تا 2nd Year) کے لیے مکمل علیحدہ زپ — اس میں فیڈرل بورڈ بالکل شامل نہیں۔',
    zipFilename: 'meritexam-punjab-all-classes.zip',
    accentGradient: 'from-emerald-600 to-teal-700',
    borderClass: 'border-emerald-300',
  },
  {
    grade: 'SSC',
    board: 'All',
    queryKey: 'ssc',
    slug: '/ssc',
    badge: 'SSC · 9th & 10th',
    title: 'SSC Portal (9th & 10th Classes)',
    urduTitle: 'ایس ایس سی پورٹل (9th اور 10th کلاس)',
    description:
      'Dedicated combined portal & standalone package strictly for Matric / SSC students and teachers (9th & 10th Classes).',
    urduDescription: 'صرف نہم (9th) اور دہم (10th) میٹرک کلاسز کے لیے مکمل علیحدہ پورٹل۔',
    zipFilename: 'meritexam-ssc.zip',
    accentGradient: 'from-blue-600 to-teal-600',
    borderClass: 'border-blue-300',
  },
  {
    grade: 'HSSC',
    board: 'All',
    queryKey: 'hssc',
    slug: '/hssc',
    badge: 'HSSC · 1st & 2nd Year',
    title: 'HSSC Portal (1st Year & 2nd Year)',
    urduTitle: 'ایچ ایس ایس سی پورٹل (1st Year اور 2nd Year)',
    description:
      'Dedicated combined portal & standalone package strictly for Intermediate / HSSC students and teachers (1st Year & 2nd Year).',
    urduDescription:
      'صرف فرسٹ ایئر (1st Year) اور سیکنڈ ایئر (2nd Year) انٹرمیڈیٹ کلاسز کے لیے مکمل علیحدہ پورٹل۔',
    zipFilename: 'meritexam-hssc.zip',
    accentGradient: 'from-indigo-600 to-amber-600',
    borderClass: 'border-indigo-300',
  },
  {
    grade: '9th',
    board: 'All',
    queryKey: '9th',
    slug: '/9th',
    badge: '9th Only',
    title: '9th Class (SSC-I) Portal',
    urduTitle: 'نہم کلاس (9th) پورٹل',
    description:
      'Dedicated portal & standalone package strictly for 9th Class (SSC-I) students, teachers, and board papers.',
    urduDescription:
      'صرف نہم کلاس (9th) کے اسٹوڈنٹس، ٹیچرز اور امتحانی پیپرز کے لیے مخصوص پورٹل۔',
    zipFilename: 'meritexam-9th-class.zip',
    accentGradient: 'from-blue-600 to-indigo-600',
    borderClass: 'border-blue-200',
  },
  {
    grade: '10th',
    board: 'All',
    queryKey: '10th',
    slug: '/10th',
    badge: '10th Only',
    title: '10th Class (SSC-II) Portal',
    urduTitle: 'دہم کلاس (10th) پورٹل',
    description:
      'Dedicated portal & standalone package strictly for 10th Class (SSC-II) students, teachers, and board papers.',
    urduDescription:
      'صرف دہم کلاس (10th) کے اسٹوڈنٹس، ٹیچرز اور امتحانی پیپرز کے لیے مخصوص پورٹل۔',
    zipFilename: 'meritexam-10th-class.zip',
    accentGradient: 'from-teal-600 to-emerald-600',
    borderClass: 'border-teal-200',
  },
  {
    grade: '1st A',
    board: 'All',
    queryKey: '1st-a',
    slug: '/1st-year',
    badge: '1st Year Only',
    title: '1st Year / 11th (HSSC-I) Portal',
    urduTitle: 'فرسٹ ایئر (1st Year / 11th) پورٹل',
    description:
      'Dedicated portal & standalone package strictly for 1st Year / 1st A (HSSC-I) students, teachers, and board papers.',
    urduDescription:
      'صرف فرسٹ ایئر (11th) کے اسٹوڈنٹس، ٹیچرز اور امتحانی پیپرز کے لیے مخصوص پورٹل۔',
    zipFilename: 'meritexam-1st-year.zip',
    accentGradient: 'from-indigo-600 to-purple-600',
    borderClass: 'border-indigo-200',
  },
  {
    grade: '2nd Year',
    board: 'All',
    queryKey: '2nd-year',
    slug: '/2nd-year',
    badge: '2nd Year Only',
    title: '2nd Year / 12th (HSSC-II) Portal',
    urduTitle: 'سیکنڈ ایئر (2nd Year / 12th) پورٹل',
    description:
      'Dedicated portal & standalone package strictly for 2nd Year / 12th (HSSC-II) students, teachers, and board papers.',
    urduDescription:
      'صرف سیکنڈ ایئر (12th) کے اسٹوڈنٹس، ٹیچرز اور امتحانی پیپرز کے لیے مخصوص پورٹل۔',
    zipFilename: 'meritexam-2nd-year.zip',
    accentGradient: 'from-amber-500 to-orange-600',
    borderClass: 'border-amber-200',
  },
  {
    grade: 'All',
    board: 'All',
    queryKey: 'all',
    slug: '/',
    badge: 'Dual Board (All 4 Classes)',
    title: 'Combined Dual-Board Portal (FBISE + Punjab)',
    urduTitle: 'مکمل دو بورڈ ویب سائٹ (فیڈرل + پنجاب)',
    description:
      'Full combined platform supporting both Federal Board and Punjab Board across all 4 classes (9th, 10th, 1st A, 2nd Year).',
    urduDescription:
      'مکمل ویب سائٹ جس میں فیڈرل اور پنجاب دونوں بورڈز کی چاروں کلاسز ایک ساتھ شامل ہیں۔',
    zipFilename: 'meritexam-complete-all-classes.zip',
    accentGradient: 'from-slate-800 to-blue-900',
    borderClass: 'border-slate-300',
  },
];

export function normalizeEditionClass(raw: unknown): EditionClass {
  if (typeof raw !== 'string') return 'All';
  const cleaned = raw.trim().toLowerCase().replace(/[_/]+/g, ' ').replace(/\s+/g, ' ');
  if (!cleaned || cleaned === 'all' || cleaned === 'fbise-all' || cleaned === 'punjab-all') {
    return 'All';
  }

  if (cleaned === 'ssc' || cleaned === 'matric' || cleaned === '9th-10th' || cleaned === '9th 10th') {
    return 'SSC';
  }
  if (
    cleaned === 'hssc' ||
    cleaned === 'inter' ||
    cleaned === 'intermediate' ||
    cleaned === 'fsc' ||
    cleaned === '11th-12th' ||
    cleaned === '11th 12th'
  ) {
    return 'HSSC';
  }

  if (cleaned === '9' || cleaned === '9th' || cleaned === 'ssc-1' || cleaned === 'ssc-i' || cleaned === 'ninth') {
    return '9th';
  }
  if (cleaned === '10' || cleaned === '10th' || cleaned === 'ssc-2' || cleaned === 'ssc-ii' || cleaned === 'tenth') {
    return '10th';
  }
  if (
    cleaned === '1st a' ||
    cleaned === '1st-a' ||
    cleaned === '1sta' ||
    cleaned === '1st year' ||
    cleaned === '1st-year' ||
    cleaned === '11' ||
    cleaned === '11th' ||
    cleaned === 'hssc-1' ||
    cleaned === 'hssc-i'
  ) {
    return '1st A';
  }
  if (
    cleaned === '2nd year' ||
    cleaned === '2nd-year' ||
    cleaned === '2ndyear' ||
    cleaned === '12' ||
    cleaned === '12th' ||
    cleaned === 'hssc-2' ||
    cleaned === 'hssc-ii'
  ) {
    return '2nd Year';
  }
  return 'All';
}

export function normalizeEditionBoard(raw: unknown): EditionBoard {
  if (typeof raw !== 'string') return 'All';
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '_');
  if (!cleaned || cleaned === 'all') return 'All';
  if (
    cleaned === 'fbise_nbf' ||
    cleaned === 'fbise' ||
    cleaned === 'fbise-all' ||
    cleaned === 'fbise_all' ||
    cleaned === 'federal' ||
    cleaned === 'nbf'
  ) {
    return 'fbise_nbf';
  }
  if (
    cleaned === 'punjab_ptb' ||
    cleaned === 'punjab' ||
    cleaned === 'punjab-all' ||
    cleaned === 'punjab_all' ||
    cleaned === 'ptb' ||
    cleaned === 'pctb' ||
    cleaned === 'pectaa' ||
    cleaned === 'bise_punjab'
  ) {
    return 'punjab_ptb';
  }
  return 'All';
}

export function getEditionAllowedGrades(edition: EditionClass): GradeLevel[] {
  if (edition === 'SSC') return ['9th', '10th'];
  if (edition === 'HSSC') return ['1st A', '2nd Year'];
  if (edition === 'All') return ['9th', '10th', '1st A', '2nd Year'];
  return [edition];
}

export function isEditionRestricted(edition: EditionClass): boolean {
  return edition !== 'All';
}

export function isGradeAllowedInEdition(grade: string | undefined, edition: EditionClass): boolean {
  if (edition === 'All') return true;
  if (!grade) return false;
  return getEditionAllowedGrades(edition).includes(grade.trim() as GradeLevel);
}

export function getBuildLockedEdition(): EditionClass {
  if (BUILD_LOCKED_CLASS !== 'All') {
    return BUILD_LOCKED_CLASS;
  }
  const envRaw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_APP_CLASS as string | undefined)
      : undefined;
  return normalizeEditionClass(envRaw);
}

export function isBuildLockedEdition(): boolean {
  return getBuildLockedEdition() !== 'All';
}

export function getBuildLockedBoard(): EditionBoard {
  if (BUILD_LOCKED_BOARD !== 'All') {
    return BUILD_LOCKED_BOARD;
  }
  const envRaw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.VITE_APP_BOARD as string | undefined)
      : undefined;
  return normalizeEditionBoard(envRaw);
}

export function isBuildLockedBoard(): boolean {
  return getBuildLockedBoard() !== 'All';
}

export function isBoardRestricted(board: EditionBoard): boolean {
  return board !== 'All';
}

export function getActiveEditionClass(): EditionClass {
  const buildLocked = getBuildLockedEdition();
  if (buildLocked !== 'All') {
    return buildLocked;
  }

  if (typeof window === 'undefined') {
    return 'All';
  }

  const params = new URLSearchParams(window.location.search);
  const queryClass = normalizeEditionClass(params.get('class'));
  if (queryClass !== 'All') {
    return queryClass;
  }

  const firstSegment = window.location.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)[0];
  if (firstSegment) {
    const pathClass = normalizeEditionClass(firstSegment);
    if (pathClass !== 'All') {
      return pathClass;
    }
  }

  return 'All';
}

export function getActiveEditionBoard(): EditionBoard {
  const buildLocked = getBuildLockedBoard();
  if (buildLocked !== 'All') {
    return buildLocked;
  }

  if (typeof window === 'undefined') {
    return 'All';
  }

  const params = new URLSearchParams(window.location.search);
  const queryBoard = normalizeEditionBoard(params.get('board'));
  if (queryBoard !== 'All') {
    return queryBoard;
  }

  const queryClassAsBoard = normalizeEditionBoard(params.get('class'));
  if (queryClassAsBoard !== 'All') {
    return queryClassAsBoard;
  }

  const firstSegment = window.location.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)[0];
  if (firstSegment) {
    const pathBoard = normalizeEditionBoard(firstSegment);
    if (pathBoard !== 'All') {
      return pathBoard;
    }
  }

  return 'All';
}

export function getAllowedExamBoards(board: EditionBoard): ExamBoard[] {
  if (board === 'fbise_nbf') return ['fbise_nbf'];
  if (board === 'punjab_ptb') return ['punjab_ptb'];
  return ['fbise_nbf', 'punjab_ptb'];
}

export function isTestBoardAllowed(
  testBoard: ExamBoard | undefined,
  activeBoard: EditionBoard,
): boolean {
  if (activeBoard === 'All') return true;
  const resolved: ExamBoard = testBoard ?? 'fbise_nbf';
  return resolved === activeBoard;
}

export function getClassPathSlug(edition: EditionClass): string {
  const matched = CLASS_EDITIONS.find(
    (e) => e.grade === edition && (e.board ?? 'All') === 'All',
  );
  return matched ? matched.slug : '/';
}

export function getEditionLabel(edition: EditionClass): string {
  if (edition === 'All') return 'All Classes (9th, 10th, 1st A & 2nd Year)';
  if (edition === 'SSC') return 'SSC (9th & 10th Classes)';
  if (edition === 'HSSC') return 'HSSC (1st Year & 2nd Year)';
  return GRADE_LABELS[edition];
}

export function getEditionShortBadge(edition: EditionClass): string {
  if (edition === 'All') return 'All Classes';
  if (edition === 'SSC') return 'SSC (9th & 10th)';
  if (edition === 'HSSC') return 'HSSC (1st & 2nd Year)';
  return edition;
}

export function getBoardEditionLabel(board: EditionBoard): string {
  if (board === 'fbise_nbf') return 'Federal Board (FBISE · NBF)';
  if (board === 'punjab_ptb') return 'Punjab Board (BISE · PTB / PCTB)';
  return 'Federal Board (FBISE) & Punjab Board (PTB)';
}

export function getBoardEditionShortBadge(board: EditionBoard): string {
  if (board === 'fbise_nbf') return 'Federal Board Only';
  if (board === 'punjab_ptb') return 'Punjab Board Only';
  return 'Dual Board';
}

export function getBoardCurriculumLabel(board: EditionBoard): string {
  if (board === 'fbise_nbf') {
    return 'Federal Board (FBISE · National Book Foundation — NBF) — Sciences & Arts';
  }
  if (board === 'punjab_ptb') {
    return 'Punjab Board (BISE · Punjab Textbook Board — PTB / PCTB) — Sciences & Arts';
  }
  return 'Federal Board (FBISE · NBF) & Punjab Board (PTB / PCTB) — Sciences & Arts';
}

export function getVisiblePortalEditions(activeBoard: EditionBoard): ClassEditionMeta[] {
  if (activeBoard === 'All') return CLASS_EDITIONS;
  return CLASS_EDITIONS.filter((ed) => {
    const edBoard = ed.board ?? 'All';
    if (edBoard === 'All') {
      return ed.grade !== 'All';
    }
    return edBoard === activeBoard;
  });
}

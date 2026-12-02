import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAIN_ADMIN_EMAIL = 'meranamasimkhan@gmail.com';

function getFirebaseConfig() {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
      apiKey?: string;
      firestoreDatabaseId?: string;
    };
  } catch {
    return null;
  }
}

async function verifyMainAdminBearerToken(authHeader: string | undefined): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return false;

  const fbConfig = getFirebaseConfig();
  if (!fbConfig?.apiKey) return false;

  const lookupRes = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!lookupRes.ok) return false;
  const lookupData = (await lookupRes.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const user = lookupData.users?.[0];
  if (!user?.localId || !user?.email || !user.emailVerified) return false;

  return user.email.trim().toLowerCase() === MAIN_ADMIN_EMAIL;
}

function addDirectoryToZip(zip: JSZip, baseDir: string, currentDir: string) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(currentDir, entry.name);
    const relPath = path.relative(baseDir, fullPath).replace(/\\/g, '/');

    if (
      entry.name === 'node_modules' ||
      entry.name === 'dist' ||
      entry.name === 'build' ||
      entry.name === '.git' ||
      entry.name === '.DS_Store' ||
      entry.name === 'bun.lock' ||
      entry.name.endsWith('.log')
    ) {
      continue;
    }

    if (entry.name.startsWith('.env') && entry.name !== '.env.example') {
      continue;
    }

    if (relPath === 'public/assets/aistudio' || relPath.startsWith('public/assets/aistudio/')) {
      continue;
    }

    if (entry.isDirectory()) {
      addDirectoryToZip(zip, baseDir, fullPath);
    } else if (entry.isFile()) {
      zip.file(relPath, fs.readFileSync(fullPath));
    }
  }
}

interface EditionZipConfig {
  grade: 'SSC' | 'HSSC' | '9th' | '10th' | '1st A' | '2nd Year' | 'All';
  board: 'fbise_nbf' | 'punjab_ptb' | 'All';
  titleLabel: string;
  shortName: string;
  description: string;
  zipFilename: string;
}

const ZIP_GRADES = ['9th', '10th', '1st A', '2nd Year'] as const;
const ZIP_SUBJECTS = [
  'Physics',
  'Chemistry',
  'Biology',
  'Math',
  'Computer Science',
  'English',
  'Urdu',
  'Islamiat',
  'Pakistan Studies',
  'General Science',
  'General Math',
  'Civics',
  'Economics',
  'Education',
  'Islamic Studies',
  'History',
  'Geography',
  'Sociology',
  'Psychology',
  'Home Economics',
] as const;

function buildEmptySyllabusObjectLiteral(): string {
  const gradeEntries = ZIP_GRADES.map((g) => {
    const subjEntries = ZIP_SUBJECTS.map((s) => `    '${s}': [],`).join('\n');
    return `  '${g}': {\n${subjEntries}\n  },`;
  }).join('\n');
  return `{\n${gradeEntries}\n}`;
}

function resolveEditionZipConfig(rawClass: unknown, rawBoard?: unknown): EditionZipConfig {
  const classVal = typeof rawClass === 'string' ? rawClass.trim().toLowerCase() : '';
  const boardVal = typeof rawBoard === 'string' ? rawBoard.trim().toLowerCase() : '';

  let board: EditionZipConfig['board'] = 'All';
  if (
    boardVal === 'fbise_nbf' ||
    boardVal === 'fbise' ||
    boardVal === 'fbise-all' ||
    boardVal === 'federal' ||
    boardVal === 'nbf' ||
    classVal === 'fbise-all' ||
    classVal === 'fbise'
  ) {
    board = 'fbise_nbf';
  } else if (
    boardVal === 'punjab_ptb' ||
    boardVal === 'punjab' ||
    boardVal === 'punjab-all' ||
    boardVal === 'ptb' ||
    boardVal === 'pctb' ||
    classVal === 'punjab-all' ||
    classVal === 'punjab'
  ) {
    board = 'punjab_ptb';
  }

  let grade: EditionZipConfig['grade'] = 'All';
  let gradeSlug = 'all-classes';
  let gradeLabel = 'All Classes (9th, 10th, 1st A & 2nd Year)';

  if (classVal === 'ssc' || classVal === 'matric') {
    grade = 'SSC';
    gradeSlug = 'ssc';
    gradeLabel = 'SSC (9th & 10th Classes)';
  } else if (classVal === 'hssc' || classVal === 'inter' || classVal === 'intermediate') {
    grade = 'HSSC';
    gradeSlug = 'hssc';
    gradeLabel = 'HSSC (1st Year & 2nd Year)';
  } else if (classVal === '9th' || classVal === '9') {
    grade = '9th';
    gradeSlug = '9th-class';
    gradeLabel = '9th Class (SSC-I)';
  } else if (classVal === '10th' || classVal === '10') {
    grade = '10th';
    gradeSlug = '10th-class';
    gradeLabel = '10th Class (SSC-II)';
  } else if (classVal === '1st-a' || classVal === '1st a' || classVal === '1st-year' || classVal === '11th') {
    grade = '1st A';
    gradeSlug = '1st-year';
    gradeLabel = '1st Year / 11th (HSSC-I)';
  } else if (classVal === '2nd-year' || classVal === '2nd year' || classVal === '12th') {
    grade = '2nd Year';
    gradeSlug = '2nd-year';
    gradeLabel = '2nd Year / 12th (HSSC-II)';
  }

  if (board === 'fbise_nbf') {
    const titleLabel =
      grade === 'All'
        ? 'Federal Board (FBISE / NBF) — All Classes (9th, 10th, 1st A & 2nd Year)'
        : `Federal Board (FBISE / NBF) — ${gradeLabel}`;
    return {
      grade,
      board,
      titleLabel,
      shortName: `MeritExam — Federal Board (${grade === 'All' ? 'All Classes' : grade})`,
      description: `${titleLabel} online MCQ & exam paper portal strictly for Federal Board (FBISE / National Book Foundation — NBF).`,
      zipFilename: `meritexam-fbise-${gradeSlug}.zip`,
    };
  }

  if (board === 'punjab_ptb') {
    const titleLabel =
      grade === 'All'
        ? 'Punjab Board (BISE / PTB) — All Classes (9th, 10th, 1st A & 2nd Year)'
        : `Punjab Board (BISE / PTB) — ${gradeLabel}`;
    return {
      grade,
      board,
      titleLabel,
      shortName: `MeritExam — Punjab Board (${grade === 'All' ? 'All Classes' : grade})`,
      description: `${titleLabel} online MCQ & exam paper portal strictly for Punjab Board (BISE / Punjab Textbook Board — PTB / PCTB).`,
      zipFilename: `meritexam-punjab-${gradeSlug}.zip`,
    };
  }

  const titleLabel =
    grade === 'All'
      ? 'Complete All-Classes (9th, 10th, 1st A & 2nd Year)'
      : gradeLabel;
  return {
    grade,
    board: 'All',
    titleLabel,
    shortName: `MeritExam — ${grade === 'All' ? 'All Classes' : grade}`,
    description: `${titleLabel} Federal Board (FBISE / NBF) & Punjab Board (PTB) online examination portal covering all 20 Sciences, Compulsory, and Arts books.`,
    zipFilename:
      grade === 'All' ? 'meritexam-complete-all-classes.zip' : `meritexam-${gradeSlug}.zip`,
  };
}

function buildDeploymentGuideText(cfg: EditionZipConfig): string {
  const boardSummary =
    cfg.board === 'fbise_nbf'
      ? 'Federal Board Only (FBISE / NBF — Zero Punjab Board)'
      : cfg.board === 'punjab_ptb'
        ? 'Punjab Board Only (BISE / PTB / PCTB — Zero Federal Board)'
        : 'Dual Board (Federal Board FBISE + Punjab Board PTB)';
  return `====================================================================
MERITEXAM DEPLOYMENT GUIDE — ${cfg.titleLabel.toUpperCase()}
====================================================================

EDITION INCLUDED IN THIS ZIP:
- Locked Class Mode: ${cfg.grade} (${cfg.titleLabel})
- Locked Board Mode: ${cfg.board} (${boardSummary})

STEP 1: UPLOAD TO GITHUB
1. Create a GitHub repository in your target GitHub account.
2. Upload all files from this ZIP to the repository (extract first, then push/upload).

STEP 2: DEPLOY FREE ON VERCEL OR NETLIFY
- Build Command: npm run build
- Output Directory: dist
- Install Command: npm install --legacy-peer-deps
- Environment Variables to add in Vercel / Netlify Settings:
  1) GEMINI_API_KEY = <your free Google AI Studio Gemini API key>
  2) Optional override: VITE_APP_CLASS = "${cfg.grade}"
  3) Optional override: VITE_APP_BOARD = "${cfg.board}"

STEP 3: CONNECT OWN FREE FIREBASE PROJECT (FOR INDEPENDENT FREE QUOTA)
1. Create a free Firebase project (Spark Plan) at https://console.firebase.google.com
2. Enable Authentication -> Google Sign-In.
3. Add your new Vercel/Netlify custom domain inside:
   Authentication -> Settings -> Authorized domains.
4. Create a Cloud Firestore database and deploy the included "firestore.rules" file.
5. Replace "firebase-applet-config.json" with your new Firebase project's web config
   (set "firestoreDatabaseId": "(default)" unless using a named database).

====================================================================
اردو رہنمائی (URDU GUIDE)
====================================================================
یہ ZIP فائل خاص طور پر "${cfg.titleLabel}" کے لیے تیار کی گئی ہے۔
- بورڈ لاک: ${boardSummary}
1. اس کو اپنے علیحدہ GitHub اکاؤنٹ میں اپ لوڈ کریں۔
2. Vercel یا Netlify پر فری Deploy کریں اور Environment Variables میں اپنا GEMINI_API_KEY شامل کریں۔
3. مکمل الگ فری Firebase حد (50k Reads / 20k Writes روزانہ) کے لیے نیا فری Firebase پروجیکٹ بنائیں،
   Google Login آن کریں، اپنا نیا ڈومین Authorized Domains میں ایڈ کریں، اور firebase-applet-config.json تبدیل کریں۔
====================================================================
`;
}

async function applyEditionOverridesToZip(zip: JSZip, cfg: EditionZipConfig) {
  zip.file('DEPLOYMENT_GUIDE_URDU_ENGLISH.txt', buildDeploymentGuideText(cfg));
  if (cfg.grade === 'All' && cfg.board === 'All') return;

  const editionFile = zip.file('src/config/appEdition.ts');
  if (editionFile) {
    let content = await editionFile.async('string');
    content = content.replace(
      /export const BUILD_LOCKED_CLASS: EditionClass = ['"][^'"]+['"];/,
      `export const BUILD_LOCKED_CLASS: EditionClass = '${cfg.grade}';`,
    );
    content = content.replace(
      /export const BUILD_LOCKED_BOARD: EditionBoard = ['"][^'"]+['"];/,
      `export const BUILD_LOCKED_BOARD: EditionBoard = '${cfg.board}';`,
    );
    zip.file('src/config/appEdition.ts', content);
  }

  const indexFile = zip.file('index.html');
  if (indexFile) {
    const html = await indexFile.async('string');
    const title = `MeritExam — ${cfg.titleLabel} Examination Portal`;
    const desc = cfg.description;
    const updatedHtml = html
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
      .replace(
        /<meta\s+name="description"\s+content="[^"]*"\s*\/>/i,
        `<meta name="description" content="${desc}" />`,
      )
      .replace(
        /<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/i,
        `<meta property="og:title" content="${title}" />`,
      )
      .replace(
        /<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/i,
        `<meta property="og:description" content="${desc}" />`,
      );
    zip.file('index.html', updatedHtml);
  }

  const metaFile = zip.file('metadata.json');
  if (metaFile) {
    try {
      const meta = JSON.parse(await metaFile.async('string')) as Record<string, unknown>;
      meta.name = cfg.shortName;
      meta.description = cfg.description;
      zip.file('metadata.json', JSON.stringify(meta, null, 2));
    } catch {
      // ignore if invalid JSON
    }
  }

  if (cfg.board === 'fbise_nbf') {
    const emptyMap = buildEmptySyllabusObjectLiteral();
    zip.file(
      'src/data/punjabSyllabus.ts',
      `import type { GradeLevel, SubjectName } from '../types';\n\n// Excluded in Federal Board (FBISE / NBF) Only edition\nexport const PUNJAB_SYLLABUS_CHAPTERS: Record<GradeLevel, Record<SubjectName, string[]>> = ${emptyMap};\n`,
    );

    const typesFile = zip.file('src/types.ts');
    if (typesFile) {
      let typesContent = await typesFile.async('string');
      typesContent = typesContent
        .replace(
          /export const CURRICULUM_BOARD_LABEL =\s*['"][^'"]+['"];/,
          `export const CURRICULUM_BOARD_LABEL =\n  'Federal Board (FBISE · National Book Foundation — NBF) — Sciences & Arts';`,
        )
        .replace(
          /export const EXAM_BOARDS:[\s\S]*?\]\s*;/,
          `export const EXAM_BOARDS: Array<{\n  value: ExamBoard;\n  label: string;\n  shortLabel: string;\n}> = [\n  {\n    value: 'fbise_nbf',\n    label: 'Federal Board (FBISE · National Book Foundation — NBF)',\n    shortLabel: 'Federal Board (FBISE / NBF)',\n  },\n];`,
        );
      zip.file('src/types.ts', typesContent);
    }
  } else if (cfg.board === 'punjab_ptb') {
    const emptyMap = buildEmptySyllabusObjectLiteral();

    const typesFile = zip.file('src/types.ts');
    if (typesFile) {
      let typesContent = await typesFile.async('string');
      typesContent = typesContent
        .replace(
          /export const CURRICULUM_BOARD_LABEL =\s*['"][^'"]+['"];/,
          `export const CURRICULUM_BOARD_LABEL =\n  'Punjab Board (BISE · Punjab Textbook Board — PTB / PCTB) — Sciences & Arts';`,
        )
        .replace(
          /export const EXAM_BOARDS:[\s\S]*?\]\s*;/,
          `export const EXAM_BOARDS: Array<{\n  value: ExamBoard;\n  label: string;\n  shortLabel: string;\n}> = [\n  {\n    value: 'punjab_ptb',\n    label: 'Punjab Board (BISE · Punjab Textbook Board — PTB / PCTB)',\n    shortLabel: 'Punjab Board (PTB / PCTB)',\n  },\n];`,
        )
        .replace(
          /\/\/ Official National Book Foundation[\s\S]*?export const SYLLABUS_CHAPTERS: Record<GradeLevel, Record<SubjectName, string\[\]>> = \{[\s\S]*?\n\};/,
          `// Excluded in Punjab Board (BISE / PTB) Only edition\nexport const SYLLABUS_CHAPTERS: Record<GradeLevel, Record<SubjectName, string[]>> = ${emptyMap};`,
        );
      zip.file('src/types.ts', typesContent);
    }

    zip.file(
      'src/data/fbiseExclusions.ts',
      `import { ExamBoard, GradeLevel, SubjectName } from '../types';

export interface FbiseSubjectExclusionProfile {
  excludedWholeChapters: string[];
  excludedTopicsPrompt: string[];
  importantPaperRules: string[];
}

export function getFbiseExclusionProfile(
  _grade: GradeLevel,
  _subject: SubjectName,
): FbiseSubjectExclusionProfile | null {
  return null;
}

export function isFbiseExcludedChapter(
  _board: ExamBoard,
  _grade: GradeLevel,
  _subject: SubjectName,
  _chapterName: string,
): boolean {
  return false;
}

export function getSummativeFbiseChapters(
  _board: ExamBoard,
  _grade: GradeLevel,
  _subject: SubjectName,
  chapters: string[],
): string[] {
  return chapters;
}

export function buildFbiseExclusionPromptBlock(
  _board: ExamBoard,
  _grade: GradeLevel,
  _subject: SubjectName,
  _selectedChapters?: string[],
): string {
  return '';
}
`,
    );

    zip.file(
      'src/utils/apsacsMonogram.ts',
      `export const APSACS_MONOGRAM_STORAGE_KEY = 'meritexam_custom_monogram_v1';
export const APSACS_MONOGRAM_PNG_DATA_URL = '';
export const APSACS_MONOGRAM_SVG = '';

function renderImageToPngBytes(
  src: string,
  targetWidth: number,
  targetHeight: number,
): Promise<{ dataUrl: string; bytes: Uint8Array; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const naturalW = img.naturalWidth || targetWidth;
      const naturalH = img.naturalHeight || targetHeight;
      const scale = Math.min(targetWidth / naturalW, targetHeight / naturalH);
      const drawW = Math.max(1, Math.round(naturalW * scale));
      const drawH = Math.max(1, Math.round(naturalH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = drawW;
      canvas.height = drawH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable for logo rendering.'));
        return;
      }
      ctx.clearRect(0, 0, drawW, drawH);
      ctx.drawImage(img, 0, 0, drawW, drawH);
      const dataUrl = canvas.toDataURL('image/png');
      canvas.toBlob(async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode logo PNG.'));
          return;
        }
        const buffer = await blob.arrayBuffer();
        resolve({ dataUrl, bytes: new Uint8Array(buffer), width: drawW, height: drawH });
      }, 'image/png');
    };
    img.onerror = () => reject(new Error('Failed to load logo image.'));
    img.src = src;
  });
}

export async function getApsacsMonogramPngDataUrl(): Promise<string> {
  return '';
}

export async function getMonogramForWordExport(
  customDataUrl?: string,
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  try {
    if (customDataUrl && customDataUrl.trim()) {
      const res = await renderImageToPngBytes(customDataUrl.trim(), 360, 370);
      return { bytes: res.bytes, width: res.width, height: res.height };
    }
    return null;
  } catch {
    return null;
  }
}

export async function normalizeUploadedMonogramFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const res = await renderImageToPngBytes(objectUrl, 360, 370);
    return res.dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
`,
    );
  }
}

const VALID_GRADES = ['9th', '10th', '1st A', '2nd Year'] as const;
const VALID_SUBJECTS = [
  'Physics',
  'Chemistry',
  'Biology',
  'Math',
  'Computer Science',
  'English',
  'Urdu',
  'Islamiat',
  'Pakistan Studies',
  'General Science',
  'General Math',
  'Civics',
  'Economics',
  'Education',
  'Islamic Studies',
  'History',
  'Geography',
  'Sociology',
  'Psychology',
  'Home Economics',
] as const;
const VALID_DIFFICULTIES = ['Standard', 'Conceptual', 'Board Exam'] as const;

type GradeOption = (typeof VALID_GRADES)[number];
type SubjectOption = (typeof VALID_SUBJECTS)[number];
type DifficultyOption = (typeof VALID_DIFFICULTIES)[number];

interface GeneratedQuestion {
  prompt: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  topicTag: string;
}

interface GeneratedSubjectiveQuestion {
  prompt: string;
  suggestedAnswer: string;
  marks: number;
  topicTag: string;
  orPrompt?: string;
  orSuggestedAnswer?: string;
}

function getGenAIClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/mcq/generate', async (req, res) => {
    try {
      const body = req.body ?? {};
      const grade = body.grade as GradeOption;
      const subject = body.subject as SubjectOption;
      const difficulty = (VALID_DIFFICULTIES.includes(body.difficulty)
        ? body.difficulty
        : 'Standard') as DifficultyOption;
      const rawTopic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 500) : '';

      const rawCount = body.questionCount === undefined ? 10 : Number(body.questionCount);
      const questionCount = Number.isInteger(rawCount)
        ? Math.min(Math.max(rawCount, 0), 50)
        : 10;

      const rawShortCount = Number(body.shortQuestionCount);
      const shortQuestionCount = Number.isInteger(rawShortCount)
        ? Math.min(Math.max(rawShortCount, 0), 25)
        : 0;

      const rawLongCount = Number(body.longQuestionCount);
      const longQuestionCount = Number.isInteger(rawLongCount)
        ? Math.min(Math.max(rawLongCount, 0), 15)
        : 0;

      const includeShortOr = body.includeShortOr === true;
      const includeLongOr = body.includeLongOr === true;

      const rawShortMarks = Number(body.shortMarks);
      const shortMarks = Number.isFinite(rawShortMarks) && rawShortMarks >= 1 && rawShortMarks <= 10
        ? Math.round(rawShortMarks * 100) / 100
        : 3;

      const rawLongMarks = Number(body.longMarks);
      const longMarks = Number.isFinite(rawLongMarks) && rawLongMarks >= 1 && rawLongMarks <= 25
        ? Math.round(rawLongMarks * 100) / 100
        : 8;

      const longMarksList: number[] = Array.isArray(body.longMarksList)
        ? body.longMarksList
            .map((v: unknown) => Number(v))
            .filter((n: number) => Number.isFinite(n) && n >= 1 && n <= 25)
            .map((n: number) => Math.round(n * 100) / 100)
            .slice(0, longQuestionCount)
        : [];

      const rawFbiseExclusionClause =
        typeof body.fbiseExclusionClause === 'string'
          ? body.fbiseExclusionClause.trim().slice(0, 2600)
          : '';

      const mcqGenerationMode =
        body.mcqGenerationMode === 'general_only' || body.mcqGenerationMode === 'scenario_set'
          ? body.mcqGenerationMode
          : undefined;
      const rawScenarioIndex = Number(body.scenarioIndex);
      const scenarioIndex =
        Number.isInteger(rawScenarioIndex) && rawScenarioIndex >= 1 && rawScenarioIndex <= 30
          ? rawScenarioIndex
          : 1;
      const rawScenarioPassage =
        typeof body.scenarioPassage === 'string' ? body.scenarioPassage.trim().slice(0, 1600) : '';
      const rawScenarioTitle =
        typeof body.scenarioTitle === 'string' ? body.scenarioTitle.trim().slice(0, 160) : '';
      const needsNewScenarioSchema =
        mcqGenerationMode === 'scenario_set' && questionCount > 0 && !rawScenarioPassage;

      if (!VALID_GRADES.includes(grade)) {
        res.status(400).json({ error: 'Invalid grade. Choose 9th, 10th, 1st A, or 2nd Year.' });
        return;
      }
      if (!VALID_SUBJECTS.includes(subject)) {
        res.status(400).json({ error: 'Invalid subject selected for curriculum.' });
        return;
      }
      if (questionCount + shortQuestionCount + longQuestionCount < 1) {
        res.status(400).json({ error: 'Please request at least 1 MCQ, Short Question, or Long Question.' });
        return;
      }

      const ai = getGenAIClient();

      const board = body.board === 'punjab_ptb' ? 'punjab_ptb' : 'fbise_nbf';
      const isPunjab = board === 'punjab_ptb';

      const gradeCurriculumLabel = isPunjab
        ? grade === '9th'
          ? '9th Class (SSC-I — Punjab Board BISE / Punjab Textbook Board PTB)'
          : grade === '10th'
            ? '10th Class (SSC-II — Punjab Board BISE / Punjab Textbook Board PTB)'
            : grade === '1st A'
              ? '11th Class / 1st Year (HSSC-I — Punjab Board BISE / Punjab Textbook Board PTB Book I & III)'
              : '12th Class / 2nd Year (HSSC-II — Punjab Board BISE / Punjab Textbook Board PTB Book II & Mr. Chips)'
        : grade === '9th'
          ? '9th Class (SSC-I — Federal Board FBISE / National Book Foundation NBF)'
          : grade === '10th'
            ? '10th Class (SSC-II — Federal Board FBISE / National Book Foundation NBF)'
            : grade === '1st A'
              ? '1st Year / 1st A (HSSC-I — Federal Board FBISE / National Book Foundation NBF)'
              : '2nd Year (HSSC-II — Federal Board FBISE / National Book Foundation NBF)';

      const rawSelectedChapters = Array.isArray(body.selectedChapters)
        ? body.selectedChapters
            .filter((item: unknown): item is string => typeof item === 'string')
            .map((item: string) => item.trim().slice(0, 120))
            .filter((item: string) => item.length > 0)
            .slice(0, 30)
        : [];

      const rawSyllabusChapters = Array.isArray(body.syllabusChapters)
        ? body.syllabusChapters
            .filter((item: unknown): item is string => typeof item === 'string')
            .map((item: string) => item.trim().slice(0, 120))
            .filter((item: string) => item.length > 0)
            .slice(0, 30)
        : [];

      const boardShortName = isPunjab
        ? 'Punjab Board (BISE / PTB - PCTB)'
        : 'Federal Board (FBISE / NBF)';

      const nbfChaptersClause =
        rawSyllabusChapters.length > 0
          ? `Official ${boardShortName} Units for ${grade} ${subject} (use ONLY these units): ${rawSyllabusChapters.join(' | ')}.`
          : '';

      const topicClause =
        rawSelectedChapters.length > 0
          ? `SELECTED CHAPTERS ONLY (${rawSelectedChapters.length} units selected from ${boardShortName}): Generate questions ONLY from these selected chapters/units and distribute questions evenly across ALL of them: ${rawSelectedChapters.join(' | ')}.${rawTopic ? ` Additional focus note: "${rawTopic}".` : ''}`
          : rawTopic
            ? `Focus specifically on the ${boardShortName} unit or topic: "${rawTopic}".`
            : `Cover high-yield units ONLY from the official ${boardShortName} textbook for ${gradeCurriculumLabel} ${subject}.`;

      const rawAvoidPrompts = Array.isArray(body.avoidPrompts)
        ? body.avoidPrompts
            .filter((item: unknown): item is string => typeof item === 'string')
            .map((item: string) => item.trim().slice(0, 120))
            .filter((item: string) => item.length > 0)
            .slice(0, 60)
        : [];

      const avoidClause =
        rawAvoidPrompts.length > 0
          ? `Do NOT repeat or paraphrase any of these already-generated questions: ${rawAvoidPrompts.join(' | ')}`
          : '';

      const languageRule =
        subject === 'Urdu'
          ? `IMPORTANT: Because the subject is Urdu, write EVERY MCQ, option, short question, long question, and model answer in clean, accurate Urdu script (اردو) aligned with the ${boardShortName} Urdu textbook.`
          : `Ensure accurate ${boardShortName} textbook facts, dates, definitions, authors, or formulas for both Science and Arts/Humanities streams.`;

      const subjectStyleRule =
        subject === 'Physics' ||
        subject === 'Chemistry' ||
        subject === 'Biology' ||
        subject === 'Computer Science' ||
        subject === 'General Science'
          ? `SUBJECT PAPER STYLE (${grade} ${subject}): Match authentic ${boardShortName} SLO-based model papers — Section-B short questions must test conceptual reasoning, definitions/laws with formulas or biological mechanisms, and short calculations/code/diagrams; Section-C long questions (${longMarks} marks) should follow the board two-part or structured style (e.g. "(a) ... (b) ..." combining theory/mechanism with analytical, numerical, or application sub-parts when appropriate).`
          : subject === 'Math' || subject === 'General Math'
            ? `SUBJECT PAPER STYLE (${grade} ${subject}): Match authentic ${boardShortName} model papers — include exact equations/proofs/theorems and multi-step numerical/algebraic problem solving appropriate for ${longMarks}-mark Section-C questions and ${shortMarks}-mark Section-B parts.`
            : subject === 'English'
              ? `SUBJECT PAPER STYLE (${grade} ${subject}): Match authentic ${boardShortName} model papers — MCQs on vocabulary, grammar, and textual comprehension; Section-B short parts on reading/stanza comprehension, literary devices, and grammar; Section-C long questions (${longMarks} marks) on structured composition (essay, formal letter/application, report, or critical literary analysis).`
              : subject === 'Urdu'
                ? `SUBJECT PAPER STYLE (${grade} ${subject}): Match authentic ${boardShortName} Urdu model papers — write all stems in Urdu script covering حصہ معروضی (معروضی سوالات), حصہ دوم مختصر سوالات / تشریح اشعار و نثر / قواعد, and حصہ سوم مضمون، خط/درخواست یا تفصیلی سوالات.`
                : subject === 'Islamiat' || subject === 'Islamic Studies' || subject === 'Pakistan Studies'
                  ? `SUBJECT PAPER STYLE (${grade} ${subject}): Match authentic ${boardShortName} model papers — base Section-B short parts on concise SLO concepts, Quranic/Hadith or historical/constitutional points, and Section-C long questions (${longMarks} marks) on comprehensive analytical answers.`
                  : `SUBJECT PAPER STYLE (${grade} ${subject}): Match authentic ${boardShortName} Arts & Humanities model papers with precise concepts in Section-B and structured ${longMarks}-mark analytical essays in Section-C.`;

      const boardLockRule = isPunjab
        ? 'STRICT SYLLABUS LOCK (PUNJAB BOARD PTB / PCTB / PECTAA ONLY): Use ONLY the official Punjab Curriculum and Textbook Board (PTB / PCTB / PECTAA) textbooks prescribed by Punjab BISE Boards (Lahore, Rawalpindi, Multan, Gujranwala, Faisalabad, Sargodha, Bahawalpur). Follow ONLY the Punjab Board unit sequence provided in syllabusChapters across Sciences (Physics, Chemistry, Biology, Math, Computer Science), Compulsory subjects (English, Urdu, Islamiat, Pakistan Studies), and Arts/Humanities. For 11th/1st Year English use Book I & Book III Plays/Poems; for 12th English use Book II & Goodbye Mr. Chips; for 10th Computer Science use C Language; for 9th Computer Science use Computer Science & Entrepreneurship; for 11th/12th Computer Science use PTB IT/Database & C Language. NEVER use Federal Board National Book Foundation (NBF) chapters.'
        : 'STRICT SYLLABUS LOCK (FEDERAL BOARD NBF ONLY): Use ONLY the new National Book Foundation (NBF / FBISE Islamabad) SLO-based textbook units. NEVER generate questions from Punjab Textbook Board (PTB / PCTB), Sindh Board, or old pre-SNC syllabi (for example, in 11th/1st Year English NEVER use "Button, Button", "Clearing in the Sky", "Dark They Were", "Responsibilities of Youth", "His First Flight", "Good Timber", or "Mr. Chips" — use ONLY the official NBF units like Family Values in Pakistan, Shooting Stars, The Wind, Butterflies, Clean Water and Sanitation, The Darkling Thrush, World Heritage Sites in Pakistan, Social Media, Sunshine After Rain, The Small Woman, The Three Questions, Break Break Break, Blow Blow Thou Winter Wind, Choice of a Profession, The Ninny, Fourteen, The Last Leaf).';

      const fbiseCoreBaselineRule = !isPunjab
        ? rawFbiseExclusionClause ||
          'FBISE ASSESSMENT FRAMEWORK RULE: Include ONLY "Summative for Theory" (or "Summative for Theory and PBA") SLOs. Strictly EXCLUDE Formative-only topics, practical lab-only PBA skills (Domain N/G/X lab bench tasks, vernier calipers/screw gauge handling, titration practicals; in 9th Chemistry NEVER ask from Empirical Data Collection, Separation Techniques, Qualitative Analysis, or Chromatography unless explicitly selected), speaking/oral drills in English/Urdu, and separate Tarjuma-tul-Quran chapters in Islamiat.'
        : '';

      const longMarksDesc =
        longMarksList.length > 0
          ? `marks per question in order: [${longMarksList.join(', ')}] (match depth & sub-parts such as "(a) ... (b) ..." cleanly to each question's marks)`
          : `${longMarks} marks each`;

      const sectionRequirements: string[] = [];
      if (questionCount > 0) {
        if (mcqGenerationMode === 'scenario_set' && rawScenarioPassage) {
          sectionRequirements.push(
            `- "questions": Using strictly the GIVEN SCENARIO PASSAGE below, generate exactly ${questionCount} new MCQ directly based on that scenario (with 4 distinct options without "A)" prefix, accurate correctIndex 0-3, 1-2 sentence explanation, and topicTag). Do NOT repeat already-generated prompts.\nGIVEN SCENARIO (${rawScenarioTitle || `Scenario ${scenarioIndex}`}): "${rawScenarioPassage}"`,
          );
        } else if (mcqGenerationMode === 'scenario_set') {
          sectionRequirements.push(
            `- "scenarioTitle": Concise 3-6 word topic title for Scenario #${scenarioIndex} (distinct from any already-covered topics).\n- "scenarioText": Write ONE authentic FBISE 50/50 Pattern Scenario / Real-World Context / Experimental Data / Problem Stimulus (3-5 crisp sentences with specific numerical values, measurements, reaction/circuit details, or data from ${boardShortName} ${grade} ${subject}).\n- "questions": Generate exactly ${questionCount} linked MCQs strictly based on "scenarioText" (progressing from comprehension to calculation/application/analysis of the scenario), each with 4 distinct options (without "A)" prefix), accurate correctIndex (0-3), 1-2 sentence explanation, and topicTag. Keep each MCQ stem concise—do NOT repeat the full scenario passage inside each question.`,
          );
        } else if (mcqGenerationMode === 'general_only') {
          sectionRequirements.push(
            `- "questions": Generate exactly ${questionCount} standalone General Section-A MCQs (conceptual, factual, formula, or numerical textbook SLO MCQs). Every MCQ MUST be completely self-contained without needing a shared multi-question passage, with 4 distinct options (without "A)" prefix), accurate correctIndex (0-3), 1-2 sentence explanation, and topicTag.`,
          );
        } else {
          sectionRequirements.push(
            `- "questions": Generate exactly ${questionCount} rigorous exam MCQs, each with 4 distinct options (without "A)" prefix), accurate correctIndex (0-3), 1-2 sentence explanation, and topicTag.`,
          );
        }
      } else {
        sectionRequirements.push('- "questions": Return an empty array [].');
      }

      if (shortQuestionCount > 0) {
        sectionRequirements.push(
          includeShortOr
            ? `- "shortQuestions": Generate exactly ${shortQuestionCount} ${boardShortName} Short Answer Questions (${shortMarks} marks each, concise 3–5 line textbook answer expected). For EVERY short question, provide BOTH a primary "prompt" (with "suggestedAnswer") AND a distinct alternative "orPrompt" (with "orSuggestedAnswer") from the syllabus so students get an "OR" (ya yeh / ya woh) choice on each question, plus "topicTag".`
            : `- "shortQuestions": Generate exactly ${shortQuestionCount} ${boardShortName} Short Answer Questions (${shortMarks} marks each, concise 3–5 line textbook answer expected), with a clear "prompt", concise marking-scheme "suggestedAnswer", and "topicTag".`,
        );
      } else {
        sectionRequirements.push('- "shortQuestions": Return an empty array [].');
      }

      if (longQuestionCount > 0) {
        sectionRequirements.push(
          includeLongOr
            ? `- "longQuestions": Generate exactly ${longQuestionCount} ${boardShortName} Board-standard Long / Descriptive Questions (${longMarksDesc}, detailed analytical, numerical, or essay question). For EVERY long question, provide BOTH a primary "prompt" (with "suggestedAnswer") AND a distinct alternative "orPrompt" (with "orSuggestedAnswer") from the syllabus so students get an "OR" (ya yeh / ya woh) choice on each question, plus "topicTag".`
            : `- "longQuestions": Generate exactly ${longQuestionCount} ${boardShortName} Board-standard Long / Descriptive Questions (${longMarksDesc}, detailed analytical, numerical, or essay question), with a clear "prompt", structured marking-points "suggestedAnswer", and "topicTag".`,
        );
      } else {
        sectionRequirements.push('- "longQuestions": Return an empty array [].');
      }

      const fbiseMcqCognitiveRule =
        mcqGenerationMode === 'general_only'
          ? 'FBISE GENERAL SECTION-A RULE: Generate ONLY independent standalone textbook SLO MCQs (definitions, laws, conceptual application, crisp numericals). Never mention "refer to the scenario".'
          : mcqGenerationMode === 'scenario_set'
            ? 'FBISE 50/50 SCENARIO SET RULE: All 4 questions MUST directly depend on and test the provided scenario (concept, calculation/application, inference/reasoning). Ensure each of the 4 MCQs tests a distinct angle of the same scenario.'
            : !isPunjab && questionCount >= 10
              ? 'FBISE 2026-27 MCQ COGNITIVE MIX: Make ~30% of Section-A MCQs stimulus, experimental/real-world scenario, data-interpretation, or conceptual application based, and ~70% crisp direct conceptual/numerical/factual textbook SLO MCQs.'
              : '';

      const prompt = [
        `Create a structured assessment paper strictly aligned with the ${boardShortName} textbook curriculum:`,
        `- Examination Board & Textbook: ${boardShortName}`,
        `- Academic Level: ${gradeCurriculumLabel}`,
        `- Subject: ${subject}`,
        `- Difficulty Tier: ${difficulty}`,
        `- Syllabus Focus: ${topicClause}`,
        ...(nbfChaptersClause ? [`- ${nbfChaptersClause}`] : []),
        '',
        'Required Paper Sections:',
        ...sectionRequirements,
        '',
        'Quality Rules:',
        `1. Align terminology, formulas, units, definitions, dates, and concepts strictly with the ${boardShortName} textbook.`,
        '2. Avoid ambiguous "All of the above" or "None of the above" MCQ options unless strictly appropriate.',
        `3. ${languageRule}`,
        `4. ${subjectStyleRule}`,
        `5. ${boardLockRule}`,
        ...(fbiseCoreBaselineRule ? [`6. ${fbiseCoreBaselineRule}`] : []),
        ...(fbiseMcqCognitiveRule ? [`7. ${fbiseMcqCognitiveRule}`] : []),
        ...(avoidClause ? [`8. ${avoidClause}`] : []),
      ].join('\n');

      const systemInstruction = isPunjab
        ? 'You are a senior Punjab Board (BISE Lahore / Rawalpindi) paper setter specializing in Punjab Textbook Board (PTB / PCTB) textbooks across Sciences, Compulsory subjects, and Arts/Humanities for 9th, 10th, 1st Year (11th), and 2nd Year (12th). Return strictly valid JSON matching the schema.'
        : 'You are a senior Federal Board (FBISE, Islamabad) paper setter specializing in National Book Foundation (NBF) SLO-based textbooks across Sciences, Compulsory subjects, and Arts/Humanities for 9th (SSC-I), 10th (SSC-II), 1st Year / 1st A (HSSC-I), and 2nd Year (HSSC-II). Return strictly valid JSON matching the schema.';

      const modelsToTry = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
      let response;
      let lastApiErr: unknown = null;
      for (const modelName of modelsToTry) {
        let succeeded = false;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            response = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                ...(modelName === 'gemini-4-hydrogen'
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  suggestedTitle: {
                    type: Type.STRING,
                    description: 'Concise descriptive assessment title (max 100 characters).',
                  },
                  ...(needsNewScenarioSchema
                    ? {
                        scenarioTitle: {
                          type: Type.STRING,
                          description: 'Short 3-6 word title for this scenario set.',
                        },
                        scenarioText: {
                          type: Type.STRING,
                          description: '3-5 sentence curriculum-aligned scenario / experimental / case-study passage shared across the 4 linked MCQs.',
                        },
                      }
                    : {}),
                  questions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        prompt: {
                          type: Type.STRING,
                          description: 'The MCQ stem.',
                        },
                        options: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                          description: 'Exactly 4 answer choices.',
                        },
                        correctIndex: {
                          type: Type.INTEGER,
                          description: 'Zero-based index (0 to 3) of the correct option.',
                        },
                        explanation: {
                          type: Type.STRING,
                          description: 'Brief academic explanation for the correct answer.',
                        },
                        topicTag: {
                          type: Type.STRING,
                          description: 'Chapter or topic name.',
                        },
                      },
                      required: ['prompt', 'options', 'correctIndex', 'explanation', 'topicTag'],
                    },
                  },
                  shortQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        prompt: {
                          type: Type.STRING,
                          description: 'Short answer question prompt.',
                        },
                        suggestedAnswer: {
                          type: Type.STRING,
                          description: 'Concise model answer / rubric (3-5 lines).',
                        },
                        ...(includeShortOr
                          ? {
                              orPrompt: {
                                type: Type.STRING,
                                description: 'Distinct alternative OR short question prompt.',
                              },
                              orSuggestedAnswer: {
                                type: Type.STRING,
                                description: 'Concise model answer for the OR alternative short question.',
                              },
                            }
                          : {}),
                        topicTag: {
                          type: Type.STRING,
                          description: 'Chapter or topic name.',
                        },
                      },
                      required: includeShortOr
                        ? ['prompt', 'suggestedAnswer', 'orPrompt', 'orSuggestedAnswer', 'topicTag']
                        : ['prompt', 'suggestedAnswer', 'topicTag'],
                    },
                  },
                  longQuestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        prompt: {
                          type: Type.STRING,
                          description: 'Long / descriptive question prompt.',
                        },
                        suggestedAnswer: {
                          type: Type.STRING,
                          description: 'Structured key points / solution outline.',
                        },
                        ...(includeLongOr
                          ? {
                              orPrompt: {
                                type: Type.STRING,
                                description: 'Distinct alternative OR long/descriptive question prompt.',
                              },
                              orSuggestedAnswer: {
                                type: Type.STRING,
                                description: 'Structured key points for the OR alternative long question.',
                              },
                            }
                          : {}),
                        topicTag: {
                          type: Type.STRING,
                          description: 'Chapter or topic name.',
                        },
                      },
                      required: includeLongOr
                        ? ['prompt', 'suggestedAnswer', 'orPrompt', 'orSuggestedAnswer', 'topicTag']
                        : ['prompt', 'suggestedAnswer', 'topicTag'],
                    },
                  },
                },
                required: needsNewScenarioSchema
                  ? ['suggestedTitle', 'scenarioTitle', 'scenarioText', 'questions', 'shortQuestions', 'longQuestions']
                  : ['suggestedTitle', 'questions', 'shortQuestions', 'longQuestions'],
              },
            },
            });
            succeeded = true;
            break;
          } catch (apiErr) {
            lastApiErr = apiErr;
            const msg = apiErr instanceof Error ? apiErr.message : String(apiErr);
            const isQuotaOrRate =
              msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('quota');
            const isTransient =
              msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand');
            if (isQuotaOrRate) {
              break;
            }
            if (isTransient) {
              if (modelName === 'gemini-3.1-flash-lite' && attempt === 0) {
                await new Promise((r) => setTimeout(r, 500));
                continue;
              }
              break;
            }
            throw apiErr;
          }
        }
        if (succeeded && response) break;
      }
      if (!response) {
        const lastMsg = lastApiErr instanceof Error ? lastApiErr.message : String(lastApiErr ?? '');
        if (lastMsg.includes('429') || lastMsg.includes('RESOURCE_EXHAUSTED') || lastMsg.includes('quota')) {
          res.status(429).json({
            error:
              'Daily AI free-tier request limit reached temporarily. Please wait a little while and try again, or add questions manually below.',
          });
          return;
        }
        res.status(503).json({
          error:
            'Google AI servers are temporarily busy (high demand). Please wait 15–30 seconds and click Generate again, or add questions manually below.',
        });
        return;
      }

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Model returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        suggestedTitle?: string;
        scenarioTitle?: string;
        scenarioText?: string;
        questions?: Array<{
          prompt?: string;
          options?: string[];
          correctIndex?: number;
          explanation?: string;
          topicTag?: string;
        }>;
        shortQuestions?: Array<{
          prompt?: string;
          suggestedAnswer?: string;
          orPrompt?: string;
          orSuggestedAnswer?: string;
          topicTag?: string;
        }>;
        longQuestions?: Array<{
          prompt?: string;
          suggestedAnswer?: string;
          orPrompt?: string;
          orSuggestedAnswer?: string;
          topicTag?: string;
        }>;
      };

      const resolvedScenarioText =
        mcqGenerationMode === 'scenario_set'
          ? (rawScenarioPassage || String(parsed.scenarioText ?? '').trim()).slice(0, 1600)
          : '';
      const resolvedScenarioTitle =
        mcqGenerationMode === 'scenario_set'
          ? (
              rawScenarioTitle ||
              String(parsed.scenarioTitle ?? '').trim() ||
              `Scenario ${scenarioIndex}`
            ).slice(0, 160)
          : '';
      const resolvedScenarioId =
        mcqGenerationMode === 'scenario_set' && resolvedScenarioText
          ? `scen-${scenarioIndex}`
          : '';

      const sanitizedQuestions: GeneratedQuestion[] = questionCount > 0
        ? (parsed.questions ?? [])
            .slice(0, questionCount)
            .filter((q) => typeof q.prompt === 'string' && Array.isArray(q.options) && q.options.length >= 4)
            .map((q) => {
              const opts = q.options!.slice(0, 4).map((opt) => String(opt).trim().slice(0, 300)) as [
                string,
                string,
                string,
                string,
              ];
              const idx = Number.isInteger(q.correctIndex) && q.correctIndex! >= 0 && q.correctIndex! <= 3
                ? q.correctIndex!
                : 0;
              return {
                prompt: String(q.prompt).trim().slice(0, 800),
                options: opts,
                correctIndex: idx,
                explanation: String(q.explanation ?? 'Verified curriculum answer.').trim().slice(0, 600),
                topicTag: String(q.topicTag ?? subject).trim().slice(0, 80),
                ...(resolvedScenarioText
                  ? {
                      scenarioId: resolvedScenarioId,
                      scenarioTitle: resolvedScenarioTitle,
                      scenarioText: resolvedScenarioText,
                    }
                  : {}),
              };
            })
        : [];

      const sanitizedShortQuestions: GeneratedSubjectiveQuestion[] = shortQuestionCount > 0
        ? (parsed.shortQuestions ?? [])
            .slice(0, shortQuestionCount)
            .filter((q) => typeof q.prompt === 'string' && q.prompt.trim().length > 0)
            .map((q) => {
              const orPrompt = typeof q.orPrompt === 'string' ? q.orPrompt.trim().slice(0, 800) : '';
              const orSuggestedAnswer = typeof q.orSuggestedAnswer === 'string'
                ? q.orSuggestedAnswer.trim().slice(0, 1200)
                : '';
              return {
                prompt: String(q.prompt).trim().slice(0, 800),
                suggestedAnswer: String(q.suggestedAnswer ?? 'Refer to textbook explanation.').trim().slice(0, 1200),
                marks: shortMarks,
                topicTag: String(q.topicTag ?? subject).trim().slice(0, 80),
                ...(orPrompt ? { orPrompt } : {}),
                ...(orPrompt && orSuggestedAnswer ? { orSuggestedAnswer } : {}),
              };
            })
        : [];

      const sanitizedLongQuestions: GeneratedSubjectiveQuestion[] = longQuestionCount > 0
        ? (parsed.longQuestions ?? [])
            .slice(0, longQuestionCount)
            .filter((q) => typeof q.prompt === 'string' && q.prompt.trim().length > 0)
            .map((q, idx) => {
              const orPrompt = typeof q.orPrompt === 'string' ? q.orPrompt.trim().slice(0, 1200) : '';
              const orSuggestedAnswer = typeof q.orSuggestedAnswer === 'string'
                ? q.orSuggestedAnswer.trim().slice(0, 2400)
                : '';
              const itemMarks = longMarksList[idx] ?? longMarks;
              return {
                prompt: String(q.prompt).trim().slice(0, 1200),
                suggestedAnswer: String(q.suggestedAnswer ?? 'Refer to textbook detailed answer.').trim().slice(0, 2400),
                marks: itemMarks,
                topicTag: String(q.topicTag ?? subject).trim().slice(0, 80),
                ...(orPrompt ? { orPrompt } : {}),
                ...(orPrompt && orSuggestedAnswer ? { orSuggestedAnswer } : {}),
              };
            })
        : [];

      if (
        sanitizedQuestions.length === 0 &&
        sanitizedShortQuestions.length === 0 &&
        sanitizedLongQuestions.length === 0
      ) {
        res.status(502).json({ error: 'Failed to generate valid questions. Please try again.' });
        return;
      }

      const fallbackTitle = rawTopic
        ? `${grade} ${subject} — ${rawTopic}`
        : `${grade} ${subject} (${difficulty})`;

      res.json({
        title: (parsed.suggestedTitle || fallbackTitle).trim().slice(0, 140),
        questions: sanitizedQuestions,
        shortQuestions: sanitizedShortQuestions,
        longQuestions: sanitizedLongQuestions,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate paper.';
      console.error('Paper generation error:', err);
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/admin/export-zip', async (req, res) => {
    try {
      const isAuthorizedMainAdmin = await verifyMainAdminBearerToken(req.headers.authorization);
      if (!isAuthorizedMainAdmin) {
        res.status(403).json({ error: 'Only the Main Admin is authorized to export project ZIPs.' });
        return;
      }

      const cfg = resolveEditionZipConfig(req.query.class, req.query.board);
      const zip = new JSZip();
      addDirectoryToZip(zip, __dirname, __dirname);
      await applyEditionOverridesToZip(zip, cfg);

      const buffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${cfg.zipFilename}"`);
      res.send(buffer);
    } catch (err) {
      console.error('Export ZIP error:', err);
      res.status(500).json({ error: 'Failed to create project ZIP archive.' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MeritExam server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

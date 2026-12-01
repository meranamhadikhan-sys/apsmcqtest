import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const MAIN_ADMIN_EMAIL = 'meranamasimkhan@gmail.com';

interface ApiResponse extends ServerResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  send: (body: Buffer) => void;
}

function getProjectRoot() {
  return process.cwd();
}

function getFirebaseConfig(rootDir: string) {
  const cfgPath = path.resolve(rootDir, 'firebase-applet-config.json');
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

async function verifyMainAdminBearerToken(
  authHeader: string | string[] | undefined,
  rootDir: string,
): Promise<boolean> {
  const headerValue = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!headerValue || !headerValue.startsWith('Bearer ')) return false;
  const idToken = headerValue.slice(7).trim();
  if (!idToken) return false;

  const fbConfig = getFirebaseConfig(rootDir);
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
      entry.name === '.vercel' ||
      entry.name === '.DS_Store' ||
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

async function applyEditionOverridesToZip(zip: JSZip, cfg: EditionZipConfig) {
  const boardSummary =
    cfg.board === 'fbise_nbf'
      ? 'Federal Board Only (FBISE / NBF — Zero Punjab Board)'
      : cfg.board === 'punjab_ptb'
        ? 'Punjab Board Only (BISE / PTB / PCTB — Zero Federal Board)'
        : 'Dual Board (Federal Board FBISE + Punjab Board PTB)';
  zip.file(
    'DEPLOYMENT_GUIDE_URDU_ENGLISH.txt',
    `MERITEXAM DEPLOYMENT GUIDE — ${cfg.titleLabel}\nLocked Class Mode: ${cfg.grade}\nLocked Board Mode: ${cfg.board} (${boardSummary})\n\n1. Upload to a GitHub repository.\n2. Deploy on Vercel or Netlify (Build: npm run build, Output: dist, Env: GEMINI_API_KEY, optional VITE_APP_CLASS="${cfg.grade}", optional VITE_APP_BOARD="${cfg.board}").\n3. For independent free Firebase quota, replace firebase-applet-config.json with a new Firebase project, enable Google Sign-In, add your domain to Authorized Domains, and deploy firestore.rules.\n`,
  );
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
    zip.file(
      'index.html',
      html
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
        .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/>/i, `<meta name="description" content="${desc}" />`)
        .replace(/<meta\s+property="og:title"\s+content="[^"]*"\s*\/>/i, `<meta property="og:title" content="${title}" />`)
        .replace(/<meta\s+property="og:description"\s+content="[^"]*"\s*\/>/i, `<meta property="og:description" content="${desc}" />`),
    );
  }

  const metaFile = zip.file('metadata.json');
  if (metaFile) {
    try {
      const meta = JSON.parse(await metaFile.async('string')) as Record<string, unknown>;
      meta.name = cfg.shortName;
      meta.description = cfg.description;
      zip.file('metadata.json', JSON.stringify(meta, null, 2));
    } catch {
      // ignore invalid JSON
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

export default async function handler(req: IncomingMessage, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const rootDir = getProjectRoot();
    const isAuthorizedMainAdmin = await verifyMainAdminBearerToken(req.headers.authorization, rootDir);
    if (!isAuthorizedMainAdmin) {
      res.status(403).json({ error: 'Only the Main Admin is authorized to export project ZIPs.' });
      return;
    }

    const reqUrl = new URL(req.url || '/api/admin/export-zip', 'http://localhost');
    const cfg = resolveEditionZipConfig(
      reqUrl.searchParams.get('class'),
      reqUrl.searchParams.get('board'),
    );

    const zip = new JSZip();
    addDirectoryToZip(zip, rootDir, rootDir);
    await applyEditionOverridesToZip(zip, cfg);

    const buffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${cfg.zipFilename}"`);
    res.status(200).send(buffer);
  } catch (err) {
    console.error('Export ZIP error:', err);
    res.status(500).json({ error: 'Failed to create project ZIP archive.' });
  }
}

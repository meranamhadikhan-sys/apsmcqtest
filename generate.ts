import type { IncomingMessage, ServerResponse } from 'node:http';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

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
  scenarioId?: string;
  scenarioTitle?: string;
  scenarioText?: string;
}

interface GeneratedSubjectiveQuestion {
  prompt: string;
  suggestedAnswer: string;
  marks: number;
  topicTag: string;
  orPrompt?: string;
  orSuggestedAnswer?: string;
}

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

interface ApiResponse extends ServerResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
}

async function readJsonBody(req: ApiRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const body = await readJsonBody(req);
    const grade = body.grade as GradeOption;
    const subject = body.subject as SubjectOption;
    const difficulty = (VALID_DIFFICULTIES.includes(body.difficulty as DifficultyOption)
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
      res.status(400).json({ error: 'Invalid subject selected for FBISE / NBF curriculum.' });
      return;
    }
    if (questionCount + shortQuestionCount + longQuestionCount < 1) {
      res.status(400).json({ error: 'Please request at least 1 MCQ, Short Question, or Long Question.' });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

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
      ? 'STRICT SYLLABUS LOCK (PUNJAB BOARD ONLY): Use ONLY the official Punjab Curriculum and Textbook Board (PTB / PCTB) textbooks used by Punjab Boards (BISE Lahore, Rawalpindi, Multan, Gujranwala, Faisalabad). For 11th/1st Year English use Book I (Button Button, Clearing in the Sky, Dark They Were, Thank You Mam, Piece of String, Reward, Use of Force, Gulistan of Sadi, Foolish Quack, Mild Attack of Locusts, I Have a Dream, Gift of the Magi, God Be Praised, Overcoat, Angel and the Author) & Book III Plays/Poems; for 12th English use Book II & Goodbye Mr. Chips. NEVER use Federal Board National Book Foundation (NBF) new chapters.'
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
      ...(Array.isArray(body.avoidPrompts) && body.avoidPrompts.length > 0
        ? [
            `8. Do NOT repeat or paraphrase any of these already-generated stems: ${body.avoidPrompts
              .filter((item: unknown): item is string => typeof item === 'string')
              .map((item: string) => item.trim().slice(0, 75))
              .filter(Boolean)
              .slice(0, 35)
              .join(' | ')}`,
          ]
        : []),
    ].join('\n');

    const systemInstruction = isPunjab
      ? 'You are a senior Punjab Board (BISE Lahore / Rawalpindi) paper setter specializing in Punjab Textbook Board (PTB / PCTB) textbooks across Sciences, Compulsory subjects, and Arts/Humanities for 9th, 10th, 1st Year (11th), and 2nd Year (12th). Return strictly valid JSON matching the schema.'
      : 'You are a senior Federal Board (FBISE, Islamabad) paper setter specializing in National Book Foundation (NBF) SLO-based textbooks across Sciences, Compulsory subjects, and Arts/Humanities for 9th (SSC-I), 10th (SSC-II), 1st Year / 1st A (HSSC-I), and 2nd Year (HSSC-II). Return strictly valid JSON matching the schema.';

    const modelsToTry = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
    let response;
    let lastApiErr: unknown = null;
    let anyMinuteQuotaHit = false;
    let anyDailyQuotaHit = false;
    let bestRetryAfterSeconds: number | null = null;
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
            const mRetry = msg.match(/retry in\s*([\d.]+)\s*s/i) || msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
            if (mRetry?.[1]) {
              const sec = Math.ceil(Number(mRetry[1]));
              if (Number.isFinite(sec) && sec > 0) {
                bestRetryAfterSeconds = bestRetryAfterSeconds === null ? sec : Math.min(bestRetryAfterSeconds, sec);
              }
            }
            const isZero = /limit\s*[:=]\s*['"]?0\b|"quotaValue"\s*:\s*"0"/i.test(msg);
            const isDaily = /perday|per_day|requests_per_day|\brpd\b/i.test(msg);
            if (isZero || isDaily) {
              anyDailyQuotaHit = true;
            } else {
              anyMinuteQuotaHit = true;
            }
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
      if (anyMinuteQuotaHit || anyDailyQuotaHit || lastMsg.includes('429') || lastMsg.includes('RESOURCE_EXHAUSTED') || lastMsg.includes('quota')) {
        const isEffectiveDaily = !anyMinuteQuotaHit && anyDailyQuotaHit;
        res.status(429).json({
          quotaScope: isEffectiveDaily ? 'daily' : 'minute',
          ...(bestRetryAfterSeconds !== null ? { retryAfterSeconds: bestRetryAfterSeconds } : {}),
          error: isEffectiveDaily
            ? 'Daily AI free-tier request limit reached for today on this Google project. Create a key in a NEW project at aistudio.google.com/apikey or wait for daily reset.'
            : 'AI per-minute rate limit reached temporarily. Waiting automatically before resuming...',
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

    res.status(200).json({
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
}

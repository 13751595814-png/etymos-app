import { z } from 'zod';

export const id = z.string().trim().min(1).max(200).refine(value => !['__proto__', 'constructor', 'prototype'].includes(value));
export const text = z.string().trim().min(1).max(30_000);
export const count = z.number().int().nonnegative().safe();
export const percentage = z.number().min(0).max(100);
export const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');
export const timestamp = z.string().datetime({ offset: true });
export const providerId = z.enum(['openai', 'gemini', 'deepseek', 'custom']);
export const promptKey = z.enum(['snap_analyze', 'story_rewrite', 'confusable_variants', 'context_story']);
export const storyStyle = z.enum(['日常吐槽', '悬疑微场景', '科幻画面', '极简隐喻']);
export const storyGenre = z.enum(['悬疑微小说', '科技快讯', '日常对话']);
export const nodeType = z.enum(['intro', 'core', 'deep', 'phrase', 'boss']);
export const snapType = z.enum(['cloze', 'reading', 'vocab', 'grammar']);
export const snapStatus = z.enum(['pending', 'mastered']);
export const affixKind = z.enum(['prefix', 'suffix']);
export const phraseCategory = z.enum(['core_verb', 'prep_collocation', 'root_derived', 'confusable_synonym']);
export const httpUrl = z.string().url().max(2048).refine(value => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
});
const endpoint = z.union([httpUrl, z.literal('')]);

export const provider = z.object({
  id: providerId, name: text, baseUrl: endpoint, apiKey: z.string().max(4096),
  textModel: z.string().max(200), visionModel: z.string().max(200),
  lastLatencyMs: count.optional(), status: z.enum(['idle', 'ready', 'error']).optional(), lastError: text.optional(),
}).strict();
const webdav = z.object({
  enabled: z.boolean(), url: endpoint, username: z.string().max(4096), password: z.string().max(4096),
  lastSyncAt: timestamp.optional(),
}).strict();
const providers = z.object({ openai: provider, gemini: provider, deepseek: provider, custom: provider }).strict();
const prompts = z.object({ snap_analyze: text, story_rewrite: text, confusable_variants: text, context_story: text }).strict();
const target = z.number().int().min(1).max(10_000);

export const preferences = z.object({
  theme: z.enum(['obsidian', 'ink_paper']), accent: z.enum(['indigo', 'cyan', 'amber']),
  motionLevel: z.enum(['full', 'reduced']), hapticsEnabled: z.boolean(), dailyNewTarget: target,
  dailyReviewTarget: target, storyStyle, contextStoryGenre: storyGenre, activeProviderId: providerId,
  providers, customPrompts: prompts, backendBaseUrl: endpoint, useCompanionBackend: z.boolean(), webdav,
}).strict();

const providerPatch = provider.partial();
export const preferencesPatch = preferences.partial().extend({
  providers: z.object({
    openai: providerPatch.optional(), gemini: providerPatch.optional(),
    deepseek: providerPatch.optional(), custom: providerPatch.optional(),
  }).strict().optional(),
  customPrompts: prompts.partial().optional(),
  webdav: webdav.partial().optional(),
});

export const reviewCard = z.object({
  wordId: id, stability: z.number().nonnegative().finite(), difficulty: z.number().min(1).max(10),
  reps: count, lapses: count, dueDate: dateKey, lastReviewedAt: timestamp.optional(),
  lastIntervalDays: count, todayStatus: z.enum(['pending', 'relearning', 'passed']).optional(),
  firstPassToday: z.boolean().optional(), fromSnapId: id.optional(),
}).strict();
export const dailyHistory = z.object({
  dateKey, lockedTotal: count, passedCount: count, relearningCount: count, remainingCount: count,
  percentage, bonusCount: count, firstPassRate: percentage, avgResponseMs: count, queue: z.array(id).max(20_000),
  forgottenTodayIds: z.array(id).max(20_000), newLearnedToday: count, studySecondsToday: count,
  tomorrowDueEstimate: count, responseCount: count, responseTotalMs: count, firstAttemptCount: count, firstGoodCount: count,
  snapRedoCount: count, mastered: count, fading: count,
}).partial().strict();
export const unitProgress = z.object({
  unitId: id, completedNodes: z.array(nodeType).max(5), masteredWords: count, totalWords: count,
  dueWordsCount: count, isDecayWarning: z.boolean(),
}).strict();
export const image = z.string().max(350_000).refine(value => {
  const data = /^(?:data:image\/(?:jpeg|png|webp|heic|heif);base64,)?([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (data && data[1].length % 4 === 0) return Buffer.byteLength(data[1], 'base64') <= 250 * 1024;
  return value.length < 2048 && /^[\p{L}\p{N}_. /-]+\.(?:jpg|jpeg|png|webp|heic|heif)$/iu.test(value)
    && !value.startsWith('/') && !value.split('/').includes('..');
}, 'Expected a compressed image (250 KB max) or a local relative image path');
const vocab = z.object({ term: id, posOrType: text, meaning: text, addedToReview: z.boolean().default(false) }).strict();
export const snapFields = z.object({
  questionType: snapType, imageUri: image.optional(), ocrText: z.string().max(30_000),
  wrongChoice: z.string().max(2000).optional(), analysisMarkdown: z.string().max(30_000),
  extractedVocab: z.array(vocab).max(100), tags: z.array(id).max(30),
}).strict();
export const snap = snapFields.extend({
  id, createdAt: timestamp, status: snapStatus, wrongCount: count,
});
export const tokenUsage = z.object({
  snapAnalyze: count, storyRewrite: count, confusableVariants: count, contextStory: count,
  totalTokens: count, estimatedUsd: z.number().nonnegative().finite(),
}).strict();
export const cacheEntry = z.object({ value: z.string().max(150_000), updatedAt: timestamp }).strict();

function uniqueIds<T>(items: T[], key: (item: T) => string) {
  return new Set(items.map(key)).size === items.length;
}

export const wordEntry = z.object({
  id, unitId: id, spelling: text, pos: text, usIpa: text, difficulty: z.enum(['基础高频', '进阶引申']),
  morphemes: z.array(z.object({ text, role: z.enum(['prefix', 'root', 'suffix', 'base']), meaning: text })),
  morphemeSummary: text, shortMeaning: text, fullMeaning: text, evolutionChain: text, etymologyPath: text,
  memoryStory: text, examples: z.object({ clozeEn: text, clozeZh: text, dailyEn: text, dailyZh: text, examEn: text, examZh: text }),
  distractors: z.tuple([text, text, text]), source: z.enum(['builtin', 'snap', 'custom']).optional(), snapId: id.optional(),
});

export const snapshot = z.object({
  version: z.enum(['1', '1.0', '1.0.0']), exportedAt: timestamp, app: z.literal('etymos-ios'),
  preferences, reviewStates: z.array(reviewCard).max(20_000), unitProgress: z.array(unitProgress).max(20_000),
  snaps: z.array(snap).max(10_000), dailyHistory: z.record(dateKey, dailyHistory),
  aiCache: z.record(id, cacheEntry), tokenUsage,
  customWords: z.array(wordEntry).max(20_000).optional(), confusableMistakes: z.record(id, count).optional(),
}).strict().superRefine((value, ctx) => {
  function issue(message: string, path: string[]) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message, path });
  }
  if (!uniqueIds(value.reviewStates, card => card.wordId)) issue('Duplicate review word IDs', ['reviewStates']);
  if (!uniqueIds(value.unitProgress, progress => progress.unitId)) issue('Duplicate unit IDs', ['unitProgress']);
  if (!uniqueIds(value.snaps, record => record.id)) issue('Duplicate snap IDs', ['snaps']);
  for (const [key, config] of Object.entries(value.preferences.providers)) {
    if (config.id !== key) issue('Provider ID does not match its settings key', ['preferences', 'providers', key]);
  }
  const cardIds = new Set(value.reviewStates.map(card => card.wordId));
  for (const [key, day] of Object.entries(value.dailyHistory)) {
    const relearning = day.relearningCount ?? 0;
    if ((day.dateKey && day.dateKey !== key) || (day.passedCount ?? 0) > (day.lockedTotal ?? Infinity) ||
        (day.firstGoodCount ?? 0) > (day.firstAttemptCount ?? Infinity) ||
        (day.queue && (relearning > day.queue.length || !uniqueIds(day.queue, wordId => wordId) ||
          day.queue.some(wordId => !cardIds.has(wordId))))) {
      issue('Inconsistent daily review session', ['dailyHistory', key]);
    }
  }
});

export const unitEntry = z.object({
  id, order: count, kind: z.enum(['root', 'old_english_theme']), code: text, coreMeaning: text, title: text,
  originLanguage: text, originStory: text, imageryTag: text, wordIds: z.array(id),
  phraseIds: z.array(id), bossQuizIds: z.array(id),
});
const affixExample = z.object({ word: text, meaning: text });
export const affixEntry = z.object({
  id, affix: text, kind: affixKind, coreMeaning: text, posEffect: text, examples: z.tuple([affixExample, affixExample]),
});
export const phraseEntry = z.object({
  id, unitId: id, category: phraseCategory, pattern: text, shortMeaning: text, pitfallTip: text,
  clozeEn: text, clozeAnswer: text, clozeZh: text, exampleEn: text, exampleZh: text,
});
export const question = z.object({ id, sentenceEn: text, answer: text, translationZh: text, explanationZh: text });
export const confusableEntry = z.object({
  id, title: text, diffNote: text, mnemonicHook: text, unitId: id.optional(),
  words: z.array(z.object({ word: text, pos: text, usIpa: text, diffLabel: text, shortContrast: text, fullMeaning: text })).min(2),
  questions: z.array(question),
});
export const bossEntry = z.object({
  id, unitId: id, targetWord: text, meaningZh: text, coreRoot: text, rootMeaning: text,
  options: z.tuple([text, text, text, text]), correctOption: text, explanationZh: text,
});

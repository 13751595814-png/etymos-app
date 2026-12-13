import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  AffixEntry,
  AIProviderConfig,
  AIProviderId,
  AIPromptKey,
  AITokenUsage,
  BossPrefixQuiz,
  ConfusableClozeQuestion,
  ConfusableGroup,
  DailyReviewSession,
  ErrorSnapRecord,
  HeatmapDay,
  NodeType,
  PhraseEntry,
  RetentionPoint,
  ReviewCardState,
  ReviewGrade,
  RootUnit,
  SevenDayRatePoint,
  SnapQuestionType,
  StatsDashboardData,
  UnitProgressSummary,
  UserPreferences,
  VaultSnapshot,
  WordEntry,
} from '@shared/types';
import { DEFAULT_AI_PROMPTS } from '@shared/aiPrompts';
import {
  addDays as fsrsAddDays,
  build7DayForecast,
  computeUnitDecay,
  createReviewCard,
  initDailySession,
  type ReviewSession,
  scheduleReview,
  smoothReviewLoad,
  startBonusReview,
  submitDailyReview,
} from '@shared/fsrs';
import { loadLocalCurriculum } from '@/data/curriculumLoader';
import { getPalette, type ThemePalette } from '@/theme/tokens';
import { setHapticsEnabled } from '@/utils/haptics';

const STORAGE_KEY = '@etymos/state/v3';
const EXTRAS_STORAGE_KEY = '@etymos/extras/v3';

interface LocalExtras {
  customWords: WordEntry[];
  nodeCheckpoints: Record<string, number>;
  confusableMistakes: Record<string, number>;
  confusableAttempts: { total: number; correct: number };
  learnedTodayDate: string;
  learnedTodayIds: string[];
  dailySnapshots: Record<string, { mastered: number; fading: number }>;
}

function isWordMastered(state: ReviewCardState, today: string): boolean {
  return (
    state.todayStatus === 'passed' &&
    state.dueDate > today &&
    state.reps > 0 &&
    state.stability >= 1.5
  );
}

export const BUILTIN_AI_PROMPTS: Record<AIPromptKey, string> = DEFAULT_AI_PROMPTS;

const PROVIDER_IDS: AIProviderId[] = ['openai', 'gemini', 'deepseek', 'custom'];
const PROMPT_KEYS: AIPromptKey[] = [
  'snap_analyze',
  'story_rewrite',
  'confusable_variants',
  'context_story',
];

function todayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function defaultPreferences(): UserPreferences {
  return {
    theme: 'obsidian',
    accent: 'indigo',
    motionLevel: 'full',
    hapticsEnabled: true,
    dailyNewTarget: 20,
    dailyReviewTarget: 40,
    storyStyle: '日常吐槽',
    contextStoryGenre: '悬疑微小说',
    activeProviderId: 'openai',
    providers: {
      openai: {
        id: 'openai',
        name: 'OpenAI',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        textModel: 'gpt-4o-mini',
        visionModel: 'gpt-4o',
        status: 'idle',
      },
      gemini: {
        id: 'gemini',
        name: 'Gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
        apiKey: '',
        textModel: 'gemini-2.5-flash',
        visionModel: 'gemini-2.5-flash',
        status: 'idle',
      },
      deepseek: {
        id: 'deepseek',
        name: 'DeepSeek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: '',
        textModel: 'deepseek-chat',
        visionModel: 'deepseek-chat',
        status: 'idle',
      },
      custom: {
        id: 'custom',
        name: '自定义 OpenAI 兼容',
        baseUrl: 'http://localhost:8787/v1',
        apiKey: '',
        textModel: 'gpt-4o-mini',
        visionModel: 'gpt-4o',
        status: 'idle',
      },
    },
    customPrompts: { ...BUILTIN_AI_PROMPTS },
    backendBaseUrl: 'http://localhost:8787',
    useCompanionBackend: true,
    webdav: {
      enabled: false,
      url: '',
      username: '',
      password: '',
    },
  };
}

// Fresh accounts start completely clean (0 passed nodes, 0 review records)

function validateAndMergePreferences(raw: unknown): { ok: true; value: UserPreferences } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'preferences 缺失或格式无效' };
  }
  const obj = raw as Record<string, unknown>;
  const defaults = defaultPreferences();

  if (!obj.providers || typeof obj.providers !== 'object') {
    return { ok: false, error: 'preferences.providers 缺失' };
  }
  const rawProviders = obj.providers as Record<string, unknown>;
  const mergedProviders = { ...defaults.providers };
  for (const id of PROVIDER_IDS) {
    const p = rawProviders[id];
    if (!p || typeof p !== 'object') {
      return { ok: false, error: `缺少服务商配置：${id}` };
    }
    const po = p as Record<string, unknown>;
    if (typeof po.baseUrl !== 'string' || typeof po.textModel !== 'string' || typeof po.visionModel !== 'string') {
      return { ok: false, error: `服务商 ${id} 的字段不完整` };
    }
    mergedProviders[id] = {
      ...defaults.providers[id],
      name: typeof po.name === 'string' ? po.name : defaults.providers[id].name,
      baseUrl: po.baseUrl,
      apiKey: typeof po.apiKey === 'string' ? po.apiKey : '',
      textModel: po.textModel,
      visionModel: po.visionModel,
      status: po.status === 'ready' || po.status === 'error' ? po.status : 'idle',
      lastLatencyMs: typeof po.lastLatencyMs === 'number' ? po.lastLatencyMs : undefined,
      lastError: typeof po.lastError === 'string' ? po.lastError : undefined,
    };
  }

  const activeProviderId: AIProviderId = PROVIDER_IDS.includes(obj.activeProviderId as AIProviderId)
    ? (obj.activeProviderId as AIProviderId)
    : 'openai';

  const rawPrompts =
    obj.customPrompts && typeof obj.customPrompts === 'object'
      ? (obj.customPrompts as Record<string, unknown>)
      : {};
  const mergedPrompts = { ...BUILTIN_AI_PROMPTS };
  for (const k of PROMPT_KEYS) {
    if (typeof rawPrompts[k] === 'string' && rawPrompts[k]!.toString().trim().length > 0) {
      mergedPrompts[k] = rawPrompts[k] as string;
    }
  }

  const rawWebdav =
    obj.webdav && typeof obj.webdav === 'object' ? (obj.webdav as Record<string, unknown>) : {};

  return {
    ok: true,
    value: {
      theme: obj.theme === 'ink_paper' ? 'ink_paper' : 'obsidian',
      accent: obj.accent === 'cyan' || obj.accent === 'amber' ? obj.accent : 'indigo',
      motionLevel: obj.motionLevel === 'reduced' ? 'reduced' : 'full',
      hapticsEnabled: typeof obj.hapticsEnabled === 'boolean' ? obj.hapticsEnabled : true,
      dailyNewTarget:
        typeof obj.dailyNewTarget === 'number' && obj.dailyNewTarget >= 5 && obj.dailyNewTarget <= 200
          ? obj.dailyNewTarget
          : defaults.dailyNewTarget,
      dailyReviewTarget:
        typeof obj.dailyReviewTarget === 'number' &&
        obj.dailyReviewTarget >= 10 &&
        obj.dailyReviewTarget <= 300
          ? obj.dailyReviewTarget
          : defaults.dailyReviewTarget,
      storyStyle:
        obj.storyStyle === '悬疑微场景' ||
        obj.storyStyle === '科幻画面' ||
        obj.storyStyle === '极简隐喻'
          ? obj.storyStyle
          : '日常吐槽',
      contextStoryGenre:
        obj.contextStoryGenre === '科技快讯' || obj.contextStoryGenre === '日常对话'
          ? obj.contextStoryGenre
          : '悬疑微小说',
      activeProviderId,
      providers: mergedProviders,
      customPrompts: mergedPrompts,
      backendBaseUrl:
        typeof obj.backendBaseUrl === 'string' && obj.backendBaseUrl.trim()
          ? obj.backendBaseUrl
          : defaults.backendBaseUrl,
      useCompanionBackend:
        typeof obj.useCompanionBackend === 'boolean'
          ? obj.useCompanionBackend
          : defaults.useCompanionBackend,
      webdav: {
        enabled: Boolean(rawWebdav.enabled),
        url: typeof rawWebdav.url === 'string' ? rawWebdav.url : '',
        username: typeof rawWebdav.username === 'string' ? rawWebdav.username : '',
        password: typeof rawWebdav.password === 'string' ? rawWebdav.password : '',
        lastSyncAt: typeof rawWebdav.lastSyncAt === 'string' ? rawWebdav.lastSyncAt : undefined,
      },
    },
  };
}

function sameOrigin(urlA: string, urlB: string): boolean {
  try {
    return new URL(urlA).origin === new URL(urlB).origin;
  } catch {
    return false;
  }
}

const VALID_NODES = new Set<NodeType>(['intro', 'core', 'deep', 'phrase', 'boss']);
const VALID_SNAP_TYPES = new Set<SnapQuestionType>(['cloze', 'reading', 'vocab', 'grammar']);

function validateVaultSnapshot(parsed: unknown): { ok: true; snapshot: VaultSnapshot } | { ok: false; message: string } {
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, message: '快照必须是 JSON 对象' };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'etymos-ios') {
    return { ok: false, message: '快照 app 标识不是 etymos-ios' };
  }
  if (!Array.isArray(obj.reviewStates)) {
    return { ok: false, message: '快照缺少有效的 reviewStates 数组' };
  }
  for (const s of obj.reviewStates) {
    if (
      !s ||
      typeof s !== 'object' ||
      typeof (s as ReviewCardState).wordId !== 'string' ||
      !(s as ReviewCardState).wordId.trim() ||
      typeof (s as ReviewCardState).dueDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test((s as ReviewCardState).dueDate) ||
      typeof (s as ReviewCardState).stability !== 'number' ||
      !Number.isFinite((s as ReviewCardState).stability) ||
      typeof (s as ReviewCardState).difficulty !== 'number' ||
      typeof (s as ReviewCardState).reps !== 'number' ||
      typeof (s as ReviewCardState).lapses !== 'number'
    ) {
      return { ok: false, message: 'reviewStates 中存在损坏的记忆记录' };
    }
  }
  const prefCheck = validateAndMergePreferences(obj.preferences);
  if (!prefCheck.ok) {
    return { ok: false, message: `快照配置校验失败：${prefCheck.error}` };
  }

  // Deeply validate unitProgress entries
  if (!Array.isArray(obj.unitProgress)) {
    return { ok: false, message: '快照缺少有效的 unitProgress 数组' };
  }
  const validatedProgress: UnitProgressSummary[] = [];
  for (const up of obj.unitProgress) {
    if (!up || typeof up !== 'object') {
      return { ok: false, message: 'unitProgress 中存在空值或非对象项' };
    }
    const u = up as Record<string, unknown>;
    if (
      typeof u.unitId !== 'string' ||
      !u.unitId.trim() ||
      !Array.isArray(u.completedNodes) ||
      !u.completedNodes.every((n) => typeof n === 'string' && VALID_NODES.has(n as NodeType))
    ) {
      return { ok: false, message: 'unitProgress 存在无效的 unitId 或 completedNodes' };
    }
    validatedProgress.push({
      unitId: u.unitId,
      completedNodes: u.completedNodes as NodeType[],
      masteredWords: typeof u.masteredWords === 'number' && Number.isFinite(u.masteredWords) ? u.masteredWords : 0,
      totalWords: typeof u.totalWords === 'number' && Number.isFinite(u.totalWords) ? u.totalWords : 0,
      dueWordsCount: typeof u.dueWordsCount === 'number' && Number.isFinite(u.dueWordsCount) ? u.dueWordsCount : 0,
      isDecayWarning: Boolean(u.isDecayWarning),
    });
  }

  // Deeply validate snaps entries
  if (!Array.isArray(obj.snaps)) {
    return { ok: false, message: '快照缺少有效的 snaps 数组' };
  }
  const validatedSnaps: ErrorSnapRecord[] = [];
  for (const sn of obj.snaps) {
    if (!sn || typeof sn !== 'object') {
      return { ok: false, message: 'snaps 中存在空值或非对象项' };
    }
    const s = sn as Record<string, unknown>;
    if (
      typeof s.id !== 'string' ||
      !s.id.trim() ||
      typeof s.createdAt !== 'string' ||
      typeof s.ocrText !== 'string' ||
      typeof s.analysisMarkdown !== 'string' ||
      !VALID_SNAP_TYPES.has(s.questionType as SnapQuestionType) ||
      (s.status !== 'pending' && s.status !== 'mastered') ||
      !Array.isArray(s.extractedVocab) ||
      !Array.isArray(s.tags) ||
      typeof s.wrongCount !== 'number'
    ) {
      return { ok: false, message: 'snaps 中存在字段缺失或损坏的错题记录' };
    }
    for (const v of s.extractedVocab) {
      if (
        !v ||
        typeof v !== 'object' ||
        typeof (v as Record<string, unknown>).term !== 'string' ||
        typeof (v as Record<string, unknown>).meaning !== 'string'
      ) {
        return { ok: false, message: 'snaps.extractedVocab 中存在损坏词条' };
      }
    }
    if (!s.tags.every((t) => typeof t === 'string')) {
      return { ok: false, message: 'snaps.tags 必须全为字符串' };
    }
    validatedSnaps.push(s as unknown as ErrorSnapRecord);
  }

  // Deeply validate dailyHistory entries
  const validatedHistory: Record<string, Partial<DailyReviewSession>> = {};
  if (obj.dailyHistory !== undefined) {
    if (!obj.dailyHistory || typeof obj.dailyHistory !== 'object' || Array.isArray(obj.dailyHistory)) {
      return { ok: false, message: 'dailyHistory 必须是按日期键索引的对象' };
    }
    for (const [k, val] of Object.entries(obj.dailyHistory as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !val || typeof val !== 'object') {
        return { ok: false, message: `dailyHistory[${k}] 格式无效` };
      }
      const d = val as Record<string, unknown>;
      const isFin = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
      const isOptFin = (v: unknown) => v === undefined || isFin(v);
      if (
        typeof d.dateKey !== 'string' ||
        d.dateKey !== k ||
        !isFin(d.lockedTotal) ||
        !isFin(d.passedCount) ||
        !isFin(d.relearningCount) ||
        !isFin(d.remainingCount) ||
        !isFin(d.percentage) ||
        !isFin(d.bonusCount) ||
        !isFin(d.firstPassRate) ||
        !isFin(d.avgResponseMs) ||
        !isFin(d.newLearnedToday) ||
        !isFin(d.studySecondsToday) ||
        !isFin(d.tomorrowDueEstimate) ||
        !isOptFin(d.responseCount) ||
        !isOptFin(d.responseTotalMs) ||
        !isOptFin(d.firstAttemptCount) ||
        !isOptFin(d.firstGoodCount) ||
        !Array.isArray(d.queue) ||
        !d.queue.every((q) => typeof q === 'string') ||
        !Array.isArray(d.forgottenTodayIds) ||
        !d.forgottenTodayIds.every((q) => typeof q === 'string')
      ) {
        return { ok: false, message: `dailyHistory[${k}] 缺少必要的复习会话字段` };
      }
      validatedHistory[k] = d as Partial<DailyReviewSession>;
    }
  }

  // Validate aiCache
  const validatedCache: Record<string, { value: string; updatedAt: string }> = {};
  if (obj.aiCache && typeof obj.aiCache === 'object' && !Array.isArray(obj.aiCache)) {
    for (const [ck, cv] of Object.entries(obj.aiCache as Record<string, unknown>)) {
      if (
        cv &&
        typeof cv === 'object' &&
        typeof (cv as Record<string, unknown>).value === 'string' &&
        typeof (cv as Record<string, unknown>).updatedAt === 'string'
      ) {
        validatedCache[ck] = cv as { value: string; updatedAt: string };
      }
    }
  }

  // Validate tokenUsage
  const rawTok = obj.tokenUsage as Record<string, unknown> | undefined;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  const tokenUsage: AITokenUsage = {
    snapAnalyze: num(rawTok?.snapAnalyze),
    storyRewrite: num(rawTok?.storyRewrite),
    confusableVariants: num(rawTok?.confusableVariants),
    contextStory: num(rawTok?.contextStory),
    totalTokens: num(rawTok?.totalTokens),
    estimatedUsd: num(rawTok?.estimatedUsd),
  };

  return {
    ok: true,
    snapshot: {
      version: typeof obj.version === 'string' ? obj.version : '1.0.0',
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
      app: 'etymos-ios',
      preferences: prefCheck.value,
      reviewStates: obj.reviewStates as ReviewCardState[],
      unitProgress: validatedProgress,
      snaps: validatedSnaps,
      dailyHistory: validatedHistory,
      aiCache: validatedCache,
      tokenUsage,
    },
  };
}

function validateConfusableQuestions(
  rawList: unknown,
  group: ConfusableGroup
): ConfusableClozeQuestion[] | null {
  if (!Array.isArray(rawList) || rawList.length < 2) return null;
  const allowedAnswers = new Set(group.words.map((w) => w.word.toLowerCase()));
  const valid: ConfusableClozeQuestion[] = [];
  for (let i = 0; i < rawList.length && valid.length < 2; i++) {
    const q = rawList[i] as Record<string, unknown> | null;
    if (!q || typeof q !== 'object') return null;
    const sentenceEn = typeof q.sentenceEn === 'string' ? q.sentenceEn.trim() : '';
    const answer = typeof q.answer === 'string' ? q.answer.trim() : '';
    const translationZh = typeof q.translationZh === 'string' ? q.translationZh.trim() : '';
    const explanationZh = typeof q.explanationZh === 'string' ? q.explanationZh.trim() : '';
    if (
      !sentenceEn ||
      sentenceEn.split('___').length !== 2 ||
      !answer ||
      !allowedAnswers.has(answer.toLowerCase()) ||
      !translationZh ||
      !explanationZh
    ) {
      return null;
    }
    const canonical =
      group.words.find((w) => w.word.toLowerCase() === answer.toLowerCase())?.word ?? answer;
    valid.push({
      id: `${group.id}-ai-${Date.now()}-${i}`,
      sentenceEn,
      answer: canonical,
      translationZh,
      explanationZh,
    });
  }
  return valid.length === 2 ? valid : null;
}

export interface AppContextValue {
  ready: boolean;
  storageError: string | null;
  palette: ThemePalette;
  revealThemeFlash: { active: boolean; color: string };
  units: RootUnit[];
  words: WordEntry[];
  wordsMap: Record<string, WordEntry>;
  affixes: AffixEntry[];
  phrases: PhraseEntry[];
  confusables: ConfusableGroup[];
  bossQuizzes: BossPrefixQuiz[];
  reviewStates: ReviewCardState[];
  dailySession: ReviewSession;
  unitProgressMap: Record<string, UnitProgressSummary>;
  snaps: ErrorSnapRecord[];
  stats: StatsDashboardData;
  preferences: UserPreferences;
  aiCache: Record<string, { value: string; updatedAt: string }>;
  tokenUsage: AITokenUsage;
  backendOnline: boolean;
  nodeCheckpoints: Record<string, number>;
  confusableMistakes: Record<string, number>;
  remainingNewQuota: number;

  submitReviewCard: (wordId: string, grade: ReviewGrade, responseMs: number) => void;
  recordStudyGrade: (wordId: string, grade: ReviewGrade) => void;
  saveNodeCheckpoint: (unitId: string, node: NodeType, index: number) => void;
  clearNodeCheckpoint: (unitId: string, node: NodeType) => void;
  recordConfusableAttempt: (groupId: string, correct: boolean) => void;
  startBonusConsolidation: () => void;
  completeUnitNode: (unitId: string, node: NodeType) => void;
  enqueueWordForReview: (wordId: string, snapId?: string) => void;
  smoothFutureReviewLoad: () => number;

  createErrorSnap: (payload: {
    questionType: SnapQuestionType;
    ocrText: string;
    wrongChoice?: string;
    analysisMarkdown: string;
    extractedVocab: ErrorSnapRecord['extractedVocab'];
    imageUri?: string;
    tags?: string[];
  }) => ErrorSnapRecord;
  toggleSnapVocabAdded: (snapId: string, term: string) => void;
  markSnapRedoResult: (snapId: string, correct: boolean) => void;

  testAIConnection: (providerId: AIProviderId) => Promise<{ ok: boolean; latencyMs: number; error?: string }>;
  rewriteWordStory: (word: WordEntry, style: UserPreferences['storyStyle'], onChunk: (text: string) => void) => Promise<{ ok: boolean; text: string; error?: string }>;
  analyzeErrorSnapAI: (
    payload: { ocrText: string; wrongChoice?: string; imageBase64?: string; allowDemo?: boolean },
    onChunk: (text: string) => void
  ) => Promise<{
    ok: boolean;
    error?: string;
    ocrText: string;
    analysisMarkdown: string;
    extractedVocab: ErrorSnapRecord['extractedVocab'];
  }>;
  generateConfusableVariants: (group: ConfusableGroup) => Promise<{ ok: boolean; questions: ConfusableClozeQuestion[]; error?: string }>;
  generateContextStory: (
    wordIds: string[],
    onChunk: (text: string) => void
  ) => Promise<{ ok: boolean; text: string; error?: string }>;

  updatePreferences: (patch: Partial<UserPreferences>) => void;
  updateProvider: (id: AIProviderId, patch: Partial<AIProviderConfig>) => void;
  updatePrompt: (key: AIPromptKey, value: string) => void;
  toggleThemeWithReveal: () => void;
  exportVaultSnapshot: () => VaultSnapshot;
  importVaultSnapshot: (rawJson: string) => { ok: boolean; message: string };
  resetAllProgress: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [units, setUnits] = useState<RootUnit[]>([]);
  const [words, setWords] = useState<WordEntry[]>([]);
  const [customWords, setCustomWords] = useState<WordEntry[]>([]);
  const [affixes, setAffixes] = useState<AffixEntry[]>([]);
  const [phrases, setPhrases] = useState<PhraseEntry[]>([]);
  const [confusables, setConfusables] = useState<ConfusableGroup[]>([]);
  const [bossQuizzes, setBossQuizzes] = useState<BossPrefixQuiz[]>([]);

  const [preferences, setPreferences] = useState<UserPreferences>(defaultPreferences);
  const [reviewStates, setReviewStates] = useState<ReviewCardState[]>([]);
  const [dailyHistory, setDailyHistory] = useState<Record<string, Partial<DailyReviewSession>>>({});
  const [dailySession, setDailySession] = useState<ReviewSession>(() =>
    initDailySession(todayKey(), [])
  );
  const [unitProgressList, setUnitProgressList] = useState<UnitProgressSummary[]>([]);
  const [snaps, setSnaps] = useState<ErrorSnapRecord[]>([]);
  const [aiCache, setAiCache] = useState<Record<string, { value: string; updatedAt: string }>>({});
  const [tokenUsage, setTokenUsage] = useState<AITokenUsage>({
    snapAnalyze: 0,
    storyRewrite: 0,
    confusableVariants: 0,
    contextStory: 0,
    totalTokens: 0,
    estimatedUsd: 0,
  });
  const [backendOnline, setBackendOnline] = useState(false);
  const [revealThemeFlash, setRevealThemeFlash] = useState({ active: false, color: '#F4F4F5' });
  const [nodeCheckpoints, setNodeCheckpoints] = useState<Record<string, number>>({});
  const [confusableMistakes, setConfusableMistakes] = useState<Record<string, number>>({});
  const [confusableAttempts, setConfusableAttempts] = useState<{ total: number; correct: number }>({
    total: 0,
    correct: 0,
  });
  const [learnedTodayIds, setLearnedTodayIds] = useState<string[]>([]);
  const [dailySnapshots, setDailySnapshots] = useState<
    Record<string, { mastered: number; fading: number }>
  >({});

  const remainingNewQuota = Math.max(0, preferences.dailyNewTarget - learnedTodayIds.length);

  const allWords = useMemo(() => [...words, ...customWords], [words, customWords]);

  const wordsMap = useMemo(() => {
    const map: Record<string, WordEntry> = {};
    for (const w of allWords) map[w.id] = w;
    return map;
  }, [allWords]);

  // Derive unit decay warnings dynamically using shared/fsrs.ts computeUnitDecay
  const unitProgressMap = useMemo(() => {
    const today = todayKey();
    const map: Record<string, UnitProgressSummary> = {};
    for (const p of unitProgressList) map[p.unitId] = p;
    for (const u of units) {
      const decay = computeUnitDecay(u.wordIds, reviewStates, today);
      const base = map[u.id] ?? {
        unitId: u.id,
        completedNodes: [],
        masteredWords: 0,
        totalWords: u.wordIds.length,
        dueWordsCount: 0,
        isDecayWarning: false,
      };
      const masteredReal = reviewStates.filter(
        (s) => u.wordIds.includes(s.wordId) && isWordMastered(s, today)
      ).length;
      map[u.id] = {
        ...base,
        totalWords: u.wordIds.length,
        masteredWords: masteredReal,
        dueWordsCount: decay.dueCount,
        isDecayWarning: base.completedNodes.length > 0 && decay.isDecayWarning,
      };
    }
    return map;
  }, [unitProgressList, units, reviewStates]);

  const palette = useMemo(
    () => getPalette(preferences.theme, preferences.accent),
    [preferences.theme, preferences.accent]
  );

  useEffect(() => {
    setHapticsEnabled(preferences.hapticsEnabled);
  }, [preferences.hapticsEnabled]);

  useEffect(() => {
    let active = true;
    (async () => {
      const bundle = loadLocalCurriculum();
      let loadedUnits = bundle.units;
      let loadedWords = bundle.words;
      let loadedAffixes = bundle.affixes;
      let loadedPhrases = bundle.phrases;
      let loadedConfusables = bundle.confusables;
      let loadedBoss = bundle.bossQuizzes;

      let restored: VaultSnapshot | null = null;
      let restoredExtras: Partial<LocalExtras> | null = null;
      try {
        const [raw, rawExtras] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          AsyncStorage.getItem(EXTRAS_STORAGE_KEY),
        ]);
        if (raw) {
          const check = validateVaultSnapshot(JSON.parse(raw));
          if (check.ok) restored = check.snapshot;
        }
        if (rawExtras) {
          const parsedEx = JSON.parse(rawExtras);
          if (parsedEx && typeof parsedEx === 'object') restoredExtras = parsedEx;
        }
      } catch {
        if (active) setStorageError('读取本地持久化数据失败，已回退到安全默认状态');
      }

      const mergedPrefs = restored?.preferences ?? defaultPreferences();

      if (mergedPrefs.useCompanionBackend && mergedPrefs.backendBaseUrl) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 1600);
          const res = await fetch(`${mergedPrefs.backendBaseUrl}/api/health`, { signal: ctrl.signal });
          clearTimeout(timer);
          if (res.ok && active) {
            setBackendOnline(true);
            if (loadedUnits.length === 0) {
              const [uRes, aRes, cRes] = await Promise.all([
                fetch(`${mergedPrefs.backendBaseUrl}/api/curriculum/overview`),
                fetch(`${mergedPrefs.backendBaseUrl}/api/affixes`),
                fetch(`${mergedPrefs.backendBaseUrl}/api/confusables`),
              ]);
              if (uRes.ok) {
                const uJson = await uRes.json();
                if (Array.isArray(uJson.units)) loadedUnits = uJson.units;
              }
              if (aRes.ok) {
                const aJson = await aRes.json();
                if (Array.isArray(aJson.affixes)) loadedAffixes = aJson.affixes;
              }
              if (cRes.ok) {
                const cJson = await cRes.json();
                if (Array.isArray(cJson.groups)) loadedConfusables = cJson.groups;
              }
            }
          }
        } catch {
          if (active) setBackendOnline(false);
        }
      }

      if (!active) return;

      setUnits(loadedUnits);
      setWords(loadedWords);
      setAffixes(loadedAffixes);
      setPhrases(loadedPhrases);
      setConfusables(loadedConfusables);
      setBossQuizzes(loadedBoss);
      setPreferences(mergedPrefs);

      const initialStates = restored?.reviewStates ?? [];
      setReviewStates(initialStates);

      const today = todayKey();
      const dueCapped = initialStates
        .filter((s) => s.dueDate <= today)
        .slice(0, mergedPrefs.dailyReviewTarget);
      const savedToday = restored?.dailyHistory?.[today] as ReviewSession | undefined;
      const session = initDailySession(today, dueCapped, savedToday);
      const tomorrow = fsrsAddDays(today, 1);
      session.tomorrowDueEstimate = initialStates.filter((s) => s.dueDate === tomorrow).length;
      setDailySession(session);

      if (restored?.dailyHistory) setDailyHistory(restored.dailyHistory);
      setUnitProgressList(restored?.unitProgress ?? []);
      if (restored?.snaps) setSnaps(restored.snaps);
      if (restored?.aiCache) setAiCache(restored.aiCache);
      if (restored?.tokenUsage) setTokenUsage(restored.tokenUsage);

      const snapCustom = (restored as (VaultSnapshot & { customWords?: WordEntry[] }) | null)?.customWords;
      if (Array.isArray(restoredExtras?.customWords)) setCustomWords(restoredExtras.customWords);
      else if (Array.isArray(snapCustom)) setCustomWords(snapCustom);

      if (restoredExtras?.nodeCheckpoints && typeof restoredExtras.nodeCheckpoints === 'object') {
        setNodeCheckpoints(restoredExtras.nodeCheckpoints);
      }
      if (restoredExtras?.confusableMistakes && typeof restoredExtras.confusableMistakes === 'object') {
        setConfusableMistakes(restoredExtras.confusableMistakes);
      }
      if (
        restoredExtras?.confusableAttempts &&
        typeof restoredExtras.confusableAttempts.total === 'number'
      ) {
        setConfusableAttempts(restoredExtras.confusableAttempts);
      }
      if (
        restoredExtras?.learnedTodayDate === today &&
        Array.isArray(restoredExtras.learnedTodayIds)
      ) {
        setLearnedTodayIds(restoredExtras.learnedTodayIds);
      }
      if (restoredExtras?.dailySnapshots && typeof restoredExtras.dailySnapshots === 'object') {
        setDailySnapshots(restoredExtras.dailySnapshots);
      }

      setReady(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  // Persist local state (preserving multi-day history + customWords + checkpoints + confusable stats)
  useEffect(() => {
    if (!ready) return;
    const today = todayKey();
    const masteredNow = reviewStates.filter((s) => isWordMastered(s, today)).length;
    const fadingNow = reviewStates.filter((s) => s.dueDate <= today || s.todayStatus === 'relearning').length;
    const nextSnapshots =
      masteredNow > 0 || fadingNow > 0 || dailySession.passedCount > 0 || dailySession.newLearnedToday > 0
        ? { ...dailySnapshots, [today]: { mastered: masteredNow, fading: fadingNow } }
        : dailySnapshots;

    const nextHistory = { ...dailyHistory, [dailySession.dateKey]: dailySession };
    const payload: VaultSnapshot & {
      customWords?: WordEntry[];
      confusableMistakes?: Record<string, number>;
    } = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      app: 'etymos-ios',
      preferences,
      reviewStates,
      unitProgress: unitProgressList,
      snaps,
      dailyHistory: nextHistory,
      aiCache,
      tokenUsage,
      customWords,
      confusableMistakes,
    };
    const extras: LocalExtras = {
      customWords,
      nodeCheckpoints,
      confusableMistakes,
      confusableAttempts,
      learnedTodayDate: today,
      learnedTodayIds,
      dailySnapshots: nextSnapshots,
    };
    Promise.all([
      AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload)),
      AsyncStorage.setItem(EXTRAS_STORAGE_KEY, JSON.stringify(extras)),
    ])
      .then(() => setStorageError(null))
      .catch(() => setStorageError('本地保存失败：存储空间可能已满，请立即导出数据快照'));
  }, [
    ready,
    preferences,
    reviewStates,
    unitProgressList,
    snaps,
    dailySession,
    dailyHistory,
    aiCache,
    tokenUsage,
    customWords,
    nodeCheckpoints,
    confusableMistakes,
    confusableAttempts,
    learnedTodayIds,
    dailySnapshots,
  ]);

  // Submit review card using exact shared/fsrs.ts implementation
  const submitReviewCard = useCallback(
    (wordId: string, grade: ReviewGrade, responseMs: number) => {
      const today = todayKey();
      const existing = reviewStates.find((s) => s.wordId === wordId) ?? createReviewCard(wordId, today);
      if (!dailySession.queue.includes(wordId)) return;

      const { session: nextSession, cardState } = submitDailyReview(
        dailySession,
        existing,
        grade,
        Math.max(300, Math.min(30000, responseMs))
      );

      setReviewStates((prev) => {
        const idx = prev.findIndex((s) => s.wordId === wordId);
        const updated = idx >= 0 ? prev.map((s, i) => (i === idx ? cardState : s)) : [...prev, cardState];
        const tomorrow = fsrsAddDays(today, 1);
        nextSession.tomorrowDueEstimate = updated.filter((s) => s.dueDate === tomorrow).length;
        return updated;
      });
      setDailySession(nextSession);
      setDailyHistory((prev) => ({ ...prev, [today]: nextSession }));
    },
    [reviewStates, dailySession]
  );

  // Persist individual study grades during flashcard unit learning — NEVER mark 'again'/'hard' as mastered, deduplicate newLearnedToday
  const recordStudyGrade = useCallback((wordId: string, grade: ReviewGrade) => {
    const today = todayKey();
    setReviewStates((prev) => {
      const idx = prev.findIndex((s) => s.wordId === wordId);
      const base = idx >= 0 ? prev[idx] : createReviewCard(wordId, today);
      const nextCard = scheduleReview(base, grade, today);
      // Newly learned words enter tomorrow's pool so today's locked denominator never inflates,
      // while 'again'/'hard' stay todayStatus='relearning' (never counted as mastered!)
      if (idx < 0) {
        if (grade === 'good') {
          nextCard.dueDate = fsrsAddDays(today, Math.max(1, nextCard.lastIntervalDays));
          nextCard.todayStatus = 'passed';
        } else {
          nextCard.dueDate = fsrsAddDays(today, 1);
          nextCard.stability = Math.min(nextCard.stability, 1.0);
          nextCard.todayStatus = 'relearning';
        }
      }
      if (idx >= 0) return prev.map((s, i) => (i === idx ? nextCard : s));
      return [...prev, nextCard];
    });

    setLearnedTodayIds((prev) => {
      if (prev.includes(wordId)) return prev;
      const next = [...prev, wordId];
      setDailySession((sess) => ({ ...sess, newLearnedToday: next.length }));
      return next;
    });
  }, []);

  const saveNodeCheckpoint = useCallback((unitId: string, node: NodeType, idx: number) => {
    setNodeCheckpoints((prev) => ({ ...prev, [`${unitId}:${node}`]: Math.max(0, idx) }));
  }, []);

  const clearNodeCheckpoint = useCallback((unitId: string, node: NodeType) => {
    setNodeCheckpoints((prev) => {
      const copy = { ...prev };
      delete copy[`${unitId}:${node}`];
      return copy;
    });
  }, []);

  const recordConfusableAttempt = useCallback((groupId: string, correct: boolean) => {
    setConfusableAttempts((prev) => ({
      total: prev.total + 1,
      correct: prev.correct + (correct ? 1 : 0),
    }));
    if (!correct) {
      setConfusableMistakes((prev) => ({
        ...prev,
        [groupId]: (prev[groupId] ?? 0) + 1,
      }));
    }
  }, []);

  const startBonusConsolidation = useCallback(() => {
    const weak = [...reviewStates]
      .sort((a, b) => b.lapses - a.lapses || a.stability - b.stability)
      .slice(0, 8)
      .map((s) => s.wordId);
    const fallback = allWords.slice(0, 8).map((w) => w.id);
    const ids = weak.length > 0 ? weak : fallback;
    setDailySession((prev) => startBonusReview(prev, ids));
  }, [reviewStates, allWords]);

  const completeUnitNode = useCallback(
    (unitId: string, node: NodeType) => {
      const unit = units.find((u) => u.id === unitId);
      setUnitProgressList((prev) => {
        const idx = prev.findIndex((p) => p.unitId === unitId);
        const current: UnitProgressSummary =
          idx >= 0
            ? prev[idx]
            : {
                unitId,
                completedNodes: [],
                masteredWords: 0,
                totalWords: unit?.wordIds.length ?? 0,
                dueWordsCount: 0,
                isDecayWarning: false,
              };
        const nodes = current.completedNodes.includes(node)
          ? current.completedNodes
          : [...current.completedNodes, node];
        const updated: UnitProgressSummary = {
          ...current,
          completedNodes: nodes,
        };
        return idx >= 0 ? prev.map((u, i) => (i === idx ? updated : u)) : [...prev, updated];
      });

      // Clear resume checkpoint when node finishes; individual grades were already recorded per card
      setNodeCheckpoints((prev) => {
        const copy = { ...prev };
        delete copy[`${unitId}:${node}`];
        return copy;
      });
    },
    [units]
  );

  const enqueueWordForReview = useCallback((wordId: string, snapId?: string) => {
    const tomorrow = fsrsAddDays(todayKey(), 1);
    setReviewStates((prev) => {
      const idx = prev.findIndex((s) => s.wordId === wordId);
      if (idx >= 0) {
        if (snapId && !prev[idx].fromSnapId) {
          return prev.map((s, i) => (i === idx ? { ...s, fromSnapId: snapId } : s));
        }
        return prev;
      }
      return [
        ...prev,
        {
          ...createReviewCard(wordId, tomorrow),
          stability: 1,
          difficulty: 5.5,
          lastIntervalDays: 1,
          fromSnapId: snapId,
        },
      ];
    });
  }, []);

  // Enroll extracted snap term (matched or custom term/phrase) with fromSnapId (P1 #5)
  const enrollSnapTerm = useCallback(
    (term: string, posOrType: string, meaning: string, snapId: string) => {
      const clean = term.trim();
      if (!clean) return;
      const existing = allWords.find((w) => w.spelling.toLowerCase() === clean.toLowerCase());
      if (existing) {
        enqueueWordForReview(existing.id, snapId);
        return;
      }
      const customId = `snap-word-${clean.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      const short = meaning.replace(/[^\u4e00-\u9fa5]/g, '').slice(0, 5) || '错题生词';
      const customEntry: WordEntry = {
        id: customId,
        unitId: units[0]?.id ?? 'unit-001',
        spelling: clean,
        pos: posOrType || '短语',
        usIpa: `/${clean.toLowerCase()}/`,
        difficulty: '进阶引申',
        morphemes: [{ text: clean, role: 'base', meaning: '错题提取词条' }],
        morphemeSummary: '错题提取词条',
        shortMeaning: short.length >= 2 ? short : '错题词',
        fullMeaning: meaning,
        evolutionChain: `错题提取：${clean} → ${meaning}`,
        etymologyPath: '来自个人错题本拍照提取',
        memoryStory: `这条词项 ${clean}（${meaning}）来自你的个人错题切片，系统已自动把它纳入明日间隔重复复习队列，帮助你彻底攻克错题盲区。`,
        examples: {
          clozeEn: `Review ___ carefully from your saved error snap.`,
          clozeZh: `请结合错题本认真复习 ${clean}（${meaning}）。`,
          dailyEn: `Remember how "${clean}" was tested in your error snap.`,
          dailyZh: `牢记 “${clean}” 在你错题中的核心用法。`,
          examEn: `Mastering "${clean}" in context prevents repeating the same exam mistake.`,
          examZh: `在语境中彻底掌握 “${clean}” 可以避免考场再踩同样的坑。`,
        },
        distractors: ['adapt', 'adopt', 'adept'],
        source: 'snap',
        snapId,
      };
      setCustomWords((prev) =>
        prev.some((w) => w.id === customId) ? prev : [...prev, customEntry]
      );
      enqueueWordForReview(customId, snapId);
    },
    [allWords, units, enqueueWordForReview]
  );

  // Use shared/fsrs.ts smoothReviewLoad directly (P1 #12)
  const smoothFutureReviewLoad = useCallback(() => {
    const today = todayKey();
    const threshold = Math.max(8, Math.round(preferences.dailyReviewTarget * 0.75));
    let moved = 0;
    setReviewStates((prev) => {
      const next = smoothReviewLoad(prev, today, threshold);
      for (let i = 0; i < prev.length; i++) {
        if (prev[i].dueDate !== next[i].dueDate) moved++;
      }
      return next;
    });
    return moved;
  }, [preferences.dailyReviewTarget]);

  const createErrorSnap = useCallback(
    (payload: {
      questionType: SnapQuestionType;
      ocrText: string;
      wrongChoice?: string;
      analysisMarkdown: string;
      extractedVocab: ErrorSnapRecord['extractedVocab'];
      imageUri?: string;
      tags?: string[];
    }): ErrorSnapRecord => {
      const rec: ErrorSnapRecord = {
        id: `snap-${Date.now()}`,
        createdAt: new Date().toISOString(),
        questionType: payload.questionType,
        status: 'pending',
        imageUri: payload.imageUri,
        ocrText: payload.ocrText,
        wrongChoice: payload.wrongChoice,
        analysisMarkdown: payload.analysisMarkdown,
        extractedVocab: payload.extractedVocab,
        wrongCount: 1,
        tags: payload.tags ?? ['错题拍照'],
      };
      setSnaps((prev) => [rec, ...prev]);
      for (const v of rec.extractedVocab) {
        if (v.addedToReview) {
          enrollSnapTerm(v.term, v.posOrType, v.meaning, rec.id);
        }
      }
      return rec;
    },
    [enrollSnapTerm]
  );

  const toggleSnapVocabAdded = useCallback(
    (snapId: string, term: string) => {
      let targetItem: ErrorSnapRecord['extractedVocab'][number] | undefined;
      setSnaps((prev) =>
        prev.map((s) =>
          s.id !== snapId
            ? s
            : {
                ...s,
                extractedVocab: s.extractedVocab.map((v) => {
                  if (v.term === term) {
                    targetItem = { ...v, addedToReview: !v.addedToReview };
                    return targetItem;
                  }
                  return v;
                }),
              }
        )
      );
      if (targetItem?.addedToReview) {
        enrollSnapTerm(targetItem.term, targetItem.posOrType, targetItem.meaning, snapId);
      }
    },
    [enrollSnapTerm]
  );

  const markSnapRedoResult = useCallback((snapId: string, correct: boolean) => {
    setSnaps((prev) =>
      prev.map((s) =>
        s.id !== snapId
          ? s
          : {
              ...s,
              status: correct ? 'mastered' : 'pending',
              wrongCount: correct ? s.wrongCount : s.wrongCount + 1,
            }
      )
    );
  }, []);

  const callBYOKChat = useCallback(
    async (
      systemPrompt: string,
      userContent: string | Array<Record<string, unknown>>,
      useVision = false
    ): Promise<{ content: string; tokens: number }> => {
      const provider = preferences.providers[preferences.activeProviderId];
      if (!provider || !provider.apiKey.trim()) {
        throw new Error('未配置 API Key，请前往「配置」填写对应服务商密钥');
      }
      const endpoint = `${provider.baseUrl.replace(/\/$/, '')}/chat/completions`;
      const model = useVision ? provider.visionModel : provider.textModel;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
          temperature: 0.65,
        }),
      });
      if (!res.ok) throw new Error(`模型接口返回 HTTP ${res.status}`);
      const json = await res.json();
      const content = json?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new Error('模型返回内容为空');
      }
      const tokens =
        typeof json?.usage?.total_tokens === 'number'
          ? json.usage.total_tokens
          : Math.ceil(content.length * 1.4);
      return { content, tokens };
    },
    [preferences.providers, preferences.activeProviderId]
  );

  const addTokens = useCallback(
    (bucket: keyof Omit<AITokenUsage, 'totalTokens' | 'estimatedUsd'>, count: number) => {
      if (count <= 0) return;
      setTokenUsage((prev) => {
        const next = { ...prev, [bucket]: prev[bucket] + count };
        const total =
          next.snapAnalyze + next.storyRewrite + next.confusableVariants + next.contextStory;
        return { ...next, totalTokens: total, estimatedUsd: Number((total * 0.0000015).toFixed(4)) };
      });
    },
    []
  );

  const testAIConnection = useCallback(
    async (providerId: AIProviderId) => {
      const provider = preferences.providers[providerId];
      if (!provider.apiKey.trim()) {
        const err = '请先填写该服务商的 API Key';
        setPreferences((p) => ({
          ...p,
          providers: {
            ...p.providers,
            [providerId]: { ...p.providers[providerId], status: 'error', lastError: err },
          },
        }));
        return { ok: false, latencyMs: 0, error: err };
      }

      const started = Date.now();
      try {
        const res = await fetch(`${provider.baseUrl.replace(/\/$/, '')}/models`, {
          headers: { Authorization: `Bearer ${provider.apiKey.trim()}` },
        });
        const latencyMs = Math.max(25, Date.now() - started);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setPreferences((p) => ({
          ...p,
          providers: {
            ...p.providers,
            [providerId]: {
              ...p.providers[providerId],
              status: 'ready',
              lastLatencyMs: latencyMs,
              lastError: undefined,
            },
          },
        }));
        return { ok: true, latencyMs };
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : '连接超时';
        setPreferences((p) => ({
          ...p,
          providers: {
            ...p.providers,
            [providerId]: { ...p.providers[providerId], status: 'error', lastError: msg },
          },
        }));
        return { ok: false, latencyMs: 0, error: msg };
      }
    },
    [preferences.providers]
  );

  const rewriteWordStory = useCallback(
    async (
      word: WordEntry,
      style: UserPreferences['storyStyle'],
      onChunk: (text: string) => void
    ) => {
      const sys = preferences.customPrompts.story_rewrite;
      const cacheKey = `story:${word.id}:${style}:${sys.length}`;
      if (aiCache[cacheKey]) {
        onChunk(aiCache[cacheKey].value);
        return { ok: true, text: aiCache[cacheKey].value };
      }

      const prompt = `单词：${word.spelling} (${word.pos} ${word.shortMeaning})\n拆解：${word.morphemeSummary}\n演化链：${word.evolutionChain}\n要求风格：${style}\n请严格写 60–80 字强画面感记忆小故事。`;
      try {
        const { content, tokens } = await callBYOKChat(sys, prompt, false);
        onChunk(content);
        setAiCache((prev) => ({
          ...prev,
          [cacheKey]: { value: content, updatedAt: new Date().toISOString() },
        }));
        addTokens('storyRewrite', tokens);
        return { ok: true, text: content };
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'AI 重写失败';
        return { ok: false, text: word.memoryStory, error: msg };
      }
    },
    [aiCache, preferences.customPrompts.story_rewrite, callBYOKChat, addTokens]
  );

  // P0 #5: Explicit imageBase64 + wrongChoice, NEVER fabricate unrelated answers on failure
  const analyzeErrorSnapAI = useCallback(
    async (
      payload: { ocrText: string; wrongChoice?: string; imageBase64?: string; allowDemo?: boolean },
      onChunk: (text: string) => void
    ) => {
      const sys = preferences.customPrompts.snap_analyze;
      const hasInput = Boolean(payload.ocrText.trim() || payload.imageBase64);
      if (!hasInput && !payload.allowDemo) {
        return {
          ok: false,
          error: '请先拍摄/导入错题照片，或在输入框粘贴英文题干。',
          ocrText: '',
          analysisMarkdown: '',
          extractedVocab: [],
        };
      }

      let rawOutput = '';
      let usedTokens = 0;

      if (preferences.providers[preferences.activeProviderId]?.apiKey.trim()) {
        try {
          const textPart = [
            payload.ocrText.trim() ? `题干文字：\n${payload.ocrText.trim()}` : '请识别并解析这张英语错题图片。',
            payload.wrongChoice?.trim() ? `学生曾选错项：${payload.wrongChoice.trim()}` : '',
          ]
            .filter(Boolean)
            .join('\n');
          const content = payload.imageBase64
            ? [
                { type: 'text', text: textPart },
                { type: 'image_url', image_url: { url: payload.imageBase64 } },
              ]
            : textPart;
          const res = await callBYOKChat(sys, content, Boolean(payload.imageBase64));
          rawOutput = res.content;
          usedTokens = res.tokens;
        } catch (e: unknown) {
          return {
            ok: false,
            error: `AI 解析请求失败：${e instanceof Error ? e.message : '网络异常'}。请检查「配置」中的 API Key 与网络连通性。`,
            ocrText: payload.ocrText,
            analysisMarkdown: '',
            extractedVocab: [],
          };
        }
      } else if (payload.allowDemo) {
        const demoText =
          payload.ocrText.trim() ||
          'After moving to the coastal city, Maya took almost three months to ___ to the humid climate.\nA. adopt   B. adapt   C. adept   D. adore';
        rawOutput = `【原题文字】\n${demoText}\n\n【错因与考点分析】\n1. 核心考点：形近动词 adapt（适应）与 adopt（采纳/收养）的搭配与语境辨析。\n2. 错选陷阱：${payload.wrongChoice?.trim() || 'adopt'} 仅一字母之差，但 adopt 为及物动词，不与介词 to 构成“适应”义。\n3. 正确思路：抓住 to the humid climate 线索，adapt to 表示“适应”，故锁定 adapt。\n\n【值得加入复习的生词与短语】\nadapt | v. | 适应；改编\nadopt | v. | 采纳；收养\nhumid | adj. | 潮湿的`;
      } else {
        return {
          ok: false,
          error: '尚未配置 AI API Key。请前往底部「配置」页填写 OpenAI / Gemini / DeepSeek 密钥，或点击“加载示例错题体验”。',
          ocrText: payload.ocrText,
          analysisMarkdown: '',
          extractedVocab: [],
        };
      }

      onChunk(rawOutput);
      addTokens('snapAnalyze', usedTokens);

      const ocrMatch = rawOutput.match(/【原题文字】([\s\S]*?)(?=【错因与考点分析】|$)/);
      const anaMatch = rawOutput.match(/【错因与考点分析】([\s\S]*?)(?=【值得加入复习的生词与短语】|$)/);
      const vocMatch = rawOutput.match(/【值得加入复习的生词与短语】([\s\S]*)$/);

      const extractedVocab: ErrorSnapRecord['extractedVocab'] = [];
      if (vocMatch?.[1]) {
        const lines = vocMatch[1]
          .split('\n')
          .map((l) => l.replace(/^[-*•\d.\s`]+/, '').replace(/`/g, '').trim())
          .filter(Boolean);
        for (const line of lines) {
          const parts = line.split('|').map((p) => p.trim());
          if (parts.length >= 3 && parts[0]) {
            extractedVocab.push({
              term: parts[0],
              posOrType: parts[1],
              meaning: parts[2],
              addedToReview: true,
            });
          }
        }
      }

      return {
        ok: true,
        ocrText: ocrMatch?.[1]?.trim() || payload.ocrText.trim(),
        analysisMarkdown: anaMatch?.[1]?.trim() || rawOutput,
        extractedVocab,
      };
    },
    [preferences.customPrompts.snap_analyze, preferences.providers, preferences.activeProviderId, callBYOKChat, addTokens]
  );

  // P0 #7: Strict validation of AI confusable variant questions
  const generateConfusableVariants = useCallback(
    async (group: ConfusableGroup) => {
      const sys = preferences.customPrompts.confusable_variants;
      const summary = group.words.map((w) => `${w.word} (${w.shortContrast})`).join(' / ');
      try {
        const { content, tokens } = await callBYOKChat(
          sys,
          `形近词组：${summary}\n差异：${group.diffNote}\n请严格按 JSON 格式生成 2 道全新强语境填空题。`,
          false
        );
        const objMatch = content.match(/\{[\s\S]*\}/);
        const arrMatch = content.match(/\[[\s\S]*\]/);
        const parsedRaw = objMatch
          ? JSON.parse(objMatch[0])?.questions
          : arrMatch
          ? JSON.parse(arrMatch[0])
          : null;
        const validated = validateConfusableQuestions(parsedRaw, group);
        if (!validated) {
          return {
            ok: false,
            questions: [],
            error: 'AI 返回的变式题结构未通过校验（缺少唯一 ___ 空格或非组内原词），请重试。',
          };
        }
        addTokens('confusableVariants', tokens);
        return { ok: true, questions: validated };
      } catch (e: unknown) {
        return {
          ok: false,
          questions: [],
          error: e instanceof Error ? e.message : '生成变式题失败',
        };
      }
    },
    [preferences.customPrompts.confusable_variants, callBYOKChat, addTokens]
  );

  const generateContextStory = useCallback(
    async (wordIds: string[], onChunk: (text: string) => void) => {
      const targetWords = wordIds
        .map((id) => wordsMap[id])
        .filter(Boolean)
        .slice(0, 10);
      const effectiveWords = targetWords.length >= 3 ? targetWords : allWords.slice(0, 8);
      const sys = preferences.customPrompts.context_story;
      const key = `ctx:${preferences.contextStoryGenre}:${effectiveWords.map((w) => w.spelling).join(',')}:${sys.length}`;
      if (aiCache[key]) {
        onChunk(aiCache[key].value);
        return { ok: true, text: aiCache[key].value };
      }

      const listStr = effectiveWords.map((w) => `${w.spelling} (${w.shortMeaning})`).join(', ');
      try {
        const { content, tokens } = await callBYOKChat(
          sys,
          `题材偏好：${preferences.contextStoryGenre}\n请串联以下难词写一篇 150 词以内短文并附中文翻译：${listStr}`,
          false
        );
        onChunk(content);
        setAiCache((prev) => ({
          ...prev,
          [key]: { value: content, updatedAt: new Date().toISOString() },
        }));
        addTokens('contextStory', tokens);
        return { ok: true, text: content };
      } catch (e: unknown) {
        return {
          ok: false,
          text: '',
          error: e instanceof Error ? e.message : '生成串联短文失败，请先在「配置」填写 API Key',
        };
      }
    },
    [wordsMap, allWords, preferences.contextStoryGenre, preferences.customPrompts.context_story, aiCache, callBYOKChat, addTokens]
  );

  const updatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      let nextWebdav = patch.webdav ? { ...prev.webdav, ...patch.webdav } : prev.webdav;
      if (patch.webdav && patch.webdav.url !== undefined) {
        const originChanged =
          Boolean(prev.webdav.url) &&
          patch.webdav.url !== prev.webdav.url &&
          !sameOrigin(prev.webdav.url, patch.webdav.url);
        if (originChanged && (patch.webdav.password === undefined || patch.webdav.password === prev.webdav.password)) {
          nextWebdav = { ...nextWebdav, password: '' };
        }
      }

      let nextProviders = prev.providers;
      if (patch.providers) {
        nextProviders = { ...prev.providers };
        for (const id of PROVIDER_IDS) {
          const incoming = patch.providers[id];
          if (!incoming) continue;
          const current = prev.providers[id];
          const originChanged =
            incoming.baseUrl !== current.baseUrl && !sameOrigin(current.baseUrl, incoming.baseUrl);
          const nextApiKey =
            originChanged && (incoming.apiKey === undefined || incoming.apiKey === current.apiKey)
              ? ''
              : incoming.apiKey ?? current.apiKey;
          nextProviders[id] = {
            ...current,
            ...incoming,
            apiKey: nextApiKey,
            status: originChanged ? 'idle' : incoming.status ?? current.status,
          };
        }
      }

      return {
        ...prev,
        ...patch,
        webdav: nextWebdav,
        providers: nextProviders,
      };
    });
  }, []);

  const updateProvider = useCallback((id: AIProviderId, patch: Partial<AIProviderConfig>) => {
    setPreferences((prev) => {
      const current = prev.providers[id];
      const originChanged =
        patch.baseUrl !== undefined &&
        current.baseUrl !== patch.baseUrl &&
        !sameOrigin(current.baseUrl, patch.baseUrl);
      const nextApiKey = originChanged
        ? patch.apiKey !== undefined && patch.apiKey !== current.apiKey
          ? patch.apiKey
          : ''
        : patch.apiKey !== undefined
        ? patch.apiKey
        : current.apiKey;
      return {
        ...prev,
        providers: {
          ...prev.providers,
          [id]: {
            ...current,
            ...patch,
            apiKey: nextApiKey,
            status: originChanged ? 'idle' : patch.status ?? current.status,
          },
        },
      };
    });
  }, []);

  const updatePrompt = useCallback((key: AIPromptKey, value: string) => {
    setPreferences((prev) => ({
      ...prev,
      customPrompts: { ...prev.customPrompts, [key]: value },
    }));
  }, []);

  const toggleThemeWithReveal = useCallback(() => {
    const nextTheme = preferences.theme === 'obsidian' ? 'ink_paper' : 'obsidian';
    setRevealThemeFlash({
      active: true,
      color: nextTheme === 'ink_paper' ? '#F4F4F5' : '#09090B',
    });
    setTimeout(() => {
      setPreferences((prev) => ({ ...prev, theme: nextTheme }));
    }, 150);
    setTimeout(() => {
      setRevealThemeFlash((prev) => ({ ...prev, active: false }));
    }, 480);
  }, [preferences.theme]);

  // P0 #6: Exclude plaintext secrets (apiKey & webdav.password) from exported snapshot JSON
  const exportVaultSnapshot = useCallback((): VaultSnapshot => {
    const scrubbedProviders = { ...preferences.providers };
    for (const id of PROVIDER_IDS) {
      scrubbedProviders[id] = { ...scrubbedProviders[id], apiKey: '' };
    }
    return {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      app: 'etymos-ios',
      preferences: {
        ...preferences,
        providers: scrubbedProviders,
        webdav: { ...preferences.webdav, password: '' },
      },
      reviewStates,
      unitProgress: unitProgressList,
      snaps,
      dailyHistory: { ...dailyHistory, [dailySession.dateKey]: dailySession },
      aiCache,
      tokenUsage,
      customWords,
      confusableMistakes,
    } as VaultSnapshot;
  }, [preferences, reviewStates, unitProgressList, snaps, dailyHistory, dailySession, aiCache, tokenUsage, customWords, confusableMistakes]);

  // P0 #4: Strict full schema validation & rollback-safe snapshot restore
  const importVaultSnapshot = useCallback((rawJson: string) => {
    try {
      const parsed = JSON.parse(rawJson);
      const checked = validateVaultSnapshot(parsed);
      if (!checked.ok) {
        return { ok: false, message: checked.message };
      }
      const snap = checked.snapshot;
      setPreferences((prev) => {
        // Only retain local credentials if the restored endpoint keeps the EXACT same origin
        const mergedProviders = { ...snap.preferences.providers };
        for (const id of PROVIDER_IDS) {
          if (
            !mergedProviders[id].apiKey &&
            prev.providers[id]?.apiKey &&
            sameOrigin(mergedProviders[id].baseUrl, prev.providers[id].baseUrl)
          ) {
            mergedProviders[id] = { ...mergedProviders[id], apiKey: prev.providers[id].apiKey };
          }
        }
        const retainWebdavPwd =
          !snap.preferences.webdav.password &&
          Boolean(prev.webdav.password) &&
          sameOrigin(snap.preferences.webdav.url, prev.webdav.url);
        return {
          ...snap.preferences,
          providers: mergedProviders,
          webdav: {
            ...snap.preferences.webdav,
            password: retainWebdavPwd ? prev.webdav.password : snap.preferences.webdav.password,
          },
        };
      });
      setReviewStates(snap.reviewStates);
      setUnitProgressList(snap.unitProgress);
      setSnaps(snap.snaps);
      setDailyHistory(snap.dailyHistory);
      setAiCache(snap.aiCache);
      setTokenUsage(snap.tokenUsage);
      const rawExtra = parsed as Record<string, unknown>;
      if (Array.isArray(rawExtra.customWords)) {
        const validCustom = rawExtra.customWords.filter(
          (w): w is WordEntry =>
            Boolean(w && typeof w === 'object' && typeof (w as WordEntry).id === 'string' && typeof (w as WordEntry).spelling === 'string')
        );
        setCustomWords(validCustom);
      }
      if (rawExtra.confusableMistakes && typeof rawExtra.confusableMistakes === 'object' && !Array.isArray(rawExtra.confusableMistakes)) {
        setConfusableMistakes(rawExtra.confusableMistakes as Record<string, number>);
      }

      const today = todayKey();
      const due = snap.reviewStates
        .filter((s) => s.dueDate <= today)
        .slice(0, snap.preferences.dailyReviewTarget);
      const restoredToday = snap.dailyHistory[today] as ReviewSession | undefined;
      setDailySession(initDailySession(today, due, restoredToday));
      return {
        ok: true,
        message: `校验通过：已无损恢复 ${snap.reviewStates.length} 条记忆轨迹与 ${snap.snaps.length} 条错题`,
      };
    } catch {
      return { ok: false, message: 'JSON 解析失败，文件可能已损坏' };
    }
  }, []);

  // Derive Bento Grid stats strictly from persisted state + shared/fsrs.ts forecast (P1 #4 & #12)
  const stats = useMemo<StatsDashboardData>(() => {
    const today = todayKey();
    const historyMap: Record<string, Partial<DailyReviewSession>> = {
      ...dailyHistory,
      [today]: dailySession,
    };

    const heatmap: HeatmapDay[] = [];
    for (let i = 83; i >= 0; i--) {
      const date = fsrsAddDays(today, -i);
      const rec = historyMap[date];
      const count = (rec?.passedCount ?? 0) + (rec?.newLearnedToday ?? 0);
      const minutes = Math.round((rec?.studySecondsToday ?? 0) / 60);
      const level: 0 | 1 | 2 | 3 | 4 =
        count === 0 ? 0 : count < 10 ? 1 : count < 22 ? 2 : count < 36 ? 3 : 4;
      heatmap.push({ date, count, minutes, level });
    }

    const totalMastered = reviewStates.filter((s) => isWordMastered(s, today)).length;
    const fadingNow = reviewStates.filter(
      (s) => s.dueDate <= today || s.todayStatus === 'relearning'
    ).length;

    // 100% real historical snapshots — NEVER backward-extrapolate past days
    const retentionCurve: RetentionPoint[] = [];
    for (let i = 13; i >= 0; i--) {
      const date = fsrsAddDays(today, -i);
      const rec = historyMap[date];
      const snapPoint = i === 0 ? { mastered: totalMastered, fading: fadingNow } : dailySnapshots[date];
      const mastered = snapPoint?.mastered ?? 0;
      const fading = snapPoint?.fading ?? 0;
      const newLearned = rec?.newLearnedToday ?? 0;
      const denom = mastered + fading;
      retentionCurve.push({
        date: date.slice(5),
        mastered,
        fading,
        newLearned,
        retentionRate: denom === 0 ? 0 : Math.round((mastered / denom) * 100),
      });
    }

    const dayLabels = ['日', '一', '二', '三', '四', '五', '六'];
    const last7DaysRates: SevenDayRatePoint[] = [];
    for (let i = 6; i >= 0; i--) {
      const dStr = fsrsAddDays(today, -i);
      const dt = new Date(dStr + 'T12:00:00');
      const pct = historyMap[dStr]?.percentage ?? 0;
      last7DaysRates.push({
        date: dStr,
        label: i === 0 ? '今' : dayLabels[dt.getDay()],
        percentage: pct,
        completed100: pct >= 100,
      });
    }

    const forecastThreshold = Math.max(8, Math.round(preferences.dailyReviewTarget * 0.75));
    const forecast7Days = build7DayForecast(reviewStates, today, forecastThreshold);

    const blacklist = [...reviewStates]
      .filter((s) => s.lapses > 0)
      .sort((a, b) => b.lapses - a.lapses)
      .slice(0, 6)
      .map((s) => {
        const w = wordsMap[s.wordId];
        return {
          wordId: s.wordId,
          spelling: w?.spelling ?? s.wordId,
          shortMeaning: w?.shortMeaning ?? '高频易忘',
          lapses: s.lapses,
          unitId: w?.unitId ?? 'unit-001',
        };
      });

    let streakDays = 0;
    for (let i = 0; i < 84; i++) {
      const d = fsrsAddDays(today, -i);
      const rec = historyMap[d];
      if ((rec?.passedCount ?? 0) + (rec?.newLearnedToday ?? 0) > 0) streakDays++;
      else if (i > 0) break;
    }

    const masteredSnaps = snaps.filter((s) => s.status === 'mastered').length;
    const completedPhraseNodes = Object.values(unitProgressMap).filter((u) =>
      u.completedNodes.includes('phrase')
    ).length;
    const confusableScore =
      confusableAttempts.total > 0
        ? Math.round((confusableAttempts.correct / confusableAttempts.total) * 100)
        : 0;

    return {
      heatmap,
      retentionCurve,
      todayRings: {
        newWords: { current: dailySession.newLearnedToday, target: preferences.dailyNewTarget },
        review: {
          current: dailySession.passedCount,
          target: Math.max(1, dailySession.lockedTotal),
        },
        snapRedo: { current: masteredSnaps, target: Math.max(1, snaps.length) },
      },
      last7DaysRates,
      radar: {
        vocabulary: Math.min(100, Math.round((totalMastered / 100) * 100)),
        phrases: Math.min(100, completedPhraseNodes * 15),
        confusables: confusableScore,
        snapMastery: snaps.length > 0 ? Math.round((masteredSnaps / snaps.length) * 100) : 0,
        responseSpeed:
          dailySession.avgResponseMs > 0
            ? Math.max(20, Math.min(100, Math.round(100 - dailySession.avgResponseMs / 65)))
            : 0,
      },
      forecast7Days,
      blacklist,
      streakDays,
      totalMastered,
    };
  }, [
    dailyHistory,
    dailySession,
    dailySnapshots,
    reviewStates,
    wordsMap,
    snaps,
    unitProgressMap,
    confusableAttempts,
    preferences.dailyNewTarget,
    preferences.dailyReviewTarget,
  ]);

  const resetAllProgress = useCallback(() => {
    const today = todayKey();
    setReviewStates([]);
    setUnitProgressList([]);
    setSnaps([]);
    setCustomWords([]);
    setDailyHistory({});
    setNodeCheckpoints({});
    setConfusableMistakes({});
    setConfusableAttempts({ total: 0, correct: 0 });
    setLearnedTodayIds([]);
    setDailySnapshots({});
    setDailySession(initDailySession(today, []));
  }, []);

  const value: AppContextValue = {
    ready,
    storageError,
    palette,
    revealThemeFlash,
    units,
    words: allWords,
    wordsMap,
    affixes,
    phrases,
    confusables,
    bossQuizzes,
    reviewStates,
    dailySession,
    unitProgressMap,
    snaps,
    stats,
    preferences,
    aiCache,
    tokenUsage,
    backendOnline,
    nodeCheckpoints,
    confusableMistakes,
    remainingNewQuota,
    submitReviewCard,
    recordStudyGrade,
    saveNodeCheckpoint,
    clearNodeCheckpoint,
    recordConfusableAttempt,
    startBonusConsolidation,
    completeUnitNode,
    enqueueWordForReview,
    smoothFutureReviewLoad,
    createErrorSnap,
    toggleSnapVocabAdded,
    markSnapRedoResult,
    testAIConnection,
    rewriteWordStory,
    analyzeErrorSnapAI,
    generateConfusableVariants,
    generateContextStory,
    updatePreferences,
    updateProvider,
    updatePrompt,
    toggleThemeWithReveal,
    exportVaultSnapshot,
    importVaultSnapshot,
    resetAllProgress,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

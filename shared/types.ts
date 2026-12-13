// Shared domain contracts for Etymos (Backend + Mobile Frontend)

export type UnitKind = 'root' | 'old_english_theme';

export type WordDifficulty = '基础高频' | '进阶引申';

export type MorphemeRole = 'prefix' | 'root' | 'suffix' | 'base';

export interface MorphemePart {
  text: string;
  role: MorphemeRole;
  meaning: string;
}

export interface WordExampleSet {
  /** ① 挖空自测短句（用 ___ 挖掉目标词，整句不超过 12 个英文词） */
  clozeEn: string;
  clozeZh: string;
  /** ② 地道日常简单例句 */
  dailyEn: string;
  dailyZh: string;
  /** ③ 高考阅读或真题难度长难句 */
  examEn: string;
  examZh: string;
}

export interface WordEntry {
  id: string;
  unitId: string;
  spelling: string;
  pos: string;
  usIpa: string;
  difficulty: WordDifficulty;
  /** 词根词缀拆解（基础词标注 role: 'base', text: word, meaning: '古英语基础词'） */
  morphemes: MorphemePart[];
  /** 简明构词标签，如 "ex-(向外) + tract(拉) + -ion(名词)" 或 "基础词" */
  morphemeSummary: string;
  /** 极简意思：严格 2-5 个汉字，供快刷和微光连线使用 */
  shortMeaning: string;
  /** 完整释义 */
  fullMeaning: string;
  /** 词义演化链：一句话串起构词逻辑 */
  evolutionChain: string;
  /** 词源路径：如 "拉丁语 trahere → 古法语 → 现代英语" 或 "古英语 æppel → 中古英语 → 现代英语" */
  etymologyPath: string;
  /** 易理解的小故事：50-80 字，口语化、有画面感 */
  memoryStory: string;
  examples: WordExampleSet;
  /** 3 个高迷惑性选择题干扰词 */
  distractors: [string, string, string];
  /** 是否源自错题拍照提取 */
  source?: 'builtin' | 'snap' | 'custom';
  snapId?: string;
}

export interface RootUnit {
  id: string;
  order: number;
  kind: UnitKind;
  /** 例如 "-tract-" 或 "自然与天象" */
  code: string;
  /** 例如 "拉 / 拖" 或 "古英语基础词 · 自然" */
  coreMeaning: string;
  /** 展示标题，如 "Unit 01 · -tract- [拉 / 拖]" */
  title: string;
  /** 词源语系标记，如 "拉丁语 trahere" 或 "古英语（无拉丁/希腊词根）" */
  originLanguage: string;
  /** 80-120 字、有画面感的起源故事（古英语单元如实说明来源，严禁伪词根） */
  originStory: string;
  /** 核心意象标签，用于起源卡视觉锚点 */
  imageryTag: string;
  /** 关联的单词 ID 列表（可在前端按需加载） */
  wordIds: string[];
  /** 关联的高频短语 ID 列表 */
  phraseIds: string[];
  /** 单元末尾 3-5 道 Boss 拼词测验题 ID */
  bossQuizIds: string[];
}

export type AffixKind = 'prefix' | 'suffix';

export interface AffixEntry {
  id: string;
  affix: string;
  kind: AffixKind;
  coreMeaning: string;
  posEffect: string;
  examples: [
    { word: string; meaning: string },
    { word: string; meaning: string }
  ];
}

export type PhraseCategory =
  | 'core_verb'
  | 'prep_collocation'
  | 'root_derived'
  | 'confusable_synonym';

export interface PhraseEntry {
  id: string;
  unitId: string;
  category: PhraseCategory;
  /** 固定搭配结构，如 "take ... into account" */
  pattern: string;
  shortMeaning: string;
  /** 一句易错用法提醒 */
  pitfallTip: string;
  /** 1 句挖空自测句 */
  clozeEn: string;
  clozeAnswer: string;
  clozeZh: string;
  /** 1 句带翻译的完整例句 */
  exampleEn: string;
  exampleZh: string;
}

export interface ConfusableWordItem {
  word: string;
  pos: string;
  usIpa: string;
  /** 差异字母高亮说明，如 "中间元音 a" */
  diffLabel: string;
  /** 极简反差意思：2-4 个字 */
  shortContrast: string;
  fullMeaning: string;
}

export interface ConfusableClozeQuestion {
  id: string;
  sentenceEn: string;
  answer: string;
  translationZh: string;
  explanationZh: string;
}

export interface ConfusableGroup {
  id: string;
  title: string;
  /** 明确指出差异的 1-2 个字母 */
  diffNote: string;
  words: ConfusableWordItem[];
  /** 一句话字母联想记忆法 */
  mnemonicHook: string;
  /** 强语境填空题：每个词 1-2 句 */
  questions: ConfusableClozeQuestion[];
  /** 归属单元或通用标签 */
  unitId?: string;
}

export interface BossPrefixQuiz {
  id: string;
  unitId: string;
  targetWord: string;
  meaningZh: string;
  coreRoot: string;
  rootMeaning: string;
  /** 4 个前缀选项（基础主题单元则为 4 个构词/词义辨析前缀或词干片段） */
  options: [string, string, string, string];
  correctOption: string;
  explanationZh: string;
}

// ==========================================
// FSRS & Anti-Frustration Daily Review Types
// ==========================================

export type ReviewGrade = 'again' | 'hard' | 'good';

export interface ReviewCardState {
  wordId: string;
  /** FSRS stability in days */
  stability: number;
  /** FSRS difficulty [1..10] */
  difficulty: number;
  /** Reps count */
  reps: number;
  /** Lapses / errors count */
  lapses: number;
  /** ISO date string YYYY-MM-DD */
  dueDate: string;
  lastReviewedAt?: string;
  lastIntervalDays: number;
  /** Queue status for today's locked session */
  todayStatus?: 'pending' | 'relearning' | 'passed';
  firstPassToday?: boolean;
  /** Optional linked error snap */
  fromSnapId?: string;
}

export interface DailyReviewSession {
  dateKey: string;
  /** 每日首次进入锁定的分母 */
  lockedTotal: number;
  /** 已通过词数（仅右滑通过时 +1，回炉不倒扣） */
  passedCount: number;
  /** 正在回炉重测的词数（琥珀段） */
  relearningCount: number;
  /** 尚未轮到的待复习词数（深灰段） */
  remainingCount: number;
  /** floor(passedCount / lockedTotal * 100) */
  percentage: number;
  /** 达成 100% 后的额外巩固数 */
  bonusCount: number;
  /** 一次通过率 0..100 */
  firstPassRate: number;
  /** 平均反应耗时（毫秒） */
  avgResponseMs: number;
  /** 当前队列（wordId 列表） */
  queue: string[];
  /** 今日忘记/模糊过的词（供难词串联微读卡使用） */
  forgottenTodayIds: string[];
  /** 今日新学词数 */
  newLearnedToday: number;
  /** 今日学习总时长（秒） */
  studySecondsToday: number;
  /** 明日预计到期词数 */
  tomorrowDueEstimate: number;
}

export type NodeType = 'intro' | 'core' | 'deep' | 'phrase' | 'boss';

export type NodeVisualState = 'completed' | 'active' | 'locked' | 'decay_warning';

export interface UnitProgressSummary {
  unitId: string;
  completedNodes: NodeType[];
  masteredWords: number;
  totalWords: number;
  dueWordsCount: number;
  /** 当 >= 30% 的词到达复习临界点时为 true */
  isDecayWarning: boolean;
}

// ==========================================
// Error Snap Types
// ==========================================

export type SnapQuestionType = 'cloze' | 'reading' | 'vocab' | 'grammar';
export type SnapStatus = 'pending' | 'mastered';

export interface SnapExtractedVocab {
  term: string;
  posOrType: string;
  meaning: string;
  addedToReview: boolean;
}

export interface ErrorSnapRecord {
  id: string;
  createdAt: string;
  questionType: SnapQuestionType;
  status: SnapStatus;
  /** 压缩后的 base64 或本地相对路径（<= 250KB） */
  imageUri?: string;
  /** 栏 1：【原题文字】 */
  ocrText: string;
  /** 用户曾选错项 */
  wrongChoice?: string;
  /** 栏 2：【错因与考点分析】 */
  analysisMarkdown: string;
  /** 栏 3：【值得加入复习的生词与短语】 */
  extractedVocab: SnapExtractedVocab[];
  wrongCount: number;
  tags: string[];
}

// ==========================================
// Bento Stats Dashboard Types
// ==========================================

export interface HeatmapDay {
  date: string;
  count: number;
  minutes: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface RetentionPoint {
  date: string;
  mastered: number;
  fading: number;
  newLearned: number;
  retentionRate: number;
}

export interface SevenDayRatePoint {
  date: string;
  label: string;
  percentage: number;
  completed100: boolean;
}

export interface LoadForecastDay {
  date: string;
  label: string;
  dueCount: number;
  isOverloaded: boolean;
}

export interface RadarSkillMetrics {
  vocabulary: number;
  phrases: number;
  confusables: number;
  snapMastery: number;
  responseSpeed: number;
}

export interface ForgetBlacklistItem {
  wordId: string;
  spelling: string;
  shortMeaning: string;
  lapses: number;
  unitId: string;
}

export interface StatsDashboardData {
  heatmap: HeatmapDay[];
  retentionCurve: RetentionPoint[];
  todayRings: {
    newWords: { current: number; target: number };
    review: { current: number; target: number };
    snapRedo: { current: number; target: number };
  };
  last7DaysRates: SevenDayRatePoint[];
  radar: RadarSkillMetrics;
  forecast7Days: LoadForecastDay[];
  blacklist: ForgetBlacklistItem[];
  streakDays: number;
  totalMastered: number;
}

// ==========================================
// AI Provider, Prompts & Settings Types
// ==========================================

export type AIProviderId = 'openai' | 'gemini' | 'deepseek' | 'custom';

export type AIPromptKey =
  | 'snap_analyze'
  | 'story_rewrite'
  | 'confusable_variants'
  | 'context_story';

export interface AIProviderConfig {
  id: AIProviderId;
  name: string;
  baseUrl: string;
  apiKey: string;
  textModel: string;
  visionModel: string;
  lastLatencyMs?: number;
  status?: 'idle' | 'ready' | 'error';
  lastError?: string;
}

export interface AITokenUsage {
  snapAnalyze: number;
  storyRewrite: number;
  confusableVariants: number;
  contextStory: number;
  totalTokens: number;
  estimatedUsd: number;
}

export type ThemeMode = 'obsidian' | 'ink_paper';
export type AccentPreset = 'indigo' | 'cyan' | 'amber';
export type MotionLevel = 'full' | 'reduced';
export type AIStoryStyle = '日常吐槽' | '悬疑微场景' | '科幻画面' | '极简隐喻';
export type ContextStoryGenre = '悬疑微小说' | '科技快讯' | '日常对话';

export interface WebDAVConfig {
  enabled: boolean;
  url: string;
  username: string;
  password: string;
  lastSyncAt?: string;
}

export interface UserPreferences {
  theme: ThemeMode;
  accent: AccentPreset;
  motionLevel: MotionLevel;
  hapticsEnabled: boolean;
  dailyNewTarget: number;
  dailyReviewTarget: number;
  storyStyle: AIStoryStyle;
  contextStoryGenre: ContextStoryGenre;
  activeProviderId: AIProviderId;
  providers: Record<AIProviderId, AIProviderConfig>;
  customPrompts: Record<AIPromptKey, string>;
  backendBaseUrl: string;
  useCompanionBackend: boolean;
  webdav: WebDAVConfig;
}

export interface VaultSnapshot {
  version: string;
  exportedAt: string;
  app: 'etymos-ios';
  preferences: UserPreferences;
  reviewStates: ReviewCardState[];
  unitProgress: UnitProgressSummary[];
  snaps: ErrorSnapRecord[];
  dailyHistory: Record<string, Partial<DailyReviewSession>>;
  aiCache: Record<string, { value: string; updatedAt: string }>;
  tokenUsage: AITokenUsage;
  customWords?: WordEntry[];
  confusableMistakes?: Record<string, number>;
}

export interface DiffSegment {
  text: string;
  isDiff: boolean;
}

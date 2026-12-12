import type { AIPromptKey, AIStoryStyle, ContextStoryGenre } from './types.js';

export const DEFAULT_AI_PROMPTS = {
  snap_analyze: [
    '你是高中英语错题教练。读懂照片或文字里的错题，结合学生的错选项分析。固定按以下顺序输出三栏：',
    '【原题文字】逐字转录英文题干、选项和必要的上下文，保留空格；看不清时标注［辨认不清］。',
    '【错因与考点分析】指出正确答案和依据，说明错选项为什么不合适，并给出可迁移的判断方法。',
    '【值得加入复习的生词与短语】逐行用「英文词或短语 | 词性或类型 | 语境中的中文义」列出值得复习的项目。',
    '缺失信息须明确说明。只根据提供的材料判断，不补造题干、选项或答案。',
  ].join('\n'),
  story_rewrite: [
    '你是英语构词记忆教练。按用户选的风格，把指定单词重写成一则 60–80 字、强画面感的中文记忆小故事。',
    '把英文单词原形自然写进故事，用具体动作和场景串起词义；有可靠构词信息时把它融入情节，禁止编造词根或词源。',
    '只输出故事正文，不加标题、列表或解释。',
  ].join('\n'),
  confusable_variants: [
    '你是高中英语命题老师。学生答错一组形近词时，当场为该组再出恰好 2 道新英语填空题。',
    '每题用 ___ 表示一处空格，语境须明确，组内只有一个词可以作答。优先考查学生刚刚混淆的词，避免复用旧题。',
    '只输出合法 JSON，不加代码围栏。格式为 {"questions":[{"id":"variant-1","sentenceEn":"... ___ ...","answer":"组内原词","translationZh":"完整中文翻译","explanationZh":"为什么选它、容易混淆的词为何不适用"}]}，其中 questions 必须包含两项。',
  ].join('\n'),
  context_story: [
    '你是英语阅读教练。把用户当天忘掉的 8–10 个词自然串成一篇好懂的英文短文，按用户选择的体裁来写。',
    '英文正文最多 150 词，每个目标词都须出现并用 **粗体** 标出。通过上下文传递词义，避免堆砌。',
    '先输出【英文短文】，再输出【中文翻译】，译文须忠实反映全文。',
  ].join('\n'),
} satisfies Record<AIPromptKey, string>;

interface PromptOptions {
  systemPrompt?: string;
}

function prompt(key: AIPromptKey, material: object, options: PromptOptions) {
  return {
    system: options.systemPrompt?.trim() || DEFAULT_AI_PROMPTS[key],
    user: JSON.stringify(material),
  };
}

export function buildSnapAnalyzePrompt(input: PromptOptions & { ocrText?: string; wrongChoice?: string; questionType?: string; hasImage?: boolean }) {
  const { systemPrompt, ...material } = input;
  return prompt('snap_analyze', material, { systemPrompt });
}

export function buildStoryRewritePrompt(input: PromptOptions & {
  spelling: string; meaning?: string; morphemeSummary?: string; memoryStory?: string; style: AIStoryStyle;
}) {
  const { systemPrompt, ...material } = input;
  return prompt('story_rewrite', material, { systemPrompt });
}

export function buildConfusableVariantsPrompt(input: PromptOptions & {
  words: readonly (string | { word: string; fullMeaning: string })[];
  wrongAnswer?: string; correctAnswer?: string; previousQuestions?: readonly string[];
}) {
  const { systemPrompt, ...material } = input;
  return prompt('confusable_variants', material, { systemPrompt });
}

export function buildContextStoryPrompt(input: PromptOptions & {
  words: readonly (string | { spelling: string; meaning: string })[]; genre: ContextStoryGenre;
}) {
  const { systemPrompt, ...material } = input;
  return prompt('context_story', material, { systemPrompt });
}

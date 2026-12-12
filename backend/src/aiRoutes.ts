import { Router, type Response } from 'express';
import { z } from 'zod';
import {
  buildConfusableVariantsPrompt, buildContextStoryPrompt, buildSnapAnalyzePrompt,
  buildStoryRewritePrompt, DEFAULT_AI_PROMPTS,
} from '../../shared/aiPrompts.js';
import type { AIStoryStyle, ConfusableClozeQuestion, ConfusableGroup, ContextStoryGenre, WordEntry } from '../../shared/types.js';
import { AIService, ProviderError } from './aiService.js';
import type { Curriculum } from './dataset.js';
import { HttpError } from './http.js';
import { wordIndex } from './learning.js';
import { id, image, provider, providerId, question, snapType, storyGenre, storyStyle, text } from './schemas.js';
import { localDateKey, type JsonStorage } from './storage.js';
import { sameEndpointOrigin } from './urlSafety.js';

const demoLabel = '离线演示 · Offline demo mode';
const englishTerm = z.string().trim().min(1).max(60).regex(/^[A-Za-z][A-Za-z.’'-]*(?: [A-Za-z][A-Za-z.’'-]*){0,3}$/u);
const demoQuestions: ConfusableClozeQuestion[] = [
  { id: 'demo-variant-adapt', sentenceEn: 'After moving north, the birds had to ___ to the shorter days.', answer: 'adapt', translationZh: '向北迁徙后，鸟儿不得不适应更短的白昼。', explanationZh: 'adapt to 意为适应，to 后接环境变化。' },
  { id: 'demo-variant-adopt', sentenceEn: 'The council voted to ___ a new recycling policy.', answer: 'adopt', translationZh: '市议会投票决定采纳新的回收政策。', explanationZh: 'adopt a policy 表示采纳一项政策。' },
  { id: 'demo-variant-adept', sentenceEn: 'By twelve, Mei was already ___ at repairing radios.', answer: 'adept', translationZh: '到十二岁时，小梅已经很擅长修收音机。', explanationZh: 'be adept at 表示擅长某事。' },
  { id: 'demo-variant-desert', sentenceEn: 'We packed extra water before crossing the ___ on foot.', answer: 'desert', translationZh: '我们在徒步穿越沙漠前多带了水。', explanationZh: '穿越缺水的地区，desert 意为沙漠。' },
  { id: 'demo-variant-dessert', sentenceEn: 'After the main course, Dad ordered ice cream for ___.', answer: 'dessert', translationZh: '吃完主菜后，爸爸点了冰淇淋作甜点。', explanationZh: 'dessert 是饭后的甜点。' },
];

function offlineVariants(group: ConfusableGroup, words: string[], avoid: string[], preferred: string[], round: number) {
  const allowed = new Set(words.map(word => word.toLowerCase()));
  const choices = [...demoQuestions, ...group.questions].filter(item =>
    allowed.has(item.answer.toLowerCase()) && !avoid.includes(item.sentenceEn));
  choices.sort((a, b) => Number(preferred.includes(b.answer)) - Number(preferred.includes(a.answer)));
  const uniqueAnswers = new Set<string>();
  const selected = choices.filter(item => {
    if (uniqueAnswers.has(item.answer)) return false;
    uniqueAnswers.add(item.answer);
    return true;
  }).slice(0, 2);
  for (const item of group.words) {
    if (selected.length >= 2) break;
    if (!allowed.has(item.word.toLowerCase()) || uniqueAnswers.has(item.word)) continue;
    uniqueAnswers.add(item.word);
    const clues = [
      'In the bilingual glossary, the entry for “' + item.fullMeaning + '” is ___.',
      'On the flash card, the English word above “' + item.fullMeaning + '” is ___.',
      'The dictionary lists “' + item.fullMeaning + '” under the headword ___.',
    ];
    const offset = (round - 1) % clues.length;
    const used = new Set([...avoid, ...selected.map(item => item.sentenceEn)]);
    const rotated = [...clues.slice(offset), ...clues.slice(0, offset)];
    const fresh = rotated.find(clue => !used.has(clue)) ?? Array.from({ length: used.size + 1 }, (_, index) =>
      'On card ' + (round + index) + ', the English word for “' + item.fullMeaning + '” is ___.')
      .find(clue => !used.has(clue))!;
    selected.push({
      id: 'demo-definition-' + selected.length,
      sentenceEn: fresh,
      answer: item.word, translationZh: '双语词汇表中，“' + item.fullMeaning + '”对应的是 ' + item.word + '。',
      explanationZh: item.word + ' 的含义是“' + item.fullMeaning + '”，请据此辨别组内其他词。',
    });
  }
  return JSON.stringify({ questions: selected.map((item, index) => ({ ...item, id: 'variant-' + round + '-' + (index + 1) })) });
}

function offlineSnap(ocrText: string | undefined, wrongChoice: string | undefined) {
  const question = ocrText || '尚未提供题干文字。请粘贴题目，或配置支持图片的 AI 模型读取照片。';
  const examples = [
    { cue: /\badapt\b|___\s+to\s+(?:the |a )?(?:new|cold)/i, word: 'adapt to', pos: '短语', meaning: '适应；to 后接变化后的环境' },
    { cue: /\badopt\b|___\s+(?:a|the|this)\s+(?:new\s+)?(?:policy|plan|child)/i, word: 'adopt', pos: '动词', meaning: '采纳方案；收养孩子' },
    { cue: /\badept\b|___\s+at\s+\w+ing/i, word: 'be adept at', pos: '短语', meaning: '擅长做某事' },
    { cue: /\bdesert\b|\bcrossing the ___\b/i, word: 'desert', pos: '名词', meaning: '沙漠' },
    { cue: /\bdessert\b|\bice cream for ___/i, word: 'dessert', pos: '名词', meaning: '甜点' },
    { cue: /\bextract\b/i, word: 'extract ... from', pos: '短语', meaning: '从……中提取' },
  ].filter(example => example.cue.test(ocrText ?? ''));
  const analysis = examples.length
    ? '先看空格前后的搭配和句意。可以核对：' + examples.map(example => example.word + '（' + example.meaning + '）').join('、') + '。'
    : '先圈出空格两边的关键词，判断所需词性，再用主语、动作和上下文排除不合适的选项。当前材料不足以确定正确答案。';
  const wrong = wrongChoice ? '\n学生错选：' + wrongChoice + '。' : '';
  const vocab = examples.map(({ word, pos, meaning }) => [word, pos, meaning].join(' | ')).join('\n') || '暂无可从题干可靠提取的词条。';
  return '【原题文字】\n' + question + '\n\n【错因与考点分析】\n' + analysis + wrong + '\n\n【值得加入复习的生词与短语】\n' + vocab;
}

function snapSections(content: string) {
  const sections = content.split(/【(?:原题文字|错因与考点分析|值得加入复习的生词与短语)】/);
  const extractedVocab = (sections[3] ?? '').split('\n').flatMap(line => {
    const [term, posOrType, meaning] = line.replace(/^\s*(?:[-*]\s+|\d+[.)、]\s*)?\|?/, '').split(/[|｜]/).map(part => part.trim());
    return term && posOrType && meaning ? [{ term, posOrType, meaning, addedToReview: false }] : [];
  });
  return { ocrText: sections[1]?.trim() ?? '', analysisMarkdown: sections[2]?.trim() ?? content, extractedVocab };
}

function offlineRewrite(word: string, meaning: string, style: AIStoryStyle) {
  const scene = {
    日常吐槽: '公交门刚要关，阿明拎着快散架的纸袋追上车，鞋底在雨水里一滑，袋里的橘子骨碌碌滚到司机脚边。',
    悬疑微场景: '停电后的走廊只剩一声滴水，门缝底下滑来一张湿纸条。小周蹲下去，手电刚照亮字迹，身后的锁就咔哒一响。',
    科幻画面: '月面舱门忽然喷出白雾，维修员踩着晃动的踏板伸手去接，刚抓稳飘来的面板，头盔里的警报就亮了。',
    极简隐喻: '浓雾中只有一盏灯。木船轻撞桥墩，绳结在掌心收紧。他握住那股力，等水面最远的一圈涟漪慢慢消失。',
  }[style];
  return scene + '他这才记住：' + word + '，就是“' + Array.from(meaning || '这个画面里发生的动作').slice(0, 8).join('') + '”。';
}

function offlineContext(words: string[], genre: ContextStoryGenre, index: ReadonlyMap<string, WordEntry>) {
  const terms = words.map(word => '**' + word + '**');
  const left = terms.slice(0, 4).join(', ');
  const right = terms.slice(4).join(', ');
  const examples = words.flatMap(word => {
    const entry = index.get(word.toLowerCase());
    if (!entry || !entry.examples.clozeEn.includes('___') || !entry.examples.clozeZh) return [];
    const sentence = entry.examples.clozeEn.replace('___', '**' + word + '**');
    return sentence.split(/\s+/u).length <= 10 ? [{ sentence, translation: entry.examples.clozeZh }] : [];
  });
  const stories = {
    悬疑微小说: [
      'At closing time, Lin found a card under the museum door. It read: ' + left + '. The guard showed her a second card: ' + right + '. Each word was on a label in one room. They followed those labels, found a hidden drawer, and returned a missing key.',
      '闭馆时，林在博物馆门下找到一张卡片，上面写着：' + left + '。保安给她看了第二张卡片：' + right + '。同一展厅的标签上分别写着这些词。他们顺着标签找到一个暗格，归还了失踪的钥匙。',
    ],
    科技快讯: [
      'A school team tested a robot at the library today. First it read four words on the door: ' + left + '. Inside, it scanned a second sign: ' + right + '. It matched the words to shelf labels and brought the right books back. Students will test it in a larger room next week.',
      '一支校队今天在图书馆测试了机器人。它先读取门上的四个词：' + left + '。进门后，它扫描了另一块牌子：' + right + '。它把这些词和书架标签配对，拿回了正确的书。学生下周将在一间更大的屋子里测试它。',
    ],
    日常对话: [
      '“You left your flash cards on the bus,” Mei told her brother. “I copied the first set: ' + left + '.” He checked his bag. “I still have these: ' + right + '.” They traded cards at dinner and took turns making up sentences before the soup got cold.',
      '“你把单词卡落在公交车上了，”小梅对弟弟说。“我抄了第一组：' + left + '。”他翻了翻书包。“这些我还留着：' + right + '。”晚饭时，他们交换卡片，趁汤没凉轮流造句。',
    ],
  }[genre];
  const usage = examples.slice(0, 3);
  return '【英文短文】\n' + stories[0] +
    (usage.length ? '\n\nIn their notes were examples: “' + usage.map(example => example.sentence).join(' ') + '”' : '') +
    '\n\n【中文翻译】\n' + stories[1] +
    (usage.length ? '\n\n他们的笔记里还有例句：“' + usage.map(example => example.translation).join('') + '”' : '');
}

function beginStream(res: Response, mode: 'offline' | 'provider') {
  res.status(200).set({
    'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  const write = (type: string, payload: object) => {
    if (!res.destroyed && !res.writableEnded) res.write('event: ' + type + '\ndata: ' + JSON.stringify({ type, ...payload }) + '\n\n');
  };
  write('meta', { mode, ...(mode === 'offline' ? { label: demoLabel } : {}) });
  return write;
}

const variantsResponse = z.object({ questions: z.tuple([question, question]) });
const snapAnalyzeInput = z.object({
  imageBase64: image.optional(), imageUri: image.optional(), ocrText: text.optional(),
  wrongChoice: z.string().max(2000).optional(), questionType: snapType.optional(),
}).strict().refine(value => value.ocrText || value.imageBase64 || value.imageUri, 'Provide an image or the question text');

export function aiRoutes(db: JsonStorage, curriculum: Curriculum, ai: AIService, clock: () => Date) {
  const router = Router();

  router.get('/prompts', (_req, res) => {
    res.json({ defaults: DEFAULT_AI_PROMPTS, custom: db.read().preferences.customPrompts });
  });

  router.post('/test', async (req, res) => {
    const input = z.object({ providerId: providerId.optional(), provider: provider.partial().optional() }).strict().parse(req.body ?? {});
    const preferences = db.read().preferences;
    const id = input.providerId ?? input.provider?.id ?? preferences.activeProviderId;
    const previous = preferences.providers[id];
    const baseUrl = input.provider?.baseUrl ?? previous.baseUrl;
    const suppliedKey = input.provider?.apiKey;
    const config = {
      ...previous, ...input.provider, id, baseUrl,
      apiKey: suppliedKey === undefined || suppliedKey.includes('...')
        ? (sameEndpointOrigin(baseUrl, previous.baseUrl) ? previous.apiKey : '')
        : suppliedKey,
    };
    const result = await ai.testProvider(config);
    // A test of unsaved settings must not mark a different saved endpoint as ready.
    await db.transaction(draft => {
      const current = draft.preferences.providers[id];
      if (current.baseUrl === config.baseUrl && current.apiKey === config.apiKey && current.textModel === config.textModel) {
        current.status = result.status;
        current.lastLatencyMs = result.latencyMs;
        current.lastError = result.ok ? undefined : result.error;
      }
    });
    res.json({ providerId: id, ...result });
  });

  async function stream(res: Response, input: Parameters<AIService['generate']>[0], extras?: (content: string) => object) {
    const preferences = db.read().preferences;
    const mode = preferences.providers[preferences.activeProviderId].apiKey.trim() ? 'provider' : 'offline';
    const write = beginStream(res, mode);
    try {
      const result = await ai.generate(input, delta => write('chunk', { delta }));
      write('done', { ...result, ...extras?.(result.content) });
    } catch (error) {
      write('error', { error: error instanceof ProviderError ? error.message : 'The AI response could not be completed.' });
    } finally {
      res.end();
    }
  }

  router.post('/snap-analyze', async (req, res) => {
    const input = snapAnalyzeInput.parse(req.body);
    const rawImage = input.imageBase64 ?? input.imageUri;
    const imageDataUrl = rawImage?.startsWith('data:') ? rawImage
      : rawImage && /^[A-Za-z0-9+/]+={0,2}$/.test(rawImage) ? 'data:image/jpeg;base64,' + rawImage : undefined;
    if (!imageDataUrl && !input.ocrText) throw new HttpError(400, 'Upload image bytes or provide the question text.');
    const prefs = db.read().preferences;
    const prompt = buildSnapAnalyzePrompt({
      ocrText: input.ocrText, wrongChoice: input.wrongChoice, questionType: input.questionType,
      hasImage: Boolean(imageDataUrl), systemPrompt: prefs.customPrompts.snap_analyze,
    });
    await stream(res, { key: 'snap_analyze', ...prompt, imageDataUrl,
      offline: () => offlineSnap(input.ocrText, input.wrongChoice) }, snapSections);
  });

  router.post('/rewrite-story', async (req, res) => {
    const input = z.object({
      wordId: id.optional(), spelling: id.optional(), word: id.optional(), meaning: text.optional(),
      morphemeSummary: text.optional(), memoryStory: text.optional(), style: storyStyle.optional(),
    }).strict().parse(req.body);
    const state = db.read();
    const word = input.wordId ? wordIndex(state, curriculum.read()).get(input.wordId) : undefined;
    const spelling = word?.spelling ?? input.spelling ?? input.word;
    if (!spelling) throw new HttpError(input.wordId ? 404 : 400, 'Provide a known word ID or the word to rewrite.');
    const style = input.style ?? state.preferences.storyStyle;
    const meaning = input.meaning ?? word?.fullMeaning;
    const prompt = buildStoryRewritePrompt({
      spelling, style, meaning, morphemeSummary: input.morphemeSummary ?? word?.morphemeSummary,
      memoryStory: input.memoryStory ?? word?.memoryStory, systemPrompt: state.preferences.customPrompts.story_rewrite,
    });
    await stream(res, { key: 'story_rewrite', ...prompt, offline: () => offlineRewrite(spelling, meaning ?? '', style) });
  });

  router.post('/confusable-variants', async (req, res) => {
    const input = z.object({
      groupId: id, wrongAnswer: id.optional(), correctAnswer: id.optional(),
      previousQuestions: z.array(text).max(25).default([]), attempt: z.number().int().min(1).max(99).default(1),
    }).strict().parse(req.body);
    const group = curriculum.read().confusables.find(item => item.id === input.groupId);
    if (!group) throw new HttpError(404, 'Confusable group not found.');
    const words = group.words.map(word => word.word);
    const prior = [...group.questions.map(item => item.sentenceEn), ...input.previousQuestions];
    const preferences = db.read().preferences;
    const prompt = buildConfusableVariantsPrompt({
      words: group.words, wrongAnswer: input.wrongAnswer, correctAnswer: input.correctAnswer,
      previousQuestions: prior, systemPrompt: preferences.customPrompts.confusable_variants,
    });
    function parseQuestions(content: string) {
      try {
        const { questions } = variantsResponse.parse(JSON.parse(content));
        if (questions[0].sentenceEn === questions[1].sentenceEn || questions.some(question =>
          question.sentenceEn.split('___').length !== 2 || !words.includes(question.answer) || prior.includes(question.sentenceEn))) {
          throw new Error('Invalid variants');
        }
        return questions;
      } catch {
        throw new ProviderError('The generated questions did not match the requested format.');
      }
    }
    const result = await ai.generate({
      key: 'confusable_variants', ...prompt, user: JSON.stringify({ ...JSON.parse(prompt.user), attempt: input.attempt }),
      offline: () => offlineVariants(group, words, prior, [input.correctAnswer ?? '', input.wrongAnswer ?? ''], input.attempt),
      validate: parseQuestions,
    });
    res.json({ ...result, questions: parseQuestions(result.content), ...(result.mode === 'offline' ? { label: demoLabel } : {}) });
  });

  router.post('/context-story', async (req, res) => {
    const input = z.object({
      wordIds: z.array(id).min(8).max(10).optional(), words: z.array(englishTerm).min(8).max(10).optional(),
      genre: storyGenre.optional(),
    }).strict().refine(value => !(value.words && value.wordIds), 'Provide words or word IDs').parse(req.body ?? {});
    const state = db.read();
    const index = wordIndex(state, curriculum.read());
    const forgotten = state.dailyHistory[localDateKey(clock())]?.forgottenTodayIds ?? [];
    const entries = input.wordIds ?? forgotten;
    const words = input.words ?? entries.flatMap(wordId => {
      const word = index.get(wordId);
      return word ? [word.spelling] : [];
    });
    if (input.wordIds && words.length !== input.wordIds.length) throw new HttpError(404, 'Some words could not be found.');
    const unique = [...new Map(words.map(word => [word.toLowerCase(), word])).values()].slice(0, 10);
    if (unique.length < 8) throw new HttpError(400, 'A context story needs 8–10 distinct words.');
    const genre = input.genre ?? state.preferences.contextStoryGenre;
    const bySpelling = new Map([...index.values()].map(word => [word.spelling.toLowerCase(), word]));
    const prompt = buildContextStoryPrompt({
      words: unique.map(spelling => ({ spelling, meaning: bySpelling.get(spelling.toLowerCase())?.fullMeaning ?? '' })),
      genre, systemPrompt: state.preferences.customPrompts.context_story,
    });
    await stream(res, { key: 'context_story', ...prompt, offline: () => offlineContext(unique, genre, bySpelling) });
  });

  return router;
}

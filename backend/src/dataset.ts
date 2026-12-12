import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import type { WordEntry, RootUnit } from '../../shared/types.js';
import { backendDir } from './paths.js';
import { affixEntry, bossEntry, confusableEntry, phraseEntry, unitEntry, wordEntry } from './schemas.js';

const demoUnitId = 'demo-tract';
const demoWordData = [
  ['attract', '/əˈtrækt/', 'at-', '吸引', 'The lamp can ___ moths.', '这盏灯会吸引飞蛾。'],
  ['extract', '/ɪkˈstrækt/', 'ex-', '提取', 'We can ___ juice from these oranges.', '我们可以从这些橙子里榨出果汁。'],
  ['distract', '/dɪˈstrækt/', 'dis-', '使分心', 'Loud music will ___ me.', '吵闹的音乐会让我分心。'],
  ['contract', '/kənˈtrækt/', 'con-', '收缩', 'Muscles ___ when they tighten.', '肌肉绷紧时会收缩。'],
  ['retract', '/rɪˈtrækt/', 're-', '收回', 'A cat can ___ its claws.', '猫可以收回爪子。'],
  ['subtract', '/səbˈtrækt/', 'sub-', '减去', 'Please ___ three from ten.', '请从十中减去三。'],
  ['protract', '/prəˈtrækt/', 'pro-', '拖延', 'More arguments could ___ the meeting.', '更多争论可能会拖延会议。'],
  ['detract', '/dɪˈtrækt/', 'de-', '减损', 'The scratches ___ from its beauty.', '划痕有损它的美观。'],
  ['abstract', '/æbˈstrækt/', 'abs-', '抽取', 'We can ___ the main ideas from this report.', '我们可以从这份报告中抽取主要观点。'],
];
const direction: Record<string, string> = { 'at-': '向', 'ex-': '向外', 'dis-': '分开', 'con-': '一起', 're-': '向回', 'sub-': '从下', 'pro-': '向前', 'de-': '向下', 'abs-': '离开' };

export const demoWords: WordEntry[] = demoWordData.map(([spelling, usIpa, prefix, shortMeaning, clozeEn, clozeZh]) => ({
  id: 'demo-' + spelling, unitId: demoUnitId, spelling, usIpa, pos: 'v.',
  difficulty: spelling === 'protract' ? '进阶引申' : '基础高频',
  morphemes: [{ text: prefix, role: 'prefix', meaning: direction[prefix] }, { text: 'tract', role: 'root', meaning: '拉' }],
  morphemeSummary: prefix + '（' + direction[prefix] + '）+ tract（拉）',
  shortMeaning, fullMeaning: '动词，' + shortMeaning,
  evolutionChain: '从把物体' + direction[prefix] + '拉的动作，联想到' + shortMeaning + '。',
  etymologyPath: '拉丁语 trahere → 现代英语',
  memoryStory: '清晨的旧码头，学徒把麻绳套上木箱，听到师傅的哨声才猛地往前一拉。绳索绷直的一瞬间，他记住了 ' + spelling + ' 表达的动作：' + shortMeaning + '。',
  examples: { clozeEn, clozeZh, dailyEn: clozeEn.replace('___', spelling), dailyZh: clozeZh, examEn: clozeEn.replace('___', spelling), examZh: clozeZh },
  distractors: demoWordData.filter(([other]) => other !== spelling).slice(0, 3).map(([other]) => other) as WordEntry['distractors'],
  source: 'builtin',
}));
const demoUnit: RootUnit = {
  id: demoUnitId, order: 1, kind: 'root', code: '-tract-', coreMeaning: '拉 / 拖', title: 'Unit 01 · -tract- [拉 / 拖]',
  originLanguage: '拉丁语 trahere',
  originStory: '想象古罗马港口的石阶还湿着，两名工人把麻绳系在沉重的货箱上，一起用力往岸边拖。拉丁语 trahere 描写的就是这股牵引的力。后来这根想象中的绳索还能拉走注意力、拉出果汁，也能把一段谈话拖得更长。',
  imageryTag: '港口的麻绳', wordIds: demoWords.map(word => word.id), phraseIds: ['demo-attract-attention'],
  bossQuizIds: ['demo-quiz-extract', 'demo-quiz-retract', 'demo-quiz-subtract'],
};

function curriculumFile<Schema extends z.ZodTypeAny>(directory: string, name: string, schema: Schema, fallback: z.output<Schema>[]) {
  const path = join(directory, name + '.json');
  const list = z.array(schema).min(1);
  let last: z.output<Schema>[] | undefined;
  let checked = '';
  return () => {
    try {
      const stat = statSync(path);
      const fingerprint = stat.mtimeMs + ':' + stat.ctimeMs + ':' + stat.size;
      if (fingerprint !== checked) {
        const data = list.safeParse(JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/u, '')));
        if (data.success) {
          if (new Set(data.data.map(item => item.id)).size === data.data.length) last = data.data;
          checked = fingerprint;
        }
      }
    } catch {
      // A parallel writer may not have finished. Retain the last healthy data and retry on access.
    }
    return { data: last ?? fallback, loaded: last !== undefined };
  };
}

export function createCurriculum(directory = resolve(backendDir, '..', 'data')) {
  const unitsFile = curriculumFile(directory, 'units', unitEntry, [demoUnit]);
  const wordsFile = curriculumFile(directory, 'words', wordEntry, demoWords);
  const affixesFile = curriculumFile(directory, 'affixes', affixEntry, [
    { id: 'demo-re', affix: 're-', kind: 'prefix', coreMeaning: '再 / 回', posEffect: '常接动词', examples: [{ word: 'rewrite', meaning: '重写' }, { word: 'retract', meaning: '收回' }] },
  ]);
  const phrasesFile = curriculumFile(directory, 'phrases', phraseEntry, [{
    id: 'demo-attract-attention', unitId: demoUnitId, category: 'root_derived', pattern: 'attract attention',
    shortMeaning: '引起注意', pitfallTip: 'attention 在这一搭配中通常不可数。', clozeEn: 'Bright signs ___ attention.',
    clozeAnswer: 'attract', clozeZh: '醒目的招牌引人注意。', exampleEn: 'The poster attracted attention.', exampleZh: '这张海报引起了注意。',
  }]);
  const confusablesFile = curriculumFile(directory, 'confusables', confusableEntry, [{
    id: 'demo-adapt-adopt-adept', title: 'adapt / adopt / adept', diffNote: '中间元音 a、o、e 不同。',
    mnemonicHook: 'adapt 的 a 想成 adjust；adopt 的 o 想成 optional；adept 的 e 想成 expert。',
    words: [
      { word: 'adapt', pos: 'v.', usIpa: '/əˈdæpt/', diffLabel: '中间是 a', shortContrast: '适应', fullMeaning: '适应；改编' },
      { word: 'adopt', pos: 'v.', usIpa: '/əˈdɑːpt/', diffLabel: '中间是 o', shortContrast: '采纳', fullMeaning: '采纳；收养' },
      { word: 'adept', pos: 'adj.', usIpa: '/əˈdept/', diffLabel: '中间是 e', shortContrast: '熟练', fullMeaning: '熟练的，擅长的' },
    ],
    questions: [
      { id: 'demo-adapt-1', sentenceEn: 'Some plants can ___ to colder climates.', answer: 'adapt', translationZh: '一些植物能够适应更寒冷的气候。', explanationZh: 'adapt to 表示适应新环境。' },
      { id: 'demo-adopt-1', sentenceEn: 'The family decided to ___ a child.', answer: 'adopt', translationZh: '这家人决定收养一个孩子。', explanationZh: 'adopt 表示依法收养。' },
      { id: 'demo-adept-1', sentenceEn: 'She is ___ at fixing old clocks.', answer: 'adept', translationZh: '她擅长修理旧钟表。', explanationZh: 'be adept at 表示擅长。' },
    ],
  }]);
  const bossesFile = curriculumFile(directory, 'boss_quizzes', bossEntry, ['extract', 'retract', 'subtract'].map(targetWord => {
    const word = demoWords.find(item => item.spelling === targetWord)!;
    const correctOption = word.morphemes[0].text;
    return {
      id: 'demo-quiz-' + targetWord, unitId: demoUnitId, targetWord, meaningZh: word.shortMeaning,
      coreRoot: 'tract', rootMeaning: '拉', options: ['re-', 'ex-', 'sub-', 'con-'] as [string, string, string, string],
      correctOption, explanationZh: word.morphemeSummary,
    };
  }));
  return {
    read() {
      const units = unitsFile();
      const words = wordsFile();
      const phrases = phrasesFile();
      const bosses = bossesFile();
      const affixes = affixesFile();
      const confusables = confusablesFile();
      const useFullUnits = units.loaded && words.loaded;
      const activeUnits = useFullUnits ? units.data : [demoUnit];
      const unitIds = new Set(activeUnits.map(unit => unit.id));
      return {
        units: activeUnits,
        words: (useFullUnits ? words.data : demoWords).filter(word => unitIds.has(word.unitId)),
        affixes: affixes.data,
        phrases: phrases.data.filter(item => unitIds.has(item.unitId)),
        confusables: confusables.data,
        bossQuizzes: bosses.data.filter(item => unitIds.has(item.unitId)),
        mode: [useFullUnits, phrases.loaded, bosses.loaded, affixes.loaded, confusables.loaded].every(Boolean)
          ? 'full' as const : 'fallback' as const,
      };
    },
  };
}

export type Curriculum = ReturnType<typeof createCurriculum>;
export type CurriculumData = ReturnType<Curriculum['read']>;

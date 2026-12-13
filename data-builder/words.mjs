import { affixes, selectedGroups, sourceJson, sourceLines, unitByKey, unitSources } from './content.mjs';
import { memoryStory } from './memory.mjs';
import { attestedGaokaoWords } from './quality.mjs';
import { minimumRootWords, rootFamilies, rootPieces } from './root-members.mjs';

const languages = {
  ang: '古英语', enm: '中古英语', non: '古诺斯语', onw: '古诺斯语', osx: '古撒克逊语',
  'gmw-pro': '原始西日耳曼语', 'gem-pro': '原始日耳曼语', gmh: '中古高地德语', goh: '古高地德语',
  nl: '荷兰语', dum: '中古荷兰语', de: '德语', da: '丹麦语', sv: '瑞典语', no: '挪威语',
  la: '拉丁语', 'la-vul': '通俗拉丁语', 'la-lat': '晚期拉丁语', 'la-med': '中世纪拉丁语',
  'la-new': '新拉丁语', grc: '古希腊语', el: '希腊语', fro: '古法语', frm: '中古法语',
  fr: '法语', xno: '盎格鲁诺曼语', it: '意大利语', es: '西班牙语', pt: '葡萄牙语',
  ar: '阿拉伯语', fa: '波斯语', he: '希伯来语', ja: '日语', cmn: '汉语普通话', zh: '汉语',
  'nan-hbl': '福建闽南语', nan: '闽南语', hi: '印地语', ur: '乌尔都语', sa: '梵语', ru: '俄语',
  'cel-pro': '原始凯尔特语', ga: '爱尔兰语', gd: '苏格兰盖尔语', cy: '威尔士语',
  ta: '泰米尔语', eo: '世界语', haw: '夏威夷语', ms: '马来语', tr: '土耳其语', ko: '朝鲜语',
};

const glossary = new Map(sourceJson('lexicon.json').map(
  ([word, gaokao, definition, rank, arpabet, origins, senseClasses, fallbackIpa]) =>
    [word, { word, gaokao, definition, rank, arpabet, origins, senseClasses, fallbackIpa }]));
for (const line of sourceLines('reading-lexicon.txt')) {
  const [word, pos, definition, us, ancestor] = line.split('|');
  glossary.set(word, { word, definition, rank: 0, gaokao: false, senseClasses: [],
    origins: [{ pos, us: `/${us}/`, anc: [['la', ancestor]], forms: [] }] });
}
const bilingual = new Map(sourceJson('examples.json'));

const rootExclusions = new Set([
  'tract:track', 'pat:pass', 'viv:vitamin', 'voc:vowel', 'var:diverse', 'ferv:fever', 'ferv:feverish',
  'ment:mention', 'ment:comment', 'ment:commentary', 'ment:remind', 'ment:mind', 'mov:remote',
  'ten:continue', 'loc:allocate', 'equ:equivalence', 'cad:cascade',
]);
const familyPreference = new Map(Object.entries({
  biology: 'bio', geography: 'geo', photography: 'phot', photograph: 'phot', photographer: 'phot',
  biography: 'graph', autobiography: 'auto', telephone: 'tele', television: 'tele', microphone: 'phon',
  telegram: 'tele', telegraph: 'tele', manufacture: 'manu', manuscript: 'scrib', benefit: 'bene',
  content: 'tain', diverse: 'vert', verdict: 'dict', equivalent: 'equ', course: 'cur-run', remote: 'mov',
}));
const pref = new Set(affixes.filter(x => x.kind === 'prefix').flatMap(x => x.affix.split('/').map(y => y.slice(0, -1))));
const notes = new Map(sourceLines('etymology-notes.txt').map(line => {
  const [word, path, bridge] = line.split('|');
  return [word, { path, bridge }];
}));

const wordPos = { noun: 'n.', verb: 'v.', adj: 'adj.', adv: 'adv.', prep: 'prep.', pron: 'pron.',
  det: 'det.', article: 'art.', conj: 'conj.', intj: 'int.', num: 'num.', proper: 'prop. n.',
  particle: 'part.', contraction: '缩约式', phrase: '短语' };
const dictionaryPos = new Map(Object.entries({
  a: 'adj.', adj: 'adj.', ad: 'adv.', adv: 'adv.', n: 'n.', v: 'v.', vt: 'vt.', vi: 'vi.', pron: 'pron.',
  prep: 'prep.', conj: 'conj.', num: 'num.', art: 'art.', int: 'int.', interj: 'int.', modal: '情态动词',
  aux: '助动词', det: 'det.', pl: 'n. pl.',
}));
const posMatch = /^(?:(?:modal|aux|interj|pron|prep|conj|adj|adv|num|art|det|int|vt|vi|pl|ad|[anv])\.\s*(?:[&,/]\s*)?)+/i;

function definitionOf(entry) {
  const lines = entry.definition.split(/\\n|\r?\n/).map(line => line.trim()).filter(line =>
    line && !/^\[|^【|^<|^\(=|^同上/.test(line));
  const tags = [...new Set(lines.flatMap(line => [...(line.match(posMatch)?.[0] ?? '').matchAll(/([a-z]+)\./gi)]
    .map(([, name]) => dictionaryPos.get(name.toLowerCase())).filter(Boolean)))];
  const meaning = lines.map(line => line.replace(posMatch, '')
    .replace(/\[.*?\]|【.*?】|(?:\(|（)[^）)]*(?:\)|）)/gu, '')
    .replaceAll('...', '……').replace(/[,，]\s*/g, '、').trim())
    .filter(line => /\p{Script=Han}/u.test(line)).slice(0, 7).join('；').replace(/[。；.、]+$/, '');
  for (const name of entry.origins.map(x => wordPos[x.pos])) {
    if (!tags.length && name) tags.push(name);
  }
  return { meaning, pos: tags.join(' / ') || 'n.', lead: tags[0] || 'n.' };
}

const shortOverrides = new Map(sourceLines('short-meanings.txt').flatMap(line => line.split('|').map(item => item.split('='))));
function shortGloss(entry, meaning) {
  if (shortOverrides.has(entry.word)) return shortOverrides.get(entry.word);
  const bits = meaning.replace(/（.*?）|\(.*?\)/gu, '').split(/[；、，。/：=]/u)
    .map(part => (part.match(/\p{Script=Han}+/gu) ?? []).join('')).filter(Boolean);
  const main = bits[0]?.replace(/^(?:令人|使得|使)(?=.{2,})/u, '').replace(/(?:的是|之一)$/u, '');
  if (main?.length >= 2 && main.length <= 5) return main;
  if (main?.length === 1) {
    const expansions = { 爱: '喜爱', 吃: '吃下', 喝: '饮用', 看: '观看', 走: '行走', 跑: '跑步', 说: '说话',
      听: '听见', 狗: '小狗', 猫: '猫咪', 天: '天空', 海: '海洋', 山: '山岭', 马: '马匹',
      雨: '雨水', 雪: '积雪', 风: '风力', 云: '云朵', 笑: '笑容', 哭: '哭泣', 字: '字词', 点: '点号',
      去: '前去', 来: '来到', 游: '游动', 过: '经过', 抓: '抓住', 拿: '拿取', 打: '击打', 推: '推开',
      放: '放下', 丢: '丢掉', 搬: '搬运', 开: '打开', 喊: '喊叫', 红: '红色', 黑: '黑色', 白: '白色',
      黄: '黄色', 绿: '绿色', 蓝: '蓝色', 大: '大型', 小: '小型', 长: '很长', 短: '简短', 次: '次数',
      为: '为了', 在: '位于', 向: '朝向', 从: '来自', 到: '到达', 和: '以及', 与: '一同', 是: '就是',
      有: '具有', 无: '没有', 不: '否定', 没: '没有', 仍: '仍然', 但: '但是', 或: '或者', 极: '极其',
      新: '全新', 旧: '旧有', 好: '良好', 坏: '糟糕', 多: '许多', 少: '少量', 壶: '水壶', 钟: '时钟' };
    if (expansions[main]) return expansions[main];
  }
  return bits.find(bit => bit.length >= 2 && bit.length <= 5) ??
    (main?.length > 5 ? main.slice(0, 5) : `指${main || '此义'}`);
}

const phoneMap = { AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd',
  DH: 'ð', EH: 'ɛ', ER: 'ɝ', EY: 'eɪ', F: 'f', G: 'ɡ', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ',
  K: 'k', L: 'l', M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ', OY: 'ɔɪ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ',
  T: 't', TH: 'θ', UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ' };
const possibleOnsets = new Set('PR PL TR DR KR KL GR GL FR FL THR SHR BR BL SP ST SK SM SN SL SW SPR SPL STR SKR SKW TW DW KW GW'.split(/ (?=[^ ])/));
function arpabetIpa(arpabet) {
  const phones = arpabet.split(' ');
  const vowels = phones.map((phone, index) => /\d$/.test(phone) ? index : -1).filter(index => index >= 0);
  const stress = new Map();
  if (vowels.length > 1) vowels.forEach((index, syllable) => {
    const value = phones[index].at(-1);
    if (value === '0') return;
    const previous = vowels[syllable - 1];
    let onset = syllable ? Math.max(index - 1, previous + 1) : 0;
    while (syllable && onset > previous + 1 && possibleOnsets.has(phones.slice(onset - 1, index).join(''))) onset--;
    stress.set(onset, value === '1' ? 'ˈ' : 'ˌ');
  });
  const segments = phones.map((phone, index) => (stress.get(index) ?? '') +
    (phone === 'AH0' ? 'ə' : phone === 'ER0' ? 'ɚ' : phoneMap[phone.replace(/\d$/, '')] ?? ''));
  return '/' + segments.join('') + '/';
}

const ipaOverrides = new Map(Object.entries({
  'I': '/aɪ/', a: '/ə/', an: '/æn/', the: '/ðə/', minute: '/ˈmɪnət/', record: '/ˈɹɛkɚd/',
  contract: '/ˈkɑntrækt/', research: '/ˈɹisɝtʃ/', content: '/ˈkɑntɛnt/', project: '/ˈpɹɑdʒɛkt/',
  present: '/ˈpɹɛzənt/', desert: '/ˈdɛzɚt/', lead: '/lid/', read: '/ɹid/',
}));
export function ipaOf(entry, contextPos) {
  if (ipaOverrides.has(entry.word)) return ipaOverrides.get(entry.word);
  if (contextPos === 'vt.' || contextPos === 'vi.') contextPos = 'v.';
  const primary = entry.origins.find(origin => wordPos[origin.pos] === contextPos && origin.us)?.us;
  const us = primary || entry.origins.find(origin => origin.us)?.us;
  const phonemic = us?.match(/\/([^/]+)\//)?.[0];
  if (phonemic) return phonemic.replaceAll(/[.‿]/g, '').replaceAll(/\s+/g, ' ');
  if (entry.arpabet) return arpabetIpa(entry.arpabet);
  const narrow = us?.match(/\[([^\]~]+)(?:~[^\]]+)?\]/)?.[1];
  if (narrow) return `/${narrow}/`;
  const fallback = entry.fallbackIpa?.split(/[;,]/)[0].trim().replaceAll(/\(US\)|\(r\)|[\[\]]/g, '').replaceAll('əʊ', 'oʊ').replaceAll(':', 'ː');
  return fallback ? `/${fallback.replaceAll('/', '')}/` : '';
}

export function lexicalInfo(word) {
  const entry = glossary.get(word);
  if (!entry) throw new Error(`No source headword for ${word}`);
  const info = definitionOf(entry);
  return { ...info, usIpa: ipaOf(entry, info.lead) };
}

const rankedFamilyWords = new Set();
const themeLookup = new Map();
for (const unit of unitSources) {
  for (const word of new Set(unit.family)) {
    if (rootExclusions.has(`${unit.key}:${word}`)) continue;
    // Preserve the vocabulary selection ranking. Root placement uses root-members.txt.
    if (unit.kind === 'root') rankedFamilyWords.add(word);
    else themeLookup.set(word, [...(themeLookup.get(word) ?? []), unit]);
  }
}

function originOf(entry, lead) {
  return entry.origins.find(origin => wordPos[origin.pos] === lead && (origin.anc.length || origin.formation)) ??
    entry.origins.find(origin => origin.anc.length || origin.formation) ?? entry.origins[0];
}

const themeBySense = new Map(Object.entries({
  '03': 'water', '04': 'tasks', '05': 'animals', '06': 'home', '07': 'judgment', '08': 'body',
  '09': 'thinking', '10': 'speech', '11': 'weather', '12': 'moods', '13': 'food', '14': 'social',
  '15': 'land', '16': 'measurement', '17': 'plants', '18': 'family', '19': 'water', '20': 'farming',
  '21': 'shopping', '22': 'change', '23': 'measurement', '24': 'social', '25': 'measurement',
  '26': 'health', '27': 'materials', '28': 'time', '29': 'body', '30': 'change', '31': 'speech',
  '32': 'sports', '33': 'shopping', '34': 'sports', '35': 'hand', '36': 'craft', '37': 'sports',
  '38': 'motion', '39': 'body', '40': 'workday', '41': 'social', '42': 'judgment',
}));

const themeOverrides = new Map(Object.entries({
  sock: 'clothes', pet: 'animals', butcher: 'food', character: 'judgment',
}));

function thematicUnit(entry, load) {
  const override = themeOverrides.get(entry.word);
  if (override) return unitByKey.get(override);
  const themes = themeLookup.get(entry.word);
  if (themes?.length) return leastLoaded(themes, load);
  const lead = definitionOf(entry).lead;
  const grammar = { 'prep.': 'prepositions', 'pron.': 'pronouns', 'det.': 'pronouns', 'conj.': 'conjunctions' }[lead];
  if (grammar) return unitByKey.get(grammar);
  const classes = entry.senseClasses.map(value => value.split(':')).sort((a, b) => Number(b[2]) - Number(a[2]));
  for (const [, sense] of classes) {
    const key = themeBySense.get(sense);
    if (key) return unitByKey.get({ farming: 'farm', tasks: 'workday' }[key] ?? key);
  }
  if (lead === 'adv.') return unitByKey.get('speech');
  if (originOf(entry, lead)?.formation?.length) return unitByKey.get('compounds');
  return unitByKey.get('loanwords');
}

function leastLoaded(units, load) {
  return units.reduce((best, unit) => load.get(unit.key) < load.get(best.key) ? unit : best);
}

function basicPieces(entry, lead) {
  const englishOrigin = originOf(entry, lead)?.anc.some(([language]) => language === 'ang');
  return [{ text: entry.word, role: 'base', meaning: englishOrigin ? '古英语基础词' : '专题基础词（整词）' }];
}

const languageOrder = new Map([
  ['gem-pro', 0], ['gmw-pro', 1], ['grc', 2], ['la', 3], ['la-vul', 4], ['la-lat', 4], ['la-med', 5], ['la-new', 5],
  ['ang', 5], ['non', 5], ['osx', 5], ['fro', 6], ['xno', 6], ['frm', 7], ['enm', 8], ['fr', 9],
]);
function wordHistory(entry, unit, lead, rootMatched) {
  if (notes.has(entry.word)) return notes.get(entry.word).path;
  const origin = originOf(entry, lead);
  const formation = origin?.formation;
  const usable = (origin?.anc ?? []).filter(([lang, term]) => languages[lang] && /^[*\p{L}\p{M}][\p{L}\p{M}\p{N}·* '’-]{0,44}$/u.test(term));
  const stages = [];
  for (const [lang, term] of usable.sort(([a], [b]) => (languageOrder.get(a) ?? 7) - (languageOrder.get(b) ?? 7))) {
    if (stages.some(stage => stage[0] === lang)) continue;
    if (lang === 'enm' && usable.some(([code]) => ['fr', 'la-new'].includes(code))) continue;
    stages.push([lang, term]);
  }
  const modern = '现代英语 ' + entry.word;
  if (stages.length) return [...stages.slice(-5).map(([lang, term]) => languages[lang] + ' ' + term), modern].join(' → ');
  if (formation?.length) return `英语构词 ${formation.join(' + ')} → ${modern}`;
  if (rootMatched) return `${unit.language}（词族线索） → ${modern}`;
  return `现代英语 ${entry.word}；早期传承形式待核`;
}

const written = new Map(sourceLines('word-scenes.txt').map(line => {
  const [word, story, en, zh, ...extra] = line.split('|');
  return [word, { story, en, zh, extra }];
}));
const extraExamples = new Map(sourceLines('word-examples.txt').map(line => {
  const [word, en, zh, examEn, examZh] = line.split('|');
  return [word, { en, zh, examEn, examZh }];
}));
const examExamples = new Map(sourceLines('exam-examples.txt').map(line => {
  const [word, en, zh] = line.split('|');
  return [word, [0, en, zh]];
}));
const thematicReplacements = new Set(sourceLines('thematic-replacements.txt').flatMap(line => line.split(' ')));
const confusionExamples = new Map();
for (const group of selectedGroups) for (const item of group.members) {
  if (!confusionExamples.has(item.spelling)) confusionExamples.set(item.spelling, item);
}
const banned = /\b(?:sex|sexy|rape|raped|torture|porn|shit|fuck\w*|nude|naked|kill yourself|suicide|idiot|whore|damn|gays?)\b/i;
const badZh = /\p{Script=Hiragana}|\p{Script=Katakana}|[\uFFFD]|色狼|屎|他妈的|白痴|淫|自杀|裸體/u;
const escape = word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const tokens = sentence => sentence.match(/[a-z]+(?:['-][a-z]+)*|___/gi) ?? [];
const patternFor = word => new RegExp(`(?<![a-z'-])${escape(word)}(?![a-z'-])`, 'gi');
const allPairs = new Map();

function fallbackExample(entry, gloss, lead, unit) {
  const word = entry.word;
  const topic = unit.key;
  if (lead === 'adj.') return [`The description was ${word}.`, `这段描述很${gloss}。`];
  if (lead === 'adv.') return [`She spoke ${word} during the meeting.`, `她开会时${gloss}地发言。`];
  if (lead === 'v.' || lead === 'vt.' || lead === 'vi.') {
    if (lead === 'vi.') return [`It may ${word} over time.`, `它可能会随着时间逐渐${gloss}。`];
    return [`They agreed to ${word} it this week.`, `他们同意本周${gloss}它。`];
  }
  if (topic === 'plants') return [`We saw ${word} growing near the fence.`, `我们看到围栏旁生长着${gloss}。`];
  if (topic === 'animals' || topic === 'farm') return [`The guide spotted a ${word} by the path.`, `向导在小路旁发现了一只${gloss}。`];
  if (topic === 'food' || topic === 'kitchen') return [`We bought some ${word} for the picnic.`, `我们为野餐买了一些${gloss}。`];
  if (topic === 'materials' || topic === 'craft') return [`Some ${word} was left on the workbench.`, `工作台上还留着一些${gloss}。`];
  return [`The article discussed ${word} in some detail.`, `这篇文章较为详细地讨论了${gloss}。`];
}

// When a source only has a longer sentence, extract a standalone opening
// clause with its paired Chinese clause. Otherwise use an editorial example.
function exampleSet(entry, gloss, lead, unit, phrasePairs) {
  const writtenRow = written.get(entry.word);
  const extraRow = extraExamples.get(entry.word);
  const conf = confusionExamples.get(entry.word);
  const source = (bilingual.get(entry.word) ?? [[], [], []]).flat()
    .filter(([, en, zh]) => !banned.test(en) && !badZh.test(zh) && sentenceUses(entry, en));
  const curated = [
    writtenRow?.en && [0, writtenRow.en, writtenRow.zh],
    extraRow?.en && [0, extraRow.en, extraRow.zh],
    conf && [1, conf.sentenceEn.replace('___', entry.word), conf.translationZh],
    ...(phrasePairs.get(entry.word) ?? []),
  ].filter(Boolean);
  const pairs = [...curated, ...source];
  const exact = pairs.filter(([, example]) => (example.match(patternFor(entry.word)) ?? []).length === 1);
  const short = exact.find(([, example]) => tokens(example).length <= 12);
  const initial = short || [0, ...fallbackExample(entry, gloss, lead, unit)];
  const [, shortEn, shortZh] = initial;
  const clozeEn = shortEn.replace(patternFor(entry.word), '___');
  const daily = exact.find(([, example]) => example !== shortEn && tokens(example).length <= 16) ??
    pairs.find(([, example]) => example !== shortEn && tokens(example).length <= 15);
  const used = new Set([shortEn.toLowerCase(), daily?.[1].toLowerCase()]);
  const unused = ([, example]) => !used.has(example.toLowerCase());
  const approvedExam = examExamples.get(entry.word) ?? (extraRow?.examEn ? [0, extraRow.examEn, extraRow.examZh] : undefined);
  const long = approvedExam ??
    exact.find(pair => unused(pair) && tokens(pair[1]).length >= 14) ??
    source.find(pair => unused(pair) && tokens(pair[1]).length >= 14) ??
    exact.find(unused) ?? pairs.find(unused);
  const wrap = (en, start) => start + en[0].toLowerCase() + en.slice(1).replace(/[.?!]$/, '') + '.';
  const dailyEn = daily?.[1] ?? (/[.!]$/.test(shortEn) && !/^(?:I |Please |Do not |Let's )/.test(shortEn)
    ? wrap(shortEn, 'Yesterday, ') : `In class, we discussed this example: “${shortEn}”`);
  const dailyZh = daily?.[2] ?? (dailyEn.startsWith('Yesterday') ? '昨天，' + shortZh : `我们在课堂上讨论了这个例句：“${shortZh}”`);
  allPairs.set(entry.word, [initial, daily, long].filter(Boolean));
  return { clozeEn, clozeZh: shortZh, dailyEn, dailyZh, examEn: long?.[1], examZh: long?.[2] };
}

const wordHash = word => [...word].reduce((hash, ch) => (Math.imul(hash, 31) + ch.codePointAt(0)) >>> 0, 0);
const irregular = new Map(Object.entries({
  be: 'am is are was were been being', have: 'has had having', do: 'does did done doing',
  go: 'goes went gone going', get: 'got gotten getting gets', come: 'came coming comes',
  make: 'made making makes', write: 'wrote writes written writing', see: 'saw seen seeing sees',
  take: 'took taken taking takes', give: 'gave given giving gives', find: 'found finding finds',
  bring: 'brought bringing brings', buy: 'bought buying buys', catch: 'caught catching catches',
  eat: 'ate eaten eats eating', fall: 'fell fallen falls falling', think: 'thought thinks thinking',
  teach: 'taught teaches teaching', leave: 'left leaves leaving', know: 'knew knows known knowing',
  drive: 'drove drives driven driving', wear: 'wore worn wears wearing', freeze: 'froze frozen freezing freezes',
  steal: 'stole stolen steals stealing', lie: 'lay lain lying lies', lay: 'laid lays laying',
  fly: 'flew flown flies flying', sleep: 'slept sleeps sleeping', speak: 'spoke speaks spoken speaking',
  foot: 'feet', tooth: 'teeth', man: 'men', woman: 'women', child: 'children', person: 'people',
  goose: 'geese', mouse: 'mice', knife: 'knives', shelf: 'shelves', leaf: 'leaves', wolf: 'wolves',
}));
function sentenceUses(entry, en) {
  if (en.match(patternFor(entry.word))) return true;
  const headword = entry.word.toLowerCase();
  const regularStem = headword.replace(/(?:e|y)$/, '');
  const forms = new Set((irregular.get(headword) ?? '').split(' '));
  for (const form of entry.origins.flatMap(origin => origin.forms)) {
    if (form.startsWith(regularStem) && form.length - headword.length <= 4) forms.add(form);
  }
  return tokens(en.toLowerCase()).some(token => forms.has(token));
}
function damerau(a, b) {
  const grid = Array.from({ length: a.length + 1 }, (_, row) => [row]);
  for (let col = 1; col <= b.length; col++) grid[0][col] = col;
  for (let row = 1; row <= a.length; row++) for (let col = 1; col <= b.length; col++) {
    const value = Number(a[row - 1] !== b[col - 1]);
    grid[row][col] = Math.min(grid[row - 1][col] + 1, grid[row][col - 1] + 1, grid[row - 1][col - 1] + value);
    if (row > 1 && col > 1 && a[row - 1] === b[col - 2] && a[row - 2] === b[col - 1]) {
      grid[row][col] = Math.min(grid[row][col], grid[row - 2][col - 2] + 1);
    }
  }
  return grid[a.length][b.length];
}
function bigrams(word) {
  return new Set(Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2)));
}

function distractorsFor(item, index, selected, byId) {
  const known = selectedGroups.filter(group => group.members.some(member => member.spelling === item.spelling))
    .flatMap(group => group.members.map(member => member.spelling)).filter(word => word !== item.spelling && byId.has(word));
  const a = item.spelling.toLowerCase();
  const aPairs = index.get(item.spelling);
  const probable = selected.filter(other => other !== item && Math.abs(other.spelling.length - a.length) <= 2);
  const ranked = probable.map(other => {
    const b = other.spelling.toLowerCase();
    const overlap = [...index.get(other.spelling)].filter(part => aPairs.has(part)).length;
    const score = 2 * Math.abs(a.length - b.length) - overlap * 2 -
      (a[0] === b[0] ? 2 : 0) - (item.unitId === other.unitId ? 1 : 0) - (item.pos === other.pos ? 1 : 0);
    return [score, other];
  }).sort((x, y) => x[0] - y[0]).slice(0, 26);
  ranked.forEach(pair => { pair[0] += damerau(a, pair[1].spelling.toLowerCase()) * 3; });
  ranked.sort((x, y) => x[0] - y[0]);
  return [...new Set([...known, ...ranked.map(([, other]) => other.spelling)])].slice(0, 3);
}

export function buildWords(phrases) {
  const phrasePairs = new Map();
  const collocations = new Map();
  for (const { exampleEn, exampleZh, clozeAnswer, shortMeaning } of phrases) {
    for (const word of new Set(tokens(exampleEn).map(token => token.toLowerCase()))) {
      if (word.length < 3 || !glossary.has(word)) continue;
      phrasePairs.set(word, [...(phrasePairs.get(word) ?? []), [2, exampleEn, exampleZh]]);
    }
    const components = tokens(clozeAnswer.toLowerCase());
    if (components.length >= 2) for (const word of components) {
      if (word.length >= 3 && !collocations.has(word)) {
        collocations.set(word, { phrase: clozeAnswer, translation: exampleZh, gloss: shortMeaning });
      }
    }
  }
  const tested = new Set(selectedGroups.flatMap(group => group.members.map(member => member.spelling)));
  const candidates = [...glossary.values()].filter(entry => (entry.gaokao || rootFamilies(entry.word).length) && !badZh.test(entry.definition) &&
    definitionOf(entry).meaning && ipaOf(entry, definitionOf(entry).lead));
  function priority(entry) {
    const source = bilingual.get(entry.word);
    const hasShort = extraExamples.has(entry.word) || source?.[0].some(([, en, zh]) => !banned.test(en) && !badZh.test(zh));
    const hasLong = source?.[2].some(([, en, zh]) => !banned.test(en) && !badZh.test(zh));
    return (entry.rank ? Math.min(entry.rank / 140, 75) : 72)
      - (written.has(entry.word) ? 200 : 0) - (tested.has(entry.word) ? 100 : 0)
      - (rankedFamilyWords.has(entry.word) ? 60 : 0) - (themeLookup.has(entry.word) ? 50 : 0)
      - (hasShort ? 55 : 0) - (hasLong ? 14 : 0)
      - (originOf(entry, definitionOf(entry).lead)?.anc.length ? 11 : 0);
  }
  candidates.sort((a, b) => priority(a) - priority(b) || a.word.localeCompare(b.word, 'en'));
  const load = new Map(unitSources.map(unit => [unit.key, 0]));
  const entries = candidates.filter(entry => entry.gaokao).slice(0, 3500);
  const chosenRoots = new Map();
  function assignRoot(entry, unit) {
    const previous = chosenRoots.get(entry.word);
    if (previous) load.set(previous.key, load.get(previous.key) - 1);
    chosenRoots.set(entry.word, unit);
    load.set(unit.key, load.get(unit.key) + 1);
  }
  for (const entry of entries) {
    const choices = rootFamilies(entry.word);
    const preferred = choices.find(unit => unit.key === familyPreference.get(entry.word));
    if (choices.length) assignRoot(entry, preferred ?? leastLoaded(choices, load));
  }
  const selected = new Set(entries.map(entry => entry.word));
  for (const unit of unitSources.filter(unit => unit.kind === 'root')) {
    const eligible = candidates.filter(entry => rootPieces(unit.record.id, entry.word))
      .sort((a, b) => Number(b.gaokao) - Number(a.gaokao) ||
        Number(attestedGaokaoWords.has(b.word)) - Number(attestedGaokaoWords.has(a.word)));
    for (const entry of eligible) {
      if (load.get(unit.key) >= minimumRootWords) break;
      const previous = chosenRoots.get(entry.word);
      if (previous === unit || (previous && load.get(previous.key) <= minimumRootWords)) continue;
      assignRoot(entry, unit);
      if (!selected.has(entry.word)) {
        selected.add(entry.word);
        entries.push(entry);
      }
    }
    if (load.get(unit.key) < minimumRootWords) throw new Error(`Not enough reviewed cognates for ${unit.key}`);
  }
  const excess = entries.length - 3500;
  const replaceable = [...entries].reverse()
    .filter(({ word }) => !chosenRoots.has(word) && !examExamples.has(word) && !written.has(word) && !tested.has(word))
    .sort((a, b) => Number(thematicReplacements.has(b.word)) - Number(thematicReplacements.has(a.word)));
  if (replaceable.length < excess) throw new Error('Unable to fit the reviewed root families in 3,500 cards');
  const replaced = new Set(replaceable.slice(0, excess).map(entry => entry.word));

  const words = entries.filter(entry => !replaced.has(entry.word)).map(entry => {
    const rootUnit = chosenRoots.get(entry.word);
    const unit = rootUnit ?? thematicUnit(entry, load);
    if (!rootUnit) load.set(unit.key, load.get(unit.key) + 1);
    const { pos, lead, meaning } = definitionOf(entry);
    const short = shortGloss(entry, meaning);
    const morphemes = rootUnit ? rootPieces(unit.record.id, entry.word) : basicPieces(entry, lead);
    const examples = exampleSet(entry, short, lead, unit, phrasePairs);
    const unitId = unit.record.id;
    const hydrogen = entry.word === 'hydrogen';
    const morphemeSummary = rootUnit ? morphemes.map(piece => `${piece.text}（${piece.meaning}）`).join(' + ') : '基础词';
    return {
      id: `word-${entry.word.toLowerCase().replaceAll("'", '-')}`, unitId, spelling: entry.word, pos,
      usIpa: ipaOf(entry, lead), difficulty: entry.gaokao && entry.rank && entry.rank <= 4100 ? '基础高频' : '进阶引申',
      morphemes, morphemeSummary: hydrogen ? 'hydro-(水) + -gen(产生)' : morphemeSummary,
      shortMeaning: short, fullMeaning: meaning,
      evolutionChain: hydrogen ? 'hydro-(水) + -gen(产生) → 燃烧后能生成水的气体 → 氢' :
        notes.get(entry.word)?.bridge ?? (rootUnit ? `词族线索“${unit.core}” → 结合词形和搭配 → ${short}。` :
          `从例句的具体场合认识 ${entry.word} → 常用义“${short}”。`),
      etymologyPath: wordHistory(entry, unit, lead, Boolean(rootUnit)),
      memoryStory: memoryStory({ word: entry.word, meaning: short, examples,
        root: morphemes.find(piece => piece.role === 'root'), supplied: written.get(entry.word)?.story,
        collocation: collocations.get(entry.word), seed: wordHash(entry.word), distance: damerau }),
      examples, distractors: [], source: 'builtin',
    };
  });
  const missingExamples = words.filter(word => !word.examples.examEn || !word.examples.examZh).map(word => word.spelling);
  if (missingExamples.length) throw new Error(`Missing authored exam pairs: ${missingExamples.join(' ')}`);
  const bigramIndex = new Map(words.map(word => [word.spelling, bigrams(word.spelling.toLowerCase())]));
  const bySpelling = new Map(words.map(word => [word.spelling, word]));
  for (const word of words) word.distractors = distractorsFor(word, bigramIndex, words, bySpelling);
  const credits = words.flatMap(word => (allPairs.get(word.spelling) ?? []).filter(row => row[3])
    .map(row => [word.spelling, row[1], row[3]]));
  return { words, bySpelling, credits, load };
}

export function buildConfusables(bySpelling) {
  return selectedGroups.map(({ title, diffNote, mnemonicHook, members }, index) => {
    const id = `confusable-${String(index + 1).padStart(3, '0')}`;
    return { id, title, diffNote, mnemonicHook,
      words: members.map((member, i) => {
        const { pos, usIpa, meaning } = lexicalInfo(member.spelling);
        return { word: member.spelling, pos, usIpa, diffLabel: `${member.spelling} · ${diffNote.split('；')[0]}`,
          shortContrast: member.shortContrast, fullMeaning: meaning };
      }),
      questions: members.map(({ sentenceEn, spelling, translationZh, explanationZh }, i) =>
        ({ id: `${id}-${i + 1}`, sentenceEn, answer: spelling, translationZh, explanationZh })),
      unitId: members.map(member => bySpelling.get(member.spelling)?.unitId).find(Boolean) ?? unitByKey.get('speech').record.id,
    };
  });
}

const zeroPrefix = '∅';

// Attested prefixes and combining forms missing from the affix table.
const bossPrefixes = new Map(Object.entries({
  introduce: 'intro-', contradict: 'contra-', reconstruct: 're-', divert: 'di-', succeed: 'suc-',
  effect: 'ef-', emotion: 'e-', evoke: 'e-', photograph: 'photo-', geothermal: 'geo-',
  hypothermia: 'hypo-', diminish: 'di-', suspend: 'sus-', supplement: 'sup-', erupt: 'e-',
  evacuate: 'e-', survive: 'sur-', evolve: 'e-', epidemic: 'epi-',
}));

function rootPrefix(entry, unit) {
  // These targets are curated for their membership in this particular root family.
  if (unit.bosses.includes(entry.word)) {
    const known = bossPrefixes.get(entry.word);
    if (known && unit.variants.some(variant => entry.word.slice(known.length - 1).startsWith(variant))) return known;
    for (const variant of unit.variants) {
      const position = entry.word.indexOf(variant);
      const prefix = entry.word.slice(0, position);
      if (position > 0 && pref.has(prefix)) return prefix + '-';
    }
  }
  const [first, second] = rootPieces(unit.record.id, entry.word) ?? [];
  if (first?.role === 'prefix' && second?.role === 'root') return first.text;
  const formation = originOf(entry, definitionOf(entry).lead)?.formation;
  if (!formation || formation.length < 2) return;
  const pieces = formation.map(part => part.replace(/^-|-$/g, ''));
  if ((pref.has(pieces[0]) || formation[0].endsWith('-')) && pieces.join('') === entry.word &&
      unit.variants.some(variant => pieces[1].startsWith(variant))) {
    return pieces[0] + '-';
  }
}

export function buildBosses() {
  return unitSources.flatMap(unit => {
    const choices = [...new Set([...unit.bosses, ...unit.family])].filter(word =>
      /^[a-z]+(?:[-'][a-z]+)*$/u.test(word) && glossary.has(word) && definitionOf(glossary.get(word)).meaning &&
      !rootExclusions.has(`${unit.key}:${word}`));
    const wholeWord = unit.kind === 'old_english_theme';
    const prefixes = new Map(wholeWord ? [] : choices.map(word => [word, rootPrefix(glossary.get(word), unit)]));
    const prefixed = choices.filter(word => prefixes.get(word));
    const count = unit.bosses.length >= 4 && prefixed.length >= 4 ? 4 : 3;
    const selected = wholeWord ? choices.slice(0, 3) :
      [...prefixed, ...choices.filter(word => !prefixes.get(word))].slice(0, count);
    return selected.map((targetWord, index) => {
      const entry = glossary.get(targetWord);
      const lex = definitionOf(entry);
      const id = `${unit.record.id}-boss-${index + 1}`;
      const rootMeaning = unit.record.coreMeaning;
      const meaning = shortGloss(entry, lex.meaning);
      if (wholeWord) {
        const seed = wordHash(targetWord);
        const otherWords = choices.filter(word => word !== targetWord);
        const offset = seed % otherWords.length;
        const distractors = [...otherWords.slice(offset), ...otherWords.slice(0, offset)].slice(0, 3);
        const options = [targetWord, ...distractors].sort((a, b) => wordHash(a + id) - wordHash(b + id));
        return { id, unitId: unit.record.id, targetWord, meaningZh: lex.meaning, coreRoot: '古英语基础词',
          rootMeaning, options, correctOption: targetWord,
          explanationZh: `${targetWord} 意为“${meaning}”，可在“${unit.code}”主题中结合场景记忆。` };
      }

      const prefix = prefixes.get(targetWord);
      const correctOption = prefix ?? zeroPrefix;
      const coreRoot = prefix ? targetWord.slice(prefix.length - 1) : targetWord;
      const choiceSet = new Set([correctOption]);
      const distractors = ['re-', 'in-', 'de-', 'pre-', 'ex-', 'con-', 'un-', 'pro-'];
      const seed = wordHash(targetWord);
      for (let i = 0; choiceSet.size < 4; i++) choiceSet.add(distractors[(seed + i) % distractors.length]);
      const options = [...choiceSet];
      const slot = (unit.record.order + index) % 4;
      options[0] = options[slot];
      options[slot] = correctOption;
      const explanationZh = prefix
        ? `${correctOption} 与 ${coreRoot} 接合，拼成表示“${meaning}”的 ${targetWord}。`
        : `目标词 ${targetWord} 表示“${meaning}”，提示已给出完整词形，左边选 ∅。`;
      return { id, unitId: unit.record.id, targetWord, meaningZh: lex.meaning, coreRoot,
        rootMeaning, options, correctOption, explanationZh };
    });
  });
}

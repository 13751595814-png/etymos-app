import { affixes, selectedGroups, sourceJson, sourceLines, unitByKey, unitSources } from './content.mjs';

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
const affixMeanings = new Map(affixes.flatMap(affix => affix.affix.split('/').map(part => [part, affix.coreMeaning])));
const pref = new Set(affixes.filter(x => x.kind === 'prefix').flatMap(x => x.affix.split('/').map(y => y.slice(0, -1))));
const suffixes = [...new Set(affixes.filter(x => x.kind === 'suffix').flatMap(x => x.affix.split('/').map(y => y.slice(1))).concat(
  's ed ing es ion ation ization isation ory t ive ative itive er ior ary e ic et an ence ance ence ss ous ed ant ence sion ium ia ics ial iality ian ual ure our ory ary'.split(' ')))].sort((a, b) => b.length - a.length);
const knownInflections = new Map(Object.entries({ s: '复数或第三人称', es: '复数或第三人称', ed: '过去或完成', ing: '动作进行或名词化' }));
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

const familyLookup = new Map();
const themeLookup = new Map();
for (const unit of unitSources) {
  const lookup = unit.kind === 'root' ? familyLookup : themeLookup;
  for (const word of new Set(unit.family)) {
    if (rootExclusions.has(`${unit.key}:${word}`)) continue;
    lookup.set(word, [...(lookup.get(word) ?? []), unit]);
  }
}

const germanic = new Set(['ang', 'non', 'onw', 'osx', 'gem-pro', 'gmw-pro', 'dum', 'nl', 'de', 'da', 'sv', 'no', 'goh', 'gmh']);
const classical = new Set(['la', 'la-med', 'la-new', 'la-lat', 'la-vul', 'grc', 'el', 'fro', 'xno', 'frm', 'fr']);
function originOf(entry, lead) {
  return entry.origins.find(origin => wordPos[origin.pos] === lead && (origin.anc.length || origin.formation)) ??
    entry.origins.find(origin => origin.anc.length || origin.formation) ?? entry.origins[0];
}

function historicallyNative(entry, depth = 0) {
  if (!entry || depth > 3) return false;
  const record = originOf(entry, definitionOf(entry).lead);
  if (!record) return false;
  if (record.anc.some(([lang]) => classical.has(lang))) return false;
  if (record.anc.some(([lang]) => germanic.has(lang))) return true;
  return (record.formation ?? []).some(form => !form.includes('-') && form !== entry.word &&
    historicallyNative(glossary.get(form), depth + 1));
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

// Topical cross-links are secondary teaching contexts. They are never used
// as evidence of a historical root or to infer the word's morpheme breakdown.
const rootBySense = new Map(Object.entries({
  '01': ['viv','bio','gen'], '03': ['geo','terr','mar'], '04': ['act','labor','struct'], '05': ['bio','viv','gen'],
  '06': ['struct','text','veh','manu','form','port'], '07': ['var','brev','fort','frag','ver'], '08': ['corp','ped','manu'],
  '09': ['cogn','ment','mem','log','cred'], '10': ['dict','scrib','voc','phon','graph','sign','cit','clam','text'],
  '11': ['chron','therm','pel','hydr','flu','volv'], '12': ['sent','spir','pat','grat','mov','ferv'],
  '13': ['sum','cult','plen','bene'], '14': ['dem','jur','urb','ord'], '15': ['loc','via','terr','geo','urb','mar'],
  '16': ['equ','val','min','cent'], '17': ['cult','gen','bio'], '18': ['corp','jud','jur','dem','voc','hum','labor'],
  '19': ['flu','hydr','pel','ject','trud','cad','rupt','flect'], '20': ['cult','nov','gen'], '21': ['val','pend','fund','trib','cred','vac'],
  '22': ['vert','var','grad','rupt','cess','nov','mut'], '23': ['grad','cent','equ','min','plen'], '24': ['hab','serv','fid','simil','val'],
  '25': ['form','flect','tort','plic','strict','tend','grad'], '26': ['sta','hab','fid','tact','temp','sol'],
  '27': ['grav','frag','terr','text','form','plex','micro','therm','phot'], '28': ['temp','ann','termin','fin','chron'],
  '29': ['cur-care','corp','pat','spir'], '30': ['fac','vert','nov','rupt','clu','vac','flu','volv','tend','grad','cis'],
  '31': ['ment','log','cogn','spec','simil','mem','sequ','cert','ord','err','pon','fin'], '32': ['vict','pel','fort','strict'],
  '33': ['voc','clam','dict','scrib','cit','fer','mit','press','test','tele','log','phon'],
  '34': ['sum','plen','tact','manu'], '35': ['cap','tract','trud','trib','tort','tact','pon','press','cis','strict'],
  '36': ['fac','struct','graph','sign','cult','gen','labor','text','nov','plic','flect'],
  '37': ['sent','pat','grat','spir','mov','ferv'], '38': ['mov','ven','duc','cur-run','pel','port','vert','ced','via','volv','tend','ped'],
  '39': ['vid','spect','aud','phon','phot','sent','tact','tele','micro','spec'],
  '40': ['cap','sum','fer','mit','trib','tain','pend','fund','val','cred'],
  '41': ['serv','jur','jud','sta','hab','her','clam','cert','dem','cord','test','sol','urb','clud'],
  '42': ['sta','ven','ced','termin','tend','grad','ord','temp','ann','flect','equ'],
}));

function unitChoices(entry, assignmentCount) {
  const { word } = entry;
  const preferred = familyPreference.get(word);
  const families = familyLookup.get(word);
  if (families?.length) {
    if (preferred && families.some(unit => unit.key === preferred)) return families.filter(u => u.key === preferred);
    return families;
  }
  const themes = themeLookup.get(word);
  if (themes?.length) return themes;
  const classes = [...entry.senseClasses].sort((a, b) => +b.split(':')[2] - +a.split(':')[2]).map(code => code.split(':')[1]);
  if (historicallyNative(entry)) {
    return [unitByKey.get(mergedThemeKey(themeBySense.get(classes[0]) ?? 'compounds'))];
  }
  const related = [...new Set(classes.flatMap(code => rootBySense.get(code) ?? []))].map(key => unitByKey.get(key)).filter(Boolean);
  if (related.length) return related;
  const origin = originOf(entry, definitionOf(entry).lead);
  if (origin && !origin.anc.some(([lang]) => classical.has(lang))) return [unitByKey.get('loanwords')];
  const lead = definitionOf(entry).lead;
  if (lead === 'prep.' || lead === 'adv.') return [unitByKey.get('prepositions')];
  if (lead === 'pron.' || lead === 'det.') return [unitByKey.get('pronouns')];
  if (lead === 'conj.') return [unitByKey.get('conjunctions')];
  return [unitByKey.get('log'), unitByKey.get('spec'), unitByKey.get('ord')]
    .sort((a, b) => assignmentCount.get(a.key) - assignmentCount.get(b.key));
}

function mergedThemeKey(key) {
  return { farming: 'farm', tasks: 'workday', cloth: 'materials' }[key] ?? key;
}

function recognizedPieces(entry, unit) {
  const sp = entry.word.toLowerCase();
  const origin = originOf(entry, definitionOf(entry).lead);
  if (unit.kind === 'old_english_theme') return [{ text: entry.word, role: 'base',
    meaning: origin?.anc.some(([language]) => language === 'ang') ? '古英语基础词' : '古英语基础词专题用词' }];
  const formation = origin?.formation;
  if (familyLookup.get(entry.word)?.includes(unit)) {
    const variants = [...unit.variants].sort((a, b) => b.length - a.length);
    for (const variant of variants) {
      const at = sp.indexOf(variant);
      if (at < 0) continue;
      const before = sp.slice(0, at);
      const after = sp.slice(at + variant.length);
      if (before && !pref.has(before)) continue;
      const root = { text: variant, role: 'root', meaning: unit.core };
      const prefix = before ? [{ text: before + '-', role: 'prefix', meaning: affixMeanings.get(before + '-') }] : [];
      if (!after) return [...prefix, root];
      if (suffixes.includes(after)) return [...prefix, root, { text: '-' + after, role: 'suffix',
        meaning: affixMeanings.get('-' + after) || knownInflections.get(after) || '该词的派生成分' }];
      const matching = formation?.find(part => part.replace(/^-|-$/g, '') === after);
      if (matching) return [...prefix, root, { text: matching, role: 'base', meaning: '复合词的后项' }];
    }
  }
  if (formation?.length && formation.map(part => part.replace(/^-|-$/g, '')).join('') === sp) {
    return formation.map(part => {
      const role = part.startsWith('-') ? 'suffix' : part.endsWith('-') ? 'prefix' : 'base';
      const base = glossary.get(part);
      return { text: part, role, meaning: affixMeanings.get(part) || (base ? shortGloss(base, definitionOf(base).meaning) : '已见于词源资料的构词成分') };
    });
  }
  return [{ text: entry.word, role: 'base', meaning: '整词记忆' }];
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
  const long = extraRow?.examEn ? [0, extraRow.examEn, extraRow.examZh] :
    exact.find(pair => unused(pair) && tokens(pair[1]).length >= 14) ??
    source.find(pair => unused(pair) && tokens(pair[1]).length >= 14) ??
    exact.find(unused) ?? pairs.find(unused);
  const wrap = (en, start) => start + en[0].toLowerCase() + en.slice(1).replace(/[.?!]$/, '') + '.';
  const dailyEn = daily?.[1] ?? (/[.!]$/.test(shortEn) && !/^(?:I |Please |Do not |Let's )/.test(shortEn)
    ? wrap(shortEn, 'Yesterday, ') : `In class, we discussed this example: “${shortEn}”`);
  const dailyZh = daily?.[2] ?? (dailyEn.startsWith('Yesterday') ? '昨天，' + shortZh : `我们在课堂上讨论了这个例句：“${shortZh}”`);
  const examEn = long?.[1] ?? `The short passage gives a specific example to illustrate the point: “${shortEn}”`;
  const examZh = long?.[2] ?? `这段短文用一个具体的例子来说明观点：“${shortZh}”`;
  allPairs.set(entry.word, [initial, daily, long].filter(Boolean));
  return { clozeEn, clozeZh: shortZh, dailyEn, dailyZh, examEn, examZh };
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
const storyFrames = [
  (image, scene) => `想象镜头掠过${image}，周围一下安静下来。接着发生了这一幕：${scene}把当时最显眼的细节和这个词一起记在脑海里。`,
  (image, scene) => `把${image}画在故事起点，再想象画面里的人开口说话。你听到的是：${scene}回想这句话时，先找出它说的是谁或什么。`,
  (image, scene) => `纸上画着${image}，旁边留了一块空白，你得把后续画面补上。故事接着这样发生：${scene}把场景中关键的动作写进空白。`,
  (image, scene) => `相册刚翻开，第一页就是${image}。夹在旁边的纸条写着：${scene}合上相册后再重放这段场景，把词和画面连起来。`,
  (image, scene) => `想成影片开头，一束光照在${image}上，观众等着事情发生。接下来的镜头是：${scene}听见这句话就想起屏幕上的细节。`,
  (image, scene) => `把这段场景画成四格漫画，${image}出现在第一格。后面的一格里发生了这样的事：${scene}给那一格写上今天的词。`,
];
function memory(entry, meaning, scene, unit) {
  const supplied = written.get(entry.word)?.story;
  if (supplied) return supplied;
  const short = scene.replace(/^[“'"]|[“”'"]$/g, '').replace(/[。！？]$/, '');
  const snippet = short.length > 20 ? short.split(/[，；。]/u).find(part => part.length >= 7 && part.length <= 20) || short.slice(0, 20) : short;
  let story = storyFrames[wordHash(entry.word) % storyFrames.length](unit.imagery, snippet + '。');
  if ((story.match(/\p{Script=Han}/gu)?.length ?? 0) < 50) story += `词义线索是${meaning}。`;
  return story;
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
  for (const { exampleEn, exampleZh } of phrases) {
    for (const word of new Set(tokens(exampleEn).map(token => token.toLowerCase()))) {
      if (word.length < 3 || !glossary.has(word)) continue;
      phrasePairs.set(word, [...(phrasePairs.get(word) ?? []), [2, exampleEn, exampleZh]]);
    }
  }
  const tested = new Set(selectedGroups.flatMap(group => group.members.map(member => member.spelling)));
  const candidates = [...glossary.values()].filter(entry => entry.gaokao && !badZh.test(entry.definition) &&
    definitionOf(entry).meaning && ipaOf(entry, definitionOf(entry).lead));
  function priority(entry) {
    const source = bilingual.get(entry.word);
    const hasShort = extraExamples.has(entry.word) || source?.[0].some(([, en, zh]) => !banned.test(en) && !badZh.test(zh));
    const hasLong = source?.[2].some(([, en, zh]) => !banned.test(en) && !badZh.test(zh));
    return (entry.rank ? Math.min(entry.rank / 140, 75) : 72)
      - (written.has(entry.word) ? 200 : 0) - (tested.has(entry.word) ? 100 : 0)
      - (familyLookup.has(entry.word) ? 60 : 0) - (themeLookup.has(entry.word) ? 50 : 0)
      - (hasShort ? 55 : 0) - (hasLong ? 14 : 0)
      - (originOf(entry, definitionOf(entry).lead)?.anc.length ? 11 : 0);
  }
  candidates.sort((a, b) => priority(a) - priority(b) || a.word.localeCompare(b.word, 'en'));
  const load = new Map(unitSources.map(unit => [unit.key, 0]));
  const words = candidates.slice(0, 3500).map(entry => {
    const choices = unitChoices(entry, load);
    const unit = choices.reduce((best, option) => load.get(option.key) < load.get(best.key) ? option : best);
    load.set(unit.key, load.get(unit.key) + 1);
    const { pos, lead, meaning } = definitionOf(entry);
    const short = shortGloss(entry, meaning);
    const morphemes = recognizedPieces(entry, unit);
    const rootMatched = familyLookup.get(entry.word)?.includes(unit);
    const examples = exampleSet(entry, short, lead, unit, phrasePairs);
    const unitId = unit.record.id;
    return {
      id: `word-${entry.word.toLowerCase().replaceAll("'", '-')}`, unitId, spelling: entry.word, pos,
      usIpa: ipaOf(entry, lead), difficulty: entry.rank && entry.rank <= 4100 ? '基础高频' : '进阶引申',
      morphemes, morphemeSummary: unit.kind === 'old_english_theme' ? '基础词' :
        morphemes.map(piece => `${piece.text}（${piece.meaning}）`).join(' + '),
      shortMeaning: short, fullMeaning: meaning,
      evolutionChain: notes.get(entry.word)?.bridge ?? (rootMatched ? `词族线索“${unit.core}” → 结合词形和搭配 → ${short}。` :
        `从例句的具体场合认识 ${entry.word} → 常用义“${short}”。`),
      etymologyPath: wordHistory(entry, unit, lead, rootMatched), memoryStory: memory(entry, short, examples.clozeZh, unit),
      examples, distractors: [], source: 'builtin',
    };
  });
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
  const [first, second] = recognizedPieces(entry, unit);
  if (first.role === 'prefix' && second?.role === 'root') return first.text;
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

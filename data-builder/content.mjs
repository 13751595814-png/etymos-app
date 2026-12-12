import { readFileSync } from 'node:fs';

export function sourceLines(name) {
  return readFileSync(new URL(name, import.meta.url), 'utf8').trim()
    .split(/\r?\n/).filter(line => line && !line.startsWith('#'));
}

export function sourceJson(name) {
  return JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
}

const greekUnits = new Set('graph log bio geo chron auto tele micro phon phot therm hydr dem'.split(' '));
const mergedThemes = new Map([['cloth', 'materials'], ['farming', 'farm'], ['tasks', 'workday']]);

export const unitSources = sourceLines('roots.txt').map(line => {
  const [key, variants, language, core, imagery, story, family, bosses] = line.split('|');
  const kind = 'root';
  return { key, kind, variants: variants.split(' '), language: (greekUnits.has(key) ? '希腊语 ' : '拉丁语 ') + language, core, imagery, story,
    family: family.split(' '), bosses: bosses.split(' ') };
});

for (const line of sourceLines('themes.txt')) {
  const [key, code, imagery, story, family, bosses] = line.split('|');
  if (mergedThemes.has(key)) continue;
  const more = sourceLines('themes.txt').find(other => other.startsWith(
    [...mergedThemes.entries()].find(([, destination]) => destination === key)?.[0] + '|'));
  unitSources.push({ key, code, kind: 'old_english_theme',
    language: '古英语与日耳曼语为主，兼收有据的日常借词', core: '基础词 · ' + code, imagery, story,
    family: (family + (more ? ' ' + more.split('|')[4] : '')).split(' '), bosses: bosses.split(' ') });
}

const storyClosings = [
  '把这幅画与词形一起记下，下次在句子里遇见它，就能沿线索回到原来的场景。',
  '顺着这个场景再读例句，留意谁在行动、动作落到哪里，词义的变化就有了方向。',
  '读到相近的拼写时，先想一想这里发生的事，然后用句中真正的对象确认含义。',
];
export const unitByKey = new Map(unitSources.map((unit, index) => {
  const order = index + 1;
  const id = `unit-${String(order).padStart(3, '0')}`;
  const code = unit.code ?? unit.variants.map(variant => `-${variant}-`).join('/');
  let originStory = unit.story + '。';
  if ([...originStory].length < 80) originStory += storyClosings[index % storyClosings.length];
  unit.record = {
    id, order, kind: unit.kind, code, coreMeaning: unit.core,
    title: `Unit ${String(order).padStart(2, '0')} · ${code} [${unit.core}]`,
    originLanguage: unit.language, originStory, imageryTag: unit.imagery,
    wordIds: [], phraseIds: [], bossQuizIds: [],
  };
  return [unit.key, unit];
}));

export const affixes = sourceLines('affixes.txt').map((line, index) => {
  const [kind, affix, coreMeaning, posEffect, first, firstMeaning, second, secondMeaning] = line.split('|');
  return { id: `affix-${String(index + 1).padStart(3, '0')}`, affix, kind: kind === 'p' ? 'prefix' : 'suffix',
    coreMeaning, posEffect, examples: [{ word: first, meaning: firstMeaning }, { word: second, meaning: secondMeaning }] };
});

const omittedGroups = new Set([
  'sweep/swell', 'casual/causal', 'mourn/mount', 'naked/naughty', 'nowhere/somewhere', 'oral/aural', 'pat/tap',
  'polish/publish', 'prominent/permanent', 'rare/raw', 'reach/rich', 'reflect/reject', 'regard/reward', 'register/resist',
  'rent/lent', 'repeat/report', 'replace/repay', 'restrict/strict', 'rescue/secure', 'resemble/assemble', 'scarcely/rarely',
  'scratch/sketch', 'shake/shock', 'skill/skull', 'slip/slap', 'solar/lunar', 'waive/wave',
]);

export const confusableSources = [];
for (const line of sourceLines('confusables.txt')) {
  const [first, second, third, fourth, fifth] = line.split('|');
  if (fourth === undefined) {
    confusableSources.push({ title: first, diffNote: second, mnemonicHook: third, members: [] });
  } else {
    confusableSources.at(-1).members.push({
      spelling: first, shortContrast: second, sentenceEn: third, translationZh: fourth, explanationZh: fifth,
    });
  }
}
export const selectedGroups = confusableSources.filter(group => !omittedGroups.has(group.title));

export const unitAliases = new Map([['word', 'speech'], ['dic', 'dict']]);
function makePhrase(index, category, key, pattern, shortMeaning, pitfallTip, marked, translation) {
  const unit = unitByKey.get(unitAliases.get(key) ?? key);
  if (!unit) throw new Error(`Unknown phrase unit: ${key}`);
  const match = marked.match(/\{([^{}]+)\}/);
  if (!match) throw new Error(`Missing phrase blank: ${pattern}`);
  const [slot, clozeAnswer] = match;
  const id = `phrase-${String(index + 1).padStart(3, '0')}`;
  return { id, unitId: unit.record.id, category, pattern, shortMeaning, pitfallTip,
    clozeEn: marked.replace(slot, '___'), clozeAnswer, clozeZh: translation,
    exampleEn: marked.replace(slot, clozeAnswer), exampleZh: translation };
}

export function buildPhrases() {
  const phrases = [];
  for (const [file, category] of [['verb-phrases.txt', 'core_verb'], ['prep-phrases.txt', 'prep_collocation']]) {
    let key;
    for (const line of sourceLines(file)) {
      const [pattern, meaning, tip, sample, translation] = line.split('|');
      if (pattern.startsWith('@')) {
        key = category === 'core_verb' ? meaning : pattern.slice(1);
        continue;
      }
      phrases.push(makePhrase(phrases.length, category, key, pattern, meaning, tip, sample, translation));
    }
  }
  const rootGlosses = sourceLines('root-meanings.txt').flatMap(line => line.split('|'));
  const rootPhrases = sourceLines('root-phrases.txt');
  if (rootGlosses.length !== rootPhrases.length) throw new Error('Root phrase glosses do not match their phrase rows');
  for (const [index, line] of rootPhrases.entries()) {
    const [key, sample, translation, tip, pattern] = line.split('|');
    const defaultPattern = sample.match(/\{([^}]+)\}/)[1].toLowerCase();
    const meaning = rootGlosses[index];
    phrases.push(makePhrase(phrases.length, 'root_derived', key, pattern ?? defaultPattern, meaning, tip, sample, translation));
  }
  for (const [file, category] of [['contrast-phrases.txt', 'confusable_synonym'], ['theme-phrases.txt', 'prep_collocation']]) {
    for (const line of sourceLines(file)) {
      const [key, pattern, meaning, tip, sample, translation] = line.split('|');
      phrases.push(makePhrase(phrases.length, category, key, pattern, meaning, tip, sample, translation));
    }
  }
  return phrases;
}

import { mkdirSync, writeFileSync } from 'node:fs';
import { affixes, buildPhrases, unitSources } from './content.mjs';
import { buildBosses, buildConfusables, buildWords } from './words.mjs';
import { files, verify } from './verify.mjs';

const units = unitSources.map(unit => unit.record);
const unitsById = new Map(units.map(unit => [unit.id, unit]));
const phrases = buildPhrases();
const { words, bySpelling, credits } = buildWords(phrases);
const confusables = buildConfusables(bySpelling);
const boss_quizzes = buildBosses();

for (const [field, records] of [['wordIds', words], ['phraseIds', phrases], ['bossQuizIds', boss_quizzes]]) {
  for (const { id, unitId } of records) unitsById.get(unitId)[field].push(id);
}

const dataset = { units, words, affixes, phrases, confusables, boss_quizzes };
const report = verify(dataset);
mkdirSync(new URL('../data/', import.meta.url), { recursive: true });
for (const file of files) {
  writeFileSync(new URL(`../data/${file}.json`, import.meta.url), JSON.stringify(dataset[file], null, 2) + '\n');
}
writeFileSync(new URL('sentence-credits.tsv', import.meta.url),
  'headword\tEnglish example\tTatoeba attribution or sentence IDs\n' +
  credits.map(row => row.join('\t')).join('\n') + '\n');
console.log(JSON.stringify(report, null, 2));

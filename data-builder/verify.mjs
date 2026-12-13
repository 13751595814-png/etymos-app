import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { affixes as affixSources, selectedGroups, sourceJson, sourceLines } from './content.mjs';
import { hasReviewedRoot, minimumRootWords } from './root-members.mjs';
import { attestedGaokaoWords, hanLength as han, isTemplatedExam, maxOpeningShare, topStoryOpening } from './quality.mjs';

export const files = ['units', 'words', 'affixes', 'phrases', 'confusables', 'boss_quizzes'];
const difficulties = new Set(['基础高频', '进阶引申']);
const categories = new Set(['core_verb', 'prep_collocation', 'root_derived', 'confusable_synonym']);
const roles = new Set(['prefix', 'root', 'suffix', 'base']);
const lexicalSource = new Map(sourceJson('lexicon.json').map(row => [row[0], row]));
const additionalLexicon = new Set(sourceLines('reading-lexicon.txt').map(line => line.split('|')[0]));
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const blankCount = sentence => (sentence?.match(/___/g) ?? []).length;
const ipa = value => /^\/[^/\uFFFD\d]+\/$/u.test(value ?? '');
const tokenize = sentence => sentence.match(/[a-z]+(?:['-][a-z]+)*|___/gi) ?? [];

export function verify(dataset) {
  const errors = [];
  const check = (value, label) => { if (!value) errors.push(label); };
  const text = (row, fields, label) => {
    for (const field of fields) check(nonempty(row[field]), `${label}.${field} must be a nonempty string`);
  };
  const index = (rows, key, label) => {
    const result = new Map();
    for (const row of rows) {
      check(nonempty(row[key]) && !result.has(row[key]), `${label} duplicate or missing ${key}: ${row[key]}`);
      result.set(row[key], row);
    }
    return result;
  };
  const { units, words, affixes, phrases, confusables, boss_quizzes: bosses } = dataset;
  check(units.length === 160, 'Units must total 160');
  check(units.filter(unit => unit.kind === 'root').length === 120, 'Root units must total 120');
  check(units.filter(unit => unit.kind === 'old_english_theme').length === 40, 'Basic themes must total 40');
  check(words.length === 3500, 'Vocabulary must total 3,500');
  check(affixes.length === 100, 'Affixes must total 100');
  check(phrases.length >= 560 && phrases.length <= 800, 'Phrases must total 560–800');
  check(confusables.length === 110, 'Confusable groups must total 110');
  check(bosses.length >= 500, 'Boss quizzes must total at least 500');
  const unitIndex = index(units, 'id', 'Units');
  const wordIndex = index(words, 'id', 'Words');
  const spellings = index(words, 'spelling', 'Words');
  const phraseIndex = index(phrases, 'id', 'Phrases');
  const bossIndex = index(bosses, 'id', 'Boss quizzes');
  index(affixes, 'id', 'Affixes');
  index(affixes, 'affix', 'Affixes');
  index(confusables, 'id', 'Confusables');
  index(confusables, 'title', 'Confusables');
  index(phrases, 'pattern', 'Phrases');
  const links = { wordIds: wordIndex, phraseIds: phraseIndex, bossQuizIds: bossIndex };
  let brokenReferences = 0;
  let basicRootViolations = 0;
  let rootWords = 0;
  let reviewedRootWords = 0;
  let gaokaoListWords = 0;
  let gaokaoPastPaperWords = 0;
  let templatedExamSentences = 0;
  const reference = (condition, message) => {
    if (!condition) brokenReferences++;
    check(condition, message);
  };
  for (const [index, unit] of units.entries()) {
    text(unit, ['id', 'kind', 'code', 'title', 'coreMeaning', 'originLanguage', 'originStory', 'imageryTag'], unit.id);
    check(unit.order === index + 1, `${unit.id} is out of sequence`);
    const storyLength = [...(unit.originStory ?? '').trim()].length;
    check(storyLength >= 80 && storyLength <= 120 && han(unit.originStory ?? '') > 0,
      `${unit.id} origin story must include Han characters and be 80–120 characters long`);
    if (unit.kind === 'old_english_theme') {
      check(/古英语|Old English|盎格鲁撒克逊|Anglo[- ]Saxon/iu.test(
        [unit.coreMeaning, unit.originLanguage, unit.originStory].join(' ')), `${unit.id} lacks an Old English origin note`);
    }
    check(unit.wordIds?.length > 0, `${unit.id} has no vocabulary`);
    if (unit.kind === 'root') check(unit.wordIds?.length >= minimumRootWords, `${unit.id} needs at least ${minimumRootWords} cognates`);
    check(unit.phraseIds?.length > 0, `${unit.id} has no phrases`);
    check(unit.bossQuizIds?.length >= 3 && unit.bossQuizIds?.length <= 5, `${unit.id} must have 3–5 boss quizzes`);
    for (const [field, children] of Object.entries(links)) {
      if (!Array.isArray(unit[field])) {
        reference(false, `${unit.id} lacks ${field}`);
        continue;
      }
      reference(new Set(unit[field]).size === unit[field].length, `${unit.id} has duplicate ${field}`);
      for (const id of unit[field]) reference(children.get(id)?.unitId === unit.id, `${unit.id} has broken ${field} reference ${id}`);
    }
  }
  for (const word of words) {
    const id = word.id;
    text(word, ['spelling', 'pos', 'usIpa', 'difficulty', 'morphemeSummary', 'shortMeaning', 'fullMeaning',
      'evolutionChain', 'etymologyPath', 'memoryStory'], id);
    const unit = unitIndex.get(word.unitId);
    const knownRoot = unit?.kind === 'root' && hasReviewedRoot(word);
    if (lexicalSource.get(word.spelling)?.[1]) gaokaoListWords++;
    else {
      check(knownRoot && (lexicalSource.has(word.spelling) || additionalLexicon.has(word.spelling)),
        `${id} is neither sourced Gaokao vocabulary nor a reviewed reading extension`);
      if (attestedGaokaoWords.has(word.spelling)) gaokaoPastPaperWords++;
    }
    check(/^[a-z]+(?:[-'][a-z]+)*$/i.test(word.spelling), `${id} is not a single vocabulary headword`);
    check(ipa(word.usIpa), `${id} has malformed IPA ${word.usIpa}`);
    check(difficulties.has(word.difficulty), `${id} has an invalid difficulty`);
    check(/^\p{Script=Han}{2,5}$/u.test(word.shortMeaning), `${id} invalid short meaning: ${word.shortMeaning}`);
    const storyLength = han(word.memoryStory ?? '');
    check(storyLength >= 50 && [...(word.memoryStory ?? '').trim()].length <= 80,
      `${id} memory story needs at least 50 Han characters and at most 80 characters total`);
    reference(unit?.wordIds?.includes(id), `${id} has no matching unit wordIds reference`);
    check(Array.isArray(word.morphemes) && word.morphemes.length > 0, `${id} lacks morphemes`);
    for (const part of word.morphemes ?? []) {
      text(part, ['text', 'role', 'meaning'], id + '.morphemes');
      check(roles.has(part.role), `${id} has an invalid morpheme role`);
    }
    if (unit?.kind === 'root') {
      rootWords++;
      if (knownRoot) reviewedRootWords++;
      check(knownRoot, `${id} lacks the reviewed root and morphemes for ${unit.id}`);
    } else if (unit?.kind === 'old_english_theme') {
      const clean = word.morphemeSummary === '基础词' && word.morphemes?.length === 1 &&
        word.morphemes[0].role === 'base' && word.morphemes[0].text === word.spelling &&
        ['古英语基础词', '专题基础词（整词）'].includes(word.morphemes[0].meaning);
      if (!clean) basicRootViolations++;
      check(clean, `${id} has a fabricated morpheme split in a basic theme`);
    }
    const ex = word.examples ?? {};
    if (isTemplatedExam(ex.examEn)) templatedExamSentences++;
    check(!isTemplatedExam(ex.examEn), `${id} has a templated exam sentence`);
    text(ex, ['clozeEn', 'clozeZh', 'dailyEn', 'dailyZh', 'examEn', 'examZh'], id + '.examples');
    check(blankCount(ex.clozeEn) === 1 && tokenize(ex.clozeEn ?? '').length <= 12, `${id} has an invalid cloze`);
    const english = [ex.clozeEn?.replace('___', word.spelling), ex.dailyEn, ex.examEn].map(value => value?.toLowerCase());
    check(new Set(english).size === 3, `${id} has duplicate English examples`);
    check(Array.isArray(word.distractors) && word.distractors.length === 3 && new Set(word.distractors).size === 3 &&
      word.distractors.every(value => value !== word.spelling && spellings.has(value)), `${id} has invalid distractors`);
  }
  const topOpening = topStoryOpening(words);
  check(topOpening.share < maxOpeningShare, `Memory stories overuse the opening ${topOpening.opening}`);
  for (const affix of affixes) {
    text(affix, ['affix', 'kind', 'coreMeaning', 'posEffect'], affix.id);
    check(['prefix', 'suffix'].includes(affix.kind), `${affix.id} has an invalid kind`);
    check(affix.examples?.length === 2, `${affix.id} needs two examples`);
    for (const example of affix.examples ?? []) text(example, ['word', 'meaning'], affix.id + '.examples');
  }
  check(affixSources.length === affixes.length, 'Affix sources and output differ');
  const phraseCounts = Object.fromEntries([...categories].map(category => [category, 0]));
  for (const phrase of phrases) {
    text(phrase, ['unitId', 'category', 'pattern', 'shortMeaning', 'pitfallTip', 'clozeEn', 'clozeAnswer',
      'clozeZh', 'exampleEn', 'exampleZh'], phrase.id);
    reference(unitIndex.get(phrase.unitId)?.phraseIds?.includes(phrase.id), `${phrase.id} has no matching unit phraseIds reference`);
    check(categories.has(phrase.category), `${phrase.id} has an invalid category`);
    phraseCounts[phrase.category]++;
    check(blankCount(phrase.clozeEn) === 1, `${phrase.id} needs a single blank`);
    check(nonempty(phrase.clozeAnswer), `${phrase.id} lacks a cloze answer`);
  }
  for (const category of categories) check(phraseCounts[category] > 0, `No phrases in ${category}`);
  for (const group of confusables) {
    text(group, ['title', 'diffNote', 'mnemonicHook'], group.id);
    check(group.words?.length >= 2, `${group.id} has too few words`);
    if (group.unitId) reference(unitIndex.has(group.unitId), `${group.id} has an unknown unit`);
    const variants = index(group.words ?? [], 'word', group.id);
    const questions = index(group.questions ?? [], 'id', group.id + '.questions');
    index(group.questions ?? [], 'sentenceEn', group.id + '.questions');
    check(group.title === [...variants.keys()].join('/'), `${group.id} title and members disagree`);
    for (const member of variants.values()) {
      text(member, ['word', 'pos', 'usIpa', 'diffLabel', 'shortContrast', 'fullMeaning'], group.id);
      check(/^\p{Script=Han}{2,4}$/u.test(member.shortContrast), `${group.id} ${member.word} has invalid shortContrast ${member.shortContrast}`);
      check(ipa(member.usIpa), `${group.id} ${member.word} has malformed IPA`);
      const count = [...questions.values()].filter(question => question.answer === member.word).length;
      check(count >= 1 && count <= 2, `${group.id} ${member.word} needs 1–2 questions`);
    }
    for (const question of questions.values()) {
      text(question, ['id', 'sentenceEn', 'answer', 'translationZh', 'explanationZh'], group.id + '.questions');
      check(variants.has(question.answer) && blankCount(question.sentenceEn) === 1, `${question.id} has an invalid answer or cloze`);
    }
  }
  for (const title of selectedGroups.map(group => group.title)) check(confusables.some(group => group.title === title), `Missing confusable group: ${title}`);
  for (const quiz of bosses) {
    text(quiz, ['unitId', 'targetWord', 'meaningZh', 'coreRoot', 'rootMeaning', 'correctOption', 'explanationZh'], quiz.id);
    reference(unitIndex.get(quiz.unitId)?.bossQuizIds?.includes(quiz.id), `${quiz.id} has no matching unit bossQuizIds reference`);
    check(quiz.options?.length === 4 && new Set(quiz.options).size === 4 && quiz.options.includes(quiz.correctOption), `${quiz.id} needs four distinct options including the correct option`);
    check(lexicalSource.has(quiz.targetWord) || additionalLexicon.has(quiz.targetWord), `${quiz.id} has an unverified target word`);
    const unit = unitIndex.get(quiz.unitId);
    if (unit?.kind === 'old_english_theme') {
      const clean = quiz.coreRoot === '古英语基础词' && quiz.rootMeaning === unit.coreMeaning &&
        quiz.correctOption === quiz.targetWord && quiz.options?.every(option =>
          /^[a-z]+(?:[-'][a-z]+)*$/u.test(option) && lexicalSource.has(option));
      if (!clean) basicRootViolations++;
      check(clean, `${quiz.id} must use whole-word options in a basic theme`);
    } else {
      const prefix = quiz.correctOption === '∅' ? '' : quiz.correctOption.replace(/-$/, '');
      check(prefix + quiz.coreRoot === quiz.targetWord, `${quiz.id} cannot be reconstructed from the answer`);
    }
  }
  if (errors.length) assert.fail(`Curriculum failed ${errors.length} checks:\n${errors.slice(0, 80).join('\n')}`);
  return {
    units: units.length, rootUnits: 120, basicThemes: 40, words: words.length, gaokaoListWords, gaokaoPastPaperWords,
    readingExtensions: words.length - gaokaoListWords - gaokaoPastPaperWords, affixes: affixes.length,
    rootWords, reviewedRootWords, minimumRootWords: Math.min(...units.filter(unit => unit.kind === 'root').map(unit => unit.wordIds.length)),
    templatedExamSentences, topStoryOpening: topOpening,
    phrases: phrases.length, phraseCategories: phraseCounts, confusables: confusables.length,
    confusableQuestions: confusables.reduce((total, group) => total + group.questions.length, 0),
    bossQuizzes: bosses.length, bossMinimum: Math.min(...units.map(unit => unit.bossQuizIds.length)),
    bossMaximum: Math.max(...units.map(unit => unit.bossQuizIds.length)), basicThemeRootViolations: basicRootViolations,
    brokenReferences,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataset = Object.fromEntries(files.map(name => [
    name, JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8')),
  ]));
  console.log(JSON.stringify(verify(dataset), null, 2));
}

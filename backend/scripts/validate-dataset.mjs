import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { readDataset, workspace } from './dataset-files.mjs';
import { hasReviewedRoot, minimumRootWords } from '../../data-builder/root-members.mjs';
import { hanLength, isTemplatedExam, maxOpeningShare, topStoryOpening } from '../../data-builder/quality.mjs';

const { values } = parseArgs({ options: { data: { type: 'string' } } });
const files = await readDataset(values.data ?? join(workspace, 'data'));
const { units, words, affixes, phrases, confusables, boss_quizzes: bosses } = files;
const unitIds = new Set(units.rows.map(unit => unit.id));
const rootUnits = units.rows.filter(unit => unit.kind === 'root');
const oldUnits = units.rows.filter(unit => unit.kind === 'old_english_theme');
const oldIds = new Set(oldUnits.map(unit => unit.id));
const categories = ['core_verb', 'prep_collocation', 'root_derived', 'confusable_synonym'];
const byUnit = (rows, unitId) => rows.filter(row => row.unitId === unitId);
const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const fields = (row, ...keys) => keys.every(key => nonempty(row?.[key]));
const length = value => nonempty(value) ? Array.from(value.trim()).length : 0;
const hasHan = value => typeof value === 'string' && /\p{Script=Han}/u.test(value);
const within = (value, min, max) => value >= min && value <= max;
const oneBlank = value => nonempty(value) && value.split('___').length === 2;
const wordCount = value => typeof value === 'string' ? (value.match(/[\p{L}\p{N}]+(?:['’‐-][\p{L}\p{N}]+)*|___/gu)?.length ?? 0) : 0;

let failed = 0;
function report(title, check) {
  let total = 0;
  const examples = [];
  check((condition, message) => {
    if (condition) return;
    total++;
    if (examples.length < 4) examples.push(message);
  });
  if (total) failed++;
  console.log((total ? 'FAIL' : 'PASS') + '  ' + title + (total ? ' (' + total + ' issues)' : ''));
  for (const message of examples) console.log('  - ' + message);
  if (total > examples.length) console.log('  - … ' + (total - examples.length) + ' more');
}

function checkFile(file, name, assert) {
  if (file.error) {
    assert(false, file.error);
    return false;
  }
  const ids = file.rows.map(row => row.id);
  assert(ids.every(nonempty) && new Set(ids).size === ids.length, name + ' must have unique IDs.');
  return true;
}

function validLinks(linked, owned) {
  return Array.isArray(linked) && linked.length === owned.length &&
    new Set(linked).size === linked.length && owned.every(item => linked.includes(item.id));
}

report('160 units (120 root, 40 Old English) with 80–120-character origin stories', assert => {
  if (!checkFile(units, 'Units', assert)) return;
  assert(units.rows.length === 160 && rootUnits.length === 120 && oldUnits.length === 40,
    'Found ' + units.rows.length + ' units (' + rootUnits.length + ' root / ' + oldUnits.length + ' Old English).');
  const orders = units.rows.map(unit => unit.order);
  assert(orders.every(Number.isInteger) && new Set(orders).size === orders.length, 'Unit orders must be distinct integers.');
  for (const unit of units.rows) {
    assert(fields(unit, 'code', 'coreMeaning', 'title', 'originLanguage', 'imageryTag'), unit.id + ' has incomplete unit metadata.');
    assert(hasHan(unit.originStory) && within(length(unit.originStory), 80, 120),
      unit.id + ' origin story has ' + length(unit.originStory) + ' characters.');
  }
});

report('Every root word has a reviewed cognate split and thematic words remain whole', assert => {
  if (units.error || words.error) {
    assert(false, 'Both units.json and words.json are required.');
    return;
  }
  for (const unit of oldUnits) {
    const origin = [unit.coreMeaning, unit.originLanguage, unit.originStory].join(' ');
    assert(/古英语|Old English|盎格鲁|Anglo[- ]Saxon/iu.test(origin), unit.id + ' has no Old English or Anglo-Saxon origin note.');
  }
  for (const unit of rootUnits) {
    const owned = byUnit(words.rows, unit.id);
    assert(owned.length >= minimumRootWords, unit.id + ' must contain at least ' + minimumRootWords + ' cognates.');
    for (const word of owned) {
      assert(Array.isArray(word.morphemes) && word.morphemes.some(part => part?.role === 'root') &&
        hasReviewedRoot(word), word.id + ' has no reviewed root breakdown for ' + unit.code + '.');
    }
  }
  for (const word of words.rows.filter(word => oldIds.has(word.unitId))) {
    const part = Array.isArray(word.morphemes) && word.morphemes.length === 1 ? word.morphemes[0] : undefined;
    assert(part?.role === 'base' && part.text === word.spelling && ['古英语基础词', '专题基础词（整词）'].includes(part.meaning),
      word.id + ' must be marked as a whole thematic base word.');
  }
});

report('3,500 distinct words with varied 50–80-character stories and zero templated exam sentences', assert => {
  if (!checkFile(words, 'Words', assert)) return;
  assert(words.rows.length === 3500, 'Found ' + words.rows.length + ' words.');
  assert(new Set(words.rows.map(word => String(word.spelling).toLowerCase())).size === words.rows.length, 'Duplicate curriculum spellings.');
  for (const word of words.rows) {
    assert(fields(word, 'spelling', 'pos', 'usIpa', 'morphemeSummary', 'fullMeaning', 'evolutionChain', 'etymologyPath', 'memoryStory')
      && ['基础高频', '进阶引申'].includes(word.difficulty) && (units.error || unitIds.has(word.unitId)),
    word.id + ' has missing learning fields, invalid difficulty, or an unknown unit.');
    assert(Array.isArray(word.morphemes) && word.morphemes.length > 0 && word.morphemes.every(part =>
      fields(part, 'text', 'meaning') && ['root', 'prefix', 'suffix', 'base'].includes(part.role)), word.id + ' has invalid morphemes.');
    assert(within(hanLength(word.shortMeaning), 2, 5) && length(word.shortMeaning) === hanLength(word.shortMeaning),
      word.id + ' shortMeaning must contain 2–5 Han characters.');
    assert(hanLength(word.memoryStory) >= 50 && length(word.memoryStory) <= 80,
      word.id + ' memory story needs at least 50 Han characters and at most 80 characters total.');
    assert(fields(word.examples, 'clozeEn', 'clozeZh', 'dailyEn', 'dailyZh', 'examEn', 'examZh') &&
      oneBlank(word.examples.clozeEn) && wordCount(word.examples.clozeEn) <= 12, word.id + ' has invalid examples or a long cloze.');
    assert(!isTemplatedExam(word.examples?.examEn), word.id + ' uses the templated exam opening.');
    assert(Array.isArray(word.distractors) && word.distractors.length === 3 && word.distractors.every(nonempty) &&
      new Set([word.spelling, ...word.distractors].map(value => String(value).toLowerCase())).size === 4, word.id + ' must have 3 distinct distractors.');
  }
  const topOpening = topStoryOpening(words.rows);
  assert(topOpening.share < maxOpeningShare, 'Story opening “' + topOpening.opening + '” appears ' + topOpening.count + ' times.');
  for (const unit of units.rows) assert(validLinks(unit.wordIds, byUnit(words.rows, unit.id)), unit.id + ' word IDs do not match words.json.');
});

report('100 affixes with two examples each', assert => {
  if (!checkFile(affixes, 'Affixes', assert)) return;
  assert(affixes.rows.length === 100, 'Found ' + affixes.rows.length + ' affixes.');
  for (const item of affixes.rows) assert(fields(item, 'affix', 'coreMeaning', 'posEffect') &&
    ['prefix', 'suffix'].includes(item.kind) && Array.isArray(item.examples) && item.examples.length === 2 &&
    item.examples.every(example => fields(example, 'word', 'meaning')) &&
    item.examples[0]?.word !== item.examples[1]?.word, item.id + ' has invalid affix fields or examples.');
});

report('560–800 phrases across all four categories, with coverage for every unit', assert => {
  if (!checkFile(phrases, 'Phrases', assert)) return;
  assert(within(phrases.rows.length, 560, 800), 'Found ' + phrases.rows.length + ' phrases.');
  assert(categories.every(category => phrases.rows.some(phrase => phrase.category === category)), 'A phrase category is absent.');
  for (const phrase of phrases.rows) assert(fields(phrase, 'pattern', 'shortMeaning', 'pitfallTip', 'clozeAnswer', 'clozeZh', 'exampleEn', 'exampleZh') &&
    oneBlank(phrase.clozeEn) && categories.includes(phrase.category) && (units.error || unitIds.has(phrase.unitId)), phrase.id + ' has invalid phrase fields.');
  for (const unit of units.rows) {
    const owned = byUnit(phrases.rows, unit.id);
    assert(owned.length > 0 && validLinks(unit.phraseIds, owned), unit.id + ' must link to at least one phrase in phrases.json.');
  }
});

report('110 confusable groups with 1–2 distinct clozes per word', assert => {
  if (!checkFile(confusables, 'Confusables', assert)) return;
  assert(confusables.rows.length === 110, 'Found ' + confusables.rows.length + ' groups.');
  for (const group of confusables.rows) {
    const entries = Array.isArray(group.words) ? group.words : [];
    const questions = Array.isArray(group.questions) ? group.questions : [];
    const spellings = new Set(entries.map(entry => entry?.word));
    assert(fields(group, 'title', 'diffNote', 'mnemonicHook') && entries.length >= 2 && spellings.size === entries.length &&
      (!group.unitId || units.error || unitIds.has(group.unitId)), group.id + ' has invalid metadata or word entries.');
    assert(new Set(questions.map(question => question?.id)).size === questions.length &&
      new Set(questions.map(question => question?.sentenceEn)).size === questions.length, group.id + ' repeats a question ID or sentence.');
    for (const item of entries) {
      assert(fields(item, 'word', 'pos', 'usIpa', 'diffLabel', 'fullMeaning') && within(hanLength(item?.shortContrast), 2, 4), group.id + ' has an incomplete word.');
      assert(within(questions.filter(question => question?.answer === item?.word).length, 1, 2), group.id + ' has an invalid question count for ' + item?.word + '.');
    }
    for (const item of questions) assert(fields(item, 'id', 'answer', 'translationZh', 'explanationZh') &&
      oneBlank(item?.sentenceEn) && spellings.has(item?.answer), group.id + ' has an invalid cloze.');
  }
});

report('500+ Boss quizzes with 3–5 per unit and whole words in Old English themes', assert => {
  if (!checkFile(bosses, 'Boss quizzes', assert)) return;
  assert(bosses.rows.length >= 500, 'Found ' + bosses.rows.length + ' quizzes.');
  for (const item of bosses.rows) assert(fields(item, 'targetWord', 'meaningZh', 'coreRoot', 'rootMeaning', 'correctOption', 'explanationZh') &&
    (units.error || unitIds.has(item.unitId)) && Array.isArray(item.options) && item.options.length === 4 &&
    item.options.every(nonempty) && new Set(item.options).size === 4 && item.options.includes(item.correctOption),
  item.id + ' has missing fields, an unknown unit, or invalid options.');
  for (const unit of units.rows) {
    const owned = byUnit(bosses.rows, unit.id);
    assert(within(owned.length, 3, 5) && validLinks(unit.bossQuizIds, owned), unit.id + ' must link to 3–5 Boss quizzes.');
    if (unit.kind === 'old_english_theme') {
      for (const quiz of owned) assert(quiz.correctOption === quiz.targetWord && quiz.coreRoot === '古英语基础词' &&
        quiz.rootMeaning === unit.coreMeaning && Array.isArray(quiz.options) &&
        quiz.options.every(option => typeof option === 'string' && /^[a-z]+(?:[-'][a-z]+)*$/u.test(option)),
      quiz.id + ' must use whole-word answers in an Old English theme.');
    }
  }
});

console.log((7 - failed) + '/7 curriculum checks passed.');
if (!failed) {
  const rootIds = new Set(rootUnits.map(unit => unit.id));
  const rootWords = words.rows.filter(word => rootIds.has(word.unitId));
  const opening = topStoryOpening(words.rows);
  console.log(rootWords.filter(hasReviewedRoot).length + '/' + rootWords.length + ' reviewed root words across ' +
    rootUnits.length + ' units. Zero templated exam sentences. Most common story opening “' + opening.opening +
    '” (' + opening.count + '/' + words.rows.length + ', ' + (opening.share * 100).toFixed(2) + '%).');
}
process.exitCode = failed ? 1 : 0;

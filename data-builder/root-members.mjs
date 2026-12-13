import { affixes, sourceLines, unitSources } from './content.mjs';

const rootUnits = new Map(unitSources.filter(unit => unit.kind === 'root').map(unit => [unit.key, unit]));
const affixMeanings = new Map(affixes.flatMap(item => item.affix.split('/').map(part => [part, item.coreMeaning])));
const additionalMeanings = new Map(sourceLines('morpheme-meanings.txt').map(line => line.split('|')));
const byWord = new Map();
const byUnitId = new Map();

for (const line of sourceLines('root-members.txt')) {
  const [key, members] = line.split('|');
  const unit = rootUnits.get(key);
  if (!unit || byUnitId.has(unit.record.id)) throw new Error(`Unknown or repeated root family: ${key}`);
  const indexed = new Map();
  byUnitId.set(unit.record.id, indexed);
  for (const form of members.split(' ')) {
    const spell = form.replace(/[^a-z]/g, '');
    const morphemes = form.split('+').map(piece => {
      if (/^\[[a-z]+-?\]$/.test(piece)) return { text: piece.slice(1, -1), role: 'root', meaning: unit.core };
      if (!/^(?:-[a-z]+|[a-z]+-?)$/.test(piece)) throw new Error(`Invalid morpheme in ${key}: ${form}`);
      const role = piece.startsWith('-') ? 'suffix' : piece.endsWith('-') ? 'prefix' : 'base';
      const meaning = additionalMeanings.get(piece) ?? affixMeanings.get(piece);
      if (!meaning) throw new Error(`Missing meaning for ${piece} in ${key}: ${form}`);
      return { text: piece, role, meaning };
    });
    if (indexed.has(spell) || morphemes.filter(piece => piece.role === 'root').length !== 1) {
      throw new Error(`Duplicate headword or missing root in ${key}: ${form}`);
    }
    indexed.set(spell, morphemes);
    byWord.set(spell, [...(byWord.get(spell) ?? []), unit]);
  }
}
if (byUnitId.size !== rootUnits.size) throw new Error('A root unit is missing its reviewed headwords');

export const rootFamilies = word => byWord.get(word) ?? [];
export const rootPieces = (unitId, word) => byUnitId.get(unitId)?.get(word);
export const minimumRootWords = 5;

export function hasReviewedRoot(word) {
  const reviewed = rootPieces(word.unitId, word.spelling);
  return Boolean(reviewed) && Array.isArray(word.morphemes) && reviewed.length === word.morphemes.length && reviewed.every((part, index) =>
    part.role === word.morphemes[index]?.role && part.text === word.morphemes[index]?.text &&
    part.meaning === word.morphemes[index]?.meaning);
}

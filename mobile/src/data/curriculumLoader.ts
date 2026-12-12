import type {
  AffixEntry,
  BossPrefixQuiz,
  ConfusableGroup,
  PhraseEntry,
  RootUnit,
  WordEntry,
} from '@shared/types';

export interface CurriculumBundle {
  units: RootUnit[];
  words: WordEntry[];
  affixes: AffixEntry[];
  phrases: PhraseEntry[];
  confusables: ConfusableGroup[];
  bossQuizzes: BossPrefixQuiz[];
}

let cachedBundle: CurriculumBundle | null = null;

export function loadLocalCurriculum(): CurriculumBundle {
  if (cachedBundle) return cachedBundle;
  try {
    // Generated & synced into mobile/src/data/bundle/ by backend/scripts/sync-mobile-data.mjs
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const units = require('./bundle/units.json') as RootUnit[];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const words = require('./bundle/words.json') as WordEntry[];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const affixes = require('./bundle/affixes.json') as AffixEntry[];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const phrases = require('./bundle/phrases.json') as PhraseEntry[];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const confusables = require('./bundle/confusables.json') as ConfusableGroup[];
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const bossQuizzes = require('./bundle/boss_quizzes.json') as BossPrefixQuiz[];
    cachedBundle = { units, words, affixes, phrases, confusables, bossQuizzes };
    return cachedBundle;
  } catch {
    return {
      units: [],
      words: [],
      affixes: [],
      phrases: [],
      confusables: [],
      bossQuizzes: [],
    };
  }
}

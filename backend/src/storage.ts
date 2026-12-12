import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DEFAULT_AI_PROMPTS } from '../../shared/aiPrompts.js';
import { addDays } from '../../shared/fsrs.js';
import type { AITokenUsage, UserPreferences, VaultSnapshot, WordEntry } from '../../shared/types.js';
import { backendDir } from './paths.js';
import { snapshot } from './schemas.js';
import type { z } from 'zod';
import type { dailyHistory } from './schemas.js';

export type StoredDay = z.infer<typeof dailyHistory>;
export type StoredState = Omit<VaultSnapshot, 'dailyHistory'> & { dailyHistory: Record<string, StoredDay> };

export function localDateKey(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function defaultPreferences(): UserPreferences {
  return {
    theme: 'obsidian', accent: 'indigo', motionLevel: 'full', hapticsEnabled: true, dailyNewTarget: 10, dailyReviewTarget: 30,
    storyStyle: '日常吐槽', contextStoryGenre: '悬疑微小说', activeProviderId: 'openai',
    providers: {
      openai: { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', apiKey: '', textModel: 'gpt-5.4-mini', visionModel: 'gpt-5.4-mini', status: 'idle' },
      gemini: { id: 'gemini', name: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', apiKey: '', textModel: 'gemini-3.1-flash-lite', visionModel: 'gemini-3.1-flash-lite', status: 'idle' },
      deepseek: { id: 'deepseek', name: 'DeepSeek', baseUrl: 'https://api.deepseek.com', apiKey: '', textModel: 'deepseek-flash', visionModel: 'deepseek-flash', status: 'idle' },
      custom: { id: 'custom', name: 'Custom', baseUrl: '', apiKey: '', textModel: '', visionModel: '', status: 'idle' },
    },
    customPrompts: { ...DEFAULT_AI_PROMPTS },
    backendBaseUrl: 'http://localhost:8787', useCompanionBackend: true,
    webdav: { enabled: false, url: '', username: '', password: '' },
  };
}

function emptyTokenUsage(): AITokenUsage {
  return { snapAnalyze: 0, storyRewrite: 0, confusableVariants: 0, contextStory: 0, totalTokens: 0, estimatedUsd: 0 };
}

export function seedState(words: readonly WordEntry[], now: Date): StoredState {
  const today = localDateKey(now);
  const history: StoredState['dailyHistory'] = {};
  const seededCards = words.slice(0, 18);
  for (let ago = 83; ago >= 1; ago--) {
    const dateKey = addDays(today, -ago);
    const inactive = ago > 5 && (ago % 6 === 0 || ago % 13 === 0);
    const lockedTotal = inactive ? 0 : 8 + (ago * 17) % 24;
    const passedCount = inactive ? 0 : lockedTotal - (ago % 4 === 0 ? 2 : 0);
    const newLearnedToday = inactive ? 0 : 3 + (ago * 7) % 11;
    const mastered = Math.round((seededCards.length - 2) * (1 - ago / 100));
    history[dateKey] = {
      dateKey, lockedTotal, passedCount, newLearnedToday, bonusCount: inactive ? 0 : ago % 4,
      percentage: inactive ? 0 : Math.floor(passedCount / lockedTotal * 100),
      studySecondsToday: inactive ? 0 : (passedCount + newLearnedToday) * (18 + ago % 7),
      snapRedoCount: inactive ? 0 : ago % 3, mastered,
      fading: inactive ? 4 : ago % 7, firstPassRate: inactive ? 0 : 67 + ago * 3 % 29,
      avgResponseMs: inactive ? 0 : 1400 + (ago * 107) % 2200,
    };
  }
  return {
    version: '1.0.0', app: 'etymos-ios', exportedAt: now.toISOString(), preferences: defaultPreferences(),
    reviewStates: seededCards.map((word, index) => ({
      wordId: word.id, difficulty: 3 + index % 5, stability: 2 + index % 4, reps: 2 + index % 4,
      lapses: index % 5, dueDate: addDays(today, index < 6 ? 0 : 1 + index % 6),
      lastReviewedAt: addDays(today, -2) + 'T10:00:00.000Z', lastIntervalDays: 2 + index % 4,
    })),
    unitProgress: [], snaps: [], dailyHistory: history, aiCache: {}, tokenUsage: emptyTokenUsage(),
  };
}

export function upsertRecord<T>(items: T[], row: T, key: keyof T) {
  const index = items.findIndex(item => item[key] === row[key]);
  if (index === -1) items.push(row);
  else items[index] = row;
}

async function atomicWrite(path: string, next: StoredState) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    const file = await open(temp, 'wx', 0o600);
    try {
      await file.writeFile(JSON.stringify(next), 'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true }).catch(() => {});
  }
}

export class JsonStorage {
  private pending: Promise<unknown> = Promise.resolve();
  private committed = 0;

  private constructor(private readonly path: string, private current: StoredState) {}

  static async open(path = join(backendDir, 'runtime', 'state.json'), seed: () => StoredState) {
    await mkdir(dirname(path), { recursive: true });
    let current: StoredState;
    try {
      current = snapshot.parse(JSON.parse(await readFile(path, 'utf8')));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
      current = seed();
      await atomicWrite(path, current);
    }
    return new JsonStorage(path, current);
  }

  read(): StoredState {
    return structuredClone(this.current);
  }

  get revision() {
    return this.committed;
  }

  transaction<T>(update: (draft: StoredState) => T): Promise<T> {
    const commit = this.pending.then(async () => {
      const draft = this.read();
      const result = update(draft);
      const next = structuredClone(draft);
      await atomicWrite(this.path, next);
      this.current = next;
      this.committed++;
      return result;
    });
    this.pending = commit.catch(() => {});
    return commit;
  }

  async replace(value: StoredState) {
    const next = snapshot.parse(value);
    await this.transaction(draft => Object.assign(draft, next));
  }
}

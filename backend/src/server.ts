import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Request } from 'express';
import { z } from 'zod';
import { computeConfusableDiffs } from '../../shared/diff.js';
import { addDays, build7DayForecast, createReviewCard, smoothReviewLoad, startBonusReview, submitDailyReview } from '../../shared/fsrs.js';
import type { AIProviderId, ErrorSnapRecord, UserPreferences } from '../../shared/types.js';
import { aiRoutes } from './aiRoutes.js';
import { AIService, ProviderError } from './aiService.js';
import { createCurriculum } from './dataset.js';
import { HttpError } from './http.js';
import { dashboard, saveSession, sessionFor, snapWordId, unitSummary, wordIndex } from './learning.js';
import {
  affixKind, id, nodeType, phraseCategory, preferencesPatch, snapshot, snapFields, snapStatus, snapType,
} from './schemas.js';
import { JsonStorage, localDateKey, seedState, upsertRecord, type StoredState } from './storage.js';
import { checkedEndpoint, fetchEndpoint, isLoopbackHost, sameEndpointOrigin, UnsafeEndpointError } from './urlSafety.js';

interface AppOptions {
  dataDir?: string;
  statePath?: string;
  now?: () => Date;
  fetch?: typeof fetch;
  allowedOrigins?: readonly string[];
}

const bodyLimit = 32 * 1024 * 1024;
const search = z.string().trim().max(200).optional();
const providerIds: AIProviderId[] = ['openai', 'gemini', 'deepseek', 'custom'];
const reviewGrade = z.enum(['again', 'hard', 'good']);
const missingTokenMessage = 'Non-loopback host requires ETYMOS_API_TOKEN';

function includes(query: string | undefined, ...values: string[]) {
  return !query || values.some(value => value.toLowerCase().includes(query.toLowerCase()));
}

function found<T>(value: T | undefined, subject: string): T {
  if (value === undefined) throw new HttpError(404, subject + ' not found.');
  return value;
}

function loopback(host: string | undefined) {
  return isLoopbackHost(host ?? '') || host === '[::1]' || host === '::ffff:127.0.0.1';
}

function localOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return ['http:', 'https:', 'exp:', 'exps:'].includes(url.protocol) && (
      loopback(url.hostname) || /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)\d+(?:\.\d+){1,2}$/.test(url.hostname)
      || url.hostname.endsWith('.local')
    );
  } catch {
    return false;
  }
}

function rawPreferences(req: Request) {
  const { raw } = z.object({ raw: z.enum(['true', '1', 'false', '0']).optional() }).strict().parse(req.query);
  if (raw !== 'true' && raw !== '1') return false;
  const origin = req.get('Origin');
  if (!loopback(req.ip) || (origin && (!localOrigin(origin) || !loopback(new URL(origin).hostname)))) {
    throw new HttpError(403, 'Raw credentials are available over loopback only.');
  }
  return true;
}

function mask(secret: string) {
  if (!secret) return '';
  const prefix = secret.startsWith('sk-') ? 'sk-' : '';
  return prefix + '...' + (secret.length - prefix.length > 4 ? secret.slice(-4) : '****');
}

function maskedPreferences(preferences: UserPreferences): UserPreferences {
  const result = structuredClone(preferences);
  for (const provider of Object.values(result.providers)) provider.apiKey = mask(provider.apiKey);
  result.webdav.password = result.webdav.password ? '****' : '';
  return result;
}

function updatePreferences(current: UserPreferences, patch: z.infer<typeof preferencesPatch>): UserPreferences {
  const next = {
    ...current, ...patch, providers: { ...current.providers }, customPrompts: { ...current.customPrompts, ...patch.customPrompts },
    webdav: { ...current.webdav, ...patch.webdav },
  };
  if (patch.webdav?.password === undefined || patch.webdav.password === '****') {
    const saved = current.webdav;
    next.webdav.password = next.webdav.url === saved.url || sameEndpointOrigin(next.webdav.url, saved.url) ? saved.password : '';
  }
  for (const id of providerIds) {
    const changes = patch.providers?.[id];
    if (!changes) continue;
    const saved = current.providers[id];
    const config = { ...saved, ...changes, id };
    if (changes.apiKey === undefined || changes.apiKey === mask(saved.apiKey)) {
      config.apiKey = config.baseUrl === saved.baseUrl || sameEndpointOrigin(config.baseUrl, saved.baseUrl) ? saved.apiKey : '';
    }
    if (config.baseUrl !== saved.baseUrl || config.apiKey !== saved.apiKey ||
        config.textModel !== saved.textModel || config.visionModel !== saved.visionModel) {
      config.status = 'idle';
      delete config.lastError;
      delete config.lastLatencyMs;
    }
    next.providers[id] = config;
  }
  return next;
}

function exported(state: StoredState, now: Date): StoredState {
  const preferences = structuredClone(state.preferences);
  for (const provider of Object.values(preferences.providers)) provider.apiKey = '';
  preferences.webdav.password = '';
  return { ...state, preferences, exportedAt: now.toISOString() };
}

function restoreCredentials(current: UserPreferences, incoming: UserPreferences) {
  for (const id of providerIds) {
    const provider = incoming.providers[id];
    const saved = current.providers[id];
    if (!provider.apiKey && sameEndpointOrigin(provider.baseUrl, saved.baseUrl)) provider.apiKey = saved.apiKey;
  }
  if (!incoming.webdav.password && sameEndpointOrigin(incoming.webdav.url, current.webdav.url) &&
      incoming.webdav.username === current.webdav.username) incoming.webdav.password = current.webdav.password;
}

async function readSnapshotResponse(res: globalThis.Response) {
  if (!res.body) throw new HttpError(502, 'WebDAV returned an empty snapshot.');
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bodyLimit) throw new HttpError(413, 'The WebDAV snapshot exceeds the import size limit.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  try {
    return snapshot.parse(JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/u, '')));
  } catch {
    throw new HttpError(422, 'WebDAV returned an invalid Etymos snapshot.');
  }
}

export async function createApp(options: AppOptions = {}) {
  const clock = options.now ?? (() => new Date());
  const today = () => localDateKey(clock());
  const curriculum = createCurriculum(options.dataDir);
  const db = await JsonStorage.open(options.statePath, () => seedState(curriculum.read().words, clock()));
  const request = options.fetch ?? fetchEndpoint;
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({
    origin(origin, accept) {
      if (!origin || localOrigin(origin) || options.allowedOrigins?.includes(origin)) return accept(null, true);
      accept(new HttpError(403, 'This origin is not allowed to access the companion backend.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  }));
  const api = express.Router();
  app.use('/api', api);
  const host = process.env.HOST || '127.0.0.1';
  const token = process.env.ETYMOS_API_TOKEN;
  if (token || !isLoopbackHost(host)) {
    const expected = token ? createHash('sha256').update('Bearer ' + token).digest() : null;
    api.use(['/preferences', '/vault', '/ai'], (req, res, next) => {
      if (!expected) throw new HttpError(503, missingTokenMessage);
      const actual = createHash('sha256').update(req.get('Authorization') ?? '').digest();
      if (timingSafeEqual(actual, expected)) return next();
      res.set('WWW-Authenticate', 'Bearer');
      throw new HttpError(401, 'A valid bearer token is required.');
    });
  }
  api.use(express.json({ limit: bodyLimit }));

  api.get('/health', (_req, res) => {
    const data = curriculum.read();
    const { units, words, affixes, phrases, confusables, bossQuizzes } = data;
    res.json({ ok: true, status: 'ok', dataset: {
      mode: data.mode, units: units.length, words: words.length, affixes: affixes.length,
      phrases: phrases.length, confusables: confusables.length, bossQuizzes: bossQuizzes.length,
    } });
  });

  api.get('/curriculum/overview', (_req, res) => {
    const { units } = curriculum.read();
    const state = db.read();
    const date = today();
    res.json({ units, progress: units.map(unit => unitSummary(unit, state, date)) });
  });

  api.get('/units/:unitId', (req, res) => {
    const data = curriculum.read();
    const unitId = id.parse(req.params.unitId);
    const unit = found(data.units.find(item => item.id === unitId), 'Unit');
    res.json({
      unit, words: data.words.filter(word => word.unitId === unitId), phrases: data.phrases.filter(phrase => phrase.unitId === unitId),
      bossQuizzes: data.bossQuizzes.filter(quiz => quiz.unitId === unitId), progress: unitSummary(unit, db.read(), today()),
    });
  });

  api.get('/words/:wordId', (req, res) => {
    const words = wordIndex(db.read(), curriculum.read());
    const word = found(words.get(id.parse(req.params.wordId)), 'Word');
    res.json({ word, siblings: [...words.values()].filter(item => item.unitId === word.unitId && item.id !== word.id) });
  });

  api.get('/affixes', (req, res) => {
    const { q, kind } = z.object({ q: search, kind: affixKind.optional() }).strict().parse(req.query);
    const { affixes } = curriculum.read();
    res.json({ affixes: affixes.filter(item => (!kind || item.kind === kind) &&
      includes(q, item.affix, item.coreMeaning, item.posEffect, ...item.examples.map(example => example.word))) });
  });

  api.get('/phrases', (req, res) => {
    const { q, unitId, category } = z.object({ q: search, unitId: id.optional(), category: phraseCategory.optional() }).strict().parse(req.query);
    const { phrases } = curriculum.read();
    res.json({ phrases: phrases.filter(item => (!unitId || item.unitId === unitId) &&
      (!category || item.category === category) && includes(q, item.pattern, item.shortMeaning)) });
  });

  api.get('/confusables', (req, res) => {
    const { q } = z.object({ q: search }).strict().parse(req.query);
    const { confusables } = curriculum.read();
    res.json({ groups: confusables.filter(group => includes(q, group.title, ...group.words.map(word => word.word)))
      .map(group => ({ ...group, aligned: computeConfusableDiffs(group.words.map(item => item.word)) })) });
  });

  api.post('/confusables/diff', (req, res) => {
    const { words } = z.object({ words: z.array(z.string().trim().min(1).max(100)).min(1).max(20) }).strict().parse(req.body);
    res.json({ aligned: computeConfusableDiffs(words) });
  });

  api.get('/review/today', async (_req, res) => {
    const date = today();
    const data = curriculum.read();
    let state = db.read();
    if (!state.dailyHistory[date]?.queue) {
      await db.transaction(draft => sessionFor(draft, data, date, true));
      state = db.read();
    }
    const session = sessionFor(state, data, date, false);
    const words = wordIndex(state, data);
    res.json({ session, cards: session.queue.flatMap(id => words.get(id) ?? []) });
  });

  api.post('/review/submit', async (req, res) => {
    const { wordId, grade, responseMs } = z.object({
      wordId: id, grade: reviewGrade, responseMs: z.number().int().min(0).max(3_600_000),
    }).strict().parse(req.body);
    const date = today();
    const data = curriculum.read();
    const result = await db.transaction(state => {
      const session = sessionFor(state, data, date, true);
      if (!session.queue.includes(wordId)) throw new HttpError(409, 'This word is outside the current review queue.');
      const previous = found(state.reviewStates.find(item => item.wordId === wordId), 'Review card');
      const result = submitDailyReview(session, previous, grade, responseMs);
      upsertRecord(state.reviewStates, result.cardState, 'wordId');
      const newSession = result.session;
      newSession.tomorrowDueEstimate = state.reviewStates.filter(card => card.dueDate === addDays(date, 1)).length;
      saveSession(state, newSession);
      const learned = state.reviewStates.filter(card => card.reps > 0);
      const mastered = learned.filter(card => card.dueDate > date).length;
      Object.assign(state.dailyHistory[date], { mastered, fading: learned.length - mastered });
      return result;
    });
    res.json(result);
  });

  api.post('/review/bonus', async (req, res) => {
    const { limit } = z.object({ limit: z.number().int().min(1).max(100).default(10) }).strict().parse(req.body ?? {});
    const date = today();
    const data = curriculum.read();
    const response = await db.transaction(state => {
      const current = sessionFor(state, data, date, true);
      if (current.percentage !== 100) throw new HttpError(409, 'Finish the daily review before starting bonus review.');
      const words = wordIndex(state, data);
      const candidates = state.reviewStates.filter(card => !current.queue.includes(card.wordId) && words.has(card.wordId))
        .sort((a, b) => Number(a.lastReviewedAt?.startsWith(date)) - Number(b.lastReviewedAt?.startsWith(date)) ||
          a.dueDate.localeCompare(b.dueDate) || b.lapses - a.lapses);
      const session = startBonusReview(current, candidates.slice(0, Math.max(0, limit - current.queue.length)).map(card => card.wordId));
      saveSession(state, session);
      return { session, cards: session.queue.flatMap(id => words.get(id) ?? []) };
    });
    res.json(response);
  });

  api.post('/review/smooth-load', async (req, res) => {
    const { dailyThreshold } = z.object({ dailyThreshold: z.number().int().min(1).max(10_000).optional() }).strict().parse(req.body ?? {});
    const date = today();
    const response = await db.transaction(state => {
      const threshold = dailyThreshold ?? state.preferences.dailyReviewTarget;
      const previous = state.reviewStates;
      state.reviewStates = smoothReviewLoad(previous, date, threshold);
      return {
        movedCount: state.reviewStates.filter((card, index) => card.dueDate !== previous[index].dueDate).length,
        forecast7Days: build7DayForecast(state.reviewStates, date, threshold),
      };
    });
    res.json(response);
  });

  api.post('/units/:unitId/complete-node', async (req, res) => {
    const unitId = id.parse(req.params.unitId);
    const { nodeType: node, wordIds } = z.object({ nodeType, wordIds: z.array(id).max(250).optional() }).strict().parse(req.body);
    const data = curriculum.read();
    const unit = found(data.units.find(item => item.id === unitId), 'Unit');
    if (wordIds?.some(id => !unit.wordIds.includes(id))) throw new HttpError(400, 'Each completed word must belong to this unit.');
    const date = today();
    const progress = await db.transaction(state => {
      const current = unitSummary(unit, state, date);
      if (!current.completedNodes.includes(node)) current.completedNodes.push(node);
      if (node === 'core' || node === 'deep') {
        const ids = wordIds ?? data.words.filter(word => word.unitId === unitId &&
          word.difficulty === (node === 'core' ? '基础高频' : '进阶引申')).map(word => word.id);
        const known = new Set(state.reviewStates.map(card => card.wordId));
        const learned = [...new Set(ids)].filter(id => !known.has(id));
        for (const wordId of learned) state.reviewStates.push(createReviewCard(wordId, addDays(date, 1)));
        const day = state.dailyHistory[date] ?? { dateKey: date };
        day.newLearnedToday = (day.newLearnedToday ?? 0) + learned.length;
        state.dailyHistory[date] = day;
      }
      upsertRecord(state.unitProgress, current, 'unitId');
      return current;
    });
    res.json({ progress });
  });

  api.get('/snaps', (req, res) => {
    const { type, status } = z.object({ type: snapType.optional(), status: snapStatus.optional() }).strict().parse(req.query);
    const snaps = db.read().snaps.filter(snap => (!type || snap.questionType === type) && (!status || snap.status === status));
    res.json({ snaps: snaps.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
  });

  api.get('/snaps/:id', (req, res) => {
    const snapId = id.parse(req.params.id);
    res.json({ snap: found(db.read().snaps.find(snap => snap.id === snapId), 'Snap') });
  });

  api.post('/snaps', async (req, res) => {
    const input = snapFields.extend({ tags: snapFields.shape.tags.default([]) }).parse(req.body);
    const snap: ErrorSnapRecord = {
      ...input, extractedVocab: input.extractedVocab.map(item => ({ ...item, addedToReview: false })),
      id: randomUUID(), createdAt: clock().toISOString(), status: 'pending', wrongCount: 1,
    };
    await db.transaction(state => upsertRecord(state.snaps, snap, 'id'));
    res.status(201).json({ snap });
  });

  api.patch('/snaps/:id', async (req, res) => {
    const snapId = id.parse(req.params.id);
    const update = snapFields.omit({ extractedVocab: true }).partial().parse(req.body);
    const snap = await db.transaction(state => {
      const record = found(state.snaps.find(snap => snap.id === snapId), 'Snap');
      return Object.assign(record, update);
    });
    res.json({ snap });
  });

  api.delete('/snaps/:id', async (req, res) => {
    const snapId = id.parse(req.params.id);
    await db.transaction(state => {
      const record = found(state.snaps.find(snap => snap.id === snapId), 'Snap');
      const retainedVocab = new Set(state.snaps.filter(snap => snap.id !== record.id)
        .flatMap(snap => snap.extractedVocab.filter(vocab => vocab.addedToReview).map(vocab => snapWordId(vocab.term))));
      const removedIds = new Set(record.extractedVocab.filter(vocab => vocab.addedToReview).map(vocab => snapWordId(vocab.term))
        .filter(id => !retainedVocab.has(id)));
      // Queue membership locks the daily goal. Keep the card and its source until the queue is finished.
      if (state.dailyHistory[today()]?.queue?.some(id => removedIds.has(id))) throw new HttpError(409, 'Finish reviewing this snap’s queued words before deleting it.');
      state.snaps = state.snaps.filter(snap => snap.id !== record.id);
      state.reviewStates = state.reviewStates.filter(card => !removedIds.has(card.wordId)).map(card =>
        card.fromSnapId === snapId ? { ...card, fromSnapId: undefined } : card);
      for (const day of Object.values(state.dailyHistory)) day.queue = day.queue?.filter(id => !removedIds.has(id));
    });
    res.status(204).end();
  });

  api.post('/snaps/:id/add-vocab', async (req, res) => {
    const snapId = id.parse(req.params.id);
    const { terms, due } = z.object({
      terms: z.array(id).min(1).max(100), due: z.enum(['today', 'tomorrow']).default('tomorrow'),
    }).strict().parse(req.body);
    const selected = new Set(terms.map(term => term.toLowerCase()));
    const date = today();
    const data = curriculum.read();
    const result = await db.transaction(state => {
      const snap = found(state.snaps.find(snap => snap.id === snapId), 'Snap');
      const items = snap.extractedVocab.filter(vocab => selected.has(vocab.term.toLowerCase()));
      if (new Set(items.map(vocab => vocab.term.toLowerCase())).size !== selected.size) throw new HttpError(400, 'A term is outside the snap vocabulary.');
      const addedWordIds: string[] = [];
      for (const vocab of items) {
        const wordId = data.words.find(word => word.spelling.toLowerCase() === vocab.term.toLowerCase())?.id ?? snapWordId(vocab.term);
        if (!state.reviewStates.some(card => card.wordId === wordId)) {
          state.reviewStates.push({ ...createReviewCard(wordId, due === 'today' ? date : addDays(date, 1)), fromSnapId: snap.id });
          addedWordIds.push(wordId);
        }
        vocab.addedToReview = true;
      }
      return { snap, addedWordIds };
    });
    res.json(result);
  });

  api.post('/snaps/:id/redo', async (req, res) => {
    const snapId = id.parse(req.params.id);
    const { correct } = z.object({ correct: z.boolean() }).strict().parse(req.body);
    const date = today();
    const snap = await db.transaction(state => {
      const record = found(state.snaps.find(snap => snap.id === snapId), 'Snap');
      record.status = correct ? 'mastered' : 'pending';
      if (!correct) record.wrongCount++;
      const day = state.dailyHistory[date] ?? { dateKey: date };
      day.snapRedoCount = (day.snapRedoCount ?? 0) + 1;
      state.dailyHistory[date] = day;
      return record;
    });
    res.json({ snap });
  });

  api.get('/stats/dashboard', (_req, res) => res.json(dashboard(db.read(), curriculum.read(), today())));
  api.get('/preferences', (req, res) => {
    const { preferences } = db.read();
    res.set('Cache-Control', 'no-store').json(rawPreferences(req) ? preferences : maskedPreferences(preferences));
  });
  api.put('/preferences', async (req, res) => {
    const input = preferencesPatch.parse(req.body);
    const preferences = await db.transaction(state => {
      state.preferences = updatePreferences(state.preferences, input);
      return state.preferences;
    });
    res.set('Cache-Control', 'no-store').json(maskedPreferences(preferences));
  });

  api.use('/ai', aiRoutes(db, curriculum, new AIService(db, request), clock));

  api.get('/vault/export', (_req, res) => res.set('Cache-Control', 'no-store').json(exported(db.read(), clock())));
  api.post('/vault/import', async (req, res) => {
    const input = snapshot.parse(req.body?.snapshot ?? req.body);
    await db.transaction(state => {
      restoreCredentials(state.preferences, input.preferences);
      Object.assign(state, input);
    });
    res.json({ ok: true });
  });
  api.post('/vault/webdav-sync', async (req, res) => {
    const { direction } = z.object({ direction: z.enum(['push', 'pull']).default('push') }).strict().parse(req.body ?? {});
    const current = db.read();
    const revision = db.revision;
    const config = current.preferences.webdav;
    if (!config.enabled || !config.url) throw new HttpError(400, 'Configure and enable WebDAV first.');
    const url = checkedEndpoint(config.url);
    if (!url.pathname.endsWith('.json')) url.pathname = url.pathname.replace(/\/?$/, '/') + 'etymos-vault.json';
    const headers = new Headers();
    if (config.username || config.password) {
      headers.set('Authorization', 'Basic ' + Buffer.from(config.username + ':' + config.password).toString('base64'));
    }
    if (direction === 'push') headers.set('Content-Type', 'application/json');
    let response: globalThis.Response;
    try {
      response = await request(url, {
        method: direction === 'push' ? 'PUT' : 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(30_000),
        body: direction === 'push' ? JSON.stringify(exported(current, clock())) : undefined,
      });
    } catch (error) {
      if (error instanceof UnsafeEndpointError) throw error;
      throw new HttpError(502, 'Could not connect to the WebDAV server.');
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw new HttpError(502, 'WebDAV returned HTTP ' + response.status + '.');
    }
    const inbound = direction === 'pull' ? await readSnapshotResponse(response) : undefined;
    if (direction === 'push') await response.body?.cancel();
    const lastSyncAt = clock().toISOString();
    await db.transaction(state => {
      const settings = state.preferences.webdav;
      if (config.url !== settings.url || config.username !== settings.username || config.password !== settings.password ||
          !settings.enabled) throw new HttpError(409, 'WebDAV settings changed during sync.');
      if (inbound && revision !== db.revision) throw new HttpError(409, 'Local changes were saved during the WebDAV pull. Retry to restore the remote copy.');
      if (inbound) {
        restoreCredentials(state.preferences, inbound.preferences);
        Object.assign(state, inbound);
      }
      state.preferences.webdav = { ...settings, lastSyncAt };
    });
    res.json({ ok: true, direction, lastSyncAt });
  });

  app.use((_req, res) => res.status(404).json({ error: 'Route not found.' }));
  const errors: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) res.status(error.status).json({ error: error.message });
    else if (error instanceof UnsafeEndpointError) res.status(400).json({ error: error.message });
    else if (error instanceof ProviderError) res.status(502).json({ error: error.message });
    else if (error instanceof z.ZodError) res.status(400).json({
      error: 'Invalid request.', issues: error.issues.map(({ path, message }) => ({ path, message })),
    });
    else if (error.type === 'entity.too.large') res.status(413).json({ error: 'The request is too large.' });
    else if (error.type === 'entity.parse.failed') res.status(400).json({ error: 'Malformed JSON.' });
    else {
      console.error('Etymos backend request failed', error instanceof Error ? error.name : 'Unknown error');
      res.status(500).json({ error: 'The request could not be completed.' });
    }
  };
  app.use(errors);
  return app;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const port = Number(process.env.PORT ?? '8787');
  const host = process.env.HOST || '127.0.0.1';
  if (!isLoopbackHost(host) && !process.env.ETYMOS_API_TOKEN) throw new Error(missingTokenMessage);
  const app = await createApp({
    statePath: process.env.ETYMOS_STATE_FILE,
    dataDir: process.env.ETYMOS_DATA_DIR,
    allowedOrigins: process.env.ETYMOS_ALLOWED_ORIGINS?.split(',').map(value => value.trim()).filter(Boolean),
  });
  const address = host === '::1' ? '[::1]' : host;
  app.listen(port, host, () => console.log('Etymos backend listening on http://' + address + ':' + port));
}

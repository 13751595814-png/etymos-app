import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test, type TestContext } from 'node:test';
import {
  buildConfusableVariantsPrompt, buildContextStoryPrompt, buildSnapAnalyzePrompt,
  buildStoryRewritePrompt, DEFAULT_AI_PROMPTS,
} from '../../shared/aiPrompts.js';
import { computeConfusableDiffs } from '../../shared/diff.js';
import {
  addDays, build7DayForecast, computeUnitDecay, createReviewCard, initDailySession, scheduleReview,
  smoothReviewLoad, startBonusReview, submitDailyReview,
} from '../../shared/fsrs.js';
import type { DailyReviewSession, DiffSegment, ErrorSnapRecord, VaultSnapshot } from '../../shared/types.js';
import { createCurriculum } from '../src/dataset.js';
import { backendDir } from '../src/paths.js';
import { createApp } from '../src/server.js';

const date = '2026-12-12';
const clock = () => new Date(2026, 11, 12, 12);

test('daily review locks the goal and reinserts lapses 3–5 positions later', () => {
  const ids = Array.from({ length: 7 }, (_, index) => String(index));
  const initial = initDailySession(date, ids);
  assert.equal(initDailySession(date, [...ids, 'new'], initial), initial);
  assert.equal(initDailySession(addDays(date, 1), ['new'], initial).lockedTotal, 1);
  assert.deepEqual(startBonusReview(initial, ['bonus']), initial);
  const lapse = submitDailyReview(initial, createReviewCard('0', date), 'again', 500);
  assert.equal(lapse.session.queue.indexOf('0'), 3);
  assert.equal(lapse.session.passedCount, 0);
  assert.equal(lapse.session.relearningCount, 1);
  assert.equal(lapse.session.remainingCount, 6);
  assert.equal(lapse.cardState.todayStatus, 'relearning');
  assert.equal(lapse.cardState.lapses, 1);
  assert.equal(lapse.cardState.dueDate, date);
  assert.deepEqual(lapse.session.forgottenTodayIds, ['0']);

  const first = submitDailyReview(lapse.session, createReviewCard('1', date), 'good', 1500);
  assert.equal(first.session.percentage, 14);
  assert.equal(first.session.firstPassRate, 50);
  const hard = submitDailyReview(first.session, { ...createReviewCard('2', date), reps: 2 }, 'hard', 1000);
  assert.equal(hard.session.queue.indexOf('2'), 5);
  assert.equal(hard.session.percentage, 14);
  assert.equal(hard.session.passedCount, 1);
  assert.equal(hard.session.relearningCount, 2);
  assert.equal(hard.session.avgResponseMs, 1000);
  assert.equal(hard.session.studySecondsToday, 3);
  const repeated = submitDailyReview(hard.session, lapse.cardState, 'again', 3000);
  assert.equal(repeated.session.relearningCount, 2);
  assert.equal(repeated.session.passedCount, 1);
  assert.deepEqual(repeated.session.forgottenTodayIds, ['0', '2']);
  const passed = submitDailyReview(repeated.session, repeated.cardState, 'good', 1200);
  assert.equal(passed.session.relearningCount, 1);
  assert.equal(passed.session.percentage, 28);
  assert.equal(passed.session.firstPassRate, 33);
  assert.equal(passed.cardState.firstPassToday, false);
});

test('completed and empty sessions stay at 100% while bonus work counts separately', () => {
  const empty = initDailySession(date, []);
  assert.equal(empty.percentage, 100);
  const card = createReviewCard('word', date);
  const completed = submitDailyReview(initDailySession(date, ['word']), card, 'good', 1000);
  assert.equal(completed.session.percentage, 100);
  const bonus = startBonusReview(completed.session, ['word', 'word']);
  const lapse = submitDailyReview(bonus, completed.cardState, 'hard', 2000);
  assert.equal(lapse.session.passedCount, 1);
  assert.equal(lapse.session.relearningCount, 1);
  assert.equal(lapse.session.percentage, 100);
  const bonusPass = submitDailyReview(lapse.session, lapse.cardState, 'good', 1000);
  assert.equal(bonusPass.session.bonusCount, 1);
  assert.equal(bonusPass.session.passedCount, 1);
  assert.equal(bonusPass.session.percentage, 100);
  assert.equal(bonusPass.session.firstPassRate, 100);
});

test('FSRS updates intervals and load smoothing preserves cards and dates outside the forecast', () => {
  const initial = createReviewCard('word', date);
  const learned = scheduleReview(initial, 'good', date);
  assert.equal(learned.dueDate, addDays(date, 2));
  const onSchedule = scheduleReview(learned, 'good', learned.dueDate);
  assert.ok(onSchedule.stability > learned.stability);
  assert.ok(onSchedule.lastIntervalDays > learned.lastIntervalDays);
  const tomorrow = addDays(date, 1);
  const overloaded = Array.from({ length: 7 }, (_, index) => createReviewCard(String(index), tomorrow));
  const cards = [...overloaded, initial, createReviewCard('outside', addDays(date, 8))];
  assert.equal(build7DayForecast(cards, date, 2)[0].isOverloaded, true);
  const after = smoothReviewLoad(cards, date, 2);
  const forecast = build7DayForecast(after, date, 2);
  assert.equal(forecast.length, 7);
  assert.equal(forecast.reduce((total, day) => total + day.dueCount, 0), 7);
  assert.deepEqual(forecast.map(day => day.dueCount), [2, 2, 2, 1, 0, 0, 0]);
  assert.equal(after[7], initial);
  assert.equal(after[8], cards[8]);
  assert.equal(cards[6].dueDate, tomorrow);
  const capacityLimit = smoothReviewLoad(Array.from({ length: 8 }, (_, i) => createReviewCard(String(i), tomorrow)), date, 1);
  assert.deepEqual(build7DayForecast(capacityLimit, date, 1).map(day => day.dueCount), [2, 1, 1, 1, 1, 1, 1]);
});

test('unit decay triggers exactly at 30 percent and ignores untracked and unrelated words', () => {
  const ids = Array.from({ length: 10 }, (_, index) => ({ id: String(index) }));
  const due = ids.slice(0, 3).map(({ id }) => createReviewCard(id, date));
  assert.deepEqual(computeUnitDecay(ids, due, date), { dueCount: 3, total: 10, isDecayWarning: true });
  assert.equal(computeUnitDecay(ids, [...due.slice(0, 2), createReviewCard('99', date)], date).isDecayWarning, false);
  assert.equal(computeUnitDecay([], [], date).isDecayWarning, false);
});

test('confusable highlighting covers substitutions, repeat insertions and moved letters', () => {
  const cases: [string[], string[]][] = [
    [['adapt', 'adopt', 'adept'], ['a', 'o', 'e']],
    [['desert', 'dessert'], ['', 's']],
    [['principal', 'principle'], ['al', 'le']],
    [['stationary', 'stationery'], ['a', 'e']],
    [['aboard', 'abroad'], ['oar', 'roa']],
  ];
  for (const [words, expected] of cases) {
    const result = computeConfusableDiffs(words);
    assert.deepEqual(words.map(word => result[word].filter(part => part.isDiff).map(part => part.text).join('')), expected);
    for (const word of words) assert.equal(result[word].map(part => part.text).join(''), word);
    assert.deepEqual(computeConfusableDiffs([...words].reverse()), result);
  }
  assert.deepEqual(computeConfusableDiffs(['same', 'same']), { same: [{ text: 'same', isDiff: false }] });
});

test('all four AI prompts and their builders preserve the requested output structure', () => {
  const prompts = DEFAULT_AI_PROMPTS;
  assert.deepEqual(Object.keys(prompts), ['snap_analyze', 'story_rewrite', 'confusable_variants', 'context_story']);
  assert.deepEqual(prompts.snap_analyze.match(/【[^】]+】/g), ['【原题文字】', '【错因与考点分析】', '【值得加入复习的生词与短语】']);
  assert.match(prompts.story_rewrite, /60–80 字.*强画面感/);
  assert.match(prompts.confusable_variants, /2 道.*填空题/);
  for (const field of ['sentenceEn', 'answer', 'translationZh', 'explanationZh']) assert.ok(prompts.confusable_variants.includes(field));
  assert.match(prompts.context_story, /8–10 个词/);
  assert.match(prompts.context_story, /150 词/);
  assert.match(prompts.context_story, /【英文短文】.*【中文翻译】/);
  assert.deepEqual(JSON.parse(buildSnapAnalyzePrompt({ ocrText: 'a blank', systemPrompt: 'Custom' }).user), { ocrText: 'a blank' });
  assert.equal(buildSnapAnalyzePrompt({ systemPrompt: 'Custom' }).system, 'Custom');
  assert.equal(JSON.parse(buildStoryRewritePrompt({ spelling: 'adapt', style: '日常吐槽' }).user).style, '日常吐槽');
  assert.equal(buildConfusableVariantsPrompt({ words: ['adapt', 'adopt'] }).system, prompts.confusable_variants);
  assert.deepEqual(JSON.parse(buildContextStoryPrompt({ words: ['adapt'], genre: '日常对话' }).user).words, ['adapt']);
});

const runtime = join(backendDir, 'runtime');
async function fixture(t: TestContext) {
  await mkdir(runtime, { recursive: true });
  const dir = await mkdtemp(join(runtime, 'test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const dataDir = join(dir, 'data');
  await mkdir(dataDir);
  return { dir, dataDir, statePath: join(dir, 'state.json') };
}

async function listen(t: TestContext, server: ReturnType<typeof createServer>) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
}

async function api(t: TestContext, options: Parameters<typeof createApp>[0] = {}) {
  const files = await fixture(t);
  const app = await createApp({ ...files, now: clock, ...options });
  const base = (await listen(t, createServer(app))) + '/api';
  return {
    base, ...files,
    async call<T>(route: string, method = 'GET', body?: unknown, expected = 200): Promise<T> {
      const response = await fetch(base + route, {
        method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
      });
      const result = await response.text();
      assert.equal(response.status, expected, result);
      return JSON.parse(result || 'null') as T;
    },
    async stream(route: string, body: unknown) {
      const response = await fetch(base + route, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      assert.match(response.headers.get('content-type') ?? '', /text\/event-stream/);
      assert.equal(response.status, 200);
      return (await response.text()).split('\n').filter(line => line.startsWith('data: ')).map(line =>
        JSON.parse(line.slice(6)) as { type: string; delta?: string; content?: string; mode?: string; cached?: boolean; tokens?: number; estimatedUsd?: number; label?: string });
    },
  };
}

test('curriculum serves fallback during partial writes and adopts a completed dataset without restarting', async t => {
  const { dataDir } = await fixture(t);
  const curriculum = createCurriculum(dataDir);
  const demo = curriculum.read();
  assert.equal(demo.mode, 'fallback');
  assert.ok(demo.words.length >= 8);
  await writeFile(join(dataDir, 'units.json'), JSON.stringify(demo.units));
  await writeFile(join(dataDir, 'words.json'), '[{"id":');
  assert.deepEqual(curriculum.read().words, demo.words);
  for (const [name, data] of Object.entries(demo)) {
    if (name === 'mode') continue;
    const filename = name === 'bossQuizzes' ? 'boss_quizzes' : name;
    await writeFile(join(dataDir, filename + '.json'), JSON.stringify(data));
  }
  assert.equal(curriculum.read().mode, 'full');
  await writeFile(join(dataDir, 'words.json'), '[{"id":');
  assert.deepEqual(curriculum.read().words, demo.words);
});

test('health, curriculum, lookup filters and dashboard have usable fallback data', async t => {
  const { base, call } = await api(t);
  const health = await call<{ ok: boolean; dataset: { mode: string; words: number } }>('/health');
  assert.equal(health.ok, true);
  assert.equal(health.dataset.mode, 'fallback');
  assert.ok(health.dataset.words >= 8);
  const preflight = await fetch(base + '/health', { headers: { Origin: 'http://localhost:8081' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://localhost:8081');
  await preflight.text();
  const overview = await call<{ units: { id: string }[]; progress: { isDecayWarning: boolean }[] }>('/curriculum/overview');
  assert.equal(overview.progress[0].isDecayWarning, true);
  const unit = await call<{ words: { id: string }[]; bossQuizzes: unknown[] }>('/units/' + overview.units[0].id);
  assert.equal(unit.bossQuizzes.length, 3);
  const detail = await call<{ siblings: unknown[] }>('/words/' + unit.words[0].id);
  assert.equal(detail.siblings.length, unit.words.length - 1);
  assert.ok((await call<{ affixes: unknown[] }>('/affixes?q=re&kind=prefix')).affixes.length > 0);
  assert.ok((await call<{ phrases: unknown[] }>('/phrases?category=root_derived')).phrases.length > 0);
  const { groups } = await call<{ groups: { aligned: Record<string, DiffSegment[]> }[] }>('/confusables?q=adapt');
  const { aligned } = await call<{ aligned: Record<string, DiffSegment[]> }>('/confusables/diff', 'POST', { words: ['adapt', 'adopt', 'adept'] });
  assert.deepEqual(groups[0].aligned, aligned);
  await call('/confusables/diff', 'POST', { words: [2] }, 400);
  const stats = await call<{ heatmap: { level: number }[]; streakDays: number; retentionCurve: unknown[] }>('/stats/dashboard');
  assert.equal(stats.heatmap.length, 84);
  assert.ok(stats.heatmap.some(day => day.level >= 3));
  assert.equal(stats.retentionCurve.length, 30);
  assert.ok(stats.streakDays >= 5);
});

test('review API persists denominator and queue across requests, then counts bonus passes', async t => {
  const { call, statePath, dataDir } = await api(t);
  const { session } = await call<{ session: DailyReviewSession }>('/review/today');
  const { snap } = await call<{ snap: ErrorSnapRecord }>('/snaps', 'POST', {
    questionType: 'vocab', ocrText: 'They took it ___.', analysisMarkdown: 'Review the phrase.',
    extractedVocab: [{ term: 'for granted', posOrType: 'phrase', meaning: '视为当然' }],
  }, 201);
  await call('/snaps/' + snap.id + '/add-vocab', 'POST', { terms: ['for granted'], due: 'today' });
  const again = await call<{ session: DailyReviewSession }>('/review/submit', 'POST', { wordId: session.queue[0], grade: 'again', responseMs: 1000 });
  assert.equal(again.session.lockedTotal, session.lockedTotal);
  assert.equal(again.session.queue.indexOf(session.queue[0]), 3 + 2 % 3);
  assert.equal(again.session.relearningCount, 1);
  await call('/review/bonus', 'POST', {}, 409);
  await call('/review/submit', 'POST', { wordId: 'not-queued', grade: 'good', responseMs: 1000 }, 409);
  for (const wordId of again.session.queue) {
    await call('/review/submit', 'POST', { wordId, grade: 'good', responseMs: 1800 });
  }
  const bonus = await call<{ session: DailyReviewSession }>('/review/bonus', 'POST', { limit: 1 });
  assert.equal(bonus.session.percentage, 100);
  assert.equal(bonus.session.queue.length, 1);
  const { session: completed } = await call<{ session: DailyReviewSession }>('/review/submit', 'POST', {
    wordId: bonus.session.queue[0], grade: 'good', responseMs: 900,
  });
  assert.equal(completed.bonusCount, 1);
  assert.equal(completed.lockedTotal, session.lockedTotal);
  assert.equal(completed.passedCount, session.lockedTotal);
  const { call: reopened } = await api(t, { statePath, dataDir });
  assert.deepEqual((await reopened<{ session: DailyReviewSession }>('/review/today')).session, completed);
  await call('/review/smooth-load', 'POST', { dailyThreshold: 1 });
  const node = await call<{ progress: { completedNodes: string[] } }>('/units/demo-tract/complete-node', 'POST', { nodeType: 'intro' });
  assert.deepEqual(node.progress.completedNodes, ['intro']);
});

test('snap CRUD, redo and vault restore validate before committing and mask preferences', async t => {
  const { call, dataDir, statePath } = await api(t);
  const created = await call<{ snap: ErrorSnapRecord }>('/snaps', 'POST', {
    questionType: 'grammar', ocrText: 'I ___ there yesterday.', analysisMarkdown: 'Check the past tense.',
    extractedVocab: [{ term: 'yesterday', posOrType: 'adv.', meaning: '昨天' }], tags: ['tense'], imageUri: 'snap/one.jpg',
  }, 201);
  const route = '/snaps/' + created.snap.id;
  await call(route, 'PATCH', { tags: ['past'] });
  const wrong = await call<{ snap: ErrorSnapRecord }>(route + '/redo', 'POST', { correct: false });
  assert.equal(wrong.snap.wrongCount, 2);
  const correct = await call<{ snap: ErrorSnapRecord }>(route + '/redo', 'POST', { correct: true });
  assert.equal(correct.snap.status, 'mastered');
  assert.equal((await call<{ snaps: ErrorSnapRecord[] }>('/snaps?type=grammar&status=mastered')).snaps.length, 1);
  const prefs = await call<VaultSnapshot['preferences']>('/preferences', 'PUT', {
    providers: { openai: { apiKey: 'sk-example1234' }, gemini: { apiKey: 'tiny' } }, webdav: { password: 'secret' },
  });
  assert.equal(prefs.providers.openai.apiKey, 'sk-...1234');
  assert.equal(prefs.providers.gemini.apiKey, '...****');
  assert.equal(prefs.webdav.password, '****');
  await call('/preferences', 'PUT', prefs);
  const raw = await call<VaultSnapshot['preferences']>('/preferences?raw=true');
  assert.equal(raw.providers.openai.apiKey, 'sk-example1234');
  const vault = await call<VaultSnapshot>('/vault/export');
  assert.equal(vault.app, 'etymos-ios');
  assert.ok(Object.values(vault.preferences.providers).every(provider => provider.apiKey === ''));
  assert.equal(vault.preferences.webdav.password, '');
  const afterExport = await call<VaultSnapshot['preferences']>('/preferences?raw=true');
  assert.equal(afterExport.providers.openai.apiKey, 'sk-example1234');
  assert.equal(afterExport.webdav.password, 'secret');
  await call('/vault/import', 'POST', { ...vault, reviewStates: [...vault.reviewStates, vault.reviewStates[0]] }, 400);
  await call('/vault/import', 'POST', { ...vault, preferences: { ...vault.preferences, webdav: { ...vault.preferences.webdav, url: 'file:///tmp/vault' } } }, 400);
  assert.deepEqual(await call('/vault/export'), vault);
  await call(route, 'DELETE', undefined, 204);
  await call(route, 'GET', undefined, 404);
  await call('/vault/import', 'POST', vault);
  assert.deepEqual((await call<{ snap: ErrorSnapRecord }>(route)).snap, correct.snap);
  const state = JSON.parse(await readFile(statePath, 'utf8'));
  assert.equal(state.snaps.length, 1);
  assert.deepEqual(await call('/vault/export'), vault);
  const customWords = [{ ...createCurriculum(dataDir).read().words[0], id: 'custom-test-word', source: 'custom' as const }];
  const confusableMistakes = { 'confusable-001': 2 };
  await call('/vault/import', 'POST', { ...vault, customWords, confusableMistakes });
  assert.deepEqual(await call('/vault/export'), { ...vault, customWords, confusableMistakes });
  await call('/vault/import', 'POST', { ...vault, confusableMistakes: { 'confusable-001': -1 } }, 400);
});

test('sensitive routes enforce the API token configuration', async t => {
  const host = process.env.HOST;
  const token = process.env.ETYMOS_API_TOKEN;
  t.after(() => {
    if (host === undefined) delete process.env.HOST;
    else process.env.HOST = host;
    if (token === undefined) delete process.env.ETYMOS_API_TOKEN;
    else process.env.ETYMOS_API_TOKEN = token;
  });
  const routes = ['/preferences', '/vault/export', '/ai/prompts'];
  await t.test('fails closed on a non-loopback host without a token', async t => {
    process.env.HOST = '0.0.0.0';
    delete process.env.ETYMOS_API_TOKEN;
    const { call } = await api(t);
    await call('/health');
    for (const route of routes) {
      assert.deepEqual(await call(route, 'GET', undefined, 503), {
        error: 'Non-loopback host requires ETYMOS_API_TOKEN',
      });
    }
  });
  for (const bindHost of ['0.0.0.0', '127.0.0.1']) {
    await t.test(`requires the configured bearer token on ${bindHost}`, async t => {
      process.env.HOST = bindHost;
      process.env.ETYMOS_API_TOKEN = 'test-token';
      const { base, call } = await api(t);
      await call('/health');
      for (const route of routes) {
        await call(route, 'GET', undefined, 401);
        const rejected = await fetch(base + route, { headers: { Authorization: 'Bearer wrong-token' } });
        assert.equal(rejected.status, 401);
        assert.equal(rejected.headers.get('WWW-Authenticate'), 'Bearer');
        await rejected.body?.cancel();
        const authorized = await fetch(base + route, { headers: { Authorization: 'Bearer test-token' } });
        assert.equal(authorized.status, 200);
        await authorized.body?.cancel();
      }
    });
  }
});

test('AI and WebDAV reject restricted endpoints before making outbound requests', async t => {
  let calls = 0;
  const { call } = await api(t, { fetch: async () => {
    calls++;
    throw new Error('Unexpected outbound request');
  } });
  const provider = { apiKey: 'test-key', textModel: 'test-model' };
  for (const baseUrl of ['http://169.254.169.254/latest/meta-data', 'https://10.1.2.3', 'https://[fe80::1]', 'https://[::ffff:c0a8:101]', 'https://0.0.0.0']) {
    const result = await call<{ ok: boolean; error: string }>('/ai/test', 'POST', { provider: { ...provider, baseUrl } });
    assert.equal(result.ok, false);
    assert.match(result.error, /HTTPS or a loopback|address is blocked/);
  }
  await call('/ai/test', 'POST', { provider: { ...provider, baseUrl: 'file:///tmp/example' } }, 400);
  await call('/preferences', 'PUT', { webdav: { enabled: true, url: 'http://169.254.169.254/latest/meta-data' } });
  await call('/vault/webdav-sync', 'POST', { direction: 'pull' }, 400);
  assert.equal(calls, 0);
});

test('AI provider testing reuses saved keys only at the saved origin', async t => {
  const authorizations: Array<string | null> = [];
  const { call } = await api(t, { fetch: async (_url, init) => {
    authorizations.push(new Headers(init?.headers).get('Authorization'));
    return Response.json({ choices: [{ message: { content: 'OK' } }] });
  } });
  const savedUrl = 'https://provider.example/v1';
  const changedUrl = 'https://provider.example:8443/v1';
  await call('/preferences', 'PUT', { providers: { openai: { baseUrl: savedUrl, apiKey: 'sk-test1234' } } });
  for (const apiKey of [undefined, 'sk-...1234']) {
    const result = await call<{ ok: boolean; error: string }>('/ai/test', 'POST', {
      providerId: 'openai', provider: { baseUrl: changedUrl, apiKey },
    });
    assert.equal(result.ok, false);
    assert.match(result.error, /Enter an API key/);
  }
  assert.deepEqual(authorizations, []);
  for (const [baseUrl, apiKey] of [[savedUrl + '/alternate', 'sk-...1234'], [changedUrl, 'sk-fresh5678']]) {
    const result = await call<{ ok: boolean }>('/ai/test', 'POST', { providerId: 'openai', provider: { baseUrl, apiKey } });
    assert.equal(result.ok, true);
  }
  assert.deepEqual(authorizations, ['Bearer sk-test1234', 'Bearer sk-fresh5678']);
  const preferences = await call<VaultSnapshot['preferences']>('/preferences', 'PUT', {
    providers: { openai: { baseUrl: changedUrl, apiKey: 'sk-...1234' } },
  });
  assert.equal(preferences.providers.openai.apiKey, '');
});

test('offline AI streams all sections, validates variants and caches repeat requests for zero tokens', async t => {
  const { call, stream } = await api(t);
  const body = { ocrText: 'The staff decided to ___ a new policy.', questionType: 'cloze' };
  const snap = await stream('/ai/snap-analyze', body);
  assert.equal(snap[0].mode, 'offline');
  assert.match(snap[0].label ?? '', /Offline demo mode/);
  assert.ok(snap.filter(event => event.type === 'chunk').length > 1);
  assert.match(snap.at(-1)?.content ?? '', /【值得加入复习的生词与短语】/);
  assert.equal(snap.at(-1)?.tokens, 0);
  const again = await stream('/ai/snap-analyze', body);
  assert.equal(again.at(-1)?.cached, true);
  assert.equal(again.filter(event => event.type === 'chunk').length, 1);
  const rewrite = await stream('/ai/rewrite-story', { wordId: 'demo-extract', style: '科幻画面' });
  const story = rewrite.at(-1)?.content ?? '';
  assert.match(story, /extract/);
  assert.ok(Array.from(story).length >= 60 && Array.from(story).length <= 80, story);
  const context = await stream('/ai/context-story', { words: ['adapt', 'adopt', 'adept', 'desert', 'dessert', 'extract', 'retract', 'subtract'] });
  assert.match(context.at(-1)?.content ?? '', /【英文短文】[\s\S]+\*\*subtract\*\*[\s\S]+【中文翻译】/);
  const variants = await call<{ mode: string; questions: { sentenceEn: string; answer: string }[] }>('/ai/confusable-variants', 'POST', { groupId: 'demo-adapt-adopt-adept', wrongAnswer: 'adopt', correctAnswer: 'adapt' });
  assert.equal(variants.questions.length, 2);
  assert.ok(variants.questions.every(item => item.sentenceEn.includes('___')));
  assert.equal(variants.mode, 'offline');
  const vault = await call<VaultSnapshot>('/vault/export');
  assert.equal(Object.keys(vault.aiCache).length, 4);
  assert.equal(vault.tokenUsage.totalTokens, 0);
});

test('BYOK uses real fetch, relays fragmented SSE and only charges the cached completion once', async t => {
  let calls = 0;
  const baseUrl = await listen(t, createServer(async (req, res) => {
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer sk-test1234');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    calls++;
    assert.equal(body.model, 'gpt-5.4-mini');
    if (!body.stream) {
      res.end(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const first = Buffer.from('data: {"choices":[{"delta":{"content":"场景"}}]}\r\n\r\n');
    const split = first.indexOf(Buffer.from('场景')) + 1;
    res.write(first.subarray(0, split));
    setTimeout(() => {
      res.write(first.subarray(split));
      res.end('data: {"choices":[{"delta":{"content":" extract"},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":5,"total_tokens":17}}\n\ndata: [DONE]\n\n');
    }, 20);
  }));
  const { call, stream } = await api(t);
  await call('/preferences', 'PUT', { providers: { openai: { baseUrl: baseUrl + '/v1/', apiKey: 'sk-test1234' } } });
  const result = await call<{ ok: boolean; latencyMs: number }>('/ai/test', 'POST', { providerId: 'openai' });
  assert.equal(result.ok, true);
  assert.ok(result.latencyMs >= 0);
  const [first, repeat] = await Promise.all([
    stream('/ai/rewrite-story', { spelling: 'extract' }),
    stream('/ai/rewrite-story', { spelling: 'extract' }),
  ]);
  assert.equal(first.at(-1)?.content, '场景 extract');
  assert.equal(repeat.at(-1)?.content, '场景 extract');
  assert.deepEqual([first.at(-1)?.tokens, repeat.at(-1)?.tokens].sort(), [0, 17]);
  assert.equal(calls, 2);
  const vault = await call<VaultSnapshot>('/vault/export');
  assert.equal(vault.tokenUsage.totalTokens, 17);
  assert.equal(vault.tokenUsage.storyRewrite, 17);
  assert.ok(vault.tokenUsage.estimatedUsd > 0);
});

test('WebDAV PUT and GET perform a validated snapshot round trip', async t => {
  let remote = '';
  const url = await listen(t, createServer(async (req, res) => {
    assert.equal(req.url, '/vault/etymos-vault.json');
    assert.equal(req.headers.authorization, 'Basic ' + Buffer.from('reader:password').toString('base64'));
    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      remote = Buffer.concat(chunks).toString();
      res.writeHead(201).end();
      return;
    }
    assert.equal(req.method, 'GET');
    res.end(remote);
  }));
  const { call } = await api(t);
  await call('/preferences', 'PUT', {
    theme: 'ink_paper', providers: { openai: { apiKey: 'sk-private1234' } },
    webdav: { enabled: true, url: url + '/vault/', username: 'reader', password: 'password' },
  });
  await call('/vault/webdav-sync', 'POST', { direction: 'push' });
  const uploaded = (JSON.parse(remote) as VaultSnapshot).preferences;
  assert.equal(uploaded.theme, 'ink_paper');
  assert.equal(uploaded.providers.openai.apiKey, '');
  assert.equal(uploaded.webdav.password, '');
  await call('/preferences', 'PUT', { theme: 'obsidian' });
  await call('/vault/webdav-sync', 'POST', { direction: 'pull' });
  const restored = await call<VaultSnapshot['preferences']>('/preferences?raw=true');
  assert.equal(restored.theme, 'ink_paper');
  assert.equal(restored.providers.openai.apiKey, 'sk-private1234');
  assert.equal(restored.webdav.password, 'password');
  remote = '{}';
  await call('/vault/webdav-sync', 'POST', { direction: 'pull' }, 422);
  assert.equal((await call<VaultSnapshot['preferences']>('/preferences')).theme, 'ink_paper');
});

test('dataset scripts reject partial inputs and bundle compact JSON to an explicit destination', async t => {
  const { dir, dataDir } = await fixture(t);
  const out = join(dir, 'bundle');
  const script = (name: string, ...args: string[]) =>
    spawnSync(process.execPath, [join(backendDir, 'scripts', name), '--data', dataDir, ...args], { encoding: 'utf8' });
  const incomplete = script('validate-dataset.mjs');
  assert.equal(incomplete.status, 1);
  assert.match(incomplete.stdout, /0\/7 curriculum checks passed/);
  const demo = createCurriculum(dataDir).read();
  for (const [name, rows] of Object.entries(demo)) {
    if (name !== 'mode') await writeFile(join(dataDir, (name === 'bossQuizzes' ? 'boss_quizzes' : name) + '.json'), JSON.stringify(rows, null, 2));
  }
  const sync = script('sync-mobile-data.mjs', '--out', out);
  assert.equal(sync.status, 0, sync.stderr);
  assert.match(sync.stdout, /Bundled 6 curriculum files/);
  const compact = await readFile(join(out, 'words.json'), 'utf8');
  assert.equal(compact, JSON.stringify(demo.words) + '\n');
  await writeFile(join(dataDir, 'words.json'), '[');
  const partial = script('sync-mobile-data.mjs', '--out', out);
  assert.equal(partial.status, 1);
  assert.equal(await readFile(join(out, 'words.json'), 'utf8'), compact);
});

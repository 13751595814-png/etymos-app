import type { DailyReviewSession, LoadForecastDay, ReviewCardState, ReviewGrade } from './types.js';

const DAY_MS = 86_400_000;
export const DEFAULT_LOAD_THRESHOLD = 30;

export function addDays(dateKey: string, days: number): string {
  return new Date(Date.parse(dateKey + 'T00:00:00Z') + DAY_MS * days).toISOString().slice(0, 10);
}

export function createReviewCard(wordId: string, dueDate: string): ReviewCardState {
  return { wordId, stability: 0, difficulty: 5, reps: 0, lapses: 0, dueDate, lastIntervalDays: 0 };
}

export function scheduleReview(state: ReviewCardState, grade: ReviewGrade, todayKey: string): ReviewCardState {
  const passed = grade === 'good';
  const reviewedToday = state.lastReviewedAt?.slice(0, 10) === todayKey;
  const elapsed = Math.max(0, (Date.parse(todayKey) - Date.parse(state.lastReviewedAt?.slice(0, 10) ?? todayKey)) / DAY_MS);
  const difficulty = Math.min(10, Math.max(1, 0.95 * (state.difficulty + { again: 1.1, hard: 0.4, good: -0.3 }[grade]) + 0.25));
  // At elapsed == stability, the estimated recall probability is 90%.
  const recall = (1 + (19 / 81) * elapsed / Math.max(1, state.stability)) ** -0.5;
  const growth = 1 + (11 - difficulty) * Math.min(1, 1 - recall) * 1.2;
  const stability = passed
    ? Math.min(365, Math.max(1, state.reps === 0 ? 2 : state.stability * growth))
    : Math.max(0.4, state.stability * (grade === 'again' ? 0.45 : 0.8));
  const interval = passed ? Math.round(stability) : 0;
  return {
    ...state,
    stability,
    difficulty,
    reps: state.reps + 1,
    lapses: state.lapses + Number(grade === 'again'),
    dueDate: addDays(todayKey, interval),
    lastReviewedAt: todayKey + 'T00:00:00.000Z',
    lastIntervalDays: interval,
    todayStatus: passed ? 'passed' : 'relearning',
    firstPassToday: reviewedToday ? state.firstPassToday : passed,
  };
}

export interface ReviewSession extends DailyReviewSession {
  responseCount?: number;
  responseTotalMs?: number;
  firstAttemptCount?: number;
  firstGoodCount?: number;
}

export function initDailySession(
  todayKey: string,
  due: readonly (string | ReviewCardState)[],
  existing?: ReviewSession,
): ReviewSession {
  if (existing?.dateKey === todayKey) return existing;
  const queue = [...new Set(due.flatMap(item => {
    if (typeof item === 'string') return [item];
    return item.dueDate <= todayKey ? [item.wordId] : [];
  }))];
  return {
    dateKey: todayKey, lockedTotal: queue.length, passedCount: 0, relearningCount: 0,
    remainingCount: queue.length, percentage: queue.length === 0 ? 100 : 0, bonusCount: 0,
    firstPassRate: 0, avgResponseMs: 0, queue, forgottenTodayIds: [], newLearnedToday: 0,
    studySecondsToday: 0, tomorrowDueEstimate: 0,
  };
}

export function submitDailyReview(session: ReviewSession, state: ReviewCardState, grade: ReviewGrade, responseMs: number) {
  const position = session.queue.indexOf(state.wordId);
  if (position < 0) throw new RangeError('Card is not in the review queue');

  const firstAttempt = state.lastReviewedAt?.slice(0, 10) !== session.dateKey;
  const wasRelearning = !firstAttempt && state.todayStatus === 'relearning';
  const cardState = scheduleReview(state, grade, session.dateKey);
  const passed = grade === 'good';
  const inBonus = session.percentage === 100;
  const queue = session.queue.slice();
  queue.splice(position, 1);
  if (!passed) queue.splice(position + 3 + state.reps % 3, 0, state.wordId);

  const forgottenTodayIds = !passed && !session.forgottenTodayIds.includes(state.wordId)
    ? [...session.forgottenTodayIds, state.wordId] : session.forgottenTodayIds;
  const passedCount = session.passedCount + Number(passed && !inBonus);
  const relearningCount = session.relearningCount + Number(!passed) - Number(wasRelearning);
  const responseCount = (session.responseCount ?? 0) + 1;
  const responseTotalMs = (session.responseTotalMs ?? 0) + responseMs;
  const firstAttemptCount = (session.firstAttemptCount ?? 0) + Number(firstAttempt);
  const firstGoodCount = (session.firstGoodCount ?? 0) + Number(firstAttempt && passed);
  const updated: ReviewSession = {
    ...session, queue, passedCount, relearningCount, forgottenTodayIds, responseCount, responseTotalMs,
    firstAttemptCount, firstGoodCount,
    remainingCount: queue.length - relearningCount,
    percentage: session.lockedTotal === 0 ? 100 : Math.floor(passedCount / session.lockedTotal * 100),
    bonusCount: session.bonusCount + Number(passed && inBonus),
    firstPassRate: firstAttemptCount ? Math.round(firstGoodCount / firstAttemptCount * 100) : session.firstPassRate,
    avgResponseMs: Math.round(responseTotalMs / responseCount),
    studySecondsToday: session.studySecondsToday +
      (Math.floor(responseTotalMs / 1000) - Math.floor((responseTotalMs - responseMs) / 1000)),
  };
  return { session: updated, cardState };
}

export function startBonusReview(session: ReviewSession, wordIds: readonly string[]): ReviewSession {
  if (session.percentage < 100) return session;
  const queue = [...new Set([...session.queue, ...wordIds])];
  return { ...session, queue, remainingCount: queue.length - session.relearningCount };
}

export function computeUnitDecay(
  unitWords: readonly (string | { id: string })[],
  reviewStates: readonly ReviewCardState[],
  todayKey: string,
) {
  const ids = new Set(unitWords.map(word => typeof word === 'string' ? word : word.id));
  const dueCount = new Set(reviewStates.filter(card => ids.has(card.wordId) && card.dueDate <= todayKey)
    .map(card => card.wordId)).size;
  const total = ids.size;
  return { dueCount, total, isDecayWarning: total > 0 && dueCount / total >= 0.30 };
}

export function build7DayForecast(
  reviewStates: readonly ReviewCardState[], todayKey: string, dailyThreshold = DEFAULT_LOAD_THRESHOLD,
): LoadForecastDay[] {
  const counts = new Map<string, number>();
  for (const state of reviewStates) counts.set(state.dueDate, (counts.get(state.dueDate) ?? 0) + 1);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(todayKey, index + 1);
    const dueCount = counts.get(date) ?? 0;
    return {
      date, dueCount, label: index === 0 ? '明天' : date.slice(5).replace('-', '/'),
      isOverloaded: dueCount > dailyThreshold,
    };
  });
}

export function smoothReviewLoad(
  reviewStates: readonly ReviewCardState[], todayKey: string, dailyThreshold: number,
): ReviewCardState[] {
  const forecast = build7DayForecast(reviewStates, todayKey, dailyThreshold);
  const byDate = new Map(forecast.map(day => [day.date, day]));
  const seen = new Map<string, number>();
  return reviewStates.map(state => {
    const day = byDate.get(state.dueDate);
    if (!day?.isOverloaded) return state;
    const retained = seen.get(day.date) ?? 0;
    if (retained < dailyThreshold) {
      seen.set(day.date, retained + 1);
      return state;
    }
    const destination = forecast.filter(candidate => candidate.dueCount < dailyThreshold).sort((a, b) =>
      Math.abs(Date.parse(a.date) - Date.parse(day.date)) - Math.abs(Date.parse(b.date) - Date.parse(day.date)) ||
      a.date.localeCompare(b.date))[0];
    if (!destination) return state;
    destination.dueCount++;
    day.dueCount--;
    return { ...state, dueDate: destination.date };
  });
}

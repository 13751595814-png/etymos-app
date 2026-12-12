import { createHash } from 'node:crypto';
import {
  addDays, build7DayForecast, computeUnitDecay, initDailySession, type ReviewSession,
} from '../../shared/fsrs.js';
import type {
  ErrorSnapRecord, HeatmapDay, RootUnit, SnapExtractedVocab, StatsDashboardData, UnitProgressSummary, WordEntry,
} from '../../shared/types.js';
import { demoWords, type CurriculumData } from './dataset.js';
import type { StoredDay, StoredState } from './storage.js';

export function snapWordId(term: string) {
  return 'snap-' + createHash('sha256').update(term.trim().toLowerCase()).digest('hex').slice(0, 24);
}

function snapWord(snap: ErrorSnapRecord, vocab: SnapExtractedVocab): WordEntry {
  const meaning = Array.from(vocab.meaning).slice(0, 5).join('');
  return {
    id: snapWordId(vocab.term), unitId: 'snap', spelling: vocab.term, pos: vocab.posOrType,
    usIpa: '', difficulty: '基础高频', morphemes: [], morphemeSummary: '错题词汇',
    shortMeaning: meaning, fullMeaning: vocab.meaning, evolutionChain: '', etymologyPath: '',
    memoryStory: '', source: 'snap', snapId: snap.id,
    examples: {
      clozeEn: '', clozeZh: '', dailyEn: '', dailyZh: '', examEn: snap.ocrText, examZh: '',
    },
    distractors: ['', '', ''],
  };
}

export function wordIndex(state: StoredState, data: CurriculumData) {
  const words = new Map([...demoWords, ...data.words].map(word => [word.id, word]));
  for (const snap of state.snaps) {
    for (const vocab of snap.extractedVocab) {
      if (!vocab.addedToReview) continue;
      const word = snapWord(snap, vocab);
      if (!words.has(word.id)) words.set(word.id, word);
    }
  }
  return words;
}

export function sessionFor(state: StoredState, data: CurriculumData, today: string, lock: boolean) {
  const old = state.dailyHistory[today];
  const { snapRedoCount, mastered, fading, ...previous } = old ?? {};
  const alreadyLocked = old?.lockedTotal !== undefined && old.queue !== undefined;
  const isWordAvailable = wordIndex(state, data);
  const due = state.reviewStates.filter(card => card.dueDate <= today && isWordAvailable.has(card.wordId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || b.lapses - a.lapses);
  const session: ReviewSession = {
    ...initDailySession(today, due),
    ...previous,
    dateKey: today,
    tomorrowDueEstimate: state.reviewStates.filter(card => card.dueDate === addDays(today, 1)).length,
  };
  if (!alreadyLocked) {
    const fresh = initDailySession(today, due);
    Object.assign(session, {
      lockedTotal: fresh.lockedTotal, queue: fresh.queue, remainingCount: fresh.remainingCount,
      percentage: fresh.percentage, passedCount: 0, relearningCount: 0,
    });
    if (lock) saveSession(state, session);
  } else {
    session.percentage = session.lockedTotal === 0 ? 100 : Math.floor(session.passedCount / session.lockedTotal * 100);
  }
  return session;
}

export function saveSession(state: StoredState, session: ReviewSession) {
  state.dailyHistory[session.dateKey] = { ...state.dailyHistory[session.dateKey], ...session };
}

export function unitSummary(unit: RootUnit, state: StoredState, today: string): UnitProgressSummary {
  const ids = new Set(unit.wordIds);
  const states = state.reviewStates.filter(card => ids.has(card.wordId));
  const decay = computeUnitDecay(unit.wordIds, states, today);
  return {
    unitId: unit.id, completedNodes: state.unitProgress.find(item => item.unitId === unit.id)?.completedNodes ?? [],
    totalWords: decay.total, masteredWords: states.filter(card => card.reps > 0 && card.dueDate > today).length,
    dueWordsCount: decay.dueCount, isDecayWarning: decay.isDecayWarning,
  };
}

function activities(day?: StoredDay) {
  return (day?.passedCount ?? 0) + (day?.bonusCount ?? 0) + (day?.newLearnedToday ?? 0) + (day?.snapRedoCount ?? 0);
}

export function dashboard(state: StoredState, data: CurriculumData, today: string): StatsDashboardData {
  const session = sessionFor(state, data, today, false);
  const todayData = state.dailyHistory[today];
  const dateRange = (size: number) => Array.from({ length: size }, (_, index) => addDays(today, index + 1 - size));
  const heatmap: HeatmapDay[] = dateRange(84).map(date => {
    const day = state.dailyHistory[date];
    const count = activities(day);
    const level = count === 0 ? 0 : count < 8 ? 1 : count < 16 ? 2 : count < 28 ? 3 : 4;
    return { date, count, level, minutes: Math.round((day?.studySecondsToday ?? 0) / 60) };
  });
  let streakDays = 0;
  const activeDays = heatmap.at(-1)?.count === 0 ? heatmap.slice(0, -1) : heatmap;
  for (let index = activeDays.length - 1; index >= 0 && activeDays[index].count > 0; index--) streakDays++;

  const learned = state.reviewStates.filter(card => card.reps > 0);
  const mastered = learned.filter(card => card.dueDate > today).length;
  const fading = learned.length - mastered;
  const todayPoints = { mastered, fading, newLearnedToday: session.newLearnedToday };
  const retentionCurve = dateRange(30).map(date => {
    const day = date === today ? todayPoints : state.dailyHistory[date];
    const mastered = day?.mastered ?? 0;
    const fading = day?.fading ?? 0;
    return {
      date, mastered, fading, newLearned: day?.newLearnedToday ?? 0,
      retentionRate: mastered + fading ? Math.round(mastered / (mastered + fading) * 100) : 0,
    };
  });
  const last7DaysRates = dateRange(7).map(date => {
    const percentage = date === today ? session.percentage : state.dailyHistory[date]?.percentage ?? 0;
    return { date, label: date === today ? '今天' : date.slice(5).replace('-', '/'), percentage, completed100: percentage === 100 };
  });
  const words = wordIndex(state, data);
  const blacklist = state.reviewStates.filter(card => card.lapses > 0 && words.has(card.wordId))
    .sort((a, b) => b.lapses - a.lapses).slice(0, 10).map(card => {
      const { spelling, shortMeaning, unitId } = words.get(card.wordId)!;
      return { wordId: card.wordId, spelling, shortMeaning, unitId, lapses: card.lapses };
    });
  const target = state.preferences.dailyReviewTarget;
  const recent = todayData?.responseCount ? todayData : state.dailyHistory[addDays(today, -1)];
  const ratio = (part: number, total: number) => total ? Math.min(100, Math.round(part / total * 100)) : 0;
  const metrics = {
    vocabulary: ratio(mastered, learned.length),
    phrases: ratio(state.unitProgress.filter(unit => unit.completedNodes.includes('phrase')).length, data.units.length),
    confusables: recent?.firstPassRate ?? 0,
    snapMastery: ratio(state.snaps.filter(snap => snap.status === 'mastered').length, state.snaps.length),
    responseSpeed: recent?.avgResponseMs ? ratio(2000, recent.avgResponseMs) : 0,
  };
  return {
    heatmap, retentionCurve, last7DaysRates, radar: metrics, blacklist, streakDays, totalMastered: mastered,
    forecast7Days: build7DayForecast(state.reviewStates, today, target),
    todayRings: {
      newWords: { current: session.newLearnedToday, target: state.preferences.dailyNewTarget },
      review: { current: session.passedCount, target: session.lockedTotal },
      snapRedo: { current: state.dailyHistory[today]?.snapRedoCount ?? 0, target: 3 },
    },
  };
}

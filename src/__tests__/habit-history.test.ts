import { expect, test } from '@jest/globals';
import { canLogOn, computeRings, computeStreaks, failedLog, goalCurrent, goalMaxOnDate } from '../core/logic';
import { dailySeries } from '../features/statistics/logic';
import { habitHistory, habitStreak, summarizeHabits } from '../features/statistics/habit-history';
import { log, mkGoal } from './fixtures';

test('habit history skips off-schedule days and leaves the current incomplete day open', () => {
  const goal = mkGoal({ id: 'g', timeframe: 'day', target: 2, startDate: '2026-11-30', weekdayMask: 0b0010101 });
  const history = habitHistory([goal], [log('g', '2026-11-30', 2), log('g', '2026-12-01', 2)], '2026-12-02').get('g')!;
  expect(history.map(({ date, status }) => [date, status])).toEqual([['2026-11-30', 'done'], ['2026-12-02', 'open']]);
  expect(summarizeHabits(history)).toMatchObject({ done: 1, missed: 0, open: 1 });
  expect(habitStreak(history, '2026-12-02')).toEqual({ current: 1, best: 1 });
});

test('weekly habit completion is measured once per period', () => {
  const goal = mkGoal({ id: 'weekly', timeframe: 'week', target: 2, startDate: '2026-11-24' });
  const history = habitHistory([goal], [log('weekly', '2026-11-24', 1), log('weekly', '2026-11-27', 1)], '2026-12-02').get('weekly')!;
  expect(history.map(({ start, date, status }) => [start, date, status])).toEqual([
    ['2026-11-23', '2026-11-29', 'done'], ['2026-11-30', '2026-12-02', 'open'],
  ]);
});

test('daily award milestones preserve a record across rest and missed days', () => {
  const series = dailySeries([
    { timeframe: 'day', periodStart: '2026-11-27', periodEnd: '2026-11-27', completed: true, perfect: true },
    { timeframe: 'day', periodStart: '2026-11-28', periodEnd: '2026-11-28', completed: false, restDay: true },
    { timeframe: 'day', periodStart: '2026-11-29', periodEnd: '2026-11-29', completed: true, perfect: false },
    { timeframe: 'day', periodStart: '2026-11-30', periodEnd: '2026-11-30', completed: false },
    { timeframe: 'day', periodStart: '2026-12-01', periodEnd: '2026-12-01', completed: true, perfect: false },
  ], '2026-12-02');
  expect(series).toMatchObject({ current: 1, best: 2, next: 3, remaining: 2, perfectDay: true, tenDays: false });
});

test('cumulative goals carry progress across months and preserve past rings after closure', () => {
  const goal = mkGoal({ id: 'book', timeframe: 'day', startDate: '2026-11-30', mode: 'cumulative', target: 100 });
  const logs = [log('book', '2026-11-30', 30), log('book', '2026-12-02', 70)];

  expect(goalCurrent(goal, logs, '2026-12-01')).toBe(30);
  expect(goalMaxOnDate(goal, logs, '2026-11-30')).toBe(30);
  expect(goalCurrent(goal, logs, '2026-12-02')).toBe(100);
  const before = habitHistory([goal], logs, '2026-12-02').get('book')!;
  expect(before).toMatchObject([{ status: 'ready', progress: 1 }]);

  const closed = { ...goal, closedOn: '2026-12-02', closeReason: 'completed' as const };
  expect(computeRings([closed], logs, '2026-12-01').day).toBeCloseTo(0.3);
  expect(computeRings([closed], logs, '2026-12-03').day).toBe(0);
  expect(canLogOn(closed, '2026-12-02', '2026-12-02', new Date(2026, 11, 2, 12).getTime())).toBe(false);
  const after = habitHistory([closed], logs, '2026-12-10').get('book')!;
  expect(after).toMatchObject([{ date: '2026-12-02', status: 'done', progress: 1 }]);
});

test('stopping a recurring goal preserves prior periods and ends its schedule', () => {
  const goal = mkGoal({ id: 'habit', timeframe: 'day', startDate: '2026-12-01',
    closedOn: '2026-12-03', closeReason: 'stopped' });
  const history = habitHistory([goal], [log('habit', '2026-12-01', 1)], '2026-12-08').get('habit')!;
  expect(history.map(({ date, status }) => [date, status])).toEqual([
    ['2026-12-01', 'done'], ['2026-12-02', 'missed'], ['2026-12-03', 'stopped'],
  ]);
});

test('a shared rest day preserves daily streaks and excludes the day from progress', () => {
  const goal = mkGoal({ id: 'g', timeframe: 'day', target: 1, startDate: '2026-11-30', endDate: '2026-12-02' });
  const logs = [log('g', '2026-11-30', 1), log('g', '2026-12-02', 1)];
  const rest = new Set(['2026-12-01']);
  const history = habitHistory([goal], logs, '2026-12-02', rest).get(goal.id)!;
  expect(habitStreak(history, '2026-12-02')).toEqual({ current: 2, best: 2 });
  expect(summarizeHabits(history)).toMatchObject({ total: 2, progress: 1, missed: 0 });
  expect(computeRings([goal], logs, '2026-12-02', rest).week).toBeCloseTo(0.6);
});

test('explicit failure preserves partial progress, is reversible and stays in its own week', () => {
  const goal = mkGoal({ timeframe: 'week', startDate: '2026-11-30', target: 2 });
  const partial = log(goal.id, '2026-12-01', 1);
  const failed = { ...partial, failed: true };
  expect(failedLog(goal, [failed], '2026-12-06')).toBe(failed);
  expect(failedLog(goal, [failed], '2026-12-07')).toBeUndefined();
  expect(habitHistory([goal], [failed], '2026-12-02').get(goal.id)).toMatchObject([{ progress: 0.5, status: 'missed' }]);
  expect(habitHistory([goal], [partial], '2026-12-02').get(goal.id)).toMatchObject([{ progress: 0.5, status: 'partial' }]);
});

test('rest days neither break nor extend a streak even with progress before the pause', () => {
  const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
  expect(computeStreaks(dates, '2026-12-04', new Set(['2026-12-02', '2026-12-04'])))
    .toEqual({ current: 2, best: 2 });
});

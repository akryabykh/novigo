import { expect, test } from '@jest/globals';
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

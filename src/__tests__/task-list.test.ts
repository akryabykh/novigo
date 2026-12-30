import { expect, test } from '@jest/globals';
import { taskGroups } from '../features/goals/task-row-logic';
import { mkGoal } from './fixtures';

test('upcoming tasks include overlapping periods and stop after 30 dates', () => {
  const month = mkGoal({ kind: 'task', timeframe: 'month', startDate: '2026-12-01' });
  const week = mkGoal({ kind: 'task', timeframe: 'week', startDate: '2026-12-28' });
  const last = mkGoal({ kind: 'task', timeframe: 'day', startDate: '2027-01-27' });
  const after = mkGoal({ kind: 'task', timeframe: 'day', startDate: '2027-01-28' });
  const past = mkGoal({ kind: 'task', timeframe: 'day', startDate: '2026-12-28' });
  expect(taskGroups([last, past, after, week, month], '2026-12-29', '30', '')).toEqual([[month], [week], [last]]);
});

test('search finds a future week and an older day by title, excluding habits', () => {
  const title = 'Выбрать отель';
  const week = mkGoal({ title, kind: 'task', timeframe: 'week', startDate: '2027-01-11' });
  const day = mkGoal({ title, kind: 'task', timeframe: 'day', startDate: '2026-12-17' });
  const tasks = [week, day, mkGoal({ title, timeframe: 'day' })];
  expect(taskGroups(tasks, '2026-12-29', 'all', ' ОТЕЛЬ ')).toEqual([[day], [week]]);
  expect(taskGroups(tasks, '2026-12-29', '7', 'отель')).toEqual([]);
  expect(taskGroups(tasks, '2026-12-29', '30', 'отель')).toEqual([[week]]);
});

import { expect, test } from '@jest/globals';
import { recoveryAllowance, recoveryPeriod } from '../features/goals/task-recovery';
import type { Timeframe } from '../core/domain';
import { log, mkGoal } from './fixtures';

test.each<[Timeframe, string, string, string, string]>([
  ['day', '2027-01-04', '2027-01-03', '2027-01-03', '2027-01-02'],
  ['week', '2027-01-04', '2026-12-28', '2027-01-03', '2026-12-27'],
  ['month', '2027-01-04', '2026-12-01', '2026-12-31', '2026-11-30'],
])('only the immediately previous %s can be recovered', (timeframe, today, start, end, older) => {
  const task = mkGoal({ kind: 'task', timeframe, startDate: start, endDate: end });
  expect(recoveryPeriod(task, [], end, today)).toEqual({ start, end });
  expect(recoveryPeriod(task, [], older, today)).toBeUndefined();
  expect(recoveryPeriod(task, [], today, today)).toBeUndefined();
  expect(recoveryPeriod(task, [log(task.id, end, task.target)], end, today)).toBeUndefined();
});

test('habits do not consume task recovery allowances', () => {
  const habit = mkGoal({ kind: 'goal', timeframe: 'day', startDate: '2027-01-03' });
  expect(recoveryPeriod(habit, [], '2027-01-03', '2027-01-04')).toBeUndefined();
  expect(recoveryAllowance).toEqual({ day: 3, week: 2, month: 1 });
});

import type { DailyLog, Goal, Timeframe } from '../../core/domain';
import { addDays, goalCurrent, isHabitScheduledOn, overlaps, periodRange } from '../../core/logic';

export const recoveryAllowance = { day: 3, week: 2, month: 1 } as const;
export type RecoveryLimits = Record<Timeframe, number> & { monthStart: string };

export function recoveryPeriod(task: Goal, logs: DailyLog[], date: string, today: string) {
  if (task.kind !== 'task' || task.closedOn) return undefined;
  return previousRecoveryPeriod(task, logs, date, today);
}

function previousRecoveryPeriod(task: Goal, logs: DailyLog[], date: string, today: string) {
  const current = periodRange(task.timeframe, today);
  const previous = periodRange(task.timeframe, addDays(current.start, -1));
  if (periodRange(task.timeframe, date).start !== previous.start ||
      !overlaps(task, previous.start, previous.end) ||
      goalCurrent(task, logs, date) >= task.target) return undefined;
  return previous;
}

/** Only repeating goals have a missed norm for a closed calendar period. */
export function goalRecoveryPeriod(goal: Goal, logs: DailyLog[], date: string, today: string) {
  if (goal.kind !== 'goal' || goal.mode === 'cumulative' || goal.closedOn) return undefined;
  if (!isHabitScheduledOn(goal, date)) return undefined;
  return previousRecoveryPeriod(goal, logs, date, today);
}

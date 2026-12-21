import type { DailyLog, Goal, Timeframe } from '../../core/domain';
import { addDays, goalCurrent, isActiveOn, isHabitScheduledOn, overlaps, periodRange } from '../../core/logic';

export const recoveryAllowance = { day: 3, week: 1, month: 1 } as const;
export type RecoveryLimits = Record<Timeframe, number> & { monthStart: string; openedDay: boolean; openedWeek: boolean };

export function recoveryPeriod(task: Goal, logs: DailyLog[], date: string, today: string) {
  if (task.kind !== 'task' || task.closedOn) return undefined;
  if (task.timeframe === 'month' && goalCurrent(task, logs, date) >= task.target) return undefined;
  return previousRecoveryPeriod(task, date, today);
}

function previousRecoveryPeriod(task: Goal, date: string, today: string) {
  const current = periodRange(task.timeframe, today);
  const previous = periodRange(task.timeframe, addDays(current.start, -1));
  if (periodRange(task.timeframe, date).start !== previous.start ||
      !overlaps(task, previous.start, previous.end) || !isActiveOn(task, date)) return undefined;
  return previous;
}

/** Only repeating goals have a missed norm for a closed calendar period. */
export function goalRecoveryPeriod(goal: Goal, date: string, today: string) {
  if (goal.kind !== 'goal' || goal.timeframe === 'month' || goal.mode === 'cumulative' || goal.closedOn) return undefined;
  if (!isHabitScheduledOn(goal, date)) return undefined;
  return previousRecoveryPeriod(goal, date, today);
}

export function isRecoveryOpened(timeframe: Timeframe, limits?: RecoveryLimits): boolean {
  return timeframe === 'day' ? limits?.openedDay === true : timeframe === 'week' && limits?.openedWeek === true;
}

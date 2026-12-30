// Pure logic behind TaskRow — extracted so it's unit-testable without rendering.
import type { DailyLog, Goal, Timeframe } from '../../core/domain';
import type { SaveHorizonInput } from '../../core/data';
import { addDays, equalWeights, goalCurrent, goalMaxOnDate, goalsForScope, isActiveOn, periodRange } from '../../core/logic';
import type { LogInput } from '../calendar/log-cache';

export function isTaskDone(task: Goal, logs: DailyLog[], date: string): boolean {
  return goalCurrent(task, logs, date) >= task.target;
}

/** Count unfinished tasks in each period containing the selected date. */
export function openTaskCounts(tasks: Goal[], logs: DailyLog[], date: string): Record<Timeframe, number> {
  const count = (scope: Timeframe) => goalsForScope(tasks, scope, date).filter((task) => !isTaskDone(task, logs, date)).length;
  return { day: count('day'), week: count('week'), month: count('month') };
}

/** Value to log when toggling: check → fill the remainder, uncheck → 0. */
export function taskToggleValue(task: Goal, logs: DailyLog[], date: string): number {
  return isTaskDone(task, logs, date) ? 0 : goalMaxOnDate(task, logs, date);
}

/** A checkbox represents its entire period, even when checked on another day. */
export function taskLogChanges(task: Goal, logs: DailyLog[], date: string, done?: boolean): LogInput[] {
  const nextDone = done ?? !isTaskDone(task, logs, date);
  if (nextDone) return [{ goalId: task.id, date, value: goalMaxOnDate(task, logs, date) }];
  const { start, end } = periodRange(task.timeframe, date);
  return logs
    .filter((l) => l.goalId === task.id && l.value > 0 && l.date >= start && l.date <= end && isActiveOn(task, l.date))
    .map((l) => ({ goalId: task.id, date: l.date, value: 0 }));
}

/** Copy a closed task into the current period without moving it or its logs. */
export function copyTaskIntoPeriod(task: Goal, allTasks: Goal[], date: string): SaveHorizonInput {
  return createTaskInPeriod(task.title, task.tag ?? null, allTasks, task.timeframe, date, task.priority);
}

export function createTaskInPeriod(
  title: string, tag: Goal['tag'], allTasks: Goal[], timeframe: Timeframe, date: string, priority?: Goal['priority'],
): SaveHorizonInput {
  const { start, end } = periodRange(timeframe, date);
  const siblings = goalsForScope(allTasks, timeframe, date);
  const weights = equalWeights(siblings.length + 1);
  return {
    updates: siblings.map((item, index) => ({
      id: item.id, title: item.title, target: item.target,
      weight: weights[index], endDate: item.endDate,
    })),
    creates: [{
      kind: 'task', title, timeframe,
      target: 1, weight: weights[siblings.length], startDate: start, endDate: end, tag: tag ?? null, ...(priority !== undefined ? { priority } : {}),
    }],
    deletes: [],
  };
}

/**
 * Opening actions must never also check or uncheck the task.
 */
export function handleActionPress(e: { stopPropagation?: () => void }, onActions?: () => void): void {
  e.stopPropagation?.();
  onActions?.();
}

export function taskGroups(tasks: Goal[], today: string, range: '7' | '30' | 'all', query: string) {
  const needle = query.trim().toLocaleLowerCase('ru');
  const through = range === 'all' ? null : addDays(today, Number(range) - 1);
  const groups = new Map<string, Goal[]>();
  for (const task of tasks) {
    if (task.kind !== 'task' || !task.title.toLocaleLowerCase('ru').includes(needle)) continue;
    const { start, end } = periodRange(task.timeframe, task.startDate);
    if (through && (end < today || start > through)) continue;
    const key = start + task.timeframe;
    const group = groups.get(key) ?? [];
    group.push(task);
    groups.set(key, group);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, group]) => group);
}

import type { DailyLog, Goal } from '../../core/domain';
import { addDays, goalLastDate, isActiveOn, isHabitScheduledOn, periodRange } from '../../core/logic';

export interface HabitPeriod {
  start: string;
  end: string;
  date: string;
  progress: number;
  status: 'done' | 'partial' | 'missed' | 'open' | 'stopped' | 'ready';
}

export function habitHistory(goals: Goal[], logs: DailyLog[], today: string, restDays?: ReadonlySet<string>) {
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const values = new Map<string, Map<string, number>>();
  const failed = new Set<string>();
  for (const log of logs) {
    const goal = byId.get(log.goalId);
    if (!goal || log.date > today || !isActiveOn(goal, log.date)) continue;
    const start = goal.mode === 'cumulative' ? goal.startDate : periodRange(goal.timeframe, log.date).start;
    if (log.failed) failed.add(goal.id + start);
    const periods = values.get(goal.id) ?? new Map<string, number>();
    periods.set(start, (periods.get(start) ?? 0) + log.value);
    values.set(goal.id, periods);
  }

  return new Map(goals.map((goal) => {
    const periods: HabitPeriod[] = [];
    const last = goalLastDate(goal);
    const through = last && last < today ? last : today;
    if (goal.mode === 'cumulative') {
      if (through >= goal.startDate) {
        const value = Number((values.get(goal.id)?.get(goal.startDate) ?? 0).toPrecision(15));
        const progress = Math.min(1, value / goal.target);
        const status = goal.closeReason === 'completed' && goal.closedOn! <= today ? 'done'
          : goal.closedOn && goal.closedOn <= today ? 'stopped'
          : progress === 1 ? 'ready' : progress > 0 ? 'partial' : 'open';
        periods.push({ start: goal.startDate, end: through, date: through, progress, status });
      }
      return [goal.id, periods];
    }
    for (let cursor = goal.startDate; cursor <= through;) {
      const { start, end } = periodRange(goal.timeframe, cursor);
      if (isHabitScheduledOn(goal, start) && !(goal.timeframe === 'day' && restDays?.has(start))) {
        const value = Number((values.get(goal.id)?.get(start) ?? 0).toPrecision(15));
        const progress = Math.min(1, value / goal.target);
        const lastActive = last && last < end ? last : end;
        periods.push({ start, end: lastActive, date: lastActive < today ? lastActive : today, progress,
          status: progress === 1 ? 'done'
            : failed.has(goal.id + start) ? 'missed'
            : goal.closeReason === 'stopped' && goal.closedOn === lastActive && goal.closedOn <= today ? 'stopped'
            : progress > 0 ? 'partial' : lastActive < today ? 'missed' : 'open' });
      }
      cursor = addDays(end, 1);
    }
    return [goal.id, periods];
  }));
}

export function summarizeHabits(periods: HabitPeriod[]) {
  const done = periods.filter((p) => p.status === 'done').length;
  const partial = periods.filter((p) => p.status === 'partial').length;
  const missed = periods.filter((p) => p.status === 'missed').length;
  const total = periods.length;
  const stopped = periods.filter((p) => p.status === 'stopped').length;
  const ready = periods.filter((p) => p.status === 'ready').length;
  return { done, partial, missed, stopped, ready, open: total - done - partial - missed - stopped - ready, total,
    progress: total ? periods.reduce((sum, p) => sum + p.progress, 0) / total : 0 };
}

export function habitStreak(periods: HabitPeriod[], today: string) {
  let current = 0;
  let best = 0;
  for (const period of periods) {
    if (period.status === 'done') current++;
    else if (period.end < today) current = 0;
    best = Math.max(best, current);
  }
  return { current, best };
}

export function averageByDate(periods: HabitPeriod[]) {
  const groups = new Map<string, { count: number; sum: number }>();
  for (const { date, progress } of periods) {
    const group = groups.get(date) ?? { count: 0, sum: 0 };
    group.count++;
    group.sum += progress;
    groups.set(date, group);
  }
  return new Map([...groups].map(([date, { count, sum }]) => [date, sum / count]));
}

export function habitBreaks(periods: HabitPeriod[]) {
  const breaks: { start: string; end: string; count: number }[] = [];
  for (const entry of periods) {
    if (entry.status !== 'missed') continue;
    const previous = breaks.at(-1);
    if (previous && addDays(previous.end, 1) === entry.start) {
      previous.end = entry.end;
      previous.count++;
    } else {
      breaks.push({ start: entry.start, end: entry.end, count: 1 });
    }
  }
  return breaks;
}

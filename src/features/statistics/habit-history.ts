import type { DailyLog, Goal } from '../../core/domain';
import { addDays, isActiveOn, isHabitScheduledOn, periodRange } from '../../core/logic';

export interface HabitPeriod {
  start: string;
  end: string;
  date: string;
  progress: number;
  status: 'done' | 'partial' | 'missed' | 'open';
}

export function habitHistory(goals: Goal[], logs: DailyLog[], today: string) {
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const values = new Map<string, Map<string, number>>();
  for (const log of logs) {
    const goal = byId.get(log.goalId);
    if (!goal || log.date > today || !isActiveOn(goal, log.date)) continue;
    const { start } = periodRange(goal.timeframe, log.date);
    const periods = values.get(goal.id) ?? new Map<string, number>();
    periods.set(start, (periods.get(start) ?? 0) + log.value);
    values.set(goal.id, periods);
  }

  return new Map(goals.map((goal) => {
    const periods: HabitPeriod[] = [];
    const through = goal.endDate && goal.endDate < today ? goal.endDate : today;
    for (let cursor = goal.startDate; cursor <= through;) {
      const { start, end } = periodRange(goal.timeframe, cursor);
      if (isHabitScheduledOn(goal, start)) {
        const value = Number((values.get(goal.id)?.get(start) ?? 0).toPrecision(15));
        const progress = Math.min(1, value / goal.target);
        const lastActive = goal.endDate && goal.endDate < end ? goal.endDate : end;
        periods.push({ start, end: lastActive, date: lastActive < today ? lastActive : today, progress,
          status: progress === 1 ? 'done' : progress > 0 ? 'partial' : lastActive < today ? 'missed' : 'open' });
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
  return { done, partial, missed, open: total - done - partial - missed, total,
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

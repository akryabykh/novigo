import type { Timeframe } from '../../core/domain';
import { addDays, endOfMonth, startOfMonth, weekdayMon0 } from '../../core/logic';
import { addMonths } from '../calendar/format';

export interface MedalPeriodResult {
  timeframe: Timeframe;
  periodStart: string;
  periodEnd: string;
  completed: boolean;
  /** Old cached results have no perfect field; previously completed meant 100%. */
  perfect?: boolean;
  completionPercent?: number | null;
  restDay?: boolean;
}

export type MedalTier = 'bronze' | 'silver' | 'gold';

export const MEDAL_THRESHOLDS: Record<Timeframe, { silver: number; gold: number }> = {
  day: { silver: 7, gold: 30 },
  week: { silver: 4, gold: 12 },
  month: { silver: 3, gold: 6 },
};

export function medalTier(record: number, timeframe: Timeframe): MedalTier | null {
  const { silver, gold } = MEDAL_THRESHOLDS[timeframe];
  return record >= gold ? 'gold' : record >= silver ? 'silver' : record >= 1 ? 'bronze' : null;
}

export function isPerfectPeriod(result: MedalPeriodResult): boolean {
  return result.perfect ?? result.completed;
}

function nextPeriod(start: string, timeframe: Timeframe): string {
  return timeframe === 'day' ? addDays(start, 1)
    : timeframe === 'week' ? addDays(start, 7)
    : addMonths(start, 1);
}

/** A planned empty rest day pauses a daily run; other empty or missing periods break it. */
export function bestStreak(results: MedalPeriodResult[], timeframe: Timeframe): number {
  return streaks(results, timeframe).best;
}

function streaks(results: MedalPeriodResult[], timeframe: Timeframe) {
  const ordered = results.filter((result) => result.timeframe === timeframe)
    .sort((a, b) => a.periodStart.localeCompare(b.periodStart));
  let best = 0;
  let streak = 0;
  let previous: string | null = null;
  for (const period of ordered) {
    const adjacent = previous && period.periodStart === nextPeriod(previous, timeframe);
    if (period.restDay && timeframe === 'day') {
      if (!adjacent) streak = 0;
    } else {
      streak = period.completed ? (adjacent ? streak + 1 : 1) : 0;
    }
    best = Math.max(best, streak);
    previous = period.periodStart;
  }
  return { best, streak, previous };
}

export const DAILY_MILESTONES = [1, 2, 3, 7, 14, 30, 60, 100] as const;

export function dailySeries(results: MedalPeriodResult[], today: string) {
  const closed = results.filter((period) => period.timeframe === 'day' && period.periodEnd < today);
  const { best, streak, previous } = streaks(closed, 'day');
  const current = previous === addDays(today, -1) ? streak : 0;
  const next = DAILY_MILESTONES.find((milestone) => milestone > best);
  return {
    current,
    best,
    next,
    remaining: next === undefined ? 0 : next - current,
    perfectDay: closed.some(isPerfectPeriod),
    tenDays: closed.filter((period) => period.completed).length >= 10,
  };
}

export function nextDailyMedal(results: MedalPeriodResult[], today: string) {
  const { best, streak, previous } = streaks(results.filter((result) => result.periodEnd < today), 'day');
  const { silver, gold } = MEDAL_THRESHOLDS.day;
  const current = previous === addDays(today, -1) ? streak : 0;
  if (best >= gold) return null;
  if (best >= silver) return { tier: 'gold' as const, remaining: gold - current };
  if (best >= 1) return { tier: 'silver' as const, remaining: silver - current };
  return { tier: 'bronze' as const, remaining: 1 };
}

export function monthlyStats(results: MedalPeriodResult[], date: string) {
  const first = startOfMonth(date);
  const last = endOfMonth(date);
  const daysTotal = Number(last.slice(-2));
  const daysRest = results.filter((r) => r.timeframe === 'day' && r.restDay && r.periodEnd >= first && r.periodEnd <= last).length;
  let weeksTotal = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (weekdayMon0(d) === 6) weeksTotal++;
  }
  return {
    daysCompleted: results.filter((r) => r.timeframe === 'day' && r.completed && r.periodEnd >= first && r.periodEnd <= last).length,
    daysPerfect: results.filter((r) => r.timeframe === 'day' && isPerfectPeriod(r) && r.periodEnd >= first && r.periodEnd <= last).length,
    daysTotal: daysTotal - daysRest,
    daysRest,
    weeksCompleted: results.filter((r) => r.timeframe === 'week' && r.completed && r.periodEnd >= first && r.periodEnd <= last).length,
    weeksPerfect: results.filter((r) => r.timeframe === 'week' && isPerfectPeriod(r) && r.periodEnd >= first && r.periodEnd <= last).length,
    weeksTotal,
  };
}

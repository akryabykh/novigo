// ============================================================
// Gamification engine — derives XP / level / streaks / achievements from the
// user's recurring goals + logs. Pure + idempotent (recomputed from scratch).
// Calendar model: streak day = day-ring of that day >= threshold.
// ============================================================
import type { AchievementCode, DailyLog, Goal } from '../../core/domain';
import {
  XP,
  computeRings,
  computeStreaks,
  dayGoalsOn,
  endOfMonth,
  endOfWeek,
  enumerateDates,
  isActiveOn,
  levelFromXp,
  overlaps,
  startOfMonth,
  startOfWeek,
  todayISO,
} from '../../core/logic';
import { STREAK_ACTIVE_THRESHOLD } from '../../ui/theme';

export interface Bundle {
  goals: Goal[];
  logs: DailyLog[];
  restDays?: ReadonlySet<string>;
}

function sumInRange(goalId: string, logs: DailyLog[], start: string, end: string): number {
  let s = 0;
  for (const l of logs) if (l.goalId === goalId && l.date >= start && l.date <= end) s += l.value;
  return Number(s.toPrecision(15));
}

const min = (a: string, b: string): string => (a < b ? a : b);

/** Every calendar date from the earliest log up to today (empty if no logs). */
function historyDates(b: Bundle, today: string): string[] {
  let earliest: string | null = null;
  for (const l of b.logs) if (earliest == null || l.date < earliest) earliest = l.date;
  if (earliest == null || earliest > today) return [];
  return enumerateDates(earliest, today);
}

function distinct(values: string[]): string[] {
  return [...new Set(values)];
}

/** Dates whose day-ring met the active threshold. */
export function activeDates(b: Bundle, today: string = todayISO()): string[] {
  return historyDates(b, today).filter((d) => {
    const ring = dayGoalsOn(b.goals, b.logs, d, b.restDays);
    return ring != null && ring >= STREAK_ACTIVE_THRESHOLD;
  });
}

export function computeXp(b: Bundle, today: string = todayISO()): number {
  const days = historyDates(b, today);
  if (days.length === 0) return 0;
  let xp = b.goals.filter((g) => g.mode === 'cumulative' &&
    g.closeReason === 'completed' && g.closedOn && g.closedOn <= today).length * XP.PER_GOAL;

  const periodGoals = b.goals.filter((g) => g.mode !== 'cumulative');
  const dayGoals = periodGoals.filter((g) => g.timeframe === 'day');
  const weekGoals = periodGoals.filter((g) => g.timeframe === 'week');
  const monthGoals = periodGoals.filter((g) => g.timeframe === 'month');

  // +10 per day a daily goal hits its target — only within the goal's active window
  for (const g of dayGoals) {
    for (const d of days) if (!b.restDays?.has(d) && isActiveOn(g, d) && sumInRange(g.id, b.logs, d, d) >= g.target) xp += XP.PER_GOAL;
  }

  // +10 per calendar week a weekly goal hits its target (week must overlap the goal's window)
  const weekStarts = distinct(days.map(startOfWeek));
  for (const g of weekGoals) {
    for (const ws of weekStarts) {
      const wEnd = endOfWeek(ws);
      if (overlaps(g, ws, wEnd) && sumInRange(g.id, b.logs, ws, min(wEnd, today)) >= g.target) xp += XP.PER_GOAL;
    }
  }

  // +10 per calendar month a monthly goal hits its target (month must overlap the goal's window)
  const monthStarts = distinct(days.map(startOfMonth));
  for (const g of monthGoals) {
    for (const ms of monthStarts) {
      const mEnd = endOfMonth(ms);
      if (overlaps(g, ms, mEnd) && sumInRange(g.id, b.logs, ms, min(mEnd, today)) >= g.target) xp += XP.PER_GOAL;
    }
  }

  // +5 per perfect day (day-ring == 100%)
  for (const d of days) {
    const ring = dayGoalsOn(b.goals, b.logs, d, b.restDays);
    if (ring != null && ring >= 1) xp += XP.PERFECT_DAY;
  }

  return xp;
}

export interface ProfileStats {
  xp: number;
  level: number;
  currentStreak: number;
  bestStreak: number;
}

export function computeProfileStats(b: Bundle, today: string = todayISO()): ProfileStats {
  const xp = computeXp(b, today);
  const { level } = levelFromXp(xp);
  const { current, best } = computeStreaks(activeDates(b, today), today, b.restDays);
  return { xp, level, currentStreak: current, bestStreak: best };
}

export function detectAchievements(b: Bundle, today: string = todayISO()): AchievementCode[] {
  const codes: AchievementCode[] = [];
  if (b.logs.some((l) => l.value > 0)) codes.push('first_step');

  const { best } = computeStreaks(activeDates(b, today), today, b.restDays);
  if (best >= 7) codes.push('week_streak');

  const perfectDay = historyDates(b, today).some((d) => {
    const ring = dayGoalsOn(b.goals, b.logs, d, b.restDays);
    return ring != null && ring >= 1;
  });
  if (perfectDay) codes.push('perfect_day');

  // "session_master" repurposed: current calendar month ring at 100%.
  if (computeRings(b.goals, b.logs, today, b.restDays).month >= 1) codes.push('session_master');

  return codes;
}

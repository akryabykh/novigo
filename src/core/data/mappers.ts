// Row <-> domain mappers. DB is snake_case; domain is camelCase.
import type { Achievement, AchievementCode, DailyLog, Goal, Profile } from '../domain';

export interface ProfileRow {
  id: string;
  first_name: string;
  last_name: string | null;
  middle_name: string | null;
  xp: number;
  level: number;
  current_streak: number;
  best_streak: number;
}
export interface GoalRow {
  id: string;
  user_id: string;
  kind: Goal['kind'];
  title: string;
  timeframe: Goal['timeframe'];
  target: number | string;
  weight: number | string;
  start_date: string;
  end_date: string | null;
  tag?: Goal['tag'];
  priority?: Goal['priority'];
  sort_order?: Goal['sortOrder'];
  weekday_mask?: Goal['weekdayMask'];
  unit?: Goal['unit'];
  habit_emoji?: string | null;
  habit_step?: number | string | null;
  goal_mode?: Goal['mode'];
  closed_on?: Goal['closedOn'];
  close_reason?: Goal['closeReason'];
}
export interface DailyLogRow {
  id: string;
  goal_id: string;
  date: string;
  value: number | string;
  failed?: boolean;
}
export interface AchievementRow {
  id: string;
  user_id: string;
  code: string;
  unlocked_at: string;
}

const num = (v: number | string): number => (typeof v === 'string' ? parseFloat(v) : v);

export const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  firstName: r.first_name,
  lastName: r.last_name,
  middleName: r.middle_name,
  xp: r.xp,
  level: r.level,
  currentStreak: r.current_streak,
  bestStreak: r.best_streak,
});

export const toGoal = (r: GoalRow): Goal => ({
  id: r.id,
  userId: r.user_id,
  kind: r.kind ?? 'goal',
  title: r.title,
  timeframe: r.timeframe,
  target: num(r.target),
  weight: num(r.weight),
  startDate: r.start_date,
  endDate: r.end_date,
  tag: r.tag ?? null,
  priority: r.priority ?? null,
  sortOrder: r.sort_order ?? null,
  weekdayMask: r.weekday_mask ?? null,
  unit: r.unit ?? null,
  ...(r.habit_emoji == null ? {} : { emoji: r.habit_emoji }),
  ...(r.habit_step == null ? {} : { step: num(r.habit_step) }),
  ...(r.goal_mode === 'cumulative' ? { mode: r.goal_mode } : {}),
  ...(r.closed_on ? { closedOn: r.closed_on, closeReason: r.close_reason } : {}),
});

export const toDailyLog = (r: DailyLogRow): DailyLog => ({
  goalId: r.goal_id,
  date: r.date,
  value: num(r.value),
  ...(r.failed ? { failed: true } : {}),
});

export const toAchievement = (r: AchievementRow): Achievement => ({
  id: r.id,
  userId: r.user_id,
  code: r.code as AchievementCode,
  unlockedAt: r.unlocked_at,
});

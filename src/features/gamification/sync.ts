// Recompute gamification from the user's goals + logs and persist it.
// Called after any write that can change progress (logging, editing goals).
import {
  listGoalsByUser,
  listLogsByGoals,
  unlockAchievements,
  updateGamification,
} from '../../core/data';
import { todayISO } from '../../core/logic';
import { queryClient, qk } from '../../core/query';
import { habitHistory } from '../statistics/habit-history';
import { computeProfileStats, detectAchievements } from './engine';

export async function syncGamification(uid: string) {
  const goals = await listGoalsByUser(uid);
  if (goals.length === 0) {
    await updateGamification(uid, { xp: 0, level: 1, currentStreak: 0, bestStreak: 0 });
    return;
  }
  const logs = await listLogsByGoals(goals.map((g) => g.id));
  const bundle = { goals, logs };

  const stats = computeProfileStats(bundle);
  await updateGamification(uid, stats);
  const codes = detectAchievements(bundle);
  const habits = habitHistory(goals.filter((goal) => goal.kind === 'goal'), logs, todayISO());
  if ([...habits.values()].some((periods) => periods.some((period) => period.status === 'done'))) {
    codes.push('first_goal');
  }
  await unlockAchievements(uid, codes);
  if (codes.includes('first_goal')) void queryClient.invalidateQueries({ queryKey: qk.achievements(uid) });
  return stats;
}

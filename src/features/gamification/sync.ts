// Recompute gamification from the user's goals + logs and persist it.
// Called after any write that can change progress (logging, editing goals).
import {
  listGoalsByUser,
  listLogsByGoals,
  unlockAchievements,
  updateGamification,
} from '../../core/data';
import type { Workspace } from '../queries';
import { listRestDays } from '../../core/data/rest-days-repo';
import { todayISO } from '../../core/logic';
import { queryClient, qk } from '../../core/query';
import { habitHistory } from '../statistics/habit-history';
import { computeProfileStats, detectAchievements } from './engine';

export async function syncGamification(uid: string, snapshot?: Workspace) {
  const goals = snapshot?.goals ?? await listGoalsByUser(uid);
  if (goals.length === 0) {
    await updateGamification(uid, { xp: 0, level: 1, currentStreak: 0, bestStreak: 0 });
    return;
  }
  const logs = snapshot?.logs ?? await listLogsByGoals(goals.map((g) => g.id));
  const restDays = new Set(snapshot?.restDays ?? await listRestDays(uid));
  const bundle = { goals, logs, restDays };

  const stats = computeProfileStats(bundle);
  await updateGamification(uid, stats);
  const codes = detectAchievements(bundle);
  const habits = habitHistory(goals.filter((goal) => goal.kind === 'goal'), logs, todayISO(), restDays);
  if ([...habits.values()].some((periods) => periods.some((period) => period.status === 'done'))) {
    codes.push('first_goal');
  }
  await unlockAchievements(uid, codes);
  if (codes.includes('first_goal')) void queryClient.invalidateQueries({ queryKey: qk.achievements(uid) });
  return stats;
}

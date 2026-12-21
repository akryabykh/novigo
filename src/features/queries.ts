// React Query hooks — the only place screens touch the data layer.
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import {
  getProfile,
  supabase,
  listGoalsByUser,
  listLogsByGoals,
  saveHorizon,
  updateProfileNames,
  type GoalPatch,
  type SaveHorizonInput,
} from '../core/data';
import type { DailyLog, Goal, GoalKind, Timeframe } from '../core/domain';
import type { LogInput } from './calendar/log-cache';
import type { RecoveryLimits } from './goals/task-recovery';
import { qk } from '../core/query';
import { listRestDays, setRestDay } from '../core/data/rest-days-repo';
import { syncGamification } from './gamification/sync';
import { overlayPendingLogs } from './calendar/log-writer';
import { loadOfflineWorkspace, overlayOperations, queueHorizon, queueRestDay, queueTaskMove, type TaskMoveInput } from './offline/sync';
import { peekOffline, readOffline, updateOffline } from './offline/store';

export interface Workspace {
  goals: Goal[];
  logs: DailyLog[];
  restDays?: string[];
  revisions?: Record<string, number>;
}

async function loadNativeWorkspace(uid: string): Promise<Workspace> {
  const goals = await listGoalsByUser(uid);
  const [logs, restDays] = await Promise.all([listLogsByGoals(goals.map((g) => g.id)), listRestDays(uid)]);
  return { goals, logs, restDays };
}

/** Re-exported so the editor/screens keep a single name for a goal patch. */
export type GoalUpdate = GoalPatch;

const localTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function useRecoveryLimits(uid: string | undefined, day: string) {
  return useQuery({
    queryKey: [...qk.recoveries(uid ?? 'anon'), day],
    enabled: !!uid,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('period_recovery_limits', { p_time_zone: localTimeZone() });
      if (error) throw error;
      return data as RecoveryLimits;
    },
  });
}

export function useRestorePrevious(uid: string | undefined, day: string) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: 'always',
    mutationFn: async ({ goalId, timeframe, periodStart, changes }: {
      goalId: string; timeframe: Timeframe; periodStart: string;
      changes?: (LogInput & { expectedValue: number })[];
    }) => {
      if (!uid) throw new Error('Войдите в аккаунт');
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Для восстановления подключитесь к интернету.');
      }
      const timeZone = localTimeZone();
      const { data, error } = timeframe === 'month'
        ? await supabase.rpc('restore_monthly_task', {
          p_task_id: goalId, p_period_start: periodStart, p_time_zone: timeZone,
        }) : await supabase.rpc('correct_previous_period', {
          p_timeframe: timeframe, p_period_start: periodStart, p_changes: changes, p_time_zone: timeZone,
        });
      if (error) {
        const messages: Record<string, string> = {
          recovery_limit_exhausted: 'Лимит восстановлений исчерпан.',
          recovery_period_closed: 'Этот период уже нельзя восстановить.',
          recovery_task_unavailable: 'Задача была изменена или удалена.',
          recovery_goal_unavailable: 'Элемент недоступен для восстановления.',
          recovery_conflict: 'Данные изменились на другом устройстве. Попробуйте ещё раз.',
        };
        throw new Error(messages[error.message] ?? 'Не удалось выполнить восстановление. Повторите попытку.');
      }
      return data as RecoveryLimits;
    },
    onSuccess: async (limits) => {
      if (!uid) return;
      qc.setQueryData([...qk.recoveries(uid), day], limits);
      await Promise.all([
        qc.invalidateQueries({ queryKey: qk.workspace(uid) }),
        qc.invalidateQueries({ queryKey: qk.medals(uid) }),
        qc.invalidateQueries({ queryKey: qk.recoveries(uid) }),
      ]);
    },
    onError: () => {
      if (!uid) return;
      void qc.invalidateQueries({ queryKey: qk.recoveries(uid) });
      void qc.invalidateQueries({ queryKey: qk.workspace(uid) });
    },
  });
}

export function useProfile(uid: string | undefined) {
  return useQuery({
    queryKey: qk.profile(uid ?? 'anon'),
    initialData: () => uid && Platform.OS === 'web' ? peekOffline(uid)?.profile ?? undefined : undefined,
    initialDataUpdatedAt: 0,
    // Web can read its saved profile without a connection.
    networkMode: Platform.OS === 'web' ? 'always' : 'online',
    queryFn: async () => {
      const cached = await readOffline(uid!);
      if (typeof navigator !== 'undefined' && navigator.onLine === false && cached.profile) return cached.profile;
      try {
        const profile = await getProfile(uid!);
        if (profile) await updateOffline(uid!, (record) => [{ ...record, profile }, undefined]);
        return profile;
      } catch (error) {
        if (cached.profile) return cached.profile;
        throw error;
      }
    },
    enabled: !!uid,
  });
}

export function useWorkspace(uid: string | undefined) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.workspace(uid ?? 'anon'),
    initialData: () => {
      if (!uid || Platform.OS !== 'web') return undefined;
      const saved = peekOffline(uid);
      return saved?.workspace ? overlayOperations(saved.workspace, saved.operations) : undefined;
    },
    initialDataUpdatedAt: 0,
    // Run the local snapshot lookup even when the browser reports offline.
    networkMode: Platform.OS === 'web' ? 'always' : 'online',
    queryFn: async () => overlayPendingLogs(qc, uid!, Platform.OS === 'web'
      ? await loadOfflineWorkspace(uid!, qc) : await loadNativeWorkspace(uid!)),
    enabled: !!uid,
  });
}

/**
 * Gamification is a SECONDARY, best-effort recompute. It must never turn a
 * successful primary write (log / goals) into a failure — so it runs detached
 * with its own try/catch and only invalidates the profile on success.
 */
export async function syncGamificationSafe(uid: string, qc: QueryClient): Promise<void> {
  try {
    await syncGamification(uid);
    qc.invalidateQueries({ queryKey: qk.profile(uid) });
  } catch (err) {
    // Non-fatal: the log/goals already saved. Surface only in logs.
    console.warn('[gamification] sync failed (non-fatal):', err);
  }
}

/** Web saves locally first; both paths commit the whole horizon atomically on the server. */
export function useSaveGoals(uid: string | undefined, kind: GoalKind, timeframe: Timeframe, refDate: string) {
  const qc = useQueryClient();
  return useMutation({
    // The web mutation writes to the local queue first; TanStack's default
    // online mode would pause it before mutationFn runs and leave Save spinning.
    networkMode: Platform.OS === 'web' ? 'always' : 'online',
    mutationFn: (input: SaveHorizonInput) => Platform.OS === 'web'
      ? queueHorizon(uid!, kind, timeframe, refDate, input, qc) : saveHorizon(input),
    onSuccess: () => {
      if (!uid) return;
      qc.invalidateQueries({ queryKey: qk.workspace(uid) });
      if (Platform.OS !== 'web') void syncGamificationSafe(uid, qc);
    },
  });
}

export function useMoveTask(uid: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: Platform.OS === 'web' ? 'always' : 'online',
    mutationFn: (input: TaskMoveInput) => queueTaskMove(uid!, input, qc),
    onSuccess: () => { if (uid) void qc.invalidateQueries({ queryKey: qk.workspace(uid) }); },
  });
}

export function useSetRestDay(uid: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    networkMode: Platform.OS === 'web' ? 'always' : 'online',
    mutationFn: ({ day, enabled }: { day: string; enabled: boolean }) => {
      const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const requestedAt = new Date().toISOString();
      return Platform.OS === 'web'
        ? queueRestDay(uid!, day, enabled, timeZone, requestedAt, qc)
        : setRestDay(day, enabled, timeZone, requestedAt);
    },
    onSuccess: () => { if (uid) void qc.invalidateQueries({ queryKey: qk.workspace(uid) }); },
  });
}

export function useUpdateNames(uid: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: { firstName: string; lastName?: string; middleName?: string }) =>
      updateProfileNames(uid!, patch),
    onSuccess: () => uid && qc.invalidateQueries({ queryKey: qk.profile(uid) }),
  });
}

import type { DailyLog } from '../domain';
import { toDailyLog, type DailyLogRow } from './mappers';
import { readPages } from './pages';
import { supabase } from './supabase';

export async function listLogsByGoals(goalIds: string[]): Promise<DailyLog[]> {
  const logs = new Map<string, DailyLog>();
  // Bound the URL length even when months of single-use tasks are loaded.
  const batchSize = 100;
  for (let index = 0; index < goalIds.length; index += batchSize) {
    const ids = goalIds.slice(index, index + batchSize);
    const rows = await readPages<DailyLogRow>((from, to) => supabase
      .from('daily_logs').select('*').in('goal_id', ids).order('id').range(from, to));
    for (const row of rows) logs.set(row.id, toDailyLog(row));
  }
  return [...logs.values()];
}

/** Upsert a date's value for a goal. Unique(goal_id, date). */
export async function upsertLog(goalId: string, date: string, value: number): Promise<DailyLog> {
  const { data, error } = await supabase
    .from('daily_logs')
    .upsert({ goal_id: goalId, date, value }, { onConflict: 'goal_id,date' })
    .select('*')
    .single();
  if (error) throw error;
  return toDailyLog(data as DailyLogRow);
}

/** A task's period reset is a single SQL statement, so all dates change together. */
export async function upsertLogs(changes: DailyLog[]): Promise<void> {
  if (!changes.length) return;
  const { error } = await supabase.from('daily_logs').upsert(
    changes.map(({ goalId, date, value, failed }) => ({ goal_id: goalId, date, value, failed: !!failed })),
    { onConflict: 'goal_id,date' },
  );
  if (error) throw error;
}

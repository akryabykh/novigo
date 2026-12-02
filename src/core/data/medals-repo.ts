import type { MedalPeriodResult } from '../../features/statistics/logic';
import { readPages } from './pages';
import { supabase } from './supabase';

export async function finalizeMedalPeriods(timeZone: string): Promise<number> {
  const { data, error } = await supabase.rpc('finalize_medal_periods', { p_time_zone: timeZone });
  if (error) throw error;
  return Number(data ?? 0);
}

export async function listMedalResults(userId: string): Promise<MedalPeriodResult[]> {
  const data = await readPages((from, to) => supabase.from('medal_period_results')
    .select('timeframe,period_start,period_end,completed,perfect,completion_percent,rest_day')
    .eq('user_id', userId)
    .order('period_start', { ascending: true }).order('timeframe').range(from, to));
  return data.map((row) => ({
    timeframe: row.timeframe as MedalPeriodResult['timeframe'],
    periodStart: row.period_start as string,
    periodEnd: row.period_end as string,
    completed: row.completed as boolean,
    perfect: row.perfect as boolean,
    completionPercent: row.completion_percent as number | null,
    restDay: row.rest_day as boolean,
  }));
}

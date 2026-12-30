import type { SupabaseClient } from '@supabase/supabase-js';

export function subscribeToWorkspace(
  client: Pick<SupabaseClient, 'channel' | 'removeChannel'>,
  uid: string,
  refresh: () => void,
  receiveLog?: (row: Record<string, unknown>) => void,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const queueRefresh = () => {
    if (stopped || timer !== undefined) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!stopped) refresh();
    }, 75);
  };

  const channel = client.channel(`workspace:${uid}`);
  for (const event of ['INSERT', 'UPDATE'] as const) {
    // Goal inserts, edits, moves and deletes bump the owner's horizon revision.
    channel.on('postgres_changes', { event, schema: 'public', table: 'horizon_revisions',
      filter: `user_id=eq.${uid}` }, queueRefresh);
    // SELECT policies on daily_logs authorize events through the parent goal.
    channel.on('postgres_changes', { event, schema: 'public', table: 'daily_logs' }, (payload) => {
      if (stopped) return;
      if (payload?.new && receiveLog) receiveLog(payload.new);
      else queueRefresh();
    });
  }
  channel.subscribe((status) => {
    // A snapshot after every successful join covers changes missed offline.
    if (status === 'SUBSCRIBED') queueRefresh();
  });

  return () => {
    stopped = true;
    clearTimeout(timer);
    void client.removeChannel(channel).catch(() => {});
  };
}

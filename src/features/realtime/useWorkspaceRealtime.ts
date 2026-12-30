import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { createWorkspaceRealtimeClient } from '../../core/data/supabase';
import { todayISO } from '../../core/logic';
import type { Workspace } from '../queries';
import { qk } from '../../core/query';
import { applyLog } from '../calendar/log-cache';
import { overlayPendingLogs } from '../calendar/log-writer';
import { overlayOperations } from '../offline/sync';
import { updateOffline } from '../offline/store';
import { subscribeToWorkspace } from './workspace-realtime';

export function useWorkspaceRealtime(uid: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!uid || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const client = createWorkspaceRealtimeClient(uid);
    const refresh = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void qc.invalidateQueries({ queryKey: qk.workspace(uid), exact: true });
      void qc.invalidateQueries({ queryKey: qk.recoveries(uid) });
      void qc.invalidateQueries({ queryKey: qk.medals(uid) });
    };
    let stopped = false;
    const unsubscribe = subscribeToWorkspace(client, uid, refresh, (row) => {
      const { goal_id: goalId, date } = row;
      const value = Number(row.value);
      if (typeof goalId !== 'string' || typeof date !== 'string' || !Number.isFinite(value)) return refresh();
      const change = { goalId, date, value, failed: row.failed === true };
      void updateOffline<Workspace | false | null>(uid, (record) => {
        const ws = record.workspace;
        if (!ws?.goals.some((goal) => goal.id === goalId)) return [record, null];
        const old = ws.logs.find((log) => log.goalId === goalId && log.date === date);
        if (old?.value === value && !!old.failed === change.failed) return [record, false];
        const workspace = applyLog(ws, change);
        return [{ ...record, workspace }, overlayOperations(workspace, record.operations)];
      }).then((snapshot) => {
        if (stopped || snapshot === false) return;
        if (!snapshot) return refresh();
        qc.setQueryData(qk.workspace(uid), overlayPendingLogs(qc, uid, snapshot));
        if (date < todayISO()) {
          void qc.invalidateQueries({ queryKey: qk.recoveries(uid) });
          void qc.invalidateQueries({ queryKey: qk.medals(uid) });
        }
      }).catch(() => { if (!stopped) refresh(); });
    });
    return () => { stopped = true; unsubscribe(); };
  }, [uid, qc]);
}

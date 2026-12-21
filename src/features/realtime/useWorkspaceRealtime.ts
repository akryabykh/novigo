import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { createWorkspaceRealtimeClient } from '../../core/data/supabase';
import { qk } from '../../core/query';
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
    return subscribeToWorkspace(client, uid, refresh);
  }, [uid, qc]);
}

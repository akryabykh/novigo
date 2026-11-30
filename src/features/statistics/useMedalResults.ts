import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';

import { listMedalResults } from '../../core/data/medals-repo';
import { qk } from '../../core/query';
import type { MedalPeriodResult } from './logic';

async function cachedResults(uid: string): Promise<MedalPeriodResult[] | null> {
  const key = `novigo.medals.${uid}`;
  const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
  const readCache = async () => {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) as MedalPeriodResult[] : undefined;
  };
  if (offline()) return await readCache() ?? null;
  try {
    const results = await listMedalResults(uid);
    await AsyncStorage.setItem(key, JSON.stringify(results));
    return results;
  } catch (error) {
    if (offline()) {
      const results = await readCache();
      if (results) return results;
    }
    throw error;
  }
}

export function useMedalResults(uid: string | undefined, enabled = true) {
  return useQuery({
    queryKey: qk.medals(uid ?? 'anon'),
    queryFn: () => cachedResults(uid!),
    networkMode: 'always',
    enabled: !!uid && enabled,
  });
}

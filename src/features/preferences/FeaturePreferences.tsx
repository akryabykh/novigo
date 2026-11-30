import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { useAuth } from '../auth/auth-provider';

export type FeatureTab = 'tasks' | 'family' | 'goals' | 'counter' | 'stopwatch';
export type AvailableTab = 'goals' | 'tasks' | 'counter';
export type UpcomingTab = Exclude<FeatureTab, AvailableTab>;
export const FEATURE_TABS: AvailableTab[] = ['goals', 'tasks', 'counter'];
export const UPCOMING_TABS: UpcomingTab[] = ['family', 'stopwatch'];
export function isAvailableTab(tab: unknown): tab is AvailableTab {
  return FEATURE_TABS.some((feature) => feature === tab);
}
export function isComingSoon(tab: FeatureTab) {
  return UPCOMING_TABS.some((feature) => feature === tab);
}
export const FEATURE_TAB_LABELS: Record<FeatureTab, string> = {
  tasks: 'Задачи', family: 'Семья', goals: 'Привычки', counter: 'Счётчик', stopwatch: 'Секундомер',
};

type Preferences = { tabs: FeatureTab[] };
const DEFAULTS: Preferences = { tabs: ['goals', 'tasks'] };

export function parseFeaturePreferences(raw: string | null): Preferences {
  if (!raw) return DEFAULTS;
  try {
    const stored = JSON.parse(raw) as { tabs?: unknown; showGoals?: unknown; version?: unknown };
    if (Array.isArray(stored.tabs)) {
      // Drop the previous automatic layout, but keep available shortcuts in custom layouts.
      const oldLayout = stored.tabs.join(',');
      if (stored.version == null && (oldLayout === 'tasks,family,counter' ||
        oldLayout === 'tasks,counter')) return DEFAULTS;
      const tabs = stored.tabs.filter((tab, index, all): tab is FeatureTab =>
        isAvailableTab(tab) && all.indexOf(tab) === index).slice(0, 3);
      if (tabs.length) return { tabs };
    }
    // Migrate the previous Goals toggle without hiding the existing tools.
    return stored.showGoals === true ? { tabs: ['tasks', 'goals', 'counter'] } : DEFAULTS;
  } catch { return DEFAULTS; }
}

export function launchTab(tabs: FeatureTab[]): AvailableTab {
  return tabs.includes('tasks') ? 'tasks' : tabs.find(isAvailableTab) ?? 'tasks';
}
const Context = createContext<{
  preferences: Preferences;
  ready: boolean;
  save: (next: Preferences) => Promise<void>;
} | null>(null);

export function FeaturePreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const uid = user?.id;
  const [loaded, setLoaded] = useState<{ uid: string; preferences: Preferences } | null>(null);
  const preferences = loaded && loaded.uid === uid ? loaded.preferences : DEFAULTS;
  const ready = !uid || loaded?.uid === uid;

  useEffect(() => {
    let active = true;
    if (!uid) return;
    AsyncStorage.getItem(`novigo.preferences.${uid}`)
      .then((raw) => {
        if (!active) return;
        setLoaded({ uid, preferences: parseFeaturePreferences(raw) });
      })
      .catch(() => { if (active) setLoaded({ uid, preferences: DEFAULTS }); });
    return () => { active = false; };
  }, [uid]);

  const save = async (next: Preferences) => {
    if (!uid) throw new Error('Войди в аккаунт');
    const tabs = next.tabs;
    if (tabs.length < 1 || tabs.length > 3 || new Set(tabs).size !== tabs.length ||
      tabs.some((tab) => !isAvailableTab(tab))) {
      throw new Error('Выбери от одного до трёх разделов');
    }
    const merged = { tabs: [...tabs] };
    await AsyncStorage.setItem(`novigo.preferences.${uid}`, JSON.stringify({ ...merged, version: 3 }));
    setLoaded({ uid, preferences: merged });
  };

  return <Context.Provider value={{ preferences, ready, save }}>{children}</Context.Provider>;
}

export function useFeaturePreferences() {
  const value = useContext(Context);
  if (!value) throw new Error('FeaturePreferencesProvider is missing');
  return value;
}

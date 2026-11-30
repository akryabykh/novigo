import { Tabs } from 'expo-router';
import { Platform } from 'react-native';

import { CounterIcon, ListIcon, TargetIcon, UserIcon } from '../../../ui/components';
import { FEATURE_TABS, FEATURE_TAB_LABELS, isAvailableTab, launchTab, useFeaturePreferences } from '../../../features/preferences/FeaturePreferences';
import { radius, spacing, typography } from '../../../ui/theme';
import { useColors } from '../../../ui/theme-provider';

export default function TabsLayout() {
  const c = useColors();
  const { preferences } = useFeaturePreferences();
  const routes = {
    tasks: 'tasks', goals: 'index', counter: 'counter',
  };
  const icons = { tasks: ListIcon, goals: TargetIcon, counter: CounterIcon };
  const visible = preferences.tabs.filter(isAvailableTab);
  const hidden = FEATURE_TABS.filter((tab) => !visible.includes(tab));
  return (
    <Tabs
      initialRouteName={routes[launchTab(visible)]}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textFaint,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: radius.xl,
          marginHorizontal: spacing.md,
          marginBottom: spacing.sm,
          height: Platform.OS === 'web' ? 70 : undefined,
          paddingTop: spacing.xs,
          paddingBottom: Platform.OS === 'web' ? spacing.xs : undefined,
        },
        tabBarActiveBackgroundColor: c.accentSoft,
        tabBarItemStyle: { borderRadius: radius.md, marginHorizontal: 3, overflow: 'hidden' },
        tabBarLabelStyle: { fontFamily: typography.medium, fontSize: 11, lineHeight: 16 },
      }}>
      {visible.map((tab) => {
        const Icon = icons[tab];
        return <Tabs.Screen key={tab} name={routes[tab]} options={{
          title: FEATURE_TAB_LABELS[tab],
          tabBarIcon: ({ color }) => <Icon color={color as string} size={24} />,
        }} />;
      })}
      {hidden.map((tab) => <Tabs.Screen key={tab} name={routes[tab]} options={{ title: FEATURE_TAB_LABELS[tab], href: null }} />)}
      <Tabs.Screen name="family" options={{ href: null }} />
      <Tabs.Screen name="stopwatch" options={{ href: null }} />
      <Tabs.Screen name="statistics" options={{ title: 'Статистика', href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Профиль',
          tabBarIcon: ({ color }) => <UserIcon color={color as string} size={24} />,
        }}
      />
    </Tabs>
  );
}

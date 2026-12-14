import { Tabs, useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChartIcon, ListIcon, TargetIcon, Text, UserIcon } from '../../../ui/components';
import { useDesktopPlanner } from '../../../features/calendar/useDesktopPlanner';
import { radius, shadow, spacing, typography } from '../../../ui/theme';
import { useColors } from '../../../ui/theme-provider';

const tabBarItemStyle = { borderRadius: radius.md, marginHorizontal: 3, overflow: 'hidden' as const };

const PLANNER_TABS = {
  tasks: { title: 'Задачи', path: '/(app)/(tabs)/tasks', Icon: ListIcon },
  goals: { title: 'Цели', path: '/(app)/(tabs)', Icon: TargetIcon },
} as const;

export default function TabsLayout() {
  const c = useColors();
  const desktop = useDesktopPlanner();
  const router = useRouter();
  const pathname = usePathname();
  const { bottom } = useSafeAreaInsets();
  const safeBottom = Platform.OS === 'web' ? 0 : bottom;
  const tabBarHeight = 70 + safeBottom;
  const [choosing, setChoosing] = useState(false);
  const { section } = useGlobalSearchParams<{ section?: string }>();
  const listSection = pathname === '/' ? 'goals' : pathname === '/tasks' ? 'tasks' : undefined;
  const viewingStats = pathname === '/statistics';
  const activeSection = viewingStats ? (section === 'tasks' ? 'tasks' : 'goals') : listSection ?? 'tasks';
  const { title, Icon: PlannerIcon } = PLANNER_TABS[activeSection];

  return (
    <>
      {desktop ? (
        <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderColor: c.border }}>
          <View style={{ width: '100%', maxWidth: 1200, alignSelf: 'center', paddingHorizontal: spacing.xl,
            paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            {[
              { label: 'Планирование', Icon: ListIcon, selected: !!listSection,
                open: () => router.navigate(PLANNER_TABS[activeSection].path) },
              { label: 'Статистика', Icon: ChartIcon, selected: viewingStats,
                open: () => router.navigate({ pathname: '/(app)/(tabs)/statistics', params: { section: activeSection } }) },
              { label: 'Профиль', Icon: UserIcon, selected: pathname === '/profile',
                open: () => router.navigate('/(app)/(tabs)/profile') },
            ].map(({ label, Icon, selected, open }) => (
              <Pressable key={label} accessibilityRole="button" accessibilityState={{ selected }} onPress={open}
                style={({ pressed }) => ({
                  flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 36,
                  paddingHorizontal: spacing.md, borderRadius: radius.md,
                  backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                })}>
                <Icon size={18} color={selected ? c.accent : c.textMuted} />
                <Text variant="label" tone={selected ? 'accent' : 'muted'}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <Tabs initialRouteName="tasks" screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textFaint,
        tabBarStyle: desktop ? { display: 'none' } : {
          backgroundColor: c.surface, borderColor: c.border, borderWidth: 1,
          borderRadius: radius.xl, marginHorizontal: spacing.md, marginBottom: spacing.sm,
          height: tabBarHeight, paddingTop: spacing.xs, paddingBottom: spacing.xs + safeBottom,
        },
        tabBarActiveBackgroundColor: c.accentSoft,
        tabBarItemStyle,
        tabBarLabelStyle: { fontFamily: typography.medium, fontSize: 11, lineHeight: 16 },
      }}>
        <Tabs.Screen name="tasks" listeners={{
          tabPress: (event) => {
            event.preventDefault();
            if (viewingStats) router.navigate(PLANNER_TABS[activeSection].path);
            else setChoosing(true);
          },
        }} options={{
          title,
          tabBarAccessibilityLabel: viewingStats ? `Открыть раздел «${title}»` : `${title}. Выбрать раздел`,
          tabBarItemStyle: { ...tabBarItemStyle, backgroundColor: listSection === 'goals' ? c.accentSoft : undefined },
          tabBarIcon: ({ color }) => <PlannerIcon color={listSection === 'goals' ? c.accent : color as string} size={24} />,
        }} />
        <Tabs.Screen name="statistics" listeners={{
          tabPress: (event) => {
            if (!listSection) return;
            event.preventDefault();
            router.navigate({ pathname: '/(app)/(tabs)/statistics', params: { section: listSection } });
          },
        }} options={{
          title: 'Статистика',
          tabBarIcon: ({ color }) => <ChartIcon color={color as string} size={24} />,
        }} />
        <Tabs.Screen name="profile" options={{
          title: 'Профиль',
          tabBarIcon: ({ color }) => <UserIcon color={color as string} size={24} />,
        }} />
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen name="counter" options={{ href: null }} />
        <Tabs.Screen name="family" options={{ href: null }} />
        <Tabs.Screen name="stopwatch" options={{ href: null }} />
      </Tabs>
      {choosing && !desktop ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setChoosing(false)}>
          <View style={StyleSheet.absoluteFill}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Закрыть меню"
              onPress={() => setChoosing(false)} />
            <View accessibilityViewIsModal style={{
              position: 'absolute', bottom: tabBarHeight + spacing.md, left: spacing.md + 3,
              flexDirection: 'row', backgroundColor: c.surface, borderColor: c.border,
              borderWidth: 1, borderRadius: radius.lg, padding: spacing.xs, gap: spacing.xs, ...shadow.card,
            }}>
              {Object.entries(PLANNER_TABS).map(([key, { title, path, Icon }]) => {
                const selected = key === listSection;
                return <Pressable key={path} accessibilityRole="button" accessibilityLabel={title}
                  accessibilityState={{ selected }}
                  onPress={() => { setChoosing(false); router.navigate(path); }}
                  style={({ pressed }) => ({
                    width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
                    borderRadius: radius.sm,
                    backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                  })}>
                  <Icon size={24} color={selected ? c.accent : c.textMuted} />
                </Pressable>;
              })}
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

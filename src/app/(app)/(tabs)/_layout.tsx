import { Tabs, usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChartIcon, CheckIcon, ListIcon, TargetIcon, Text, UserIcon } from '../../../ui/components';
import { radius, shadow, spacing, typography } from '../../../ui/theme';
import { useColors } from '../../../ui/theme-provider';

export default function TabsLayout() {
  const c = useColors();
  const router = useRouter();
  const pathname = usePathname();
  const { bottom } = useSafeAreaInsets();
  const safeBottom = Platform.OS === 'web' ? 0 : bottom;
  const tabBarHeight = 70 + safeBottom;
  const [choosing, setChoosing] = useState(false);
  const viewingGoals = pathname === '/';

  return (
    <>
      <Tabs initialRouteName="tasks" screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.textFaint,
        tabBarStyle: {
          backgroundColor: c.surface, borderColor: c.border, borderWidth: 1,
          borderRadius: radius.xl, marginHorizontal: spacing.md, marginBottom: spacing.sm,
          height: tabBarHeight, paddingTop: spacing.xs, paddingBottom: spacing.xs + safeBottom,
        },
        tabBarActiveBackgroundColor: c.accentSoft,
        tabBarItemStyle: { borderRadius: radius.md, marginHorizontal: 3, overflow: 'hidden' },
        tabBarLabelStyle: { fontFamily: typography.medium, fontSize: 11, lineHeight: 16 },
      }}>
        <Tabs.Screen name="tasks" listeners={{
          tabPress: (event) => { event.preventDefault(); setChoosing(true); },
        }} options={{
          title: 'Задачи',
          tabBarInactiveTintColor: viewingGoals ? c.accent : c.textFaint,
          tabBarInactiveBackgroundColor: viewingGoals ? c.accentSoft : undefined,
          tabBarIcon: ({ color }) => <ListIcon color={color as string} size={24} />,
        }} />
        <Tabs.Screen name="statistics" options={{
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
      {choosing ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setChoosing(false)}>
          <View style={StyleSheet.absoluteFill}>
            <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Закрыть меню"
              onPress={() => setChoosing(false)} />
            <View accessibilityViewIsModal style={{
              position: 'absolute', bottom: tabBarHeight + spacing.md, left: spacing.md + 3, width: 158,
              backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: radius.lg,
              padding: spacing.xs, gap: spacing.xs, ...shadow.card,
            }}>
              {[
                { title: 'Задачи', path: '/(app)/(tabs)/tasks', selected: pathname === '/tasks', Icon: ListIcon },
                { title: 'Цели', path: '/(app)/(tabs)', selected: viewingGoals, Icon: TargetIcon },
              ].map(({ title, path, selected, Icon }) => (
                <Pressable key={path} accessibilityRole="button" accessibilityState={{ selected }}
                  onPress={() => { setChoosing(false); router.navigate(path); }}
                  style={({ pressed }) => ({
                    flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: spacing.sm,
                    paddingHorizontal: spacing.sm, borderRadius: radius.sm,
                    backgroundColor: selected ? c.accentSoft : pressed ? c.surfaceAlt : c.surface,
                  })}>
                  <Icon size={18} color={selected ? c.accent : c.textMuted} />
                  <Text variant="label" style={{ flex: 1 }} tone={selected ? 'accent' : undefined}>{title}</Text>
                  {selected ? <CheckIcon size={14} color={c.accent} /> : null}
                </Pressable>
              ))}
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

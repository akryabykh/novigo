import { Tabs, usePathname, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';

import { Button, ChartIcon, ListIcon, UserIcon } from '../../../ui/components';
import { BottomSheet } from '../../../ui/components/BottomSheet';
import { radius, spacing, typography } from '../../../ui/theme';
import { useColors } from '../../../ui/theme-provider';

export default function TabsLayout() {
  const c = useColors();
  const router = useRouter();
  const pathname = usePathname();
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
          height: Platform.OS === 'web' ? 70 : undefined, paddingTop: spacing.xs,
          paddingBottom: Platform.OS === 'web' ? spacing.xs : undefined,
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
        <BottomSheet title="Что открыть?" onClose={() => setChoosing(false)}>
          <Button title="Задачи" variant={viewingGoals ? 'secondary' : 'primary'}
            onPress={() => { setChoosing(false); router.navigate('/(app)/(tabs)/tasks'); }} />
          <Button title="Цели" variant={viewingGoals ? 'primary' : 'secondary'}
            onPress={() => { setChoosing(false); router.navigate('/(app)/(tabs)'); }} />
        </BottomSheet>
      ) : null}
    </>
  );
}

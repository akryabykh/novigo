import { View } from 'react-native';

import type { DailyLog, Goal } from '../../core/domain';
import { goalCurrent, goalsForScope, isHabitScheduledOn } from '../../core/logic';
import { Text } from '../../ui/components';
import { radius, spacing } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';

export function DaySummary({ date, goals, logs, restDay }: {
  date: string;
  goals: Goal[];
  logs: DailyLog[];
  restDay: boolean;
}) {
  const c = useColors();
  const daily = goalsForScope(goals, 'day', date);
  const habits = daily.filter((goal) => goal.kind === 'goal' &&
    (isHabitScheduledOn(goal, date) || goalCurrent(goal, logs, date) > 0));
  const tasks = daily.filter((goal) => goal.kind === 'task');
  const done = (items: Goal[]) => items.filter((goal) => goalCurrent(goal, logs, date) >= goal.target).length;

  return (
    <View style={{ padding: spacing.md, gap: spacing.xs, borderRadius: radius.md, backgroundColor: c.surfaceAlt }}>
      <Text variant="label">Итог дня</Text>
      <Text variant="caption" tone="muted">
        Цели {done(habits)}/{habits.length} · Задачи {done(tasks)}/{tasks.length}{restDay ? ' · Выходной' : ''}
      </Text>
    </View>
  );
}

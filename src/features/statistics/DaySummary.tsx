import { View } from 'react-native';

import type { DailyLog, Goal } from '../../core/domain';
import { goalCurrent, goalsForScope, isHabitScheduledOn } from '../../core/logic';
import { Text } from '../../ui/components';
import { radius, spacing } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { nextDailyMedal } from './logic';
import { useMedalResults } from './useMedalResults';

const medalLabels = { bronze: 'бронзы', silver: 'серебра', gold: 'золота' };
const dayWord = (n: number) => n % 100 >= 11 && n % 100 <= 14 ? 'дней'
  : n % 10 === 1 ? 'день' : n % 10 >= 2 && n % 10 <= 4 ? 'дня' : 'дней';

export function DaySummary({ uid, today, date, goals, logs, restDay }: {
  uid: string | undefined;
  today: string;
  date: string;
  goals: Goal[];
  logs: DailyLog[];
  restDay: boolean;
}) {
  const c = useColors();
  const { data: results } = useMedalResults(uid, date === today);
  const daily = goalsForScope(goals, 'day', date);
  const habits = daily.filter((goal) => goal.kind === 'goal' &&
    (isHabitScheduledOn(goal, date) || goalCurrent(goal, logs, date) > 0));
  const tasks = daily.filter((goal) => goal.kind === 'task');
  const done = (items: Goal[]) => items.filter((goal) => goalCurrent(goal, logs, date) >= goal.target).length;
  const medal = results && date === today ? nextDailyMedal(results, today) : undefined;

  return (
    <View style={{ padding: spacing.md, gap: spacing.xs, borderRadius: radius.md, backgroundColor: c.surfaceAlt }}>
      <Text variant="label">Итог дня</Text>
      <Text variant="caption" tone="muted">
        Привычки {done(habits)}/{habits.length} · Задачи {done(tasks)}/{tasks.length}{restDay ? ' · Выходной' : ''}
      </Text>
      {medal ? <Text variant="caption" tone="accent">
        До {medalLabels[medal.tier]} за задачи ещё {medal.remaining} {dayWord(medal.remaining)} серии
      </Text> : null}
    </View>
  );
}

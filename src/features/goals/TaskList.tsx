import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { DailyLog, Goal } from '../../core/domain';
import { Input, SegmentedControl, Text } from '../../ui/components';
import { BottomSheet } from '../../ui/components/BottomSheet';
import { spacing, timeframeColor, timeframeLabel } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { periodTitle } from '../calendar/format';
import { isTaskDone, taskGroups } from './task-row-logic';
import { taskTagLabel } from './task-tags';

const ranges = [
  { label: '7 дней', value: '7' },
  { label: '30 дней', value: '30' },
  { label: 'Все даты', value: 'all' },
] as const;

type Range = typeof ranges[number]['value'];

export function TaskList({ tasks, logs, today, desktop, onOpen, onClose }: {
  tasks: Goal[];
  logs: DailyLog[];
  today: string;
  desktop: boolean;
  onOpen: (task: Goal) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<Range>('30');
  const groups = useMemo(() => taskGroups(tasks, today, range, query), [tasks, today, range, query]);
  return (
    <BottomSheet desktop={desktop} title="Список задач" onClose={onClose}>
      <Input value={query} placeholder="Найти задачу" accessibilityLabel="Поиск по названию"
        clearButtonMode="while-editing" returnKeyType="search" onChangeText={(text) => {
          if (!!text.trim() !== !!query.trim()) setRange(text.trim() ? 'all' : '30');
          setQuery(text);
        }} />
      <SegmentedControl segments={ranges} value={range} onChange={setRange} />
      {!groups.length ? <Text tone="muted">{query.trim() ? 'Задачи не найдены' : 'На этот период задач нет'}</Text> : null}
      {groups.map((group) => {
        const { timeframe, startDate } = group[0];
        const label = periodTitle(timeframe, startDate, today);
        const year = timeframe === 'week' && startDate.slice(0, 4) !== today.slice(0, 4) ? ' ' + startDate.slice(0, 4) : '';
        return (
          <View key={startDate + timeframe}>
            <Text variant="label" style={{ color: timeframeColor[timeframe] }}>
              {timeframeLabel[timeframe]} · {label}{year}
            </Text>
            {group.map((task) => {
              const done = isTaskDone(task, logs, task.startDate);
              const tag = taskTagLabel(task.tag);
              return (
                <Pressable key={task.id} accessibilityRole="button" onPress={() => onOpen(task)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
                    minHeight: 48, paddingVertical: spacing.sm, borderBottomWidth: 1, borderColor: c.border,
                    opacity: pressed ? 0.6 : 1 })}>
                  <Text tone={done ? 'accent' : 'muted'}>{done ? '✓' : '○'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text tone={done ? 'muted' : 'default'}>{task.title}</Text>
                    {tag ? <Text variant="caption" tone="muted">{tag}</Text> : null}
                  </View>
                  <Text tone="muted">›</Text>
                </Pressable>
              );
            })}
          </View>
        );
      })}
    </BottomSheet>
  );
}

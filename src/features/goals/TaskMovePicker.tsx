import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { Goal, Timeframe } from '../../core/domain';
import { endOfMonth, endOfWeek, enumerateDates, periodRange, startOfMonth, startOfWeek } from '../../core/logic';
import { Button, Text } from '../../ui/components';
import { radius, spacing, timeframeLabel } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { addMonths, dayNum, periodTitle, WEEKDAYS_SHORT } from '../calendar/format';
import type { TaskMoveInput } from '../offline/sync';
import { nextTaskPeriod, taskMoveDates } from './task-move';

export function TaskMovePicker({ task, today, saving, onMove }: {
  task: Goal;
  today: string;
  saving: boolean;
  onMove: (input: TaskMoveInput) => void;
}) {
  const c = useColors();
  const [to, setTo] = useState<Timeframe>(task.timeframe);
  const initialDate = nextTaskPeriod(task.timeframe, task.startDate).startDate;
  const [selected, setSelected] = useState(initialDate);
  const [page, setPage] = useState(startOfMonth(initialDate));
  const options: Timeframe[] = task.timeframe === 'month' ? ['month'] : ['day', 'week'];
  const allowed = (date: string) => {
    const range = periodRange(to, date);
    return range.end >= today && (to !== task.timeframe || range.start !== periodRange(to, task.startDate).start);
  };
  const changeType = (type: Timeframe) => {
    setTo(type);
    const date = type === task.timeframe ? initialDate : today;
    setSelected(taskMoveDates(type, date).startDate);
    setPage(startOfMonth(date));
  };

  const dates = to === 'month'
    ? Array.from({ length: 12 }, (_, i) => addMonths(`${page.slice(0, 4)}-01-01`, i))
    : enumerateDates(startOfWeek(page), endOfWeek(endOfMonth(page)))
      .filter((_, i) => to === 'day' || i % 7 === 0);
  const columns = to === 'day' ? 7 : to === 'month' ? 3 : 1;
  const pageStep = to === 'month' ? 12 : 1;

  return (
    <View style={{ gap: spacing.sm }}>
      {options.length > 1 ? <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {options.map((type) => <Pressable key={type} accessibilityRole="button"
          accessibilityState={{ selected: type === to, disabled: saving }} disabled={saving}
          onPress={() => changeType(type)} style={{ flex: 1, padding: spacing.sm, borderRadius: radius.md,
            alignItems: 'center', backgroundColor: type === to ? c.accentSoft : c.surfaceAlt }}>
          <Text variant="label" tone={type === to ? 'accent' : 'muted'}>{timeframeLabel[type]}</Text>
        </Pressable>)}
      </View> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Предыдущий календарный период" disabled={saving}
          onPress={() => setPage(addMonths(page, -pageStep))} style={{ padding: spacing.md }}>
          <Text variant="heading">‹</Text>
        </Pressable>
        <Text variant="label">{to === 'month' ? page.slice(0, 4)
          : `${periodTitle('month', page, page)} ${page.slice(0, 4)}`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Следующий календарный период" disabled={saving}
          onPress={() => setPage(addMonths(page, pageStep))} style={{ padding: spacing.md }}>
          <Text variant="heading">›</Text>
        </Pressable>
      </View>
      {to === 'day' ? <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS_SHORT.map((day) => <Text key={day} variant="caption" tone="muted"
          style={{ flex: 1, textAlign: 'center' }}>{day}</Text>)}
      </View> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {dates.map((date) => {
          const active = selected === date && allowed(date);
          const disabled = saving || !allowed(date);
          return <View key={date} style={{ width: `${100 / columns}%`, padding: 2 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={periodTitle(to, date, today)}
              accessibilityState={{ disabled, selected: active }} disabled={disabled} onPress={() => setSelected(date)}
              style={{ minHeight: 36, alignItems: 'center', justifyContent: 'center',
                borderRadius: radius.sm, backgroundColor: active ? c.accentSoft : c.surfaceAlt,
                opacity: disabled ? 0.4 : 1 }}>
              <Text variant="caption" tone={active ? 'accent' : 'default'}>
                {to === 'day' ? dayNum(date) : periodTitle(to, date, to === 'month' ? date : today)}
              </Text>
            </Pressable>
          </View>;
        })}
      </View>
      <Text variant="caption" tone="muted">Новый период · {periodTitle(to, selected, today)}</Text>
      <Text variant="caption" tone="muted">Отметка выполнения будет сброшена.</Text>
      <Button title="Перенести задачу" size="md" loading={saving} disabled={!allowed(selected)}
        onPress={() => {
          if (allowed(selected)) onMove({ taskId: task.id, from: task.timeframe, to, ...taskMoveDates(to, selected) });
        }} />
    </View>
  );
}

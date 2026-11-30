import * as Haptics from 'expo-haptics';
import { Platform, Pressable, View } from 'react-native';

import type { DailyLog, Goal } from '../../core/domain';
import { canLogOn, goalCardProgress, goalCurrent, goalMaxOnDate, goalOnDate } from '../../core/logic';
import { WEEKDAYS_SHORT } from '../calendar/format';
import { CheckIcon, PlusIcon, ProgressBar, TargetIcon, Text, TrashIcon } from '../../ui/components';
import { habitCompleteSurface, radius, spacing, timeframeColor, timeframeSoft, timeframeSoftDark } from '../../ui/theme';
import { useColors, useTheme } from '../../ui/theme-provider';

function scheduleLabel(goal: Goal): string {
  if (goal.timeframe === 'week') return 'Каждую неделю';
  if (goal.timeframe === 'month') return 'Каждый месяц';
  if (goal.weekdayMask == null || goal.weekdayMask === 127) return 'Каждый день';
  return WEEKDAYS_SHORT.filter((_, index) => (goal.weekdayMask! & (1 << index)) !== 0).join(', ');
}

const formatProgress = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 3 });

export function GoalRow({ goal, logs, date, onSave, onDelete, readOnly }: {
  goal: Goal;
  logs: DailyLog[];
  date: string;
  onSave?: (goalId: string, dateValue: number) => void;
  onDelete?: () => void;
  readOnly?: boolean;
}) {
  const c = useColors();
  const { scheme } = useTheme();
  const color = timeframeColor[goal.timeframe];
  const tint = (scheme === 'dark' ? timeframeSoftDark : timeframeSoft)[goal.timeframe];
  const logged = goalOnDate(goal, logs, date);
  const current = goalCurrent(goal, logs, date);
  const remainingOnDate = goalMaxOnDate(goal, logs, date);
  const progress = goalCardProgress(goal, logs, date);
  const done = current >= goal.target;
  const writable = !readOnly && !!onSave;

  const setValue = (value: number) => {
    if (!writable || !canLogOn(goal, date)) return;
    const next = Math.max(0, Math.min(Number(value.toPrecision(15)), remainingOnDate));
    if (next === logged) return;
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    onSave?.(goal.id, next);
  };

  return (
    <View style={{ minHeight: 98, padding: spacing.md, gap: spacing.sm, borderRadius: radius.xl,
      backgroundColor: done ? habitCompleteSurface[scheme] : tint, borderWidth: 1, borderColor: done ? color : 'transparent' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ width: 34, height: 34, borderRadius: radius.md, backgroundColor: c.surface,
          alignItems: 'center', justifyContent: 'center' }}>
          <TargetIcon size={19} color={scheme === 'dark' ? color : c.accentStrong} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="label" numberOfLines={2}>{goal.title}</Text>
          <Text variant="caption" tone="muted">
            {scheduleLabel(goal)} · {formatProgress(current)}/{formatProgress(goal.target)}{goal.unit ? ` ${goal.unit}` : ''}
          </Text>
        </View>
        {writable ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Уменьшить прогресс: ${goal.title}`}
            disabled={logged <= 0} onPress={() => setValue(logged - 1)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: logged > 0 ? 1 : 0.28 }}>
            <Text variant="heading">−</Text>
          </Pressable>
        ) : null}
        {writable || done ? (
          <Pressable accessibilityRole="button" accessibilityLabel={done ? 'Выполнено' : `Отметить: ${goal.title}`}
            disabled={done || !writable} onPress={() => setValue(logged + 1)}
            style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.full,
              alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface,
              borderColor: color, borderWidth: 2, opacity: pressed ? 0.7 : 1 })}>
            {done ? <CheckIcon size={25} color={scheme === 'dark' ? color : c.accentStrong} strokeWidth={3} />
              : <PlusIcon size={24} color={c.text} />}
          </Pressable>
        ) : null}
        {onDelete ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Удалить привычку: ${goal.title}`}
            onPress={onDelete} hitSlop={5} style={{ padding: spacing.xs }}>
            <TrashIcon size={17} color={c.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <ProgressBar progress={progress} color={color} />
    </View>
  );
}

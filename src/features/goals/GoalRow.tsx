import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import type { DailyLog, Goal } from '../../core/domain';
import { canLogOn, goalCardProgress, goalCurrent, goalMaxOnDate, goalOnDate } from '../../core/logic';
import { Button, Card, CheckIcon, Input, PlusIcon, ProgressRing, Text } from '../../ui/components';
import { BottomSheet } from '../../ui/components/BottomSheet';
import { radius, spacing, timeframeColor, timeframeSoft, timeframeSoftDark } from '../../ui/theme';
import { useColors, useTheme } from '../../ui/theme-provider';
import { WEEKDAYS_SHORT } from '../calendar/format';
import { parseDecimal } from './editor-validation';

function scheduleLabel(goal: Goal): string {
  if (goal.timeframe === 'week') return 'Каждую неделю';
  if (goal.timeframe === 'month') return 'Каждый месяц';
  if (goal.weekdayMask == null || goal.weekdayMask === 127) return 'Каждый день';
  return WEEKDAYS_SHORT.filter((_, index) => (goal.weekdayMask! & (1 << index)) !== 0).join(', ');
}

const formatProgress = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 6 });
const round = (value: number) => Number(value.toPrecision(15));

export function GoalRow({ goal, logs, date, onSave, onDelete, onEdit, readOnly }: {
  goal: Goal;
  logs: DailyLog[];
  date: string;
  onSave?: (goalId: string, dateValue: number) => void;
  onDelete?: () => void;
  onEdit?: () => void;
  readOnly?: boolean;
}) {
  const c = useColors();
  const { scheme } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const color = timeframeColor[goal.timeframe];
  const tint = (scheme === 'dark' ? timeframeSoftDark : timeframeSoft)[goal.timeframe];
  const logged = goalOnDate(goal, logs, date);
  const current = round(goalCurrent(goal, logs, date));
  const maximum = round(goalMaxOnDate(goal, logs, date));
  const progress = goalCardProgress(goal, logs, date);
  const done = current >= goal.target;
  const writable = !readOnly && !!onSave;
  const unit = goal.unit ? ` ${goal.unit}` : '';
  const amount = `${formatProgress(current)}/${formatProgress(goal.target)}${unit}`;
  const setValue = (value: number) => {
    if (!writable || !canLogOn(goal, date) || !Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(round(value), maximum));
    if (next === logged) return;
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    onSave?.(goal.id, next);
  };
  const close = () => setDraft(null);

  return (
    <>
      <Card padded={false} style={{ overflow: 'hidden' }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0,
          width: `${progress * 100}%`, backgroundColor: tint }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.lg }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Настройки цели: ${goal.title}`}
            accessibilityHint={amount} onPress={() => setDraft(String(logged).replace('.', ','))}
            style={{ flex: 1, minHeight: 66, paddingLeft: spacing.lg, paddingVertical: spacing.md,
              flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Text style={{ fontSize: 21 }}>{goal.emoji || '🎯'}</Text>
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="label" numberOfLines={2}>{goal.title}</Text>
              <Text variant="caption" tone="muted">{scheduleLabel(goal)} · {amount}</Text>
            </View>
          </Pressable>
          {done ? (
            <View accessibilityLabel="Цель выполнена" style={{ width: 44, alignItems: 'center' }}>
              <CheckIcon color={color} size={23} />
            </View>
          ) : writable ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Прибавить прогресс: ${goal.title}`}
              onPress={() => setValue(logged + (goal.step ?? 1))}
              style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.full,
                alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft, opacity: pressed ? 0.7 : 1 })}>
              <PlusIcon color={c.accentStrong} size={22} />
            </Pressable>
          ) : null}
        </View>
      </Card>
      {draft !== null ? (
        <BottomSheet title={`${goal.emoji || '🎯'} ${goal.title}`} onClose={close}>
          <View style={{ alignItems: 'center', gap: spacing.sm }}>
            <ProgressRing progress={progress} color={color} size={130} />
            <Text variant="label" tone="muted">{scheduleLabel(goal)} · {amount}</Text>
          </View>
          {writable ? <>
            <Input label={goal.timeframe === 'day' ? 'Значение за день' : 'Вклад этого дня'} value={draft}
              onChangeText={setDraft} keyboardType="decimal-pad" />
            <Button title="Сохранить отметку" disabled={!Number.isFinite(parseDecimal(draft))}
              onPress={() => { setValue(parseDecimal(draft)); close(); }} />
          </> : null}
          {onEdit ? <Button title="Редактировать цель" variant="secondary"
            onPress={() => { close(); onEdit(); }} /> : null}
          {onDelete ? <Button title="Удалить цель" variant="ghost"
            onPress={() => { close(); onDelete(); }} /> : null}
        </BottomSheet>
      ) : null}
    </>
  );
}

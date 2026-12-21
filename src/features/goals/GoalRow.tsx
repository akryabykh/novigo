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
import { plannerCardHeight } from './planner-card-size';
import { parseDecimal } from './editor-validation';

function scheduleLabel(goal: Goal): string {
  if (goal.mode === 'cumulative') return 'До результата';
  if (goal.timeframe === 'week') return 'Каждую неделю';
  if (goal.timeframe === 'month') return 'Каждый месяц';
  if (goal.weekdayMask == null || goal.weekdayMask === 127) return 'Каждый день';
  return WEEKDAYS_SHORT.filter((_, index) => (goal.weekdayMask! & (1 << index)) !== 0).join(', ');
}

const formatProgress = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 6 });
const round = (value: number) => Number(value.toPrecision(15));

export function GoalRow({ goal, logs, date, onSave, onDelete, onEdit, onFinish, onStop, onRecover, recoveriesLeft, recoveryError, busy, readOnly, desktop = false }: {
  goal: Goal;
  logs: DailyLog[];
  date: string;
  onSave?: (goalId: string, dateValue: number) => void;
  onDelete?: () => void;
  onEdit?: () => void;
  onFinish?: () => void;
  onStop?: () => void;
  onRecover?: () => Promise<boolean>;
  recoveriesLeft?: number;
  recoveryError?: string;
  busy?: boolean;
  desktop?: boolean;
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
  const parsedDraft = parseDecimal(draft ?? '');
  const draftValue = Number.isFinite(parsedDraft) ? Math.max(0, Math.min(round(parsedDraft), maximum)) : logged;
  const draftTotal = round(current - logged + draftValue);
  const draftAmount = `${formatProgress(draftTotal)}/${formatProgress(goal.target)}${unit}`;
  const step = goal.step ?? 1;
  const stepDraft = (direction: 1 | -1) => {
    const next = Math.max(0, Math.min(round(draftValue + direction * step), maximum));
    setDraft(String(next).replace('.', ','));
  };

  return (
    <>
      <Card padded={false} style={{ overflow: 'hidden', height: desktop ? plannerCardHeight.compact : plannerCardHeight.regular }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: 0,
          width: `${progress * 100}%`, backgroundColor: tint }} />
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingRight: spacing.md }}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Настройки цели: ${goal.title}`}
            accessibilityHint={amount} onPress={() => setDraft(String(logged).replace('.', ','))}
            style={{ flex: 1, alignSelf: 'stretch', paddingLeft: spacing.md,
              flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Text style={{ fontSize: 21 }}>{goal.emoji || '🎯'}</Text>
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="label" numberOfLines={2} maxFontSizeMultiplier={desktop ? 1.1 : 1.2}>{goal.title}</Text>
              <Text variant="caption" tone="muted" numberOfLines={1} maxFontSizeMultiplier={desktop ? 1.1 : 1.2}>{scheduleLabel(goal)} · {amount}</Text>
            </View>
          </Pressable>
          {done && onFinish ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Завершить цель: ${goal.title}`}
              onPress={onFinish} disabled={busy} style={({ pressed }) => ({
                minHeight: 44, paddingHorizontal: spacing.sm, borderRadius: radius.md, justifyContent: 'center',
                backgroundColor: c.accentSoft, opacity: pressed || busy ? 0.65 : 1,
              })}>
              <Text variant="caption" tone="accent">Завершить</Text>
            </Pressable>
          ) : done ? (
            <View accessibilityLabel="Цель выполнена" style={{ width: 44, alignItems: 'center' }}>
              <CheckIcon color={color} size={23} />
            </View>
          ) : writable ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Прибавить прогресс: ${goal.title}`}
              onPress={() => setValue(logged + step)}
              style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.full,
                alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft, opacity: pressed ? 0.7 : 1 })}>
              <PlusIcon color={c.accentStrong} size={22} />
            </Pressable>
          ) : onRecover ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Восстановление цели: ${goal.title}`}
              onPress={() => setDraft(String(logged).replace('.', ','))}
              style={{ width: 44, height: 44, borderRadius: radius.full, alignItems: 'center',
                justifyContent: 'center', backgroundColor: c.accentSoft }}>
              <Text variant="heading" tone="accent">↺</Text>
            </Pressable>
          ) : null}
        </View>
      </Card>
      {draft !== null ? (
        <BottomSheet title={`${goal.emoji || '🎯'} ${goal.title}`} onClose={close}>
          <View style={{ alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
              {writable ? <DraftStep direction={-1} disabled={draftValue <= 0} onPress={() => stepDraft(-1)} /> : null}
              <ProgressRing progress={draftTotal / goal.target} color={color} size={112} />
              {writable ? <DraftStep direction={1} disabled={draftValue >= maximum} onPress={() => stepDraft(1)} /> : null}
            </View>
            <Text variant="label" tone="muted">{scheduleLabel(goal)} · {draftAmount}</Text>
          </View>
          {writable ? <>
            <Input label={goal.timeframe === 'day' ? 'Значение за день' : 'Вклад этого дня'} value={draft}
              onChangeText={setDraft} keyboardType="decimal-pad" />
            <Button title="Сохранить отметку" disabled={!Number.isFinite(parsedDraft)}
              onPress={() => { setValue(draftValue); close(); }} />
          </> : null}
          {onRecover ? (
            <Button title={recoveriesLeft === undefined ? "Восстановить цель" : `Восстановить цель · осталось ${recoveriesLeft}`}
              loading={busy} disabled={busy || recoveriesLeft === 0}
              onPress={async () => { if (await onRecover()) close(); }} />
          ) : null}
          {onRecover && recoveryError ? <Text variant="caption" tone="danger">{recoveryError}</Text> : null}
          {onFinish && done ? <Button title="Завершить цель" disabled={busy || draftValue !== logged}
            onPress={() => { close(); onFinish(); }} /> : null}
          {onEdit ? <Button title="Редактировать цель" variant="secondary"
            onPress={() => { close(); onEdit(); }} /> : null}
          {onStop ? <Button title="Прекратить отслеживание" variant="ghost" disabled={busy}
            onPress={() => { close(); onStop(); }} /> : null}
          {onDelete ? <Button title="Удалить цель" variant="ghost"
            onPress={() => { close(); onDelete(); }} /> : null}
        </BottomSheet>
      ) : null}
    </>
  );
}

function DraftStep({ direction, disabled, onPress }: {
  direction: 1 | -1;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" disabled={disabled}
      accessibilityLabel={direction === 1 ? 'Увеличить значение' : 'Уменьшить значение'}
      accessibilityState={{ disabled }} onPress={onPress}
      style={({ pressed }) => ({
        width: 44, height: 44, alignItems: 'center', justifyContent: 'center',
        borderRadius: radius.full, backgroundColor: disabled ? c.surfaceAlt : c.accentSoft,
        opacity: pressed ? 0.68 : 1,
      })}>
      <Text variant="heading" tone={disabled ? 'muted' : 'accent'}>{direction === 1 ? '+' : '−'}</Text>
    </Pressable>
  );
}

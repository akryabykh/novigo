// Shared screen chrome for the Goals and Tasks tabs: the scrolling shell, the
// day strip, the period navigator and the rings selector. The screen supplies
// its own content (goal/task list or the editor) as children. This is a
// composition wrapper, NOT a universal screen — each tab keeps its own logic.
import { useMemo, useState } from 'react';
import { PanResponder, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Timeframe } from '../../core/domain';
import { type Rings } from '../../core/logic';
import { BottomSheet } from '../../ui/components/BottomSheet';
import { Button, EmptyState, ProgressRing, Text } from '../../ui/components';
import { radius, spacing, timeframeColor, timeframeLabel, typography } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { periodTitle } from './format';
import { DayWheel } from './DayWheel';
import type { Calendar } from './useCalendar';

const ORDER: Timeframe[] = ['day', 'week', 'month'];
const CALENDAR_WIDTH = 560;
const RING_SIZE = 84;
const RING_BORDER = 1.5;
const COUNT_SIZE = 24;

export function CalendarScaffold({
  cal,
  rings = { day: 0, week: 0, month: 0 },
  desktop = false,
  emptyRings,
  pendingTaskCounts,
  daysWithProgress,
  restDays,
  restControl,
  onSelectScope,
  navigationDisabled = false,
  isError,
  refetch,
  isRefetching,
  saveError,
  onDismissError,
  children,
}: {
  cal: Calendar;
  rings?: Rings;
  desktop?: boolean;
  emptyRings?: Record<Timeframe, boolean>;
  pendingTaskCounts?: Record<Timeframe, number>;
  daysWithProgress: Set<string>;
  restDays?: Set<string>;
  restControl?: { hasTasks: boolean; pending: boolean; toggle: () => Promise<void> };
  onSelectScope: (tf: Timeframe) => void;
  navigationDisabled?: boolean;
  isError: boolean;
  refetch: () => void;
  isRefetching: boolean;
  saveError?: string | null;
  onDismissError?: () => void;
  children: React.ReactNode;
}) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const horizontalPadding = desktop ? spacing.xl : spacing.md;
  const ringsWidth = Math.min(width, CALENDAR_WIDTH) - 2 * horizontalPadding - (ORDER.length - 1) * spacing.sm;
  const cardWidth = ringsWidth / ORDER.length - 2 * RING_BORDER;
  const ringSize = Math.max(1, Math.min(RING_SIZE, Math.floor(cardWidth - 2 * spacing.xs)));
  const ringRadius = ringSize / 2;
  // Leave a gap between the two circles while keeping the badge in the corner.
  const countCenter = spacing.sm + COUNT_SIZE / 2;
  const horizontalGap = cardWidth / 2 - countCenter;
  const centerDistance = ringRadius + COUNT_SIZE / 2 + spacing.xs;
  const verticalGap = Math.sqrt(Math.max(0, centerDistance ** 2 - horizontalGap ** 2));
  const ringTop = pendingTaskCounts
    ? Math.max(spacing.md, Math.ceil(countCenter + verticalGap - ringRadius))
    : spacing.md;
  const { today, scope, refDate, setRefDate, stepPeriod } = cal;
  const [restDate, setRestDate] = useState<string>();
  const off = restDays?.has(refDate);
  const [wheelReset, setWheelReset] = useState(0);
  const showToday = scope !== 'day' || refDate !== today;
  const goToday = () => {
    cal.goToday();
    setWheelReset((count) => count + 1);
  };
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) =>
      !navigationDisabled && Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
    onPanResponderRelease: (_, gesture) => {
      if (navigationDisabled || Math.abs(gesture.dx) < 64 || Math.abs(gesture.dx) <= Math.abs(gesture.dy) * 1.5) return;
      stepPeriod(gesture.dx < 0 ? 1 : -1);
    },
  }), [navigationDisabled, stepPeriod]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={{ alignItems: 'center', flexGrow: 1, paddingBottom: spacing['2xl'] }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={c.accent} />}>
        <View style={{ width: '100%', maxWidth: desktop ? 1100 : CALENDAR_WIDTH, flexGrow: 1, paddingHorizontal: horizontalPadding, gap: spacing.lg }}>
          {isError ? (
            <EmptyState
              emoji="⚠️"
              title="Не удалось загрузить"
              subtitle="Сервер не ответил вовремя. Проверь соединение и попробуй ещё раз."
              ctaTitle="Повторить"
              onCta={refetch}
            />
          ) : (
            <>
              <View>
                <DayWheel key={wheelReset} refDate={refDate} today={today} onSelect={setRefDate}
                  daysWithProgress={daysWithProgress} restDays={restDays} disabled={navigationDisabled} />
              </View>
              <View {...swipe.panHandlers} style={{ gap: spacing.lg, flexGrow: 1 }}>

              {/* period navigator */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <NavArrow disabled={navigationDisabled} label="‹" description="Предыдущий период" onPress={() => stepPeriod(-1)} />
                <View style={{ flex: 1, flexDirection: width < 375 ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm }}>
                  <Text variant="heading" style={{ textAlign: 'center', flexShrink: 1 }}>{periodTitle(scope, refDate, today)}</Text>
                  {scope === 'day' && restControl ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={off ? 'Выходной' : 'Настроить выходной'}
                      accessibilityState={{ selected: !!off }} onPress={() => setRestDate(refDate)} disabled={navigationDisabled}
                      style={{ minWidth: 40, minHeight: 40, borderRadius: radius.md, alignItems: 'center',
                        justifyContent: 'center', flexDirection: 'row', paddingHorizontal: spacing.sm,
                        backgroundColor: off ? c.accentSoft : c.surfaceAlt }}>
                      <Text variant="label" tone={off ? 'accent' : 'muted'}>🌿 Выходной</Text>
                    </Pressable>
                  ) : null}
                </View>
                {restDate === refDate && scope === 'day' && restControl ? (
                  <BottomSheet title={periodTitle('day', refDate, today)} desktop={desktop} onClose={() => setRestDate(undefined)}>
                    <Text>{off ? 'Выходной для дневных задач и целей. Серии сохраняются.' :
                      'В выходной дневные цели можно пропустить без потери серии. Задачи и цели на неделю и месяц останутся в плане.'}</Text>
                    {refDate < today ? <Text tone="muted">День уже завершён. Изменить выходной можно на сегодня или будущую дату.</Text>
                      : !off && restControl.hasTasks ? <Text tone="muted">На эту дату есть дневные задачи. Сначала перенеси их на другой день.</Text>
                      : <Button title={off ? 'Отменить выходной' : 'Сделать выходным'} loading={restControl.pending}
                        disabled={restControl.pending} onPress={() => {
                          void restControl.toggle().finally(() => setRestDate(undefined)).catch(() => {});
                        }} />}
                  </BottomSheet>
                ) : null}
                <NavArrow disabled={navigationDisabled} label="›" description="Следующий период" onPress={() => stepPeriod(1)} />
              </View>

              {desktop ? (
                <View style={{ flexDirection: 'row', alignSelf: 'center', gap: spacing.xs,
                  padding: spacing.xs, backgroundColor: c.surfaceAlt, borderRadius: radius.md }}>
                  {ORDER.map((tf) => {
                    const active = tf === scope;
                    return (
                      <Pressable key={tf} accessibilityRole="button" disabled={navigationDisabled}
                        accessibilityState={{ selected: active, disabled: navigationDisabled }}
                        onPress={() => onSelectScope(tf)}
                        style={{ paddingHorizontal: spacing.lg, height: 34, justifyContent: 'center',
                          borderRadius: radius.sm, backgroundColor: active ? c.surface : 'transparent' }}>
                        <Text variant="label" style={{ color: active ? timeframeColor[tf] : c.textMuted }}>
                          {timeframeLabel[tf]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  {ORDER.map((tf) => {
                    const active = tf === scope;
                    const count = pendingTaskCounts?.[tf];
                    return (
                      <Pressable
                        disabled={navigationDisabled}
                        key={tf}
                        onPress={() => onSelectScope(tf)}
                        accessibilityRole="button"
                        accessibilityHint={!emptyRings?.[tf] ? `Выполнено ${Math.round(rings[tf] * 100)}%` : undefined}
                        accessibilityState={{ selected: active, disabled: navigationDisabled }}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          position: 'relative',
                          alignItems: 'center',
                          gap: spacing.sm,
                          paddingTop: ringTop,
                          paddingBottom: spacing.md,
                          borderRadius: radius.lg,
                          borderWidth: RING_BORDER,
                          borderColor: active ? timeframeColor[tf] : c.border,
                          backgroundColor: active ? c.surface : 'transparent',
                        }}>
                        <ProgressRing progress={rings[tf]} size={ringSize} stroke={8 * ringSize / RING_SIZE}
                          color={emptyRings?.[tf] ? c.textMuted : timeframeColor[tf]}
                          label={emptyRings?.[tf] ? '—' : undefined} />
                        {count !== undefined ? (
                          <View
                            style={{
                              position: 'absolute',
                              top: spacing.sm,
                              right: spacing.sm,
                              width: COUNT_SIZE,
                              height: COUNT_SIZE,
                              borderRadius: radius.full,
                              alignItems: 'center',
                              justifyContent: 'center',
                              backgroundColor: timeframeColor[tf],
                            }}>
                            <Text variant="caption" tone="onAccent" maxFontSizeMultiplier={1}
                              style={{ fontSize: Math.min(typography.size.xs, 30 / String(count).length),
                                fontVariant: ['tabular-nums'], includeFontPadding: false, textAlign: 'center' }}>
                              {count}
                            </Text>
                          </View>
                        ) : null}
                        <Text variant="label" style={{ color: active ? timeframeColor[tf] : c.textMuted }}>
                          {timeframeLabel[tf]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              {saveError ? (
                <Pressable
                  onPress={onDismissError}
                  style={{
                    padding: spacing.md,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: c.danger,
                    backgroundColor: c.surfaceAlt,
                  }}>
                  <Text variant="caption" tone="danger">
                    {saveError}
                  </Text>
                </Pressable>
              ) : null}

              {children}

              <View style={{ height: 32, marginTop: 'auto', alignItems: 'center' }}>
              {showToday ? (
                <Pressable
                  disabled={navigationDisabled}
                  onPress={goToday}
                  style={{
                    paddingHorizontal: spacing.lg,
                    height: 32,
                    borderRadius: radius.md,
                    backgroundColor: c.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                  <Text variant="label" tone="accent">Сегодня</Text>
                </Pressable>
              ) : null}
              </View>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function NavArrow({ label, description, onPress, disabled }: { label: string; description: string; onPress: () => void; disabled?: boolean }) {
  const c = useColors();
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={description}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.surfaceAlt,
        opacity: pressed ? 0.7 : 1,
      })}>
      <Text style={{ fontSize: 22, color: c.text }}>{label}</Text>
    </Pressable>
  );
}

// Shared screen chrome for the Goals and Tasks tabs: the scrolling shell, the
// day strip, the period navigator and the rings selector. The screen supplies
// its own content (goal/task list or the editor) as children. This is a
// composition wrapper, NOT a universal screen — each tab keeps its own logic.
import { useMemo, useState } from 'react';
import { PanResponder, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Timeframe } from '../../core/domain';
import { type Rings } from '../../core/logic';
import { EmptyState, ProgressRing, Text } from '../../ui/components';
import { radius, spacing, timeframeColor, timeframeLabel } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { periodTitle } from './format';
import { DayWheel } from './DayWheel';
import type { Calendar } from './useCalendar';

const ORDER: Timeframe[] = ['day', 'week', 'month'];

export function CalendarScaffold({
  cal,
  rings,
  compact = false,
  summary,
  emptyRings,
  pendingTaskCounts,
  daysWithProgress,
  restDays,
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
  rings: Rings;
  compact?: boolean;
  summary?: React.ReactNode;
  emptyRings?: Record<Timeframe, boolean>;
  pendingTaskCounts?: Record<Timeframe, number>;
  daysWithProgress: Set<string>;
  restDays?: Set<string>;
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
  const { today, scope, refDate, setRefDate, stepPeriod } = cal;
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
        <View style={{ width: '100%', maxWidth: 560, flexGrow: 1, paddingHorizontal: spacing.xl, gap: spacing.lg }}>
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
              <DayWheel key={wheelReset} refDate={refDate} today={today} onSelect={setRefDate}
                daysWithProgress={daysWithProgress} restDays={restDays} disabled={navigationDisabled}
                compact={compact} selectedProgress={emptyRings?.day ? undefined : rings.day} />
              <View {...swipe.panHandlers} style={{ gap: spacing.lg, flexGrow: 1 }}>

              {/* period navigator */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <NavArrow disabled={navigationDisabled} label="‹" description="Предыдущий период" onPress={() => stepPeriod(-1)} />
                <Text variant="heading" style={{ textAlign: 'center', flex: 1, paddingHorizontal: spacing.xs }}>{periodTitle(scope, refDate, today)}</Text>
                <NavArrow disabled={navigationDisabled} label="›" description="Следующий период" onPress={() => stepPeriod(1)} />
              </View>

              {/* rings selector */}
              <View style={compact ? { flexDirection: 'row', gap: spacing.xs, backgroundColor: c.surfaceAlt,
                borderRadius: radius.lg, padding: spacing.xs } : { flexDirection: 'row', gap: spacing.sm }}>
                {ORDER.map((tf) => {
                  const active = tf === scope;
                  return (
                    <Pressable
                      disabled={navigationDisabled}
                      key={tf}
                      onPress={() => onSelectScope(tf)}
                      accessibilityRole="button"
                      accessibilityHint={compact && !emptyRings?.[tf] ? `Выполнено ${Math.round(rings[tf] * 100)}%` : undefined}
                      accessibilityState={{ selected: active, disabled: navigationDisabled }}
                      style={compact ? {
                        flex: 1, minHeight: 44, paddingHorizontal: spacing.xs, paddingTop: spacing.xs, paddingBottom: spacing.md,
                        alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.xs,
                        flexWrap: 'wrap', borderRadius: radius.md, backgroundColor: active ? c.accentSoft : 'transparent',
                      } : {
                        flex: 1,
                        position: 'relative',
                        alignItems: 'center',
                        gap: spacing.sm,
                        paddingVertical: spacing.md,
                        borderRadius: radius.lg,
                        borderWidth: 1.5,
                        borderColor: active ? timeframeColor[tf] : c.border,
                        backgroundColor: active ? c.surface : 'transparent',
                      }}>
                      {!compact ? <ProgressRing progress={rings[tf]} size={84} stroke={8}
                        color={emptyRings?.[tf] ? c.textMuted : timeframeColor[tf]}
                        label={emptyRings?.[tf] ? '—' : undefined} /> : null}
                      {pendingTaskCounts && !compact ? (
                        <View
                          style={{
                            position: 'absolute',
                            top: spacing.sm,
                            right: spacing.sm,
                            minWidth: 24,
                            height: 24,
                            paddingHorizontal: spacing.xs,
                            borderRadius: radius.full,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: timeframeColor[tf],
                          }}>
                          <Text variant="caption" style={{ color: c.onAccent }}>
                            {pendingTaskCounts[tf]}
                          </Text>
                        </View>
                      ) : null}
                      <Text variant="label" style={{ color: active ? (compact ? c.text : timeframeColor[tf]) : c.textMuted }}>
                        {timeframeLabel[tf]}
                      </Text>
                      {compact && pendingTaskCounts ? (
                        <Text variant="caption" style={{ paddingHorizontal: 5, borderRadius: radius.full,
                          color: c.textMuted, backgroundColor: c.surface }}>{pendingTaskCounts[tf]}</Text>
                      ) : null}
                      {compact ? (
                        <View pointerEvents="none" style={{ position: 'absolute', bottom: 5, left: spacing.sm, right: spacing.sm,
                          height: 3, borderRadius: radius.full, backgroundColor: c.track, overflow: 'hidden' }}>
                          <View style={{ height: '100%', width: `${Math.round(rings[tf] * 100)}%`,
                            backgroundColor: timeframeColor[tf] }} />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {summary}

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

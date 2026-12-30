import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import type { Goal, GoalCloseReason } from '../../core/domain';
import {
  canLogOn,
  computeRings,
  goalCurrent,
  failedLog,
  goalOnDate,
  goalsForScope,
  isActiveOn,
  isHabitScheduledOn,
  redistributeWeights,
} from '../../core/logic';
import { useAuth } from '../auth/auth-provider';
import type { Calendar } from '../calendar/useCalendar';
import { useOptimisticLog } from '../calendar/useOptimisticLog';
import { goalRecoveryPeriod, isRecoveryOpened } from '../goals/task-recovery';
import { GoalRow } from '../goals/GoalRow';
import { HorizonEditor, type SavePayload } from '../goals/HorizonEditor';
import { useSetRestDay, useSaveGoals, useWorkspace, useRestorePrevious, useRecoveryLimits, type GoalUpdate } from '../queries';
import { Button, Card, EmptyState, GearIcon, PlusIcon, ProgressBar, Skeleton, Text } from '../../ui/components';
import { BottomSheet } from '../../ui/components/BottomSheet';
import { confirmAction } from '../../ui/confirm';
import { radius, spacing, timeframeColor, timeframeLabel } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';

// Redistribute a deleted goal's weight among its siblings, ALL within the same
// active period (see item 7) — never touches goals of other periods.
function redistribute(siblings: Goal[], freed: number): GoalUpdate[] {
  const weights = redistributeWeights(siblings.map((s) => s.weight), freed);
  return siblings.map((s, i) => ({ id: s.id, title: s.title, target: s.target, weight: weights[i], endDate: s.endDate }));
}

export function useGoalsPanel(cal: Calendar, desktop = false, listOffset = 0) {
  const c = useColors();
  const { user } = useAuth();
  const uid = user?.id;
  const { today, scope, refDate } = cal;

  const { data: ws, isLoading, isError, refetch, isRefetching } = useWorkspace(uid);
  const { logValue, logValues, isSaving: savingLog, saveError, clearSaveError } = useOptimisticLog(uid);
  const saveGoals = useSaveGoals(uid, 'goal', scope, refDate);
  const restoreGoal = useRestorePrevious(uid, today);
  const recoveryLimits = useRecoveryLimits(uid, today);

  const [editing, setEditing] = useState(false);
  const [addNew, setAddNew] = useState(false);
  const [focusId, setFocusId] = useState<string>();
  const [copyFrom, setCopyFrom] = useState<Goal>();
  const [archiveOpen, setArchiveOpen] = useState(false);

  const logs = useMemo(() => ws?.logs ?? [], [ws]);
  // this screen shows only real goals (kind === 'goal'); tasks live on the Tasks tab
  const goals = useMemo(() => (ws ? ws.goals.filter((g) => g.kind !== 'task') : []), [ws]);
  const goalIds = useMemo(() => new Set(goals.map((g) => g.id)), [goals]);

  const restDays = useMemo(() => new Set(ws?.restDays), [ws?.restDays]);
  const restDay = useSetRestDay(uid);
  const isRestDay = scope === 'day' && restDays.has(refDate);
  const canRest = scope === 'day' && refDate >= today && !goalsForScope(
    ws?.goals.filter((g) => g.kind === 'task') ?? [], 'day', refDate).length;
  const rings = useMemo(() => computeRings(goals, logs, refDate, restDays), [goals, logs, refDate, restDays]);
  const daysWithProgress = useMemo(() => {
    const s = new Set<string>();
    for (const l of logs) if (l.value > 0 && goalIds.has(l.goalId)) s.add(l.date);
    return s;
  }, [logs, goalIds]);

  const activeGoals = goals.filter((goal) => !goal.closedOn);
  const archivedGoals = goals.filter((goal) => goal.closedOn)
    .sort((a, b) => b.closedOn!.localeCompare(a.closedOn!));
  const selectedGoals = goalsForScope(activeGoals, scope, refDate);
  const visibleGoals = isRestDay ? [] : selectedGoals.filter((goal) =>
    isHabitScheduledOn(goal, refDate) || goalCurrent(goal, logs, refDate) > 0);
  // completed goals sink to the bottom (stable within groups)
  const orderedGoals = visibleGoals.sort((a, b) => {
    const da = goalCurrent(a, logs, refDate) >= a.target || failedLog(a, logs, refDate) ? 1 : 0;
    const db = goalCurrent(b, logs, refDate) >= b.target || failedLog(b, logs, refDate) ? 1 : 0;
    return da - db;
  });
  const writable = (g: Goal) => canLogOn(g, refDate, today);
  const completed = visibleGoals.filter((goal) => goalCurrent(goal, logs, refDate) >= goal.target).length;
  const hasAnyGoals = activeGoals.length > 0;

  const closeEditor = () => {
    setEditing(false);
    setFocusId(undefined);
    setAddNew(false);
    setCopyFrom(undefined);
  };
  const openAdd = (source?: Goal) => {
    if (saveGoals.isPending) return;
    saveGoals.reset();
    setCopyFrom(source);
    if (source) {
      cal.setScope(source.timeframe);
      cal.setRefDate(today);
      setArchiveOpen(false);
    }
    setAddNew(true);
    setEditing(true);
  };
  const openEdit = (id?: string) => {
    if (saveGoals.isPending) return;
    saveGoals.reset();
    setAddNew(false);
    setFocusId(id);
    setEditing(true);
  };
  const submitHorizon = (payload: SavePayload) => saveGoals.mutate(payload, { onSuccess: closeEditor });

  const deleteGoal = async (goal: Goal) => {
    if (!(await confirmAction(`Удалить привычку «${goal.title}»?`))) return;
    // redistribute weight ONLY among goals active in the same period (item 7)
    const siblings = goalsForScope(activeGoals, goal.timeframe, refDate).filter((x) => x.id !== goal.id);
    saveGoals.mutate({ updates: redistribute(siblings, goal.weight), creates: [], deletes: [goal.id] });
  };

  const restore = async (goal: Goal, value: number) => {
    if (restoreGoal.isPending) return false;
    const period = goalRecoveryPeriod(goal, refDate, today);
    if (!period) return false;
    const opened = isRecoveryOpened(goal.timeframe, recoveryLimits.data);
    if (!opened) {
      if (recoveryLimits.data?.[goal.timeframe] === 0) return false;
      const label = goal.timeframe === 'day' ? 'день' : 'неделю';
      if (!await confirmAction(`Исправить ${label}? Одно восстановление откроет отметки всех задач и целей этого периода.`,
        { title: 'Восстановление периода', confirmLabel: 'Исправить' })) return false;
    }
    try {
      await restoreGoal.mutateAsync({ goalId: goal.id, timeframe: goal.timeframe, periodStart: period.start,
        changes: [{ goalId: goal.id, date: refDate, value,
          expectedValue: logs.find((log) => log.goalId === goal.id && log.date === refDate)?.value ?? 0 }] });
      return true;
    } catch {
      return false;
    }
  };

  const closeGoal = async (goal: Goal, reason: GoalCloseReason) => {
    if (savingLog || saveGoals.isPending || !isActiveOn(goal, today)) return;
    if (reason === 'stopped' &&
      !(await confirmAction(`Прекратить отслеживание «${goal.title}»? Отметки останутся в статистике.`))) return;
    saveGoals.mutate({
      updates: [{ id: goal.id, title: goal.title, target: goal.target, weight: goal.weight,
        endDate: goal.endDate, closedOn: today, closeReason: reason }],
      creates: [],
      deletes: [],
    });
  };

  const editor = editing ? (
    <HorizonEditor
      key={`${scope}:${refDate}`}
      scope={scope}
      existing={selectedGoals}
      defaultStart={refDate > today ? refDate : today}
      addNew={addNew}
      copyFrom={copyFrom}
      focusId={focusId}
      onSave={submitHorizon}
      onCancel={closeEditor}
      saving={saveGoals.isPending}
      serverError={saveGoals.isError ? 'Не удалось сохранить. Проверь соединение и попробуй ещё раз.' : null}
    />
  ) : null;

  const content = (
    <>
      {isLoading ? (
        <View style={{ gap: spacing.md }}>
          <Skeleton height={96} rounded={radius.lg} />
          <Skeleton height={96} rounded={radius.lg} />
        </View>
      ) : editing && !desktop ? editor : (
        <>
          {/* goals header + gear + add */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: timeframeColor[scope] }} />
            <Text variant="heading" style={{ flex: 1 }}>
              Цели · {timeframeLabel[scope].toLowerCase()}
            </Text>
            {!isRestDay && (desktop || hasAnyGoals) ? (
              <>
                {hasAnyGoals ? <Pressable
                  onPress={() => openEdit()}
                  accessibilityRole="button"
                  accessibilityLabel="Настроить цели"
                  hitSlop={6}
                  style={({ pressed }) => ({
                    width: 34,
                    height: 34,
                    borderRadius: radius.md,
                    backgroundColor: c.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.7 : 1,
                  })}>
                  <GearIcon size={18} color={c.textMuted} strokeWidth={1.9} />
                </Pressable> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Добавить цель"
                  onPress={() => openAdd()}
                  hitSlop={6}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: spacing.md,
                    height: 34,
                    borderRadius: radius.md,
                    backgroundColor: c.surfaceAlt,
                    opacity: pressed ? 0.7 : 1,
                  })}>
                  <PlusIcon size={16} color={c.accent} strokeWidth={2.2} />
                  <Text variant="label" tone="accent">
                    Добавить
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>

          {isRestDay ? <Card style={{ gap: spacing.sm }}>
            <Text variant="heading">🌿 Выходной</Text>
            <Text variant="caption" tone="muted">Дневные цели пропущены без потери серии и прогресса.</Text>
          </Card> : null}
          {restDay.isError ? <Text tone="danger">{restDay.error.message}</Text> : null}
          {!isRestDay && (desktop || visibleGoals.length > 0) ? (
            <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
              <Text variant="caption" tone="muted">Выполнено {completed} из {visibleGoals.length}</Text>
              <View style={{ flex: 1 }}>
                <ProgressBar progress={visibleGoals.length ? completed / visibleGoals.length : 0}
                  height={desktop ? 5 : undefined} color={desktop ? timeframeColor[scope] : c.accent} />
              </View>
            </View>
          ) : null}

          {isRestDay ? null : !hasAnyGoals ? (
            <EmptyState
              emoji="🎯"
              title="Первая цель"
              subtitle="Выбери тип цели и отмечай прогресс в своём темпе."
              ctaTitle={desktop ? undefined : "Добавить цель"}
              onCta={desktop ? undefined : () => openAdd()}
            />
          ) : (
            <View style={{ gap: spacing.sm, marginTop: desktop && orderedGoals.length ? listOffset : undefined }}>
              {orderedGoals.map((g) => (
                <GoalRow
                  key={g.id}
                  goal={g}
                  desktop={desktop}
                  logs={logs}
                  date={refDate}
                  readOnly={!writable(g)}
                  onSave={writable(g) ? (id, v) => logValue(id, refDate, v) : undefined}
                  onFail={writable(g) && g.mode !== 'cumulative' ? () => {
                    const marked = failedLog(g, logs, refDate);
                    const date = marked?.date ?? refDate;
                    void logValues([{ goalId: g.id, date, value: goalOnDate(g, logs, date), failed: !marked }]);
                  } : undefined}
                  onEdit={() => openEdit(g.id)}
                  onFinish={g.mode === 'cumulative' && refDate === today ? () => { void closeGoal(g, 'completed'); } : undefined}
                  onStop={refDate === today && isActiveOn(g, today) ? () => { void closeGoal(g, 'stopped'); } : undefined}
                  onDelete={g.startDate > today ? () => { void deleteGoal(g); } : undefined}
                  onRecoverValue={goalRecoveryPeriod(g, refDate, today) ? (value) => restore(g, value) : undefined}
                  recoveryOpened={isRecoveryOpened(g.timeframe, recoveryLimits.data)}
                  recoveriesLeft={recoveryLimits.data?.[g.timeframe]}
                  recoveryError={restoreGoal.variables?.goalId === g.id ? restoreGoal.error?.message : undefined}
                  busy={savingLog || saveGoals.isPending || restoreGoal.isPending}
                />
              ))}

              {visibleGoals.length === 0 ? (
                <Text variant="body" tone="muted">
                  На выбранный период целей нет.
                </Text>
              ) : null}

            </View>
          )}
          {archivedGoals.length ? (
            <Button title="Архив целей" variant="ghost" size="md" fullWidth={!desktop} onPress={() => setArchiveOpen(true)} />
          ) : null}
          {editor && desktop ? (
            <BottomSheet desktop title={addNew ? "Новая цель" : "Редактирование целей"}
              onClose={() => { if (!saveGoals.isPending) closeEditor(); }}>{editor}</BottomSheet>
          ) : null}
          {archiveOpen ? (
            <BottomSheet desktop={desktop} title="Архив целей" onClose={() => setArchiveOpen(false)}>
              {archivedGoals.map((goal) => (
                <View key={goal.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="label">{goal.emoji || '🎯'} {goal.title}</Text>
                    <Text variant="caption" tone="muted">
                      {goal.closeReason === 'completed' ? 'Достигнута' : 'Отслеживание завершено'} · {goal.closedOn!.split('-').reverse().join('.')}
                    </Text>
                  </View>
                  <Button title="Создать похожую" size="md" variant="secondary" fullWidth={false}
                    onPress={() => openAdd(goal)} disabled={saveGoals.isPending} />
                </View>
              ))}
            </BottomSheet>
          ) : null}
        </>
      )}
    </>
  );
  return {
    restControl: { hasTasks: !canRest, pending: restDay.isPending,
      toggle: () => restDay.mutateAsync({ day: refDate, enabled: !isRestDay }) },
    content, rings, daysWithProgress, restDays, emptyRings: { day: restDays.has(refDate), week: false, month: false }, isError, refetch, isRefetching,
    navigationDisabled: restDay.isPending || editing || saveGoals.isPending || restoreGoal.isPending,
    onSelectScope: (period: typeof scope) => { cal.setScope(period); closeEditor(); },
    saveError: saveGoals.isError && !editing ? 'Не удалось сохранить изменения. Проверь соединение и повтори.' : saveError ? 'Не удалось сохранить отметку. Проверь соединение и повтори.' : null,
    onDismissError: () => { clearSaveError(); saveGoals.reset(); },
  };
}

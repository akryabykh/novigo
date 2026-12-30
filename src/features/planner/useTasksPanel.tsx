import { useMemo, useRef, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import type { Goal, TaskPriority, TaskTag, Timeframe } from '../../core/domain';
import {
  addDays,
  canLogOn,
  computeTaskRings,
  equalWeights,
  goalCurrent,
  goalsForScope,
  isPeriodEditable,
  periodRange,
} from '../../core/logic';
import { useAuth } from '../auth/auth-provider';
import type { Calendar } from '../calendar/useCalendar';
import { useOptimisticLog } from '../calendar/useOptimisticLog';
import { QuickTask } from '../goals/QuickTask';
import { TaskActions, type TaskActionAnchor } from '../goals/TaskActions';
import { copyTaskIntoPeriod, createTaskInPeriod, isTaskDone, openTaskCounts, taskLogChanges } from '../goals/task-row-logic';
import { TaskDragHandle } from '../goals/TaskDragHandle';
import { isRecoveryOpened, recoveryPeriod } from '../goals/task-recovery';
import { TaskList } from '../goals/TaskList';
import { TaskRow } from '../goals/TaskRow';
import { filterTasksByTag, TASK_TAGS } from '../goals/task-tags';
import { useMoveTask, useSaveGoals, useSetRestDay, useWorkspace, useRestorePrevious, useRecoveryLimits, type GoalUpdate } from '../queries';
import { Card, EmptyState, PlusIcon, SearchIcon, ProgressBar, Skeleton, Text } from '../../ui/components';
import { confirmAction } from '../../ui/confirm';
import { radius, spacing, timeframeColor, timeframeLabel } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';

const priorityRank = { high: 0, medium: 1, low: 2 } satisfies Record<TaskPriority, number>;

// Tasks keep equal weights; on delete re-split evenly among the remaining ones of
// the SAME active period (item 7) — never touches tasks of another period.
function equalizeTasks(siblings: Goal[]): GoalUpdate[] {
  const w = equalWeights(siblings.length);
  return siblings.map((x, i) => ({ id: x.id, title: x.title, target: x.target, weight: w[i], endDate: x.endDate }));
}

export function useTasksPanel(cal: Calendar, desktop = false) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const uid = user?.id;
  const { today, scope, refDate } = cal;
  const tomorrow = addDays(today, 1);

  const { data: ws, isLoading, isError, refetch, isRefetching } = useWorkspace(uid);
  const { logValues, saveError, clearSaveError } = useOptimisticLog(uid);
  const saveGoals = useSaveGoals(uid, 'task', scope, refDate);
  const copyTask = useSaveGoals(uid, 'task', scope, today);
  const copyTomorrow = useSaveGoals(uid, 'task', 'day', tomorrow);
  const moveTask = useMoveTask(uid);
  const restDay = useSetRestDay(uid);
  const restoreTask = useRestorePrevious(uid, today);
  const recoveryLimits = useRecoveryLimits(uid, today);

  const [listOpen, setListOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [actionAnchor, setActionAnchor] = useState<TaskActionAnchor>();
  const [selectedTask, setSelectedTask] = useState<Goal | null>(null);
  const [filterHeight, setFilterHeight] = useState(0);
  const rowCenters = useRef(new Map<string, number>());
  const [drag, setDrag] = useState<{ id: string; offset: number; targetId?: string; side?: 'top' | 'bottom' }>();
  const [sortByPriority, setSortByPriority] = useState(false);
  const [tagFilter, setTagFilter] = useState<TaskTag | null | 'all'>('all');

  const logs = useMemo(() => ws?.logs ?? [], [ws]);
  const tasks = useMemo(() => (ws ? ws.goals.filter((g) => g.kind === 'task') : []), [ws]);
  const taskIds = useMemo(() => new Set(tasks.map((g) => g.id)), [tasks]);

  const rings = useMemo(() => computeTaskRings(tasks, logs, refDate), [tasks, logs, refDate]);
  const emptyRings = useMemo(() => ({
    day: goalsForScope(tasks, 'day', refDate).length === 0,
    week: goalsForScope(tasks, 'week', refDate).length === 0,
    month: goalsForScope(tasks, 'month', refDate).length === 0,
  }), [tasks, refDate]);
  const pendingTaskCounts = useMemo(() => openTaskCounts(tasks, logs, refDate), [tasks, logs, refDate]);
  const daysWithProgress = useMemo(() => {
    const s = new Set<string>();
    for (const l of logs) if (l.value > 0 && taskIds.has(l.goalId)) s.add(l.date);
    return s;
  }, [logs, taskIds]);

  const selectedTasks = goalsForScope(tasks, scope, refDate);
  const completed = desktop ? selectedTasks.filter((task) => isTaskDone(task, logs, refDate)).length : 0;
  const isRestDay = scope === 'day' && selectedTasks.length === 0 && (ws?.restDays ?? []).includes(refDate);
  // done tasks sink to the bottom
  const orderedTasks = filterTasksByTag(selectedTasks, tagFilter).sort((a, b) => {
    const da = goalCurrent(a, logs, refDate) >= a.target ? 1 : 0;
    const db = goalCurrent(b, logs, refDate) >= b.target ? 1 : 0;
    const priority = sortByPriority && !da && !db
      ? (a.priority ? priorityRank[a.priority] : 3) - (b.priority ? priorityRank[b.priority] : 3)
      : 0;
    return da - db || priority || (a.sortOrder ?? Number.MAX_SAFE_INTEGER) - (b.sortOrder ?? Number.MAX_SAFE_INTEGER);
  });
  const openTasks = orderedTasks.filter((task) => !isTaskDone(task, logs, refDate));
  const canReorder = !sortByPriority && tagFilter === 'all' && isPeriodEditable(scope, refDate) && openTasks.length > 1;
  const saveOrder = (from: number, to: number, onSuccess?: () => void) => {
    if (!canReorder || saveGoals.isPending || from === to || from < 0 || to < 0 || to >= openTasks.length) return;
    const ordered = [...openTasks];
    const [task] = ordered.splice(from, 1);
    ordered.splice(to, 0, task);
    const updates = ordered.flatMap((item, sortOrder) => item.sortOrder === sortOrder ? [] : [{
      id: item.id, title: item.title, target: item.target, weight: item.weight, endDate: item.endDate, sortOrder,
    }]);
    saveGoals.mutate({ updates, creates: [], deletes: [] }, { onSuccess });
  };
  const taskDropPosition = (id: string, offset: number) => {
    const from = openTasks.findIndex((task) => task.id === id);
    const origin = rowCenters.current.get(id);
    if (from < 0 || origin === undefined) return { from, to: from };
    let to = from;
    for (let index = 0; index < openTasks.length; index++) {
      const center = rowCenters.current.get(openTasks[index].id);
      if (center === undefined) continue;
      if (offset > 0 && index > to && origin + offset >= center) to = index;
      if (offset < 0 && index < to && origin + offset <= center) to = index;
    }
    return { from, to };
  };
  const previewDrop = (id: string, offset: number) => {
    const { from, to } = taskDropPosition(id, offset);
    setDrag({ id, offset, targetId: from !== to ? openTasks[to]?.id : undefined,
      side: to < from ? 'top' : 'bottom' });
  };
  const dropTask = (id: string, offset: number) => {
    const { from, to } = taskDropPosition(id, offset);
    saveOrder(from, to);
  };
  const recoveredPeriod = (t: Goal) => recoveryPeriod(t, logs, refDate, today);
  const recovered = (t: Goal) => !!recoveredPeriod(t) && isRecoveryOpened(t.timeframe, recoveryLimits.data);
  const writable = (t: Goal) => canLogOn(t, refDate, today) || recovered(t);
  const selectedIndex = openTasks.findIndex((task) => task.id === selectedTask?.id);
  const hasAnyTasks = tasks.length > 0;
  const canAdd = periodRange(scope, refDate).end >= today;
  const openEditor = () => { if (canAdd) setEditing(true); };

  const showPeriod = (period: Timeframe, date: string) => {
    const range = periodRange(period, date);
    cal.setScope(period);
    cal.setRefDate(date > today && range.start <= today && today <= range.end ? today : date);
  };

  const closeActions = () => { setSelectedTask(null); saveGoals.reset(); copyTask.reset(); copyTomorrow.reset(); moveTask.reset(); restoreTask.reset(); };
  const correctTask = (task: Goal, onSuccess?: () => void) => {
    const period = recoveredPeriod(task);
    if (!period || restoreTask.isPending) return;
    restoreTask.mutate({
      goalId: task.id, timeframe: task.timeframe, periodStart: period.start,
      changes: taskLogChanges(task, logs, refDate).map((change) => ({
        ...change, expectedValue: logs.find((log) => log.goalId === change.goalId && log.date === change.date)?.value ?? 0,
      })),
    }, { onSuccess });
  };
  const restoreSelected = async () => {
    if (!selectedTask || restoreTask.isPending || !recoveredPeriod(selectedTask)) return;
    const tf = selectedTask.timeframe;
    if (!recovered(selectedTask) && recoveryLimits.data?.[tf] === 0) return;
    const unit = tf === 'day' ? 'день' : tf === 'week' ? 'неделю' : 'задачу месяца';
    if (!recovered(selectedTask) && !await confirmAction(
      `Исправить ${unit}? Будет использовано одно восстановление за этот месяц.`,
      { title: 'Исправить период', confirmLabel: 'Подтвердить' })) return;
    correctTask(selectedTask, closeActions);
  };
  const editTask = (title: string, tag: TaskTag | null, priority: TaskPriority | null) => {
    if (!selectedTask) return;
    saveGoals.mutate({ updates: [{ id: selectedTask.id, title, target: 1, weight: selectedTask.weight,
      endDate: selectedTask.endDate, tag, priority }], creates: [], deletes: [] }, { onSuccess: closeActions });
  };

  const deleteTask = async (task: Goal) => {
    if (!desktop && !(await confirmAction(`Удалить задачу «${task.title}»?`))) return;
    // re-split weights ONLY among tasks active in the same period (item 7)
    const siblings = goalsForScope(tasks, task.timeframe, refDate).filter((x) => x.id !== task.id);
    saveGoals.mutate({ updates: equalizeTasks(siblings), creates: [], deletes: [task.id] }, { onSuccess: closeActions });
  };

  const duplicateTask = () => {
    if (!selectedTask || copyTask.isPending) return;
    copyTask.mutate(copyTaskIntoPeriod(selectedTask, tasks, today), {
      onSuccess: () => { closeActions(); cal.setRefDate(today); },
    });
  };
  const duplicateTomorrow = () => {
    if (!selectedTask || selectedTask.timeframe !== 'day' || copyTomorrow.isPending || isTaskDone(selectedTask, logs, refDate)) return;
    copyTomorrow.mutate(createTaskInPeriod(selectedTask.title, selectedTask.tag, tasks, 'day', tomorrow, selectedTask.priority), {
      onSuccess: () => { closeActions(); showPeriod('day', tomorrow); },
    });
  };

  const taskForm = editing ? (
    <QuickTask
      uid={uid}
      tasks={tasks}
      today={today}
      date={refDate}
      scope={scope}
      onClose={() => setEditing(false)}
      onSaved={(period, date) => { showPeriod(period, date); setEditing(false); }}
      desktop={desktop}
    />
  ) : null;

  const content = (
    <>
      {isLoading ? (
        <View style={{ gap: spacing.md }}>
          <Skeleton height={56} rounded={radius.lg} />
          <Skeleton height={56} rounded={radius.lg} />
        </View>
      ) : editing && !desktop ? taskForm : (
        <>
          {/* header + add */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: timeframeColor[scope] }} />
            <Text variant="heading" style={{ flex: 1 }}>
              Задачи · {timeframeLabel[scope].toLowerCase()}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Список и поиск задач"
              onPress={() => setListOpen(true)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                height: desktop ? 34 : 36, minWidth: 36, paddingHorizontal: spacing.sm, gap: spacing.xs,
                backgroundColor: c.surfaceAlt, borderRadius: radius.md, opacity: pressed ? 0.65 : 1 })}>
              <SearchIcon size={19} color={c.accent} />
              {desktop ? <Text variant="label" tone="accent">Список</Text> : null}
            </Pressable>
            {(desktop || hasAnyTasks) && !isRestDay ? (
              <Pressable
                disabled={!canAdd}
                onPress={openEditor}
                accessibilityRole="button"
                accessibilityLabel="Добавить задачу"
                hitSlop={6}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  paddingHorizontal: spacing.md,
                  height: 34,
                  borderRadius: radius.md,
                  backgroundColor: c.surfaceAlt,
                  opacity: !canAdd ? 0.45 : pressed ? 0.7 : 1,
                })}>
                <PlusIcon size={16} color={c.accent} strokeWidth={2.2} />
                {width >= 375 ? <Text variant="label" tone="accent">Добавить</Text> : null}
              </Pressable>
            ) : null}
          </View>

          {desktop ? (
            <View style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'center' }}>
              <Text variant="caption" tone="muted">Выполнено {completed} из {selectedTasks.length}</Text>
              <View style={{ flex: 1 }}>
                <ProgressBar progress={selectedTasks.length ? completed / selectedTasks.length : 0}
                  height={5} color={timeframeColor[scope]} />
              </View>
            </View>
          ) : null}

          {hasAnyTasks && !isRestDay ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}
              onLayout={desktop ? ({ nativeEvent }) => setFilterHeight(nativeEvent.layout.height) : undefined}>
              {[{ value: 'all' as const, label: 'Все' }, ...TASK_TAGS, { value: null, label: 'Без тега' }].map((option) => {
                const active = tagFilter === option.value;
                return <Pressable key={option.label} accessibilityRole="button" accessibilityState={{ selected: active }}
                  onPress={() => setTagFilter(option.value)}
                  style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md,
                    backgroundColor: active ? c.accentSoft : c.surfaceAlt,
                    borderWidth: 1, borderColor: active ? c.accent : c.border }}>
                  <Text variant="caption" style={{ color: active ? c.accent : c.textMuted }}>{option.label}</Text>
                </Pressable>;
              })}
              {selectedTasks.some((task) => task.priority) || sortByPriority ? (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: sortByPriority }}
                  onPress={() => setSortByPriority((active) => !active)}
                  style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md,
                    backgroundColor: sortByPriority ? c.accentSoft : c.surfaceAlt,
                    borderWidth: 1, borderColor: sortByPriority ? c.accent : c.border }}>
                  <Text variant="caption" tone={sortByPriority ? 'accent' : 'muted'}>По приоритету</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {restDay.isError ? <Text variant="caption" tone="danger">{restDay.error.message}</Text> : null}

          {isRestDay ? <Card style={{ gap: spacing.sm }}>
            <Text variant="heading">🌿 Выходной</Text>
            <Text variant="caption" tone="muted">{refDate >= today
              ? 'Чтобы отменить выходной, нажми «Выходной» рядом с датой.'
              : 'Этот день не прерывает серию.'}</Text>
          </Card> : !hasAnyTasks ? (
            <EmptyState
              emoji="✅"
              title="Задач пока нет"
              subtitle="Добавь задачи на день, неделю и месяц — отмечай галочкой по мере выполнения."
              ctaTitle={canAdd && !desktop ? "Добавить задачу" : undefined}
              onCta={canAdd && !desktop ? openEditor : undefined}
            />
          ) : (
            <View style={{ gap: spacing.sm }}>
              {orderedTasks.map((t) => {
                const draggable = canReorder && !saveGoals.isPending && !isTaskDone(t, logs, refDate);
                const offset = drag?.id === t.id ? drag.offset : 0;
                const insertionSide = drag?.targetId === t.id ? drag.side : undefined;
                return (
                  <View key={t.id} onLayout={({ nativeEvent }) => {
                    const { y, height } = nativeEvent.layout;
                    rowCenters.current.set(t.id, y + height / 2);
                  }} style={offset ? { zIndex: 1, opacity: 0.8, transform: [{ translateY: offset }] } : insertionSide ? { zIndex: 2 } : undefined}>
                    <TaskRow task={t} logs={logs} date={refDate}
                      readOnly={!writable(t) || (recovered(t) && restoreTask.isPending)} recovered={recovered(t)}
                      onToggle={recovered(t) ? () => correctTask(t) : logValues} desktop={desktop}
                      onRecover={recoveredPeriod(t) && !recovered(t) ? () => {
                        setActionAnchor(undefined); setSelectedTask(t); restoreTask.reset();
                        saveGoals.reset(); moveTask.reset();
                      } : undefined}
                      dragHandle={draggable ? <TaskDragHandle title={t.title} desktop={desktop}
                        onDrag={(offset) => previewDrop(t.id, offset)}
                        onDrop={(offset) => dropTask(t.id, offset)}
                        onCancel={() => setDrag(undefined)} /> : undefined}
                      onActions={(anchor) => { setActionAnchor(anchor); setSelectedTask(t); saveGoals.reset(); moveTask.reset(); restoreTask.reset(); }}
                    />
                    {insertionSide ? <View pointerEvents="none" style={{
                      position: 'absolute', left: 0, right: 0, [insertionSide]: -(spacing.sm + 2) / 2,
                      height: 2, backgroundColor: c.accent, justifyContent: 'center',
                    }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
                    </View> : null}
                  </View>
                );
              })}

              {selectedTasks.length === 0 ? (
                <Text variant="body" tone="muted">
                  На «{timeframeLabel[scope].toLowerCase()}» задач нет.
                </Text>
              ) : orderedTasks.length === 0 ? (
                <Text variant="body" tone="muted">По выбранному тегу задач нет.</Text>
              ) : null}

            </View>
          )}
          {desktop ? taskForm : null}
          {listOpen ? <TaskList tasks={tasks} logs={logs} today={today} desktop={desktop}
            onClose={() => setListOpen(false)} onOpen={(task) => {
              setListOpen(false);
              setTagFilter('all');
              setActionAnchor(undefined);
              const range = periodRange(task.timeframe, task.startDate);
              showPeriod(task.timeframe, range.start <= today && today <= range.end ? today : task.startDate);
              setSelectedTask(task);
            }} /> : null}
          {selectedTask ? (
            <TaskActions key={selectedTask.id} task={selectedTask} refDate={refDate} today={today} desktop={desktop} anchor={actionAnchor}
              locked={!isPeriodEditable(selectedTask.timeframe, refDate)}
              saving={saveGoals.isPending || copyTask.isPending || copyTomorrow.isPending || moveTask.isPending || restoreTask.isPending}
              error={restoreTask.error?.message ?? saveGoals.error?.message ?? copyTask.error?.message ?? copyTomorrow.error?.message ?? moveTask.error?.message ?? null}
              onClose={closeActions}
              onRecover={recoveredPeriod(selectedTask) && !recovered(selectedTask) ? () => { void restoreSelected(); } : undefined}
              recoveriesLeft={recoveryLimits.data?.[selectedTask.timeframe]}
              onEdit={editTask}
              onMoveUp={canReorder && selectedIndex > 0
                ? () => saveOrder(selectedIndex, selectedIndex - 1, closeActions) : undefined}
              onMoveDown={canReorder && selectedIndex >= 0 && selectedIndex < openTasks.length - 1
                ? () => saveOrder(selectedIndex, selectedIndex + 1, closeActions) : undefined}
              onDelete={() => { void deleteTask(selectedTask); }}
              onCopy={duplicateTask}
              onCopyTomorrow={isTaskDone(selectedTask, logs, refDate) ? undefined : duplicateTomorrow}
              onMove={(input) => {
                moveTask.mutate(input, { onSuccess: () => {
                  closeActions();
                  showPeriod(input.to, input.startDate <= today && today <= input.endDate ? today : input.startDate);
                } });
              }} />
          ) : null}
        </>
      )}
    </>
  );
  return {
    goalListOffset: desktop && orderedTasks.length > 0 && filterHeight > 0 ? filterHeight + spacing.md : 0,
    content, rings, daysWithProgress, isError, refetch, isRefetching,
    navigationDisabled: listOpen || editing || !!selectedTask || saveGoals.isPending || copyTask.isPending || copyTomorrow.isPending || moveTask.isPending || restDay.isPending || restoreTask.isPending,
    onSelectScope: (period: typeof scope) => { cal.setScope(period); setEditing(false); },
    saveError: restoreTask.isError && !selectedTask ? restoreTask.error.message : saveGoals.isError && !editing ? saveGoals.error.message : saveError ? 'Не удалось сохранить отметку. Проверь соединение и повтори.' : null,
    onDismissError: () => { clearSaveError(); saveGoals.reset(); restoreTask.reset(); },
    restControl: { hasTasks: !!selectedTasks.length, pending: restDay.isPending,
      toggle: () => restDay.mutateAsync({ day: refDate, enabled: !isRestDay }) },
    emptyRings, pendingTaskCounts, restDays: new Set(ws?.restDays ?? []),
  };
}

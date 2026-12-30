import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { listAchievements } from '../../core/data/achievements-repo';
import { finalizeMedalPeriods } from '../../core/data/medals-repo';
import type { DailyLog, Goal } from '../../core/domain';
import { addDays, endOfWeek, enumerateDates, goalCardProgress, isActiveOn, isHabitScheduledOn, periodRange,
  startOfMonth, startOfWeek, TIMEFRAMES } from '../../core/logic';
import { qk } from '../../core/query';
import { Button, Card, ProgressBar, SegmentedControl, Text } from '../../ui/components';
import { radius, spacing, timeframeColor } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { useAuth } from '../auth/auth-provider';
import { WEEKDAYS_SHORT } from '../calendar/format';
import { useCalendar } from '../calendar/useCalendar';
import { useWorkspace } from '../queries';
import { DaySummary } from './DaySummary';
import { averageByDate, habitBreaks, habitHistory, habitStreak, summarizeHabits, type HabitPeriod } from './habit-history';
import { bestStreak, DAILY_MILESTONES, dailySeries, isPerfectPeriod, MEDAL_THRESHOLDS, medalTier, type MedalPeriodResult } from './logic';
import { medalAssets } from './medal-assets';
import { ProgressChart } from './ProgressChart';
import { useMedalResults } from './useMedalResults';

const SECTIONS = [{ value: 'goals', label: 'Цели' }, { value: 'tasks', label: 'Задачи' }] as const;
const RANGES = [{ value: '7', label: '7 дней' }, { value: '28', label: '28 дней' }, { value: 'month', label: 'Этот месяц' }] as const;
const PERIOD_LABELS = { day: 'Дни', week: 'Недели', month: 'Месяцы' };
const SERIES_COLORS = [timeframeColor.day, timeframeColor.week, timeframeColor.month];
const EMPTY_GOALS: Goal[] = [];
const EMPTY_LOGS: DailyLog[] = [];
const pct = (value: number) => `${Math.round(100 * value)}%`;
const shortDate = (day: string) => `${Number(day.slice(8))}.${day.slice(5, 7)}`;

export type StatisticsSection = typeof SECTIONS[number]['value'];

export function StatisticsContent({ section, onSectionChange, desktop = false }: {
  section: StatisticsSection;
  desktop?: boolean;
  onSectionChange: (section: StatisticsSection) => void;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const uid = user?.id;
  const { today } = useCalendar();
  const [range, setRange] = useState<'7' | '28' | 'month'>('28');
  const first = range === 'month' ? startOfMonth(today) : addDays(today, 1 - Number(range));
  const workspace = useWorkspace(uid);
  const showTasks = desktop || section === 'tasks';
  const medals = useMedalResults(uid, showTasks);
  const achievements = useQuery({
    queryKey: qk.achievements(uid ?? 'anon'),
    queryFn: () => listAchievements(uid!),
    enabled: !!uid && (desktop || section === 'goals'),
  });
  const firstGoal = achievements.data?.some((achievement) => achievement.code === 'first_goal') ?? false;

  useFocusEffect(useCallback(() => {
    if (!uid || !showTasks || !today) return;
    let active = true;
    void finalizeMedalPeriods(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC').then((count) => {
      if (count && active) void qc.invalidateQueries({ queryKey: qk.medals(uid) });
    }).catch(() => { /* Cached results are still readable while offline. */ });
    return () => { active = false; };
  }, [uid, qc, today, showTasks]));

  const goals = workspace.data?.goals ?? EMPTY_GOALS;
  const logs = workspace.data?.logs ?? EMPTY_LOGS;
  const daySummary = <DaySummary desktop={desktop} date={today} goals={goals} logs={logs}
    restDay={workspace.data?.restDays?.includes(today) ?? false} />;
  const tasks = medals.isError ? (
    <Card style={{ gap: spacing.md }}>
      <Text tone="danger">Не удалось загрузить серии и медали.</Text>
      <Button title="Повторить" variant="secondary" fullWidth={!desktop} onPress={() => void medals.refetch()} />
    </Card>
  ) : medals.isPending ? <Text tone="muted">Загружаем историю…</Text> : (
    <TaskStatistics results={medals.data ?? []} today={today} first={first} goals={goals} logs={logs} />
  );
  const habits = <HabitStatistics firstGoal={firstGoal} today={today} first={first}
    goals={goals} logs={logs} desktop={desktop} restDays={workspace.data?.restDays} />;
  const rangeControl = <SegmentedControl segments={RANGES} value={range} onChange={setRange} />;

  return (
    <View style={{ paddingTop: spacing.md, gap: spacing.lg }}>
      <Text variant="title">Статистика</Text>
      {!desktop ? <SegmentedControl segments={SECTIONS} value={section} onChange={onSectionChange} /> : null}
      {desktop ? <View style={{ width: 360, maxWidth: '100%' }}>{rangeControl}</View> : rangeControl}
      {workspace.isError ? (
        <Card style={{ gap: spacing.md }}>
          <Text tone="danger">Не удалось загрузить данные.</Text>
          <Button title="Повторить" variant="secondary" fullWidth={!desktop} onPress={() => void workspace.refetch()} />
        </Card>
      ) : workspace.isLoading ? <Text tone="muted">Загружаем данные…</Text> : desktop ? (
        <>
          {daySummary}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl }}>
            <View style={{ flex: 1, minWidth: 0, gap: spacing.lg }}>{tasks}</View>
            <View style={{ flex: 1, minWidth: 0, gap: spacing.lg }}>
              <Text variant="heading">Прогресс целей</Text>
              {habits}
            </View>
          </View>
        </>
      ) : section === 'goals' ? habits : (
        <>
          {daySummary}
          {tasks}
        </>
      )}
    </View>
  );
}

function TaskStatistics({ results, today, first, goals, logs }: {
  results: MedalPeriodResult[];
  today: string;
  first: string;
  goals: Goal[];
  logs: DailyLog[];
}) {
  const c = useColors();
  const series = dailySeries(results, today);
  const tasks = goals.filter((goal) => goal.kind === 'task' && goal.startDate <= today &&
    periodRange(goal.timeframe, goal.startDate).end >= first);
  const taskHistory = habitHistory(tasks, logs, today);

  return (
    <>
      <Text variant="heading">Выполнение задач</Text>
      <Card style={{ gap: spacing.md }}>
        {TIMEFRAMES.map((timeframe) => {
          const periods = results.filter((r) => r.timeframe === timeframe && r.periodEnd >= first &&
            r.periodEnd < today && !r.restDay && (r.completionPercent != null || r.completed));
          const scoped = tasks.filter((task) => task.timeframe === timeframe);
          const finished = scoped.filter((task) => taskHistory.get(task.id)?.[0]?.status === 'done').length;
          const passed = periods.filter((r) => r.completed).length;
          return <View key={timeframe} style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="label">{PERIOD_LABELS[timeframe]}</Text>
              <Text variant="caption" tone="muted">{scoped.length ? `${finished} из ${scoped.length} задач` : '—'}</Text>
            </View>
            <ProgressBar progress={scoped.length ? finished / scoped.length : 0} color={timeframeColor[timeframe]} />
            {periods.length ? <Text variant="caption" tone="muted">Засчитано периодов · {passed} из {periods.length}</Text> : null}
          </View>;
        })}
      </Card>
      <Text variant="heading">Серия задач</Text>
      <Card style={{ gap: spacing.sm }}>
        <Text variant="title">{series.current} дн. подряд</Text>
        <Text tone="muted">Рекорд · {series.best} дн.</Text>
        {series.next ? <Text variant="caption" tone="accent">До вехи {series.next} дн. осталось {series.remaining} дн.</Text> :
          <Text variant="caption" tone="accent">Получены все вехи</Text>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {DAILY_MILESTONES.map((value) => <View key={value} style={{ borderRadius: radius.full, padding: spacing.sm,
            backgroundColor: series.best >= value ? c.accentSoft : c.surfaceAlt }}>
            <Text variant="caption" tone={series.best >= value ? 'accent' : 'muted'}>{series.best >= value ? '✓ ' : ''}{value}</Text>
          </View>)}
        </View>
      </Card>
      <Text variant="heading">Медали</Text>
      {TIMEFRAMES.map((timeframe) => {
        const record = bestStreak(results, timeframe);
        const tier = medalTier(record, timeframe);
        const { silver, gold } = MEDAL_THRESHOLDS[timeframe];
        const next = record < 1 ? 1 : record < silver ? silver : record < gold ? gold : null;
        const perfect = results.filter((r) => r.timeframe === timeframe && isPerfectPeriod(r)).length;
        return <Card key={timeframe} style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center' }}>
          {tier ? <Image source={medalAssets[timeframe][tier]} style={{ width: 58, height: 58 }} contentFit="contain" /> :
            <View style={{ width: 58, height: 58, borderRadius: radius.full, backgroundColor: c.surfaceAlt,
              alignItems: 'center', justifyContent: 'center' }}><Text tone="muted">—</Text></View>}
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Text variant="heading">{PERIOD_LABELS[timeframe]}</Text>
            <Text variant="caption" tone="muted">{record ? `Рекорд · ${record} подряд` : 'Пока нет медали'}</Text>
            {next ? <Text variant="caption" tone="muted">Следующий уровень · {next} подряд</Text> : null}
            {perfect ? <Text variant="caption" tone="muted">На 100% · {perfect}</Text> : null}
          </View>
        </Card>;
      })}
      <Text variant="heading">Достижения</Text>
      <Achievements entries={[
        { title: 'Идеальный день', detail: 'Впервые выполнены все задачи дня', earned: series.perfectDay },
        { title: 'Десятка', detail: 'Засчитано 10 дней суммарно', earned: series.tenDays },
      ]} />
    </>
  );
}

function Achievements({ entries }: { entries: { title: string; detail: string; earned: boolean }[] }) {
  return <Card style={{ gap: spacing.lg }}>
    {entries.map(({ title, detail, earned }) => <View key={title} style={{ flexDirection: 'row', gap: spacing.md }}>
      <Text variant="label">{earned ? '✦' : '○'}</Text>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <Text variant="label">{title}</Text>
        <Text variant="caption" tone="muted">{detail}</Text>
      </View>
      <Text variant="caption" tone={earned ? 'accent' : 'muted'}>{earned ? 'Получено' : 'Впереди'}</Text>
    </View>)}
  </Card>;
}

function HabitStatistics({ today, first, goals, logs, firstGoal, desktop, restDays }: { restDays?: string[]; today: string; first: string; goals: Goal[]; logs: DailyLog[]; firstGoal: boolean; desktop: boolean }) {
  const c = useColors();
  const [goalId, setGoalId] = useState<string>();
  const [comparison, setComparison] = useState<string[]>([]);
  const [weekOffset, setWeekOffset] = useState(0);
  const [details, setDetails] = useState(false);
  const habits = useMemo(() => goals.filter((goal) => goal.kind === 'goal' && goal.startDate <= today), [goals, today]);
  const daysOff = useMemo(() => new Set(restDays), [restDays]);
  const history = useMemo(() => habitHistory(habits, logs, today, daysOff), [habits, logs, today, daysOff]);
  const focus = habits.find((goal) => goal.id === goalId);
  const all = [...history.values()].flat();
  const selected = focus ? history.get(focus.id) ?? [] : all;
  const periods = selected.filter((p) => p.date >= first);
  const summary = summarizeHabits(periods);
  const streak = focus && focus.mode !== 'cumulative' ? habitStreak(selected, today) : null;
  const dates = enumerateDates(first, today);
  const week = addDays(today, weekOffset * 7);
  const displayed = focus ? [focus] : habits;
  const compared = habits.filter((g) => comparison.includes(g.id));
  const chartValues = (goal: Goal) => {
    if (goal.mode !== 'cumulative') return averageByDate(history.get(goal.id) ?? []);
    const contributions = logs.filter((log) => log.goalId === goal.id);
    return new Map(dates.filter((date) => isActiveOn(goal, date))
      .map((date) => [date, goalCardProgress(goal, contributions, date)]));
  };
  const chart = compared.length ? compared.map((g, i) => ({
    key: g.id, label: g.title, color: SERIES_COLORS[i], values: chartValues(g),
    connectGaps: g.timeframe !== 'day',
  })) : [{
    key: focus?.id ?? 'all', label: focus?.title ?? 'Все цели', color: c.accentStrong,
    values: focus?.mode === 'cumulative' ? chartValues(focus) : averageByDate(periods),
    connectGaps: focus ? focus.timeframe !== 'day' : false,
  }];

  if (!habits.length) return <>
    <Card><Text tone="muted">Статистика появится, когда ты добавишь цель.</Text></Card>
    {firstGoal ? <Achievements entries={[{ title: 'Первая цель', detail: 'Выполнена полная норма цели', earned: true }]} /> : null}
  </>;

  const goalSelector = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: spacing.sm }}>
      {[{ id: undefined, title: 'Все цели', emoji: '◉' }, ...habits].map((goal) => {
        const active = goal.id === focus?.id;
        return <Pressable key={goal.id ?? 'all'} onPress={() => { setGoalId(goal.id); setComparison([]); }}
          accessibilityRole="button" accessibilityState={{ selected: active }}
          style={{ width: 104, minHeight: 76, padding: spacing.sm, alignItems: 'center', justifyContent: 'center',
            gap: spacing.xs, borderRadius: radius.md, borderWidth: 1, borderColor: active ? c.accent : c.border,
            backgroundColor: active ? c.accentSoft : c.surface }}>
          <Text variant="heading">{goal.emoji || '🎯'}</Text>
          <Text variant="caption" numberOfLines={2} style={{ textAlign: 'center' }}>{goal.title}</Text>
        </Pressable>;
      })}
    </ScrollView>
  );

  return (
    <>
      {!desktop ? goalSelector : null}

      <Card style={{ gap: spacing.sm }}>
        {!desktop ? <Text variant="heading">Выполнение</Text> : null}
        <Text variant="title">{summary.total ? pct(summary.progress) : '—'}</Text>
        <ProgressBar progress={summary.progress} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
          <Text variant="caption" tone="muted">Выполнено · {summary.done}/{summary.total}</Text>
          <Text variant="caption" tone="muted">Частично · {summary.partial}</Text>
          <Text variant="caption" tone="muted">Пропущено · {summary.missed}</Text>
          {summary.open ? <Text variant="caption" tone="muted">В плане · {summary.open}</Text> : null}
          {summary.ready ? <Text variant="caption" tone="muted">К завершению · {summary.ready}</Text> : null}
          {summary.stopped ? <Text variant="caption" tone="muted">Остановлено · {summary.stopped}</Text> : null}
        </View>
        {streak ? <Text variant="label">Серия · {streak.current} · Рекорд · {streak.best}</Text> : null}
      </Card>
      {desktop ? goalSelector : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
        <Text variant="heading" style={{ flex: 1 }}>Неделя · {shortDate(startOfWeek(week))}–{shortDate(endOfWeek(week))}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Предыдущая неделя" onPress={() => setWeekOffset((n) => n - 1)}
          style={{ padding: spacing.sm }}><Text variant="heading" tone="accent">‹</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Следующая неделя" disabled={!weekOffset}
          accessibilityState={{ disabled: !weekOffset }} onPress={() => setWeekOffset((n) => n + 1)}
          style={{ padding: spacing.sm }}><Text variant="heading" tone={weekOffset ? 'accent' : 'faint'}>›</Text></Pressable>
      </View>
      <WeekTable goals={displayed} logs={logs} week={week} today={today} restDays={daysOff} />

      <Text variant="heading">Динамика</Text>
      {habits.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: 'row', gap: spacing.xs }}>
          {habits.map((goal) => {
            const active = comparison.includes(goal.id);
            return <Pressable key={goal.id} accessibilityRole="button" accessibilityState={{ selected: active, disabled: !active && comparison.length >= 3 }}
              disabled={!active && comparison.length >= 3}
              onPress={() => setComparison((items) => items.includes(goal.id) ? items.filter((id) => id !== goal.id) : [...items, goal.id])}
              style={{ borderRadius: radius.full, padding: spacing.sm, backgroundColor: active ? c.accentSoft : c.surfaceAlt }}>
              <Text variant="caption" tone={active ? 'accent' : 'muted'}>{goal.emoji || '🎯'} {goal.title}</Text>
            </Pressable>;
          })}
        </ScrollView>
      ) : null}
      <ProgressChart dates={dates} series={chart} />

      <Text variant="heading">Результаты</Text>
      <Card style={{ gap: spacing.md }}>
        {habits.map((goal) => {
          const result = summarizeHabits((history.get(goal.id) ?? []).filter((p) => p.date >= first));
          return <Pressable key={goal.id} accessibilityRole="button"
            onPress={() => { setGoalId(goal.id); setComparison([]); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 36 }}>
            <Text>{goal.emoji || '🎯'}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="label">{goal.title}</Text>
              <Text variant="caption" tone="muted">{result.done} из {result.total}</Text>
            </View>
            <Text variant="label" tone="accent">{result.total ? pct(result.progress) : '—'}</Text>
          </Pressable>;
        })}
      </Card>
      <Text variant="heading">Достижения</Text>
      <Achievements entries={[{ title: 'Первая цель', detail: 'Впервые выполнена полная норма цели',
        earned: firstGoal || all.some((period) => period.status === 'done') }]} />
      <Button title={details ? 'Скрыть подробности' : 'Подробнее'} variant="secondary" onPress={() => setDetails(!details)} />
      {details ? <HabitDetails selected={selected} periods={periods} today={today} /> : null}
    </>
  );
}

function WeekTable({ goals, logs, week, today, restDays }: { restDays: ReadonlySet<string>; goals: Goal[]; logs: DailyLog[]; week: string; today: string }) {
  const c = useColors();
  const dates = enumerateDates(startOfWeek(week), endOfWeek(week));
  const progressFailed = new Map<string, string>();
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  for (const log of logs) {
    if (!log.failed) continue;
    const goal = byId.get(log.goalId);
    if (goal) progressFailed.set(goal.id + periodRange(goal.timeframe, log.date).start, log.date);
  }
  const entries = new Map(logs.map((log) => [`${log.goalId}:${log.date}`, log.value]));
  return <Card style={{ gap: spacing.md }}>
    <View style={{ flexDirection: 'row', gap: 3 }}>
      <View style={{ flex: 3 }} />
      {WEEKDAYS_SHORT.map((day) => <Text key={day} variant="caption" tone="muted" style={{ flex: 1, textAlign: 'center' }}>{day}</Text>)}
    </View>
    {goals.map((goal) => <View key={goal.id} style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
      <Text variant="caption" numberOfLines={1} style={{ flex: 3 }}>{goal.emoji || '🎯'} {goal.title}</Text>
      {dates.map((date) => {
        const off = goal.timeframe === 'day' && restDays.has(date);
        const scheduled = !off && isActiveOn(goal, date) && isHabitScheduledOn(goal, date);
        const planned = date <= today && scheduled;
        const active = enumerateDates(periodRange(goal.timeframe, date).start, date);
        const total = Number(active.reduce((sum, day) => sum + (entries.get(`${goal.id}:${day}`) ?? 0), 0).toPrecision(15));
        const failedOn = progressFailed.get(goal.id + periodRange(goal.timeframe, date).start);
        const failed = planned && failedOn && date >= failedOn;
        const progress = !planned ? 0 : goal.mode === 'cumulative'
          ? goalCardProgress(goal, logs, date) : Math.min(1, total / goal.target);
        return <View key={date} style={{ flex: 1, alignItems: 'center' }}
          accessible accessibilityLabel={`${goal.title}, ${shortDate(date)}, ${off ? 'выходной' : failed ? 'не выполнено' : planned ? pct(progress) : scheduled ? 'запланировано' : 'вне расписания'}`}>
          <View style={{ width: 20, height: 20, borderRadius: radius.full, alignItems: 'center',
            justifyContent: 'center', backgroundColor: !planned ? c.surfaceAlt : progress === 1 ? c.accent : c.accentSoft }}>
            <Text variant="caption" style={{ color: failed ? c.danger : progress === 1 ? c.onAccent : planned ? c.accentStrong : c.textMuted }}>
              {!planned ? '–' : failed ? '×' : progress === 1 ? '✓' : progress ? '◐' : '○'}
            </Text>
          </View>
        </View>;
      })}
    </View>)}
  </Card>;
}

function HabitDetails({ today, selected, periods }: { today: string; selected: HabitPeriod[]; periods: HabitPeriod[] }) {
  const c = useColors();
  const [yearOffset, setYearOffset] = useState(0);
  const year = Number(today.slice(0, 4)) + yearOffset;
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const values = averageByDate(selected);
  const activity = enumerateDates(startOfWeek(first), endOfWeek(last));
  const groups = activity.filter((_, i) => i % 7 === 0).map((_, i) => activity.slice(i * 7, i * 7 + 7));
  const missed = habitBreaks(periods.reduce<HabitPeriod[]>((result, p) => {
    if (values.get(p.date) === 0 && p.status === 'missed' && !result.some((day) => day.date === p.date)) result.push(p);
    return result;
  }, []).sort((a, b) => a.date.localeCompare(b.date)));

  return <>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="heading" style={{ flex: 1 }}>Активность · {year}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Предыдущий год" onPress={() => setYearOffset((n) => n - 1)}
        style={{ padding: spacing.sm }}><Text variant="heading" tone="accent">‹</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Следующий год" disabled={!yearOffset} onPress={() => setYearOffset((n) => n + 1)}
        style={{ padding: spacing.sm }}><Text variant="heading" tone={yearOffset ? 'accent' : 'faint'}>›</Text></Pressable>
    </View>
    <Card style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', gap: 1 }} accessible
        accessibilityLabel={`Дней с прогрессом за ${year} год: ${activity.filter((d) => d >= first && d <= last && (values.get(d) ?? 0) > 0).length}`}>
        {groups.map((group) => <View key={group[0]} style={{ flex: 1, gap: 1 }}>
          {group.map((d) => <View key={d} style={{ aspectRatio: 1, borderRadius: 2,
            backgroundColor: d < first || d > last ? 'transparent' : (values.get(d) ?? 0) > 0 ? c.accent : c.border,
            opacity: (values.get(d) ?? 0) > 0 ? 0.35 + 0.65 * (values.get(d) ?? 0) : 1 }} />)}
        </View>)}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {['Янв', 'Март', 'Май', 'Июль', 'Сент', 'Нояб'].map((label) => <Text key={label} variant="caption" tone="muted">{label}</Text>)}
      </View>
    </Card>
    <Text variant="heading">Перерывы за период</Text>
    <Card style={{ gap: spacing.sm }}>
      {missed.length ? missed.map(({ start, end, count }) => (
        <Text key={start} variant="caption">{shortDate(start)}{end !== start ? `–${shortDate(end)}` : ''} · {count} пропущ.</Text>
      )) : <Text variant="caption" tone="muted">Пропусков нет.</Text>}
    </Card>
  </>;
}

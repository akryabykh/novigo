// Inline editor for ALL goals of one horizon (day / week / month) at once.
// Enforces that the horizon's weights sum to 100%. Each goal has a period
// (starts today, forever or until a date). Add several goals in one flow.
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { NewGoal } from '../../core/data';
import type { Goal, GoalKind, GoalMode, Timeframe } from '../../core/domain';
import { addDays, equalWeights, periodRange, redistributeWeights, validateWeights, weekdayMon0 } from '../../core/logic';
import { WEEKDAYS_SHORT } from '../calendar/format';
import type { GoalUpdate } from '../queries';
import { Button, Card, Input, ProgressBar, Text, TrashIcon } from '../../ui/components';
import { radius, spacing, timeframeColor, timeframeLabel } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';

import { isRealDate, parseDecimal, parseWeight } from './editor-validation';
import { TaskTagPicker } from './TaskTagPicker';

interface Row {
  key: string;
  id?: string;
  title: string;
  target: string;
  weight: string;
  startDate: string;
  endDate: string | null;
  tag: Goal['tag'];
  weekdayMask: number | null;
  unit: string;
  emoji: string;
  step: string;
  mode: GoalMode;
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];
const fmtDay = (d: string) => `${Number(d.split('-')[2])} ${MONTHS_GEN[Number(d.split('-')[1]) - 1]}`;

const pad = (n: number) => String(n).padStart(2, '0');
function addMonths(d: string, n: number): string {
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  const y2 = dt.getUTCFullYear();
  const m2 = dt.getUTCMonth() + 1;
  const last = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  return `${y2}-${pad(m2)}-${pad(Math.min(day, last))}`;
}

let counter = 0;
const blankRow = (start: string): Row => ({
  key: `n${counter++}`,
  title: '',
  target: '1', // по умолчанию 1
  weight: '',
  startDate: start,
  endDate: null,
  tag: null,
  weekdayMask: null,
  unit: '',
  emoji: '',
  step: '1',
  mode: 'repeat',
});

// Разложить веса поровну по строкам (единый helper, сумма = ровно 100).
function equalizeRows(list: Row[]): Row[] {
  if (list.length === 0) return list;
  const w = equalWeights(list.length);
  return list.map((x, i) => ({ ...x, weight: String(w[i]) }));
}
// Убрать строку и разложить её вес между оставшимися (сумма = ровно 100).
function removeAndRedistribute(list: Row[], key: string): Row[] {
  const removed = list.find((x) => x.key === key);
  const rest = list.filter((x) => x.key !== key);
  if (!removed || rest.length === 0) return rest;
  const w = redistributeWeights(rest.map((x) => parseWeight(x.weight) || 0), parseWeight(removed.weight) || 0);
  return rest.map((x, i) => ({ ...x, weight: String(w[i]) }));
}
const fromGoal = (g: Goal): Row => ({
  key: g.id,
  id: g.id,
  title: g.title,
  target: String(g.target),
  weight: String(g.weight),
  startDate: g.startDate,
  endDate: g.endDate,
  tag: g.tag ?? null,
  weekdayMask: g.weekdayMask ?? null,
  unit: g.unit ?? '',
  emoji: g.emoji ?? '',
  step: String(g.step ?? 1),
  mode: g.mode ?? 'repeat',
});

export interface SavePayload {
  updates: GoalUpdate[];
  creates: NewGoal[];
  deletes: string[];
}

export function HorizonEditor({
  scope,
  kind = 'goal',
  existing,
  defaultStart,
  addNew,
  copyFrom,
  focusId,
  saving,
  serverError,
  onSave,
  onCancel,
}: {
  scope: Timeframe;
  /** 'goal' — count + manual weights; 'task' — checkbox item, weights auto-equal */
  kind?: GoalKind;
  existing: Goal[];
  /** start date for newly-added goals (the day you're creating them on, never in the past) */
  defaultStart: string;
  /** open with a fresh blank goal already prepended, ready to fill */
  addNew?: boolean;
  copyFrom?: Goal;
  focusId?: string;
  saving?: boolean;
  /** message from a failed save mutation (kept open so the user can retry) */
  serverError?: string | null;
  onSave: (payload: SavePayload) => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const color = timeframeColor[scope];
  const isTask = kind === 'task';
  const newStart = isTask ? periodRange(scope, defaultStart).start : defaultStart;

  const [rows, setRows] = useState<Row[]>(() => {
    const base = existing.map(fromGoal);
    if (!addNew && base.length) {
      return isTask || focusId || validateWeights(existing).ok ? base : equalizeRows(base);
    }
    const next = blankRow(newStart);
    if (copyFrom) {
      const { title, target, weekdayMask, unit, emoji, step, mode } = fromGoal(copyFrom);
      Object.assign(next, { title, target, weekdayMask, unit, emoji, step, mode });
    }
    return equalizeRows([next, ...base]);
  });
  const [originalIds] = useState(() => existing.map((g) => g.id));
  const [error, setError] = useState<string | null>(null);

  // A task belongs to one selected calendar period, regardless of its scope.
  const taskEnd = (start: string): string => periodRange(scope, start).end;

  const update = (key: string, patch: Partial<Row>) =>
    setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  // adding a goal re-splits weights equally across all goals (user can tweak after)
  const add = () => setRows((r) => equalizeRows([blankRow(newStart), ...r]));
  const remove = (key: string) => setRows((r) => removeAndRedistribute(r, key));
  const distribute = () => setRows((r) => equalizeRows(r));

  const sum = rows.reduce((s, r) => s + (parseWeight(r.weight) || 0), 0);
  const remaining = Math.round((100 - sum) * 10) / 10;

  const save = () => {
    if (saving) return;
    setError(null);
    if (rows.length === 0) return setError(isTask ? 'Добавь хотя бы одну задачу' : 'Добавь хотя бы одну цель');
    const parsed = rows.map((r) => ({
      row: r,
      title: r.title.trim(),
      target: parseDecimal(r.target),
      step: parseDecimal(r.step),
      weight: parseWeight(r.weight),
    }));
    for (const p of parsed) {
      if (focusId && p.row.id !== focusId) continue;
      if (!p.title) return setError(isTask ? 'У каждой задачи должно быть название' : 'У каждой цели должно быть название');
      if (!isTask && (!Number.isFinite(p.target) || p.target <= 0))
        return setError(`Кол-во (> 0) для «${p.title || '—'}»`);
      if (!isTask && (!Number.isFinite(p.step) || p.step <= 0))
        return setError(`Укажи положительный шаг для «${p.title}»`);
      if (!isTask && scope === 'day' && p.row.weekdayMask === 0)
        return setError(`Выбери дни недели для «${p.title}»`);
      if (!isTask && (!Number.isFinite(p.weight) || p.weight < 0 || p.weight > 100))
        return setError('Вес должен быть числом от 0 до 100');
      if (p.row.endDate) {
        if (!isRealDate(p.row.endDate)) return setError('Укажи существующую дату в формате ГГГГ-ММ-ДД');
        if (p.row.endDate < p.row.startDate) return setError('Дата окончания не раньше начала');
      }
    }
    if (!isTask && !focusId && !validateWeights(parsed).ok)
      return setError(`Сумма весов «${timeframeLabel[scope].toLowerCase()}» должна быть 100% (сейчас ${Math.round(sum)}%)`);

    // tasks: count is always 1 and weights split equally (single helper, sum = 100)
    const taskWeights = equalWeights(parsed.length);
    const updates: GoalUpdate[] = [];
    const creates: NewGoal[] = [];
    parsed.forEach((p, i) => {
      if (focusId && p.row.id !== focusId) return;
      const target = isTask ? 1 : p.target;
      const weight = isTask ? taskWeights[i] : p.weight;
      const endDate = isTask && !p.row.id ? taskEnd(p.row.startDate) : p.row.endDate;
      const details = isTask ? { tag: p.row.tag ?? null } : {
        unit: p.row.unit.trim() || null,
        emoji: p.row.emoji || null,
        step: p.step,
        ...(scope === 'day' ? { weekdayMask: p.row.mode === 'cumulative' || p.row.weekdayMask === 127 ? null : p.row.weekdayMask } : {}),
      };
      if (p.row.id) updates.push({ id: p.row.id, title: p.title, target, weight, endDate, ...details });
      else
        creates.push({ kind, title: p.title, timeframe: scope, target, weight, startDate: p.row.startDate, endDate,
          ...(!isTask && p.row.mode === 'cumulative' ? { mode: p.row.mode } : {}), ...details });
    });
    const keptIds = new Set(rows.map((r) => r.id).filter(Boolean) as string[]);
    const deletes = originalIds.filter((id) => !keptIds.has(id));

    onSave({ updates, creates, deletes });
  };

  return (
    <View style={{ gap: spacing.md }}>
      {/* compact action bar on top */}
      <View style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button title="Сохранить" size="md" onPress={save} loading={saving} />
          </View>
          <Button title="Отмена" size="md" variant="secondary" fullWidth={false} onPress={onCancel} disabled={saving} />
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {!focusId ? <Pressable
            disabled={saving}
            onPress={add}
            style={{
              flex: 1,
              height: 38,
              borderRadius: radius.md,
              borderWidth: 1.5,
              borderColor: c.border,
              borderStyle: 'dashed',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text variant="label" style={{ color }}>
              ＋ Ещё {isTask ? 'задача' : 'цель'}
            </Text>
          </Pressable> : null}
          {!isTask && !focusId && rows.length > 1 ? (
            <Pressable
              disabled={saving}
              onPress={distribute}
              style={{
                height: 38,
                paddingHorizontal: spacing.lg,
                borderRadius: radius.md,
                backgroundColor: c.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <Text variant="label" tone="muted">
                Поровну
              </Text>
            </Pressable>
          ) : null}
        </View>
        {error || serverError ? (
          <Text variant="caption" tone="danger">
            {error ?? serverError}
          </Text>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} />
        <Text variant="heading" style={{ flex: 1 }}>
          {isTask ? 'Задачи' : 'Цели'} · {timeframeLabel[scope].toLowerCase()}
        </Text>
        {!isTask && !focusId ? (
          <Text
            variant="caption"
            style={{ color: remaining === 0 ? c.success : remaining < 0 ? c.danger : c.textMuted }}>
            {remaining === 0 ? '100% ✓' : remaining > 0 ? `ост. ${remaining}%` : `+${Math.abs(remaining)}%`}
          </Text>
        ) : null}
      </View>
      {!isTask && !focusId ? (
        <ProgressBar
          progress={Math.min(1, sum / 100)}
          color={remaining < 0 ? c.danger : sum === 100 ? c.success : color}
        />
      ) : null}
      <Text variant="caption" tone="faint">
        {isTask
          ? scope === 'day'
            ? `Задача на этот день (${fmtDay(newStart)}).`
            : `Задачи только на ${scope === 'week' ? 'эту неделю' : 'этот месяц'} (с ${fmtDay(newStart)}).`
          : `Новые цели начнутся с ${fmtDay(defaultStart)}.`}
      </Text>

      {rows.filter((row) => !focusId || row.id === focusId).map((r) => (
        <Card key={r.key}>
          <View style={{ gap: spacing.sm }}>
            {/* row 1: title + delete */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Input
                  editable={!saving}
                  value={r.title}
                  onChangeText={(t) => update(r.key, { title: t })}
                  placeholder={isTask ? 'Название задачи' : 'Название цели'}
                />
              </View>
              {!focusId ? <Pressable
                disabled={saving}
                onPress={() => remove(r.key)}
                hitSlop={8}
                style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, padding: 4 })}>
                <TrashIcon size={20} color={c.danger} strokeWidth={1.8} />
              </Pressable> : null}
            </View>

            {isTask ? <TaskTagPicker value={r.tag ?? null} onChange={(tag) => update(r.key, { tag })} disabled={saving} /> : null}
            {!isTask && !r.id ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                <Chip label="Повторять" color={color} active={r.mode === 'repeat'} disabled={saving}
                  onPress={() => update(r.key, { mode: 'repeat' })} />
                <Chip label="До результата" color={color} active={r.mode === 'cumulative'} disabled={saving}
                  onPress={() => update(r.key, { mode: 'cumulative', endDate: null, weekdayMask: null })} />
              </View>
            ) : null}

            {!isTask ? (
              <View style={{ gap: spacing.sm }}>
                <Text variant="label">Эмодзи</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                  {['🎯', '💧', '📚', '🏃', '🏋️', '🌿', '📝', '☀️', '🧘', '🎨', '🎵', '🌙'].map((emoji) => (
                    <Chip key={emoji} label={emoji} active={(r.emoji || '🎯') === emoji} color={color}
                      disabled={saving} onPress={() => update(r.key, { emoji })} />
                  ))}
                </View>
              </View>
            ) : null}
            {!isTask ? (
              <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Input label="Количество" value={r.target} editable={!saving} keyboardType="decimal-pad"
                    onChangeText={(target) => update(r.key, { target })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Шаг кнопки +" value={r.step} editable={!saving} keyboardType="decimal-pad"
                    onChangeText={(step) => update(r.key, { step })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Input label="Ед. измерения" value={r.unit} editable={!saving} maxLength={24}
                    placeholder="Например, л" onChangeText={(unit) => update(r.key, { unit })} />
                </View>
              </View>
            ) : null}
            {!isTask && r.mode === 'repeat' && scope === 'day' ? (
              <View style={{ gap: spacing.sm }}>
                <Text variant="label">Расписание</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                  <Chip disabled={saving} label="Каждый день" active={r.weekdayMask === null} color={color}
                    onPress={() => update(r.key, { weekdayMask: null })} />
                  <Chip disabled={saving} label="По дням недели" active={r.weekdayMask !== null} color={color}
                    onPress={() => { if (r.weekdayMask === null) update(r.key, { weekdayMask: 1 << weekdayMon0(r.startDate) }); }} />
                </View>
                {r.weekdayMask !== null ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                    {WEEKDAYS_SHORT.map((day, index) => (
                      <Chip key={day} disabled={saving} label={day} active={Boolean(r.weekdayMask! & (1 << index))}
                        color={color} onPress={() => update(r.key, { weekdayMask: r.weekdayMask! ^ (1 << index) })} />
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}
            {!isTask ? (
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', flexWrap: 'wrap', gap: spacing.sm }}>
                {!focusId ? <View style={{ width: 92 }}>
                  <Input
                    editable={!saving}
                    value={r.weight}
                    onChangeText={(t) => update(r.key, { weight: t })}
                    keyboardType="numeric"
                    placeholder="вес %"
                  />
                </View> : null}
                {r.mode === 'repeat' ? <>
                  <Chip disabled={saving} label="Навсегда" active={!r.endDate} color={color} onPress={() => update(r.key, { endDate: null })} />
                  <Chip disabled={saving} label="До даты" active={!!r.endDate} color={color}
                    onPress={() => update(r.key, { endDate: r.endDate ?? addMonths(r.startDate, 1) })} />
                </> : null}
              </View>
            ) : null}

            {!isTask && r.endDate ? (
              <View style={{ gap: spacing.sm }}>
                <Input
                  editable={!saving}
                  value={r.endDate}
                  onChangeText={(t) => update(r.key, { endDate: t })}
                  placeholder="2026-12-31"
                  autoCapitalize="none"
                />
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Chip disabled={saving} label="+1 нед" color={color} onPress={() => update(r.key, { endDate: addDays(r.startDate, 7) })} />
                  <Chip disabled={saving} label="+1 мес" color={color} onPress={() => update(r.key, { endDate: addMonths(r.startDate, 1) })} />
                  <Chip disabled={saving} label="+3 мес" color={color} onPress={() => update(r.key, { endDate: addMonths(r.startDate, 3) })} />
                </View>
              </View>
            ) : null}
          </View>
        </Card>
      ))}

    </View>
  );
}

function Chip({
  label,
  disabled,
  active,
  color,
  onPress,
}: {
  label: string;
  disabled?: boolean;
  active?: boolean;
  color: string;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingHorizontal: spacing.md,
        height: 36,
        borderRadius: radius.md,
        borderWidth: 1.5,
        borderColor: active ? color : c.border,
        backgroundColor: active ? c.surface : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Text variant="label" style={{ color: active ? color : c.textMuted }}>
        {label}
      </Text>
    </Pressable>
  );
}

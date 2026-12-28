import { addDays, computeRings, goalCurrent, isActiveOn, isHabitScheduledOn, overlaps, periodRange, TIMEFRAMES } from '../../../src/core/logic/index.ts';

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', timeZone: 'UTC',
});
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' });
const localClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
});
const taskLabels = { day: 'Дневные задачи', week: 'Задачи недели', month: 'Задачи месяца' };
export const novigoUrl = 'https://novigo-orpin.vercel.app/';

export function localTime(now = new Date()) {
  const parts = Object.fromEntries(localClock.formatToParts(now).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export function dueReports(today) {
  const yesterday = addDays(today, -1);
  return TIMEFRAMES.map((kind) => ({ kind, ...periodRange(kind, yesterday) }))
    .filter(({ end }) => end === yesterday);
}

function heading({ kind, start, end }) {
  if (kind === 'day') return `📅 Итоги дня · ${dateFormat.format(new Date(end))}`;
  if (kind === 'week') return `🗓️ Итоги недели · ${dateFormat.format(new Date(start))} – ${dateFormat.format(new Date(end))}`;
  return `📊 Итоги месяца · ${monthFormat.format(new Date(end))} ${end.slice(0, 4)}`;
}

export function reportText(report, goals, logs, restDays = new Set()) {
  const { kind, start, end } = report;
  const horizons = TIMEFRAMES.slice(0, TIMEFRAMES.indexOf(kind) + 1);
  const lines = [heading(report), ''];
  const tasks = goals.filter((goal) => goal.kind === 'task');
  const tasksFor = (timeframe) => tasks.filter((task) => {
    if (task.timeframe !== timeframe) return false;
    const period = periodRange(timeframe, task.startDate);
    return period.end >= start && period.end <= end;
  });
  for (const timeframe of horizons) {
    const scoped = tasksFor(timeframe);
    if (scoped.length) {
      const done = scoped.filter((task) => goalCurrent(task, logs, task.startDate) >= task.target).length;
      lines.push(`${taskLabels[timeframe]} · ${done} из ${scoped.length} (${Math.round(done * 100 / scoped.length)}%)`);
    }
  }
  if (lines.length === 2) lines.push('Задачи · ничего не запланировано');

  if (kind === 'day' && restDays.has(end)) return [...lines, '🌿 Выходной для задач и целей'].join('\n');
  const personalGoals = goals.filter((goal) => goal.kind === 'goal');
  if (personalGoals.some((goal) => horizons.includes(goal.timeframe) && overlaps(goal, start, end))) {
    const ratings = computeRings(personalGoals, logs, end, restDays);
    lines.push(`Прогресс целей · ${Math.round(ratings[kind] * 100)}%`);
    const closed = personalGoals.filter((goal) => goal.closeReason === 'completed' && goal.closedOn &&
      goal.closedOn >= start && goal.closedOn <= end).length;
    if (closed) lines.push(`Закрыто целей · ${closed}`);
  } else {
    lines.push('Цели · ничего не запланировано');
  }
  if (kind === 'day' || kind === 'week') {
    const goalsForPeriod = personalGoals.filter((goal) => goal.timeframe === kind &&
      (kind === 'day' ? isActiveOn(goal, end) && isHabitScheduledOn(goal, end) : overlaps(goal, start, end)));
    const periodLabel = kind === 'day' ? 'день' : 'неделю';
    for (const [label, items] of [
      [`Задачи за ${periodLabel}`, tasksFor(kind)],
      [`Цели за ${periodLabel}`, goalsForPeriod],
    ]) {
      if (!items.length) continue;
      lines.push('', label);
      for (const item of items.map((goal) => ({ goal, value: goalCurrent(goal, logs, end) }))
        .sort((a, b) => Number(b.value >= b.goal.target) - Number(a.value >= a.goal.target))) {
        const { goal, value } = item;
        const mark = value >= goal.target ? '✅' : '❌';
        const amount = goal.kind === 'goal' ? ` · ${Number(value.toPrecision(12))}/${goal.target}${goal.unit ? ' ' + goal.unit : ''}` : '';
        lines.push(`${mark} ${goal.title.replace(/\s+/g, ' ').trim()}${amount}`);
      }
    }
  }
  return lines.join('\n');
}

export function planText(date, goals, logs) {
  const lines = [`☀️ План на ${dateFormat.format(new Date(date))}`];
  const openTasks = goals.filter((goal) => goal.kind === 'task' &&
    isActiveOn(goal, date) && goalCurrent(goal, logs, date) < goal.target);
  for (const timeframe of TIMEFRAMES) {
    const tasks = openTasks.filter((task) => task.timeframe === timeframe);
    if (!tasks.length) continue;
    lines.push('', taskLabels[timeframe]);
    for (const task of tasks) lines.push(`• ${task.title.replace(/\s+/g, ' ').trim()}`);
  }
  if (!openTasks.length) lines.push('', 'Открытых задач нет.');
  return lines.join('\n');
}

export function findPrivateChat(updates, username) {
  const expected = username.replace(/^@/, '').toLowerCase();
  if (!expected) return null;
  for (const update of updates) {
    const { message } = update;
    if (message?.chat?.type === 'private' &&
      Number.isSafeInteger(message.chat.id) && message.chat.id > 0 &&
      message.from?.id === message.chat.id &&
      message.from?.username?.toLowerCase() === expected &&
      /^\/start(?:@\w+)?(?:\s|$)/.test(message.text ?? '')) {
      return message.chat.id;
    }
  }
  return null;
}

export function messageParts(text) {
  const parts = [];
  let part = '';
  for (const line of text.split('\n')) {
    for (const piece of line.match(/(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[^\uD800-\uDBFF]){1,1800}/g) ?? ['']) {
      if (part.length + piece.length + 1 > 3800 && part) {
        parts.push(part.trim());
        part = '';
      }
      part += (part ? '\n' : '') + piece;
    }
  }
  if (part.trim()) parts.push(part.trim());
  return parts;
}

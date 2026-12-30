import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { handler } from '../supabase/functions/novigo-telegram-reports/index.mjs';
import { dueReports, findPrivateChat, localTime, planText, reportText } from '../supabase/functions/novigo-telegram-reports/report.mjs';
import { computeRings } from '../src/core/logic/index.ts';

const today = '2029-01-01';
const previous = '2028-12-31';
const reportTime = new Date('2029-01-01T00:00:00Z');
const ownerId = '10000000-0000-4000-8000-000000000001';
const hookKey = 'a'.repeat(64);
const hookHash = createHash('sha256').update(hookKey).digest('hex');
const environment = { projectUrl: 'https://fixture.test', serviceKey: 'fixture-service', botToken: 'fixture-bot' };
const startMessage = (name, id, type = 'private') => ({
  message: { chat: { id, type }, from: { id, username: name }, text: '/start' },
});

test('local midnight and calendar closure determine the three reports', () => {
  assert.deepEqual(localTime(new Date('2028-12-31T17:00:00Z')), { date: today, hour: 0 });
  assert.deepEqual(localTime(reportTime), { date: today, hour: 7 });
  assert.deepEqual(dueReports(today), [
    { kind: 'day', start: previous, end: previous },
    { kind: 'week', start: '2028-12-25', end: previous },
    { kind: 'month', start: '2028-12-01', end: previous },
  ]);
  assert.deepEqual(dueReports('2029-01-02').map(({ kind }) => kind), ['day']);
});

test('the summary uses calendar-period tasks and the Novigo goal ring', () => {
  const make = (id, kind, timeframe, startDate, endDate) => ({
    id, userId: ownerId, kind, title: 'Fixture', timeframe, target: 1, weight: 100, startDate, endDate,
  });
  const goals = [
    make('daily', 'task', 'day', previous, previous),
    make('weekly', 'task', 'week', '2028-12-25', previous),
    make('next-week', 'task', 'week', today, '2029-01-07'),
    make('goal', 'goal', 'day', previous, null),
  ];
  const logs = ['daily', 'goal'].map((goalId) => ({ goalId, date: previous, value: 1 }));
  const [, week] = dueReports(today);
  const text = reportText(week, goals, logs);
  assert.match(text, /Дневные задачи · 1 из 1 \(100%\)/);
  assert.match(text, /Задачи недели · 0 из 1 \(0%\)/);
  assert.ok(text.includes(`Прогресс целей · ${Math.round(computeRings([goals.at(-1)], logs, previous).week * 100)}%`));
});

test('weekly reports list weekly tasks and goal progress only', () => {
  const weekly = { timeframe: 'week', startDate: '2028-12-25', endDate: previous, weight: 100 };
  const items = [
    { ...weekly, id: 'done', kind: 'task', title: 'Готовая задача', target: 1 },
    { ...weekly, id: 'todo', kind: 'task', title: 'Открытая задача', target: 1 },
    { ...weekly, id: 'goal', kind: 'goal', title: 'Тренировки', target: 3 },
    { ...weekly, id: 'daily', timeframe: 'day', kind: 'goal', title: 'Дневная цель', target: 1 },
  ];
  const text = reportText(dueReports(today)[1], items, [
    { goalId: 'done', date: previous, value: 1 },
    { goalId: 'goal', date: '2028-12-26', value: 2 },
  ]);
  assert.match(text, /Задачи за неделю/);
  assert.match(text, /Цели за неделю/);
  assert.match(text, /✅ Готовая задача/);
  assert.match(text, /❌ Открытая задача/);
  assert.match(text, /❌ Тренировки · 2\/3/);
  assert.doesNotMatch(text, /Дневная цель/);
});

test('pairing accepts Start only from the expected private chat', () => {
  const updates = [startMessage('someone', 41), startMessage('owner', 42, 'group'),
    { message: { ...startMessage('owner', 44).message, text: 'Hello' } },
    startMessage('Owner', 43)];
  assert.equal(findPrivateChat(updates, '@owner'), 43);
  assert.equal(findPrivateChat(updates.slice(0, -1), '@owner'), null);
});

const runRequest = (mode, key = hookKey) => new Request('https://fixture.test/function', {
  method: 'POST', headers: { 'x-novigo-report-key': key }, body: JSON.stringify({ mode }),
});

function fakeServices({ updates = [startMessage('owner', 43)], sendResult } = {}) {
  let link;
  const claims = new Map();
  const sent = [];
  const deliveryDates = new Map();
  const request = async (input, init = {}) => {
    const url = new URL(input);
    const resource = url.pathname.split('/').at(-1);
    const body = init.body && JSON.parse(init.body);
    if (url.hostname === 'api.telegram.org') {
      if (resource === 'getUpdates') return Response.json({ ok: true, result: updates });
      sent.push(body);
      if (sendResult) return sendResult();
      return Response.json({ ok: true });
    }
    if (resource === 'telegram_report_settings') {
      return Response.json([{ user_id: ownerId, telegram_username: 'owner', hook_key_hash: hookHash }]);
    }
    if (resource === 'telegram_report_links') {
      assert.equal(url.searchParams.get('user_id') ?? body?.user_id, init.method === 'POST' ? ownerId : `eq.${ownerId}`);
      if (init.method === 'POST') {
        link ??= body;
        return new Response(null, { status: 201 });
      }
      return Response.json(link ? [link] : []);
    }
    if (resource === 'telegram_report_deliveries') {
      if (init.method === 'POST') {
        if (claims.has(body.kind)) return Response.json([]);
        claims.set(body.kind, 'sending');
        deliveryDates.set(body.kind, body.period_end);
        return Response.json([body]);
      }
      if (init.method === 'PATCH' || init.method === 'DELETE') {
        const kind = url.searchParams.get('kind').slice(3);
        if (init.method === 'PATCH') claims.set(kind, body.status);
        else claims.delete(kind);
        return new Response(null, { status: 204 });
      }
      return Response.json([...claims].map(([kind]) => ({ kind, period_end: deliveryDates.get(kind) })));
    }
    if (resource === 'rest_days') {
      assert.equal(url.searchParams.get('order'), 'day.asc');
      assert.equal(url.searchParams.get('user_id'), `eq.${ownerId}`);
      return Response.json([]);
    }
    assert.equal(resource, 'goals');
    assert.equal(url.searchParams.get('user_id'), `eq.${ownerId}`);
    assert.ok([`lte.${previous}`, `lte.${today}`].includes(url.searchParams.get('start_date')));
    return Response.json([]);
  };
  return { request, claims, sent };
}

test('an unauthorized, unpaired, or out-of-schedule run sends nothing', async () => {
  const { request, sent } = fakeServices({ updates: [startMessage('someone', 41)] });
  const app = handler(environment, request, () => reportTime);
  assert.equal((await app(runRequest('send', 'invalid'))).status, 401);
  assert.equal((await app(runRequest('send', 'b'.repeat(64)))).status, 401);
  assert.deepEqual(await (await app(runRequest('send'))).json(), { status: 'waiting for Start' });
  const earlier = handler(environment, request, () => new Date('2028-12-31T23:59:00Z'));
  assert.deepEqual(await (await earlier(runRequest('scheduled'))).json(), { status: 'outside schedule' });
  assert.equal(sent.length, 0);
});

test('overlapping runs send one private message per closed period', async () => {
  const { request, claims, sent } = fakeServices();
  const app = handler(environment, request, () => reportTime);
  await Promise.all([app(runRequest('scheduled')), app(runRequest('scheduled'))]);
  assert.deepEqual([...claims.values()], ['sent', 'sent', 'sent']);
  assert.equal(sent.length, 3);
  assert.ok(sent.every(({ text, parse_mode }) => parse_mode === "HTML" && text.startsWith("<b>")));
  assert.ok(sent.every((message) => message.chat_id === 43 && message.reply_markup.inline_keyboard.length === 1));
  assert.deepEqual(await (await app(runRequest('send'))).json(), { status: 'already processed' });
});

test('an uncertain Telegram response is recorded without duplicate retries', async () => {
  const { request, claims, sent } = fakeServices({ sendResult: () => { throw new Error('timeout'); } });
  const app = handler(environment, request, () => reportTime);
  await app(runRequest('scheduled'));
  await app(runRequest('scheduled'));
  assert.equal(sent.length, 3);
  assert.deepEqual([...claims.values()], ['uncertain', 'uncertain', 'uncertain']);
});

test('a rejected Telegram request can be retried on the next run', async () => {
  let attempts = 0;
  const { request, claims, sent } = fakeServices({ sendResult: () =>
    Response.json(attempts++ === 0 ? { ok: false, error_code: 429 } : { ok: true }) });
  const app = handler(environment, request, () => reportTime);
  await app(runRequest('scheduled'));
  assert.equal(claims.size, 2);
  await app(runRequest('scheduled'));
  assert.equal(claims.size, 3);
  assert.equal(sent.length, 4);
});


test('the morning plan lists even one open task and excludes finished and future tasks', () => {
  const task = { kind: 'task', timeframe: 'week', startDate: today, endDate: '2029-01-07', target: 1 };
  const goals = [
    { ...task, id: 'todo', title: 'Открытая задача' },
    { ...task, id: 'done', title: 'Готовая задача' },
    { ...task, id: 'later', title: 'Будущая задача', startDate: '2029-01-08', endDate: '2029-01-14' },
  ];
  const text = planText(today, goals, [{ goalId: 'done', date: today, value: 1 }]);
  assert.match(text, /Задачи недели\n• Открытая задача/);
  assert.doesNotMatch(text, /Готовая задача|Будущая задача/);
  assert.match(planText(today, [], []), /Открытых задач нет/);
});

test('the 8 AM run sends the morning plan once, including when empty', async () => {
  const { request, sent, claims } = fakeServices();
  let time = reportTime;
  const app = handler(environment, request, () => time);
  await app(runRequest('scheduled'));
  assert.equal(claims.has('plan'), false);

  time = new Date('2029-01-01T01:00:00Z');
  await Promise.all([app(runRequest('scheduled')), app(runRequest('scheduled'))]);
  assert.equal(claims.get('plan'), 'sent');
  assert.equal(sent.length, 4);
  assert.match(sent.at(-1).text, /План на 1 января/);
  assert.match(sent.at(-1).text, /Открытых задач нет/);
  assert.equal(sent.at(-1).reply_markup.inline_keyboard[0][0].url, 'https://novigo-orpin.vercel.app/tasks');
});

import { dueReports, findPrivateChat, localTime, messageParts, novigoUrl, planText, reportText } from './report.mjs';

const pageSize = 500;
const encoder = new TextEncoder();

async function matchesKey(received, expectedHash) {
  if (!expectedHash || expectedHash.length !== 64) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(received)));
  const actualHash = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  let difference = 0;
  for (let i = 0; i < actualHash.length; i++) difference |= actualHash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  return difference === 0;
}

export function handler(env, request = fetch, now = () => new Date()) {
  const { projectUrl, serviceKey, botToken } = env;

  async function db(table, query, init = {}) {
    const endpoint = new URL(`/rest/v1/${table}`, projectUrl);
    endpoint.search = new URLSearchParams(query);
    const response = await request(endpoint, {
      ...init,
      signal: AbortSignal.timeout(10000),
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
    });
    if (!response.ok) throw new Error(`database request failed (${response.status})`);
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  }

  async function readPages(table, filter) {
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
      const entries = await db(table, { ...filter, order: table === 'rest_days' ? 'day.asc' : 'id.asc', limit: pageSize, offset });
      rows.push(...entries);
      if (entries.length < pageSize) return rows;
    }
  }

  async function telegram(method, body) {
    const response = await request(`https://api.telegram.org/bot${botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    return response.json();
  }

  async function privateChat(ownerId, username) {
    const owner = { user_id: `eq.${ownerId}` };
    const [link] = await db('telegram_report_links', { ...owner, select: 'chat_id' });
    if (link) return link.chat_id;
    const updates = await telegram('getUpdates', { allowed_updates: ['message'], timeout: 0 });
    if (!updates.ok) throw new Error('could not check Telegram start message');
    const chatId = findPrivateChat(updates.result, username);
    if (!chatId) return null;

    // Pin the private chat ID so a later username change cannot redirect reports.
    await db('telegram_report_links', { on_conflict: 'user_id' }, {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({ user_id: ownerId, chat_id: chatId }),
    });
    const [linked] = await db('telegram_report_links', { ...owner, select: 'chat_id' });
    return linked?.chat_id ?? null;
  }

  async function workspace(ownerId, through) {
    const rows = await readPages('goals', {
      select: 'id,title,unit,kind,timeframe,target,weight,start_date,end_date,weekday_mask,goal_mode,closed_on,close_reason',
      user_id: `eq.${ownerId}`, archived: 'eq.false', start_date: `lte.${through}`,
    });
    const goals = rows.map((row) => ({
      id: row.id, title: row.title, unit: row.unit, kind: row.kind, timeframe: row.timeframe, target: Number(row.target), weight: Number(row.weight),
      startDate: row.start_date, endDate: row.end_date, weekdayMask: row.weekday_mask, mode: row.goal_mode,
      closedOn: row.closed_on, closeReason: row.close_reason,
    }));
    const logs = [];
    for (let offset = 0; offset < goals.length; offset += 80) {
      const ids = goals.slice(offset, offset + 80).map((goal) => goal.id);
      const entries = await readPages('daily_logs', {
        select: 'id,goal_id,date,value', goal_id: `in.(${ids.join(',')})`, date: `lte.${through}`,
      });
      logs.push(...entries.map((row) => ({ goalId: row.goal_id, date: row.date, value: Number(row.value) })));
    }
    const days = await readPages('rest_days', { select: 'day', user_id: `eq.${ownerId}`, day: `lte.${through}` });
    return { goals, logs, restDays: new Set(days.map((row) => row.day)) };
  }

  async function sendReport(chatId, text, page = 'statistics') {
    const parts = messageParts(text);
    for (const [index, part] of parts.entries()) {
      const result = await telegram('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: part.split('\n').map((line, lineIndex) => {
          const escaped = line.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
          return index === 0 && lineIndex === 0 ? `<b>${escaped}</b>` : escaped;
        }).join('\n'),
        ...(index === parts.length - 1 ? {
          reply_markup: { inline_keyboard: [[{ text: 'Открыть Novigo', url: novigoUrl + page }]] },
        } : {}),
      });
      if (!result.ok) return index === 0 ? result : {};
    }
    return { ok: true };
  }

  async function deliver(ownerId, chatId, report, text) {
    const identity = { user_id: ownerId, kind: report.kind, period_end: report.end };
    const key = Object.fromEntries(Object.entries(identity).map(([field, value]) => [field, `eq.${value}`]));
    const claims = await db('telegram_report_deliveries', { on_conflict: 'user_id,kind,period_end' }, {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
      body: JSON.stringify(identity),
    });
    if (!claims.length) return 'skipped';
    let result;
    try {
      result = await sendReport(chatId, text, report.kind === 'plan' ? 'tasks' : 'statistics');
    } catch {
      // The request may have reached Telegram. Keep the claim to prevent a duplicate.
      await db('telegram_report_deliveries', key, { method: 'PATCH', body: JSON.stringify({ status: 'uncertain' }) });
      return 'uncertain';
    }
    if (result.ok === false && (result.error_code === 429 || result.error_code >= 500)) {
      // Telegram explicitly rejected this attempt. The next scheduled run can retry.
      await db('telegram_report_deliveries', key, { method: 'DELETE' });
      return 'retry';
    }
    const status = result.ok === true ? 'sent' : result.ok === false ? 'failed' : 'uncertain';
    await db('telegram_report_deliveries', key, { method: 'PATCH', body: JSON.stringify({ status }) });
    return status;
  }

  return async (incoming) => {
    if (incoming.method !== 'POST') return Response.json({ error: 'method' }, { status: 405 });
    const key = incoming.headers.get('x-novigo-report-key');
    if (!key || !/^[a-f0-9]{64}$/.test(key)) {
      return Response.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (!projectUrl || !serviceKey || !botToken) {
      return Response.json({ error: 'setup incomplete' }, { status: 503 });
    }

    try {
      const [settings] = await db('telegram_report_settings', {
        id: 'eq.true', select: 'user_id,telegram_username,hook_key_hash',
      });
      if (!settings || !await matchesKey(key, settings.hook_key_hash)) {
        return Response.json({ error: 'unauthorized' }, { status: 401 });
      }
      const { user_id: ownerId, telegram_username: username } = settings;
      const { mode } = await incoming.json();
      if (mode !== 'link' && mode !== 'send' && mode !== 'scheduled' && mode !== 'details') {
        return Response.json({ error: 'mode' }, { status: 400 });
      }
      const { date, hour } = localTime(now());
      if (mode === 'scheduled' && (hour < 7 || hour >= 10)) {
        return Response.json({ status: 'outside schedule' });
      }
      const chatId = await privateChat(ownerId, username);
      if (!chatId) return Response.json({ status: 'waiting for Start' });
      if (mode === 'link') return Response.json({ status: 'linked' });

      const due = dueReports(date);
      if (mode === 'details') {
        const { goals, logs, restDays } = await workspace(ownerId, due[0].end);
        const result = await sendReport(chatId, reportText(due[0], goals, logs, restDays));
        return Response.json({ status: result.ok ? 'sent' : 'failed' });
      }
      const includePlan = mode === 'scheduled' && hour >= 8;
      if (includePlan) due.push({ kind: 'plan', end: date });
      const processed = await db('telegram_report_deliveries', {
        select: 'kind,period_end', user_id: `eq.${ownerId}`,
        period_end: includePlan ? `in.(${due[0].end},${date})` : `eq.${due[0].end}`,
      });
      const periods = due.filter(({ kind, end }) =>
        !processed.some((record) => record.kind === kind && record.period_end === end));
      if (!periods.length) return Response.json({ status: 'already processed' });
      const hasPlan = periods.some(({ kind }) => kind === 'plan');
      const data = await workspace(ownerId, hasPlan ? date : due[0].end);
      const outcomes = [];
      for (const period of periods) {
        const text = period.kind === 'plan'
          ? planText(date, data.goals, data.logs)
          : reportText(period, data.goals, data.logs, data.restDays);
        outcomes.push({ kind: period.kind, status: await deliver(ownerId, chatId, period, text) });
      }
      return Response.json({ outcomes });
    } catch {
      // Do not log request URLs, bot credentials or message contents.
      return Response.json({ error: 'report run failed' }, { status: 502 });
    }
  };
}

const runtime = globalThis.Deno;
if (runtime) {
  runtime.serve(handler({
    projectUrl: runtime.env.get('SUPABASE_URL'),
    serviceKey: runtime.env.get('SUPABASE_SERVICE_ROLE_KEY'),
    botToken: runtime.env.get('NOVIGO_TELEGRAM_BOT_TOKEN'),
  }));
}

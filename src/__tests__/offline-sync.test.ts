import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { webcrypto } from 'node:crypto';
import { QueryClient } from '@tanstack/react-query';

import { qk } from '../core/query';
import { addDays, todayISO } from '../core/logic';
import { listGoalsByUser, listLogsByGoals, supabase } from '../core/data';
import { mkGoal } from './fixtures';
import { applyOperation, loadOfflineWorkspace, queueHorizon, queueLogs, queueRestDay, queueTaskMove, resolveOfflineConflict, synchronize } from '../features/offline/sync';
import { readOffline } from '../features/offline/store';

jest.mock('../core/data', () => ({
  listGoalsByUser: jest.fn(), listLogsByGoals: jest.fn(),
  supabase: { from: jest.fn(), rpc: jest.fn() },
}));
jest.mock('../features/gamification/sync', () => ({ syncGamification: jest.fn() }));
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });

const uid = '11111111-1111-4111-8111-111111111111';
const old = mkGoal({ id: '22222222-2222-4222-8222-222222222222', userId: uid, timeframe: 'day' });
const create = { kind: 'goal' as const, title: 'Новая цель', timeframe: 'day' as const,
  target: 1, weight: 50, startDate: '2026-10-01', endDate: null };

describe('phone offline queue', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
    jest.mocked(supabase.rpc).mockReset();
    jest.mocked(supabase.from).mockReset();
    jest.mocked(listGoalsByUser).mockReset();
    jest.mocked(listLogsByGoals).mockReset();
  });
  test('reconnect sends a burst in order with the original receipt IDs', async () => {
    const account = 'burst';
    const qc = new QueryClient();
    const date = todayISO();
    qc.setQueryData(qk.workspace(account), { goals: [old], logs: [] });
    for (const value of [1, 2, 3]) {
      await queueLogs(account, [{ goalId: old.id, date, value, expectedValue: value - 1 }], qc);
    }
    const { operations } = await readOffline(account);
    expect(new Set(operations.map((op) => op.id)).size).toBe(3);
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    await synchronize(account, qc);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith('apply_log_batch', { p_operations: operations });
    expect(await readOffline(account)).toMatchObject({ operations: [], workspace: { logs: [{ value: 3 }] } });
    expect(listGoalsByUser).not.toHaveBeenCalled();
  });

  test('a batch conflict saves earlier changes and keeps the rest for resolution', async () => {
    const account = 'batch-conflict';
    const qc = new QueryClient();
    const date = todayISO();
    qc.setQueryData(qk.workspace(account), { goals: [old], logs: [] });
    for (const value of [1, 2, 3]) {
      await queueLogs(account, [{ goalId: old.id, date, value, expectedValue: value - 1 }], qc);
    }
    const { operations } = await readOffline(account);
    const conflict = { data: null, error: { message: 'offline_conflict' } } as never;
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockResolvedValueOnce(conflict)
      .mockResolvedValueOnce({ data: null, error: null } as never).mockResolvedValueOnce(conflict);
    await synchronize(account, qc);
    expect(jest.mocked(supabase.rpc).mock.calls.map(([name]) => name))
      .toEqual(['apply_log_batch', 'apply_offline_logs', 'apply_offline_logs']);
    expect(await readOffline(account)).toMatchObject({
      conflictId: operations[1].id, operations: operations.slice(1), workspace: { logs: [{ value: 1 }] },
    });
  });

  test('a slow read cannot undo a newer acknowledged mark', async () => {
    const account = 'slow-read';
    const qc = new QueryClient();
    qc.setQueryData(qk.workspace(account), { goals: [old], logs: [] });
    let started!: () => void;
    const reading = new Promise<void>((resolve) => { started = resolve; });
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: async () => ({ data: [], error: null }) }) } as never);
    jest.mocked(listGoalsByUser).mockResolvedValue([old]);
    jest.mocked(listLogsByGoals).mockImplementationOnce(async () => { started(); await wait; return []; });
    const load = loadOfflineWorkspace(account, qc);
    await reading;
    const mark = { goalId: old.id, date: todayISO(), value: 0, failed: true };
    await queueLogs(account, [{ ...mark, expectedValue: 0 }], qc);
    await synchronize(account, qc);
    release();
    expect((await load).logs).toEqual([mark]);
    expect(await readOffline(account)).toMatchObject({ operations: [], workspace: { logs: [mark] } });
  });

  test('offline task and goal marks survive a reload and synchronize on reconnect', async () => {
    const markUid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const date = todayISO();
    const task = mkGoal({ id: 'task', userId: markUid, kind: 'task', timeframe: 'day' });
    const goal = mkGoal({ id: 'goal', userId: markUid, kind: 'goal', timeframe: 'day' });
    const goals = [task, goal];
    const logs = [{ goalId: task.id, date, value: 1 }, { goalId: goal.id, date, value: 2 }];
    const changes = logs.map((log) => ({ ...log, expectedValue: 0 }));
    const qc = new QueryClient();
    qc.setQueryData(qk.workspace(markUid), { goals, logs: [] });

    await queueLogs(markUid, changes, qc);
    qc.clear();
    expect((await loadOfflineWorkspace(markUid, qc)).logs).toEqual(logs);
    expect(supabase.rpc).not.toHaveBeenCalled();

    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    jest.mocked(listGoalsByUser).mockResolvedValue(goals);
    jest.mocked(listLogsByGoals).mockResolvedValue(logs);
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: async () => ({
      data: [], error: null,
    }) }) } as never);

    expect((await loadOfflineWorkspace(markUid, qc)).logs).toEqual(logs);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith('apply_offline_logs', expect.objectContaining({ p_changes: changes }));
    expect((await readOffline(markUid)).operations).toEqual([]);
    qc.clear();
  });

  test('a rest day is visible offline and synchronizes before period finalization', async () => {
    const restUid = '88888888-8888-4888-8888-888888888888';
    const day = addDays(todayISO(), 3);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(qk.workspace(restUid), { goals: [], logs: [], restDays: [] });
    await queueRestDay(restUid, day, true, 'Asia/Makassar', new Date().toISOString(), qc);
    expect(qc.getQueryData<{ restDays: string[] }>(qk.workspace(restUid))?.restDays).toEqual([day]);
    expect((await readOffline(restUid)).operations).toHaveLength(1);

    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    jest.mocked(listGoalsByUser).mockResolvedValue([]);
    jest.mocked(listLogsByGoals).mockResolvedValue([]);
    jest.mocked(supabase.from).mockImplementation((table) => ({ select: () => ({ eq: async () => ({
      data: table === 'rest_days' ? [{ day }] : [], error: null,
    }) }) } as never));
    await synchronize(restUid, qc);
    expect(supabase.rpc).toHaveBeenCalledWith('set_rest_day', expect.objectContaining({ p_day: day, p_enabled: true }));
    expect((await readOffline(restUid)).operations).toEqual([]);
    expect(qc.getQueryData<{ restDays: string[] }>(qk.workspace(restUid))?.restDays).toEqual([day]);
    qc.clear();
  });

  test('creating a day task clears its planned rest marker in the local snapshot', () => {
    const day = addDays(todayISO(), 3);
    const next = applyOperation({ goals: [], logs: [], restDays: [day] }, {
      id: 'op', type: 'horizon', userId: uid, kind: 'task', timeframe: 'day', refDate: day,
      expectedRevision: 0, input: { updates: [], deletes: [], creates: [{
        id: '99999999-9999-4999-8999-999999999999', kind: 'task', timeframe: 'day',
        title: 'Новая задача', target: 1, weight: 100, startDate: day, endDate: day,
      }] },
    });
    expect(next.restDays).toEqual([]);
  });
  test('a task move survives offline and replays once with both revision checks', async () => {
    const moveUid = '66666666-6666-4666-8666-666666666666';
    const task = mkGoal({ id: '77777777-7777-4777-8777-777777777777', userId: moveUid,
      kind: 'task', timeframe: 'month', startDate: '2026-10-01', endDate: '2026-10-31' });
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(qk.workspace(moveUid), { goals: [task], logs: [{ goalId: task.id, date: '2026-10-01', value: 1 }],
      revisions: { 'task:month': 2, 'task:day': 3 } });
    await queueTaskMove(moveUid, { taskId: task.id, from: 'month', to: 'day',
      startDate: '2026-10-04', endDate: '2026-10-04' }, qc);
    expect((await readOffline(moveUid)).operations).toHaveLength(1);
    expect(qc.getQueryData<{ goals: typeof task[]; logs: unknown[] }>(qk.workspace(moveUid))?.goals[0].timeframe).toBe('day');
    expect(qc.getQueryData<{ logs: unknown[] }>(qk.workspace(moveUid))?.logs).toEqual([]);

    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockReset().mockResolvedValue({ data: { source: 3, destination: 4 }, error: null } as never);
    jest.mocked(listGoalsByUser).mockResolvedValue([{ ...task, timeframe: 'day', startDate: '2026-10-04', endDate: '2026-10-04' }]);
    jest.mocked(listLogsByGoals).mockResolvedValue([]);
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: async () => ({ data: [
      { kind: 'task', timeframe: 'month', revision: 3 }, { kind: 'task', timeframe: 'day', revision: 4 },
    ], error: null }) }) } as never);
    await synchronize(moveUid, qc);
    expect(supabase.rpc).toHaveBeenCalledWith('apply_offline_task_move', expect.objectContaining({
      p_task_id: task.id, p_from: 'month', p_to: 'day',
      p_expected_source_revision: 2, p_expected_destination_revision: 3,
    }));
    expect((await readOffline(moveUid)).operations).toEqual([]);
    qc.clear();
  });

  test('a goal create survives a closed view and syncs once on reconnect', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(qk.workspace(uid), { goals: [old], logs: [], revisions: { 'goal:day': 0 } });
    await queueHorizon(uid, 'goal', 'day', '2026-10-01', {
      updates: [{ id: old.id, title: old.title, target: old.target, weight: 50, endDate: old.endDate }],
      creates: [create], deletes: [],
    }, qc);
    const stored = await readOffline(uid);
    expect(stored.operations).toHaveLength(1);
    expect(stored.operations[0].type).toBe('horizon');
    const createdId = stored.operations[0].type === 'horizon' ? stored.operations[0].input.creates[0].id : '';
    expect(createdId).toMatch(/^[0-9a-f-]{36}$/);
    qc.removeQueries({ queryKey: qk.workspace(uid) });
    const restored = await loadOfflineWorkspace(uid, qc);
    expect(restored.goals.map((goal) => goal.id)).toContain(createdId);

    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockResolvedValue({ data: 2, error: null } as never);
    jest.mocked(listGoalsByUser).mockResolvedValue([old, { ...create, id: createdId!, userId: uid }]);
    jest.mocked(listLogsByGoals).mockResolvedValue([]);
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: async () => ({ data: [{ kind: 'goal', timeframe: 'day', revision: 2 }], error: null }) }) } as never);
    await synchronize(uid, qc);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(await readOffline(uid)).toMatchObject({ operations: [], conflictId: null });
    qc.clear();
  });

  test.each(['goal', 'task'] as const)('resolving a %s conflict respects the scope of the edit', async (kind) => {
    const otherUid = kind === 'goal' ? '33333333-3333-4333-8333-333333333333' : '55555555-5555-4555-8555-555555555555';
    const original = { ...old, kind, userId: otherUid, title: 'Исходная' };
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(qk.workspace(otherUid), { goals: [original], logs: [], revisions: { [`${kind}:day`]: 0 } });
    await queueHorizon(otherUid, kind, 'day', '2026-10-01', {
      updates: [{ id: original.id, title: 'Моя правка', target: 1, weight: 100, endDate: null }],
      creates: [], deletes: [],
    }, qc);
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
    jest.mocked(supabase.rpc).mockReset();
    jest.mocked(supabase.rpc).mockResolvedValueOnce({ data: null, error: { message: 'offline_conflict' } } as never)
      .mockResolvedValue({ data: 2, error: null } as never);
    const remoteAdded = { ...original, id: '44444444-4444-4444-8444-444444444444', title: 'Добавлено на ПК', weight: 50 };
    jest.mocked(listGoalsByUser).mockResolvedValue([{ ...original, title: 'Правка с ПК', weight: 50 }, remoteAdded]);
    jest.mocked(listLogsByGoals).mockResolvedValue([]);
    jest.mocked(supabase.from).mockReturnValue({ select: () => ({ eq: async () => ({ data: [{ kind, timeframe: 'day', revision: 1 }], error: null }) }) } as never);
    await synchronize(otherUid, qc);
    expect((await readOffline(otherUid)).conflictId).toBeTruthy();
    expect(jest.mocked(supabase.rpc)).toHaveBeenCalledTimes(1);
    await resolveOfflineConflict(otherUid, 'mine', qc);
    await synchronize(otherUid, qc);
    expect((await readOffline(otherUid)).operations).toHaveLength(0);
    expect(jest.mocked(supabase.rpc)).toHaveBeenCalledTimes(2);
    expect(jest.mocked(supabase.rpc).mock.calls[1][1]).toMatchObject({ p_deletes: kind === 'goal' ? [remoteAdded.id] : [] });
    qc.clear();
  });
});

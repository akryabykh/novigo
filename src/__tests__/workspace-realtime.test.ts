import { expect, jest, test } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import { subscribeToWorkspace } from '../features/realtime/workspace-realtime';

type Change = { new: Record<string, unknown> };
function device() {
  const handlers = new Map<string, (payload?: Change) => void>();
  let status: (value: string) => void = () => {};
  const channel = {
    on: jest.fn((_type: string, filter: { table: string; event: string }, callback: (payload?: Change) => void) => {
      handlers.set(`${filter.table}:${filter.event}`, callback);
    }),
    subscribe: jest.fn((callback: typeof status) => { status = callback; }),
  };
  const client = { channel: jest.fn(() => channel), removeChannel: jest.fn(async () => 'ok') };
  return {
    client, channel,
    connect: () => status('SUBSCRIBED'),
    emit: (name: string, payload?: Change) => handlers.get(name)?.(payload),
  };
}

test('devices refresh on changes and catch up after a websocket reconnect', () => {
  jest.useFakeTimers();
  try {
    const first = device();
    const second = device();
    const changes: number[] = [];
    let savedMark = 0;
    const refreshFirst = jest.fn();
    const offFirst = subscribeToWorkspace(first.client as unknown as SupabaseClient, 'owner', refreshFirst);
    const offSecond = subscribeToWorkspace(second.client as unknown as SupabaseClient, 'owner', () => {
      changes.push(savedMark);
    });
    first.connect();
    second.connect();
    jest.runOnlyPendingTimers();
    expect(changes).toEqual([0]);
    expect(second.channel.on).toHaveBeenCalledWith('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'horizon_revisions', filter: 'user_id=eq.owner',
    }, expect.any(Function));

    savedMark = 1;
    second.emit('daily_logs:INSERT');
    second.emit('horizon_revisions:UPDATE');
    jest.runOnlyPendingTimers();
    expect(changes).toEqual([0, 1]);

    // While the second device is disconnected, only the first receives the event.
    savedMark = 2;
    first.emit('daily_logs:UPDATE');
    jest.runOnlyPendingTimers();
    expect(refreshFirst).toHaveBeenCalledTimes(2);
    expect(changes).toEqual([0, 1]);

    second.connect();
    jest.runOnlyPendingTimers();
    expect(changes).toEqual([0, 1, 2]);

    second.emit('daily_logs:UPDATE');
    offSecond();
    offFirst();
    jest.runOnlyPendingTimers();
    expect(changes).toEqual([0, 1, 2]);
    expect(second.client.removeChannel).toHaveBeenCalledWith(second.channel);
  } finally {
    jest.useRealTimers();
  }
});

test('live log updates reach the second screen without a full refresh and stop after sign out', () => {
  jest.useFakeTimers();
  try {
    const second = device();
    const refresh = jest.fn();
    const receive = jest.fn();
    const stop = subscribeToWorkspace(second.client as unknown as SupabaseClient, 'owner', refresh, receive);
    const row = { goal_id: 'g', date: '2026-12-29', value: 0, failed: true };
    second.emit('daily_logs:INSERT', { new: row });
    second.emit('daily_logs:UPDATE', { new: { ...row, failed: false } });
    jest.runOnlyPendingTimers();
    expect(receive.mock.calls).toEqual([[row], [{ ...row, failed: false }]]);
    expect(refresh).not.toHaveBeenCalled();
    stop();
    second.emit('daily_logs:UPDATE', { new: row });
    expect(receive).toHaveBeenCalledTimes(2);
  } finally {
    jest.useRealTimers();
  }
});

import './ui-mocks';
import { expect, jest, test } from '@jest/globals';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { StatisticsContent } from '../features/statistics/StatisticsContent';
import { ProgressBar, SegmentedControl } from '../ui/components';
import { mkGoal } from './fixtures';

const today = '2026-12-14';
const mockGoals = [
  mkGoal({ id: 'recent', kind: 'task', timeframe: 'day', startDate: today, endDate: today }),
  mkGoal({ id: 'older', kind: 'task', timeframe: 'day', startDate: '2026-11-26', endDate: '2026-11-26' }),
  mkGoal({ id: 'habit', kind: 'goal', timeframe: 'day', startDate: '2026-11-26', endDate: null }),
];
const mockLogs = [
  { goalId: 'recent', date: today, value: 1 },
  { goalId: 'habit', date: today, value: 1 },
];

jest.mock('expo-router', () => ({ useFocusEffect: () => {} }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@tanstack/react-query', () => ({ ...jest.requireActual<object>('@tanstack/react-query'), useQuery: () => ({}), useQueryClient: () => ({}) }));
jest.mock('../core/data/achievements-repo', () => ({ listAchievements: jest.fn() }));
jest.mock('../core/data/medals-repo', () => ({ finalizeMedalPeriods: jest.fn() }));
jest.mock('../features/auth/auth-provider', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
jest.mock('../features/calendar/useCalendar', () => ({ useCalendar: () => ({ today: '2026-12-14' }) }));
jest.mock('../features/queries', () => ({
  useWorkspace: () => ({ data: { goals: mockGoals, logs: mockLogs } }),
}));
jest.mock('../features/statistics/useMedalResults', () => ({ useMedalResults: () => ({ data: [] }) }));
jest.mock('../features/statistics/medal-assets', () => ({ medalAssets: {} }));
jest.mock('../features/statistics/ProgressChart', () => ({ ProgressChart: () => null }));

test('one desktop range control updates task and goal progress together', async () => {
  let tree!: ReactTestRenderer;
  try {
    await act(async () => {
      tree = create(<StatisticsContent desktop section="goals" onSectionChange={jest.fn()} />);
    });
    const progress = () => tree.root.findAllByType(ProgressBar).map(({ props }) => props.progress);
    expect(tree.root.findAllByType(SegmentedControl)).toHaveLength(1);
    const initial = progress();
    expect(initial).toHaveLength(4);
    expect(initial[0]).toBe(0.5);

    await act(async () => tree.root.findByType(SegmentedControl).props.onChange('7'));
    expect(progress()[0]).toBe(1);
    expect(progress()[3]).toBeGreaterThan(initial[3]);
  } finally {
    if (tree) await act(async () => tree.unmount());
  }
});

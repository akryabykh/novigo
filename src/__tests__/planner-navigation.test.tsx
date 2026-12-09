import './ui-mocks';
import { afterEach, expect, jest, test } from '@jest/globals';
import { Tabs } from 'expo-router';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import TabsLayout from '../app/(app)/(tabs)/_layout';
import StatisticsScreen from '../app/(app)/(tabs)/statistics';
import { StatisticsContent } from '../features/statistics/StatisticsContent';

let mockPathname = '/tasks';
let mockParams: { section?: string } = {};
const mockNavigate = jest.fn();
const mockSetParams = jest.fn();

jest.mock('expo-router', () => ({
  Tabs: Object.assign(({ children }: { children: React.ReactNode }) => children, { Screen: () => null }),
  usePathname: () => mockPathname,
  useGlobalSearchParams: () => mockParams,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ navigate: mockNavigate, setParams: mockSetParams }),
}));
jest.mock('../features/statistics/StatisticsContent', () => ({ StatisticsContent: () => null }));

let tree: ReactTestRenderer;
afterEach(async () => {
  if (tree) await act(async () => tree.unmount());
  mockParams = {};
  jest.clearAllMocks();
});

test.each([
  ['/tasks', 'tasks', 'goals', '/(app)/(tabs)'],
  ['/', 'goals', 'tasks', '/(app)/(tabs)/tasks'],
])('statistics opened from %s follows the list and can return to the selected section', async (
  pathname, section, selected, destination,
) => {
  mockPathname = pathname;
  await act(async () => { tree = create(<><TabsLayout /><StatisticsScreen /></>); });
  const tab = (name: string) => tree.root.findAllByType(Tabs.Screen).find((item) => item.props.name === name)!;
  const preventDefault = jest.fn();
  await act(async () => tab('statistics').props.listeners.tabPress({ preventDefault }));
  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenLastCalledWith({ pathname: '/(app)/(tabs)/statistics', params: { section } });

  mockPathname = '/statistics';
  mockParams = { section };
  await act(async () => tree.update(<><TabsLayout /><StatisticsScreen /></>));
  expect(tree.root.findByType(StatisticsContent).props.section).toBe(section);
  await act(async () => tree.root.findByType(StatisticsContent).props.onSectionChange(selected));
  expect(mockSetParams).toHaveBeenCalledWith({ section: selected });

  mockParams = { section: selected };
  await act(async () => tree.update(<><TabsLayout /><StatisticsScreen /></>));
  await act(async () => tab('tasks').props.listeners.tabPress({ preventDefault }));
  expect(mockNavigate).toHaveBeenLastCalledWith(destination);
  expect(tree.root.findAll(n => String(n.type) === 'Modal')).toHaveLength(0);
});

test('the planner tab names its active section and its menu only shows icons', async () => {
  mockPathname = '/';
  await act(async () => { tree = create(<TabsLayout />); });
  const tab = tree.root.findAllByType(Tabs.Screen).find((item) => item.props.name === 'tasks')!;
  expect(tab.props.options.title).toBe('Цели');
  expect(tab.props.options.tabBarLabel).toBeUndefined();
  await act(async () => tab.props.listeners.tabPress({ preventDefault: jest.fn() }));
  const modal = tree.root.findAll(n => String(n.type) === 'Modal')[0];
  const choices = modal.findAll(n => String(n.type) === 'Pressable' && n.props.accessibilityRole === 'button');
  expect(choices.map(n => n.props.accessibilityLabel)).toEqual(['Задачи', 'Цели']);
  expect(choices.map(n => n.props.accessibilityState.selected)).toEqual([false, true]);
  expect(modal.findAll(n => String(n.type) === 'Text')).toHaveLength(0);
  await act(async () => choices[0].props.onPress());
  expect(mockNavigate).toHaveBeenLastCalledWith('/(app)/(tabs)/tasks');
});

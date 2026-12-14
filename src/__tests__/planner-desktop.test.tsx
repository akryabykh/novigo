import './ui-mocks';
import { expect, jest, test } from '@jest/globals';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { CalendarScaffold } from '../features/calendar/CalendarScaffold';
import { PlannerScreen } from '../features/planner/PlannerScreen';
import type { Calendar } from '../features/calendar/useCalendar';

let mockDesktop = true;
jest.mock('../features/calendar/useDesktopPlanner', () => ({ useDesktopPlanner: () => mockDesktop }));
jest.mock('../features/calendar/CalendarScaffold', () => ({
  CalendarScaffold: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('../features/planner/useTasksPanel', () => ({
  useTasksPanel: (calendar: Calendar) => ({ content: `Задачи · ${calendar.scope}`, daysWithProgress: [] }),
}));
jest.mock('../features/planner/useGoalsPanel', () => ({
  useGoalsPanel: (calendar: Calendar) => ({ content: `Цели · ${calendar.scope}`, daysWithProgress: [] }),
}));

test('desktop changes the period for both columns and narrow layout shows the selected section', async () => {
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(<PlannerScreen section="tasks" />); });
    const scaffold = () => tree.root.findByType(CalendarScaffold);
    const columns = () => scaffold().findAll((node) =>
      String(node.type) === 'View' && typeof node.props.children === 'string');
    expect(columns().map((node) => node.props.children)).toEqual(['Задачи · day', 'Цели · day']);
    expect(columns().map((node) => node.props.style.flex)).toEqual([1, 1]);
    await act(async () => { scaffold().props.onSelectScope('week'); });
    expect(columns().map((node) => node.props.children)).toEqual(['Задачи · week', 'Цели · week']);

    mockDesktop = false;
    await act(async () => { tree.update(<PlannerScreen section="goals" />); });
    expect(scaffold().props.children).toBe('Цели · day');
  } finally {
    mockDesktop = true;
    if (tree) await act(async () => { tree.unmount(); });
  }
});

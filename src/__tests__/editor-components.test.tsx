import { describe, test, expect, jest } from '@jest/globals';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { CalendarScaffold } from '../features/calendar/CalendarScaffold';
import { DayWheel } from '../features/calendar/DayWheel';
import { HorizonEditor } from '../features/goals/HorizonEditor';
import { QuickTask } from '../features/goals/QuickTask';
import { isRealDate, parseWeight } from '../features/goals/editor-validation';
import type { Goal, Timeframe } from '../core/domain';
import { Text } from '../ui/components';

const mockDimensions = jest.fn(() => ({ width: 390, height: 844 }));
jest.mock('react-native', () => ({ View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', RefreshControl: 'RefreshControl',
  useWindowDimensions: () => mockDimensions(),
  PanResponder: { create: (handlers: object) => ({ panHandlers: handlers }) } }));
jest.mock('react-native-safe-area-context', () => ({ SafeAreaView: 'SafeAreaView' }));
jest.mock('../ui/theme-provider', () => ({ useColors: () => ({}) }));
jest.mock('../ui/components', () => ({ Button: 'Button', Card: 'Card', Input: 'Input', ProgressBar: 'ProgressBar', Text: 'Text', TrashIcon: 'TrashIcon', ProgressRing: 'ProgressRing', EmptyState: 'EmptyState', SegmentedControl: 'SegmentedControl' }));
const mockSaveQuickTask = jest.fn();
jest.mock('../features/queries', () => ({ useSaveGoals: () => ({ mutate: mockSaveQuickTask, isPending: false }) }));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const goal = (id: string): Goal => ({ id, title: id, kind: 'goal', timeframe: 'day', target: 1, weight: 100, startDate: '2026-09-26', endDate: null } as Goal);
const singlePeriodTaskCases: [Timeframe, string, string, string][] = [
  ['day', '2026-10-08', '2026-10-08', '2026-10-08'],
  ['week', '2026-10-08', '2026-10-05', '2026-10-11'],
  ['month', '2026-10-08', '2026-10-01', '2026-10-31'],
];

describe('editor safety', () => {
  test.each([320, 390])('progress rings leave room for the task counters at width %i', async (width) => {
    mockDimensions.mockReturnValueOnce({ width, height: 844 });
    const noop = jest.fn();
    const cal = { today: '2026-12-04', refDate: '2026-12-04', scope: 'day' as const,
      setScope: noop, setRefDate: noop, weekDays: [], stepPeriod: noop, goToday: noop };
    let tree: any;
    await act(async () => { tree = create(<CalendarScaffold cal={cal} rings={{ day: .8, week: .6, month: .2 }}
      pendingTaskCounts={{ day: 1, week: 12, month: 105 }} daysWithProgress={new Set()}
      onSelectScope={noop} isError={false} refetch={noop} isRefetching={false}><></></CalendarScaffold>); });
    const container = tree.root.findAllByType('View').find((node: any) => node.props.style?.maxWidth === 560);
    const padding = container.props.style.paddingHorizontal;
    expect(padding).toBe(12);
    const cards = tree.root.findAllByType('Pressable').filter((node: any) => node.props.accessibilityHint?.startsWith('Выполнено'));
    expect(cards).toHaveLength(3);
    for (const [index, card] of cards.entries()) {
      const ring = card.findByType('ProgressRing');
      const badge = card.findByType('View');
      const r = ring.props.size / 2;
      const badgeRadius = badge.props.style.width / 2;
      const cardInnerWidth = (width - 2 * padding - 16) / 3 - 2 * card.props.style.borderWidth;
      const dx = cardInnerWidth / 2 - badge.props.style.right - badgeRadius;
      const dy = card.props.style.paddingTop + r - badge.props.style.top - badgeRadius;
      expect(Math.hypot(dx, dy) - r - badgeRadius).toBeGreaterThanOrEqual(4);
      expect(ring.props.size).toBeLessThan(cardInnerWidth);
      expect(badge.props.style.height).toBe(badge.props.style.width);
      expect(badge.findByType('Text').props.children).toBe([1, 12, 105][index]);
    }
    expect(new Set(cards.map((card: any) => card.props.style.paddingTop)).size).toBe(1);
    await act(async () => { tree.unmount(); });
  });

  test('tapping a visible day changes the selection without shifting the date strip', async () => {
    const onSelect = jest.fn();
    const props = { today: '2026-10-17', daysWithProgress: new Set<string>(), disabled: false, onSelect };
    let tree: any;
    await act(async () => { tree = create(<DayWheel {...props} refDate="2026-10-17" />); });
    const dates = () => tree.root.findAllByType('Pressable').map((node: any) => node.props.children[1].props.children);
    const before = dates();
    const adjacent = tree.root.findAllByType('Pressable')[31];
    await act(async () => { adjacent.props.onPress(); });
    expect(onSelect).toHaveBeenCalledWith('2026-10-18');
    await act(async () => { tree.update(<DayWheel {...props} refDate="2026-10-18" />); });
    expect(dates()).toEqual(before);
    await act(async () => { tree.unmount(); });
  });
  test.each(singlePeriodTaskCases)('%s task stays within its selected period', async (scope, selected, startDate, endDate) => {
    const onSave = jest.fn();
    let tree: any;
    await act(async () => { tree = create(<HorizonEditor kind="task" scope={scope} existing={[]}
      defaultStart={selected} onSave={onSave} onCancel={jest.fn()} />); });
    await act(async () => { tree.root.findAllByType('Input')[0].props.onChangeText('Задача'); });
    await act(async () => { tree.root.findAllByType('Button')[0].props.onPress(); });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ creates: [expect.objectContaining({ startDate, endDate })] }));
    await act(async () => { tree.unmount(); });
  });
  test('a cumulative goal can be created or copied without carrying over its archive state', async () => {
    const onSave = jest.fn();
    const props = { scope: 'day' as const, existing: [], defaultStart: '2026-12-08', addNew: true,
      onSave, onCancel: jest.fn() };
    let tree: any;
    await act(async () => { tree = create(<HorizonEditor {...props} />); });
    await act(async () => { tree.root.findAllByType('Input')[0].props.onChangeText('Читать'); });
    const mode = tree.root.findAllByType('Pressable').find((node: any) =>
      node.props.children.props.children === 'До результата');
    await act(async () => { mode.props.onPress(); });
    await act(async () => { tree.root.findAllByType('Button')[0].props.onPress(); });
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ creates: [
      expect.objectContaining({ title: 'Читать', mode: 'cumulative', weekdayMask: null, endDate: null }),
    ] }));
    const source = { ...goal('Читать'), mode: 'cumulative' as const, target: 100, unit: 'стр.',
      closedOn: '2026-12-07', closeReason: 'completed' as const };
    await act(async () => { tree.update(<HorizonEditor key="copy" {...props} copyFrom={source} />); });
    await act(async () => { tree.root.findAllByType('Button')[0].props.onPress(); });
    const lastSave = onSave.mock.lastCall?.[0];
    expect(lastSave).toMatchObject({ updates: [], deletes: [], creates: [{
      title: 'Читать', mode: 'cumulative', target: 100, unit: 'стр.', startDate: '2026-12-08', endDate: null,
    }] });
    const [copy] = (lastSave as { creates: object[] }).creates;
    expect(copy).not.toHaveProperty('id');
    expect(copy).not.toHaveProperty('closedOn');
    await act(async () => { tree.unmount(); });
  });

  test('a task saves exactly the selected tag', async () => {
    const onSave = jest.fn();
    let tree: any;
    await act(async () => { tree = create(<HorizonEditor kind="task" scope="day" existing={[]}
      defaultStart="2026-10-08" onSave={onSave} onCancel={jest.fn()} />); });
    await act(async () => { tree.root.findAllByType('Input')[0].props.onChangeText('Убраться'); });
    const tags = tree.root.findAllByType('Pressable').filter((node: any) => node.props.accessibilityRole === 'radio');
    expect(tags).toHaveLength(4);
    await act(async () => { tags[3].props.onPress(); });
    await act(async () => { tree.root.findAllByType('Button')[0].props.onPress(); });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ creates: [expect.objectContaining({ tag: 'home' })] }));
    await act(async () => { tree.unmount(); });
  });
  test('quick task uses the selected week and requires both tag and priority choices', async () => {
    mockSaveQuickTask.mockClear();
    const props = { uid: 'qa', tasks: [], today: '2026-10-09', date: '2026-10-14', scope: 'week' as const,
      onClose: jest.fn(), onSaved: jest.fn() };
    let tree: any;
    await act(async () => { tree = create(<QuickTask {...props} />); });
    const add = () => tree.root.findAllByType('Button').find((button: any) => button.props.title === 'Добавить задачу');
    const radios = tree.root.findAllByType('Pressable').filter((node: any) => node.props.accessibilityRole === 'radio');
    expect(radios).toHaveLength(7);
    expect(radios.every((node: any) => !node.props.accessibilityState.checked)).toBe(true);
    await act(async () => { tree.root.findByType('Input').props.onChangeText('  Позвонить  '); });
    expect(add().props.disabled).toBe(true);
    await act(async () => { tree.root.findByType('Input').props.onSubmitEditing(); });
    expect(mockSaveQuickTask).not.toHaveBeenCalled();
    const noTag = radios.find((node: any) => node.findByType('Text').props.children === 'Без тега');
    await act(async () => { noTag.props.onPress(); });
    expect(add().props.disabled).toBe(true);
    await act(async () => { tree.root.findByType('Input').props.onSubmitEditing(); });
    expect(mockSaveQuickTask).not.toHaveBeenCalled();
    const high = radios.find((node: any) => node.props.accessibilityLabel === 'Высокий');
    await act(async () => { high.props.onPress(); });
    expect(add().props.disabled).toBe(false);
    await act(async () => { add().props.onPress(); });
    expect(mockSaveQuickTask).toHaveBeenLastCalledWith(expect.objectContaining({ creates: [
      expect.objectContaining({ title: 'Позвонить', timeframe: 'week', startDate: '2026-10-12', endDate: '2026-10-18', tag: null, priority: 'high' }),
    ] }), expect.anything());
    await act(async () => { tree.unmount(); });
  });
  test('changing live input data cannot delete IDs outside the original editing snapshot', async () => {
    const onSave = jest.fn();
    const props = { scope: 'day' as const, existing: [goal('a')], defaultStart: '2026-09-26', onSave, onCancel: jest.fn() };
    let tree: any;
    await act(async () => { tree = create(<HorizonEditor {...props} />); });
    await act(async () => { tree.update(<HorizonEditor {...props} existing={[goal('b')]} />); });
    await act(async () => { tree.root.findAllByType('Button')[0].props.onPress(); });
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ deletes: [], updates: [expect.objectContaining({ id: 'a' })] }));
    await act(async () => { tree.unmount(); });
  });
  test('saving locks inputs, cancel and all editor actions', async () => {
    const onSave = jest.fn();
    let tree: any;
    await act(async () => { tree = create(<HorizonEditor scope="day" existing={[goal('a')]} defaultStart="2026-09-26" onSave={onSave} onCancel={jest.fn()} saving />); });
    for (const input of tree.root.findAllByType('Input')) expect(input.props.editable).toBe(false);
    for (const button of tree.root.findAllByType('Pressable')) expect(button.props.disabled).toBe(true);
    expect(tree.root.findAllByType('Button')[1].props.disabled).toBe(true);
    await act(async () => { tree.root.findAllByType('Button')[0].props.onPress(); });
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => { tree.unmount(); });
  });
  test('calendar navigation locks while editing and mutation errors are visible', async () => {
    const noop = jest.fn();
    const cal = { today: '2026-09-26', refDate: '2026-09-25', scope: 'day' as const, setScope: noop, setRefDate: noop, weekDays: ['2026-09-25'], stepPeriod: noop, goToday: noop };
    let tree: any;
    await act(async () => { tree = create(<CalendarScaffold cal={cal} rings={{ day: 0, week: 0, month: 0 }} daysWithProgress={new Set()} onSelectScope={noop} navigationDisabled isError={false} refetch={noop} isRefetching={false} saveError="Deletion failed"><></></CalendarScaffold>); });
    const actions = tree.root.findAllByType('Pressable');
    expect(actions.length).toBeGreaterThan(30);
    expect(actions.filter((button: any) => button.props.disabled === true)).toHaveLength(actions.length - 1);
    expect(tree.root.findAllByType('ScrollView').find((node: any) => node.props.horizontal)?.props.scrollEnabled).toBe(false);
    expect(tree.root.findAllByType('Text').some((node: any) => node.props.children === 'Deletion failed')).toBe(true);
    await act(async () => { tree.unmount(); });
  });
  test('today shortcut stays below the screen content', async () => {
    const noop = jest.fn();
    const cal = { today: '2026-09-26', refDate: '2026-09-25', scope: 'day' as const, setScope: noop, setRefDate: noop,
      weekDays: ['2026-09-25'], stepPeriod: noop, goToday: noop };
    let tree: any;
    await act(async () => { tree = create(<CalendarScaffold cal={cal} rings={{ day: 0, week: 0, month: 0 }}
      daysWithProgress={new Set()} onSelectScope={noop} isError={false} refetch={noop} isRefetching={false}>
      <Text>Содержимое</Text>
    </CalendarScaffold>); });
    const labels = tree.root.findAllByType('Text').map((node: any) => node.props.children);
    expect(labels).toContain('Пт, 25 сентября');
    expect(labels.indexOf('Сегодня')).toBeGreaterThan(labels.indexOf('Содержимое'));
    await act(async () => { tree.unmount(); });
  });
  test.each(['week', 'month'] as const)('today shortcut stays available in %s view and recenters the day strip', async (scope) => {
    const noop = jest.fn();
    const goToday = jest.fn();
    const cal = { today: '2026-09-26', refDate: '2026-09-26', scope,
      setScope: noop, setRefDate: noop, weekDays: ['2026-09-26'], stepPeriod: noop, goToday };
    let tree: any;
    await act(async () => { tree = create(<CalendarScaffold cal={cal} rings={{ day: 0, week: 0, month: 0 }}
      daysWithProgress={new Set()} onSelectScope={noop} isError={false} refetch={noop} isRefetching={false}><></></CalendarScaffold>); });
    const previousWheel = tree.root.findAllByType('ScrollView').find((node: any) => node.props.horizontal);
    const todayButton = tree.root.findAllByType('Pressable').find((node: any) =>
      node.findAllByType('Text').some((text: any) => text.props.children === 'Сегодня'));
    expect(todayButton).toBeDefined();
    await act(async () => { todayButton.props.onPress(); });
    expect(goToday).toHaveBeenCalledTimes(1);
    const nextWheel = tree.root.findAllByType('ScrollView').find((node: any) => node.props.horizontal);
    expect(nextWheel).not.toBe(previousWheel);
    await act(async () => { tree.unmount(); });
  });
  test('horizontal swipes step one period without capturing vertical scrolling or disabled navigation', async () => {
    const stepPeriod = jest.fn();
    const noop = jest.fn();
    const cal = { today: '2026-09-26', refDate: '2026-09-26', scope: 'week' as const, setScope: noop, setRefDate: noop,
      weekDays: ['2026-09-26'], stepPeriod, goToday: noop };
    const props = { cal, rings: { day: 0, week: 0, month: 0 }, daysWithProgress: new Set<string>(),
      onSelectScope: noop, isError: false, refetch: noop, isRefetching: false };
    let tree: any;
    await act(async () => { tree = create(<CalendarScaffold {...props}><></></CalendarScaffold>); });
    const handlers = tree.root.findAllByType('View').find((node: any) => node.props.onMoveShouldSetPanResponderCapture)?.props;
    expect(handlers.onMoveShouldSetPanResponderCapture(null, { dx: 10, dy: 0 })).toBe(false);
    expect(handlers.onMoveShouldSetPanResponderCapture(null, { dx: 70, dy: 100 })).toBe(false);
    expect(handlers.onMoveShouldSetPanResponderCapture(null, { dx: -70, dy: 5 })).toBe(true);
    await act(async () => { handlers.onPanResponderRelease(null, { dx: -70, dy: 5 }); });
    await act(async () => { handlers.onPanResponderRelease(null, { dx: 75, dy: 5 }); });
    expect(stepPeriod.mock.calls).toEqual([[1], [-1]]);
    await act(async () => { tree.update(<CalendarScaffold {...props} navigationDisabled><></></CalendarScaffold>); });
    const disabledHandlers = tree.root.findAllByType('View').find((node: any) => node.props.onMoveShouldSetPanResponderCapture)?.props;
    expect(disabledHandlers.onMoveShouldSetPanResponderCapture(null, { dx: -70, dy: 5 })).toBe(false);
    await act(async () => { disabledHandlers.onPanResponderRelease(null, { dx: -70, dy: 5 }); });
    expect(stepPeriod).toHaveBeenCalledTimes(2);
    await act(async () => { tree.unmount(); });
  });
  test('scrolling the day strip keeps the selected period until a day is pressed', async () => {
    const setRefDate = jest.fn();
    const noop = jest.fn();
    const cal = { today: '2026-09-26', refDate: '2026-09-26', scope: 'month' as const,
      setScope: noop, setRefDate, weekDays: ['2026-09-26'], stepPeriod: noop, goToday: noop };
    let tree: any;
    await act(async () => { tree = create(<CalendarScaffold cal={cal} rings={{ day: 0, week: 0, month: 0 }}
      daysWithProgress={new Set()} onSelectScope={noop} isError={false} refetch={noop} isRefetching={false}><></></CalendarScaffold>); });
    const wheel = tree.root.findAllByType('ScrollView').find((node: any) => node.props.horizontal);
    await act(async () => { wheel.props.onScroll({ nativeEvent: { contentOffset: { x: 32 * 54 } } }); });
    expect(setRefDate).not.toHaveBeenCalled();
    await act(async () => { tree.root.findAllByType('Pressable')[32].props.onPress(); });
    expect(setRefDate).toHaveBeenCalledWith('2026-09-28');
    await act(async () => { tree.unmount(); });
  });
  test('rejects nonexistent dates, accepts leap dates and decimal comma', () => {
    expect(isRealDate('2026-02-31')).toBe(false);
    expect(isRealDate('2026-13-01')).toBe(false);
    expect(isRealDate('2024-02-29')).toBe(true);
    expect(isRealDate('2026-02-29')).toBe(false);
    expect(parseWeight('33,3')).toBe(33.3);
    for (const weight of ['10abc', 'Infinity', '', '10,2,3']) expect(Number.isNaN(parseWeight(weight))).toBe(true);
  });
});

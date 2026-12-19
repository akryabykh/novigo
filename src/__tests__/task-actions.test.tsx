import './ui-mocks';
import { expect, jest, test } from '@jest/globals';
import { act, create } from 'react-test-renderer';
import { TaskActions } from '../features/goals/TaskActions';
import { Button } from '../ui/components';
import { mkGoal } from './fixtures';

test('a monthly task can only move to a later month', async () => {
  const task = mkGoal({ kind: 'task', timeframe: 'month', startDate: '2026-10-01', endDate: '2026-10-31' });
  const onMove = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TaskActions task={task} refDate="2026-10-01" today="2026-10-01" saving={false} error={null}
    onClose={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()} onMove={onMove} />); });
  const press = async (title: string) => act(async () => {
    tree.root.findAllByType(Button).find((node) => node.props.title === title)!.props.onPress();
  });
  expect(tree.root.findAllByType(Button).map((node) => node.props.title)).toEqual(expect.arrayContaining([
    'Редактировать задачу', 'Перенести задачу', 'Удалить задачу',
  ]));
  await press('Перенести задачу');
  const titles = tree.root.findAllByType(Button).map((node) => node.props.title);
  expect(titles).toContain('Перенести задачу');
  const december = tree.root.findAllByType('Pressable' as never).find((node) =>
    node.props.accessibilityLabel === 'Декабрь')!;
  await act(async () => { december.props.onPress(); });
  await press('Перенести задачу');
  expect(onMove).toHaveBeenCalledWith({ taskId: task.id, from: 'month', to: 'month',
    startDate: '2026-12-01', endDate: '2026-12-31' });
  await act(async () => { tree.unmount(); });
});

test('closed period offers only copy and delete without changing the original task', async () => {
  const task = mkGoal({ kind: 'task', timeframe: 'week' });
  const onCopy = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TaskActions task={task} refDate="2026-09-28" locked
    saving={false} error={null} onClose={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()}
    onMove={jest.fn()} onCopy={onCopy} onCopyTomorrow={jest.fn()} />); });
  const titles = tree.root.findAllByType(Button).map((node) => node.props.title);
  expect(titles).toContain('Скопировать на новый период');
  expect(titles).not.toContain('Скопировать на завтра');
  expect(titles).toContain('Удалить задачу');
  expect(titles).not.toContain('Редактировать задачу');
  expect(titles).not.toContain('Перенести задачу');
  await act(async () => { tree.root.findAllByType(Button).find((node) =>
    node.props.title === 'Скопировать на новый период')!.props.onPress(); });
  expect(onCopy).toHaveBeenCalledTimes(1);
  await act(async () => { tree.unmount(); });
});


test('daily task can move into a selected week', async () => {
  const task = mkGoal({ kind: 'task', timeframe: 'day', startDate: '2026-10-01', endDate: '2026-10-01' });
  const onMove = jest.fn();
  let tree!: ReturnType<typeof create>;
  await act(async () => { tree = create(<TaskActions task={task} refDate="2026-10-01" today="2026-10-01"
    saving={false} error={null} onClose={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()} onMove={onMove} />); });
  const press = async (title: string) => act(async () => {
    tree.root.findAllByType(Button).find((node) => node.props.title === title)!.props.onPress();
  });
  await press('Перенести задачу');
  const buttons = () => tree.root.findAllByType('Pressable' as never);
  const week = buttons().find((node) => node.props.accessibilityRole === 'button' &&
    node.findAllByType('Text' as never).some((label) => label.props.children === 'Неделя'))!;
  await act(async () => { week.props.onPress(); });
  await act(async () => { buttons().find((node) => node.props.accessibilityLabel === '12–18 октября')!.props.onPress(); });
  await press('Перенести задачу');
  expect(onMove).toHaveBeenCalledWith({ taskId: task.id, from: 'day', to: 'week',
    startDate: '2026-10-12', endDate: '2026-10-18' });
  await act(async () => { tree.unmount(); });
});

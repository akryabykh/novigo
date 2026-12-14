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
  await act(async () => { tree = create(<TaskActions task={task} refDate="2026-10-01" saving={false} error={null}
    onClose={jest.fn()} onEdit={jest.fn()} onDelete={jest.fn()} onMove={onMove} />); });
  const press = async (title: string) => act(async () => {
    tree.root.findAllByType(Button).find((node) => node.props.title === title)!.props.onPress();
  });
  expect(tree.root.findAllByType(Button).map((node) => node.props.title)).toEqual(expect.arrayContaining([
    'Редактировать задачу', 'Перенести задачу', 'Удалить задачу',
  ]));
  await press('Перенести задачу');
  const titles = tree.root.findAllByType(Button).map((node) => node.props.title);
  expect(titles).toContain('Перенести на следующий период');
  expect(titles).not.toContain('Перенести на день');
  expect(titles).not.toContain('Перенести на неделю');
  await press('Перенести на следующий период');
  expect(onMove).toHaveBeenCalledWith({ taskId: task.id, from: 'month', to: 'month',
    startDate: '2026-11-01', endDate: '2026-11-30' });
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

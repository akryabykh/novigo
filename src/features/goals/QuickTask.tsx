import { useState } from 'react';
import { View } from 'react-native';

import type { Goal, TaskTag, Timeframe } from '../../core/domain';
import { periodRange, TIMEFRAMES } from '../../core/logic';
import { Button, Card, Input, SegmentedControl, Text } from '../../ui/components';
import { spacing, timeframeLabel } from '../../ui/theme';
import { periodTitle } from '../calendar/format';
import { useSaveGoals } from '../queries';
import { isRealDate } from './editor-validation';
import { createTaskInPeriod } from './task-row-logic';
import { TaskTagPicker } from './TaskTagPicker';

const periods = TIMEFRAMES.map((value) => ({ value, label: timeframeLabel[value] }));

export function QuickTask({ uid, tasks, today, date, scope, onClose, onSaved }: {
  uid: string | undefined;
  tasks: Goal[];
  today: string;
  date: string;
  scope: Timeframe;
  onClose: () => void;
  onSaved: (period: Timeframe, date: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [period, setPeriod] = useState(scope);
  const [destination, setDestination] = useState(() => periodRange(scope, date).end < today ? today : date);
  const [tag, setTag] = useState<TaskTag | null>(null);
  const [details, setDetails] = useState(false);
  const [error, setError] = useState('');
  const mutation = useSaveGoals(uid, 'task', period, destination);

  const save = () => {
    if (mutation.isPending) return;
    const name = title.trim();
    if (!name) { setError('Введите название задачи'); return; }
    if (!isRealDate(destination) || periodRange(period, destination).end < today) {
      setError('Выберите дату в текущем или будущем периоде');
      setDetails(true);
      return;
    }
    setError('');
    mutation.mutate(createTaskInPeriod(name, tag, tasks, period, destination), {
      onSuccess: () => onSaved(period, destination),
    });
  };

  return (
    <Card style={{ gap: spacing.md }}>
      <Input accessibilityLabel="Название задачи" placeholder="Название задачи" value={title} autoFocus
        onChangeText={setTitle} onSubmitEditing={save} editable={!mutation.isPending} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
        <Text variant="caption" tone="muted">
          {isRealDate(destination) ? periodTitle(period, destination, today) : timeframeLabel[period]}
        </Text>
        <Button title={details ? 'Скрыть детали' : 'Период и тег'} variant="ghost" size="md" fullWidth={false}
          disabled={mutation.isPending} onPress={() => setDetails(!details)} />
      </View>
      {details ? (
        <View style={{ gap: spacing.sm }}>
          <SegmentedControl segments={periods} value={period}
            onChange={(value) => { if (!mutation.isPending) setPeriod(value); }} />
          <Input label="Дата" value={destination} placeholder="ГГГГ-ММ-ДД" maxLength={10}
            editable={!mutation.isPending} onChangeText={setDestination} />
          <TaskTagPicker value={tag} onChange={setTag} disabled={mutation.isPending} />
        </View>
      ) : null}
      {error || mutation.isError ? (
        <Text variant="caption" tone="danger">{error || mutation.error?.message || 'Не удалось сохранить задачу'}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Button title="Добавить задачу" size="md" onPress={save} loading={mutation.isPending} />
        </View>
        <Button title="Отмена" size="md" variant="secondary" fullWidth={false} onPress={onClose} disabled={mutation.isPending} />
      </View>
    </Card>
  );
}

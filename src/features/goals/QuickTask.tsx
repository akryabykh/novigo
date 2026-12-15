import { useState } from 'react';
import { View } from 'react-native';

import type { Goal, TaskPriority, TaskTag, Timeframe } from '../../core/domain';
import { periodRange } from '../../core/logic';
import { Button, Card, Input, Text } from '../../ui/components';
import { BottomSheet } from '../../ui/components/BottomSheet';
import { spacing } from '../../ui/theme';
import { periodTitle } from '../calendar/format';
import { useSaveGoals } from '../queries';
import { createTaskInPeriod } from './task-row-logic';
import { TaskPriorityPicker } from './TaskPriorityPicker';
import { TaskTagPicker } from './TaskTagPicker';

export function QuickTask({ uid, tasks, today, date, scope, onClose, onSaved, desktop = false }: {
  desktop?: boolean;
  uid: string | undefined;
  tasks: Goal[];
  today: string;
  date: string;
  scope: Timeframe;
  onClose: () => void;
  onSaved: (period: Timeframe, date: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority | null>(null);
  const [tag, setTag] = useState<TaskTag | null>();
  const mutation = useSaveGoals(uid, 'task', scope, date);
  const canSave = Boolean(title.trim()) && tag !== undefined && priority !== null && periodRange(scope, date).end >= today;

  const save = () => {
    if (mutation.isPending || !canSave || tag === undefined) return;
    mutation.mutate(createTaskInPeriod(title.trim(), tag, tasks, scope, date, priority), {
      onSuccess: () => onSaved(scope, date),
    });
  };

  const fields = (
    <>
      <Input accessibilityLabel="Название задачи" placeholder="Название задачи" value={title} autoFocus
        onChangeText={setTitle} onSubmitEditing={save} editable={!mutation.isPending} />
      <Text variant="caption" tone="muted">{periodTitle(scope, date, today)}</Text>
      <TaskTagPicker value={tag} onChange={setTag} disabled={mutation.isPending} required />
      <TaskPriorityPicker value={priority} onChange={setPriority} disabled={mutation.isPending} />
      {mutation.isError ? (
        <Text variant="caption" tone="danger">{mutation.error?.message || 'Не удалось сохранить задачу'}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, justifyContent: desktop ? 'flex-end' : undefined }}>
        <View style={desktop ? undefined : { flex: 1 }}>
          <Button title="Добавить задачу" size="md" style={desktop ? { height: 36 } : undefined} onPress={save} disabled={!canSave} loading={mutation.isPending} />
        </View>
        <Button title="Отмена" size="md" style={desktop ? { height: 36 } : undefined} variant="secondary" fullWidth={false} onPress={onClose} disabled={mutation.isPending} />
      </View>
    </>
  );
  return desktop ? (
    <BottomSheet desktop title="Новая задача" onClose={() => { if (!mutation.isPending) onClose(); }}>{fields}</BottomSheet>
  ) : (
    <Card style={{ gap: spacing.md }}>{fields}</Card>
  );
}

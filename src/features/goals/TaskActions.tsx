import { useState } from 'react';
import { Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import type { Goal, TaskPriority, TaskTag } from '../../core/domain';
import { Button, Input, Text } from '../../ui/components';
import { radius, spacing } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import { todayISO } from '../../core/logic';
import { TaskMovePicker } from './TaskMovePicker';
import type { TaskMoveInput } from '../offline/sync';
import { TaskPriorityPicker } from './TaskPriorityPicker';
import { TaskTagPicker } from './TaskTagPicker';

export type TaskActionAnchor = { right: number; top: number; bottom: number };

export function TaskActions({ task, today = todayISO(), locked = false, saving, error, onClose, onEdit, onDelete, onMove, onCopy, onCopyTomorrow, onMoveUp, onMoveDown, onRecover, recoveriesLeft, desktop = false, anchor }: {
  task: Goal;
  refDate: string;
  today?: string;
  locked?: boolean;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onEdit: (title: string, tag: TaskTag | null, priority: TaskPriority) => void;
  onDelete: () => void;
  onMove: (input: TaskMoveInput) => void;
  onCopy?: () => void;
  onCopyTomorrow?: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRecover?: () => void;
  recoveriesLeft?: number;
  desktop?: boolean;
  anchor?: TaskActionAnchor;
}) {
  const c = useColors();
  const [mode, setMode] = useState<'menu' | 'edit' | 'move' | 'delete'>('menu');
  const { width, height } = useWindowDimensions();
  const [title, setTitle] = useState(task.title);
  const [priority, setPriority] = useState<TaskPriority | null>(task.priority ?? null);
  const [tag, setTag] = useState<TaskTag | null>(task.tag ?? null);
  const [localError, setLocalError] = useState<string | null>(null);
  const anchored = desktop && mode === 'menu' && anchor && anchor.top >= 0 && anchor.bottom <= height ? anchor : undefined;
  const panelWidth = 340;
  const maxHeight = Math.min(mode === 'move' ? 720 : 420, height - 32);
  const placeBelow = anchored && (height - anchored.bottom >= 280 || height - anchored.bottom >= anchored.top);
  const buttonStyle = desktop ? { height: 36, paddingHorizontal: spacing.sm } : undefined;

  const saveTitle = () => {
    if (locked || !priority) return;
    if (!title.trim()) { setLocalError('Название задачи не может быть пустым'); return; }
    onEdit(title.trim(), tag, priority);
  };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={saving ? undefined : onClose}>
      <View style={{ flex: 1, justifyContent: desktop ? 'center' : 'flex-end', alignItems: 'center' }}>
        <Pressable accessibilityLabel="Закрыть действия задачи"
          style={{ position: 'absolute', inset: 0, backgroundColor: anchored ? 'transparent' : '#0007' }}
          onPress={saving ? undefined : onClose} />
        <ScrollView keyboardShouldPersistTaps="handled" accessibilityViewIsModal
          style={{
            flexGrow: 0, width: '100%', maxWidth: desktop ? panelWidth : 560,
            maxHeight: desktop ? maxHeight : '85%', backgroundColor: c.surface,
            borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg,
            ...(desktop ? { borderRadius: radius.lg, borderWidth: 1, borderColor: c.border } : {}),
            ...(anchored ? {
              position: 'absolute',
              left: Math.min(width - panelWidth - 12, Math.max(12, anchored.right - panelWidth)),
              ...(placeBelow
                ? { top: anchored.bottom + 6, maxHeight: Math.min(maxHeight, height - anchored.bottom - 18) }
                : { bottom: height - anchored.top + 6, maxHeight: Math.min(maxHeight, anchored.top - 18) }),
            } : {}),
          }}
          contentContainerStyle={{ padding: desktop ? spacing.md : spacing.xl, gap: spacing.sm }}>
          <Text variant="heading" numberOfLines={2}>{task.title}</Text>
          {mode === 'menu' ? (
            <>
              {onRecover ? (
                <Button style={buttonStyle} title={recoveriesLeft === undefined ? 'Исправить период'
                  : `${task.timeframe === 'day' ? 'Исправить день' : task.timeframe === 'week' ? 'Исправить неделю' : 'Восстановить задачу'} · осталось ${recoveriesLeft}`}
                  onPress={onRecover} disabled={saving || recoveriesLeft === 0} />
              ) : null}
              {locked ? (
                <Button style={buttonStyle} title="Скопировать на новый период" variant="secondary" onPress={() => onCopy?.()} disabled={saving || !onCopy} />
              ) : (
                <>
                  <Button style={buttonStyle} title="Редактировать задачу" variant="secondary" onPress={() => setMode('edit')} disabled={saving} />
                  <Button style={buttonStyle} title="Перенести задачу" variant="secondary" onPress={() => setMode('move')} disabled={saving} />
                </>
              )}
              {onMoveUp ? <Button style={buttonStyle} title="Выше" variant="secondary" onPress={onMoveUp} disabled={saving} /> : null}
              {onMoveDown ? <Button style={buttonStyle} title="Ниже" variant="secondary" onPress={onMoveDown} disabled={saving} /> : null}
              {task.timeframe === 'day' && onCopyTomorrow ? <Button style={buttonStyle} title="Скопировать на завтра" variant="secondary"
                onPress={onCopyTomorrow} disabled={saving} /> : null}
              <Button style={buttonStyle} title="Удалить задачу" variant="danger" onPress={desktop ? () => setMode('delete') : onDelete} disabled={saving} />
            </>
          ) : mode === 'delete' ? (
            <Button style={buttonStyle} title="Подтвердить удаление" variant="danger" onPress={onDelete} loading={saving} />
          ) : mode === 'edit' ? (
            <>
              <Input label="Название задачи" value={title} onChangeText={(v) => { setTitle(v); setLocalError(null); }} editable={!saving} />
              <TaskTagPicker value={tag} onChange={setTag} disabled={saving} />
              <TaskPriorityPicker value={priority} onChange={setPriority} disabled={saving} />
              <Button style={buttonStyle} title="Сохранить" disabled={!priority} onPress={saveTitle} loading={saving} />
              <Button style={buttonStyle} title="Назад" variant="secondary" onPress={() => setMode('menu')} disabled={saving} />
            </>
          ) : (
            <>
              <TaskMovePicker task={task} today={today} saving={saving} onMove={onMove} />
              <Button style={buttonStyle} title="Назад" variant="ghost" onPress={() => setMode('menu')} disabled={saving} />
            </>
          )}
          {localError || error ? <Text variant="caption" tone="danger">{localError ?? error}</Text> : null}
          <Button style={buttonStyle} title="Отмена" variant="ghost" onPress={onClose} disabled={saving} />
        </ScrollView>
      </View>
    </Modal>
  );
}

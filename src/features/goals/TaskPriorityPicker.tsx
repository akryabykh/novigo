import { Pressable, View } from 'react-native';

import type { TaskPriority } from '../../core/domain';
import { Text } from '../../ui/components';
import { radius, spacing } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';

const priorities = {
  high: { label: 'Высокий', color: '#d13c4a' },
  medium: { label: 'Средний', color: '#b97900' },
  low: { label: 'Низкий', color: '#198657' },
} satisfies Record<TaskPriority, { label: string; color: string }>;

export function TaskPriorityMark({ priority }: { priority: TaskPriority }) {
  const { label, color } = priorities[priority];
  return <View accessible accessibilityLabel={`Приоритет: ${label.toLowerCase()}`}
    style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: color }} />;
}

export function TaskPriorityPicker({ value, onChange, disabled }: {
  value: TaskPriority | null;
  onChange: (priority: TaskPriority) => void;
  disabled?: boolean;
}) {
  const c = useColors();

  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="caption" tone="muted">Выбери приоритет задачи</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {(Object.keys(priorities) as TaskPriority[]).map((priority) => (
          <Pressable key={priority} accessibilityRole="radio" accessibilityLabel={priorities[priority].label}
            accessibilityState={{ checked: value === priority, disabled }}
            disabled={disabled} onPress={() => onChange(priority)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm,
              borderRadius: radius.md, borderWidth: 1, borderColor: value === priority ? c.accent : c.border,
              backgroundColor: value === priority ? c.accentSoft : c.surface }}>
            <TaskPriorityMark priority={priority} />
            <Text variant="caption">{priorities[priority].label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

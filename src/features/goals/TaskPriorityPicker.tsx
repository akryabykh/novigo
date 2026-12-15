import { useState } from 'react';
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

export function TaskPriorityFlag({ priority }: { priority: TaskPriority }) {
  const { label, color } = priorities[priority];
  return <Text accessibilityLabel={`Приоритет: ${label.toLowerCase()}`} style={{ color }}>⚑</Text>;
}

export function TaskPriorityPicker({ value, onChange, disabled }: {
  value: TaskPriority | null;
  onChange: (priority: TaskPriority | null) => void;
  disabled?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const c = useColors();

  return (
    <View style={{ gap: spacing.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={value ? `Приоритет: ${priorities[value].label}` : 'Приоритет'} accessibilityState={{ expanded, disabled }} disabled={disabled}
        onPress={() => setExpanded((open) => !open)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        {value ? <TaskPriorityFlag priority={value} /> : null}
        <Text variant="caption" tone="accent">Приоритет{value ? ` · ${priorities[value].label}` : ''}</Text>
      </Pressable>
      {expanded ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {([...Object.keys(priorities) as TaskPriority[], null]).map((priority) => (
          <Pressable key={priority ?? 'none'} accessibilityRole="radio" accessibilityState={{ checked: value === priority, disabled }}
            disabled={disabled} onPress={() => { onChange(priority); setExpanded(false); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm,
              borderRadius: radius.sm, backgroundColor: value === priority ? c.accentSoft : c.surfaceAlt }}>
            {priority ? <TaskPriorityFlag priority={priority} /> : null}
            <Text variant="caption">{priority ? priorities[priority].label : 'Без приоритета'}</Text>
          </Pressable>
        ))}
      </View> : null}
    </View>
  );
}

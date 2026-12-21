// Simple Reminders-style task row: a checkbox + title. Tapping the row toggles
// done for the selected date; done tasks sink to the bottom (sorted by the screen).
// A future/inactive date is read-only (can't complete a task in the future).
import { useRef } from 'react';
import * as Haptics from 'expo-haptics';
import { Platform, Pressable, View, type GestureResponderEvent } from 'react-native';

import type { DailyLog, Goal } from '../../core/domain';
import { canLogOn } from '../../core/logic';
import { Card, CheckIcon, GearIcon, Text } from '../../ui/components';
import { spacing, timeframeColor, typography } from '../../ui/theme';
import { useColors } from '../../ui/theme-provider';
import type { LogInput } from '../calendar/log-cache';
import { handleActionPress, isTaskDone, taskLogChanges } from './task-row-logic';
import type { TaskActionAnchor } from './TaskActions';
import { TaskPriorityMark } from './TaskPriorityPicker';
import { plannerCardHeight } from './planner-card-size';
import { taskTagLabel } from './task-tags';

export function TaskRow({
  task,
  logs,
  date,
  onToggle,
  onRecover,
  recovered = false,
  onActions,
  dragHandle,
  readOnly,
  desktop = false,
}: {
  task: Goal;
  logs: DailyLog[];
  date: string;
  onToggle: (changes: LogInput[]) => void;
  onRecover?: () => void;
  recovered?: boolean;
  dragHandle?: React.ReactNode;
  onActions?: (anchor?: TaskActionAnchor) => void;
  desktop?: boolean;
  /** future/inactive date — show state but don't allow toggling */
  readOnly?: boolean;
}) {
  const c = useColors();
  const webSelectionStyle = Platform.OS === 'web' ? { userSelect: 'none' } : undefined;
  const actionsRef = useRef<View>(null);
  const color = timeframeColor[task.timeframe];
  const done = isTaskDone(task, logs, date);

  const toggle = () => {
    if (readOnly) { onRecover?.(); return; }
    if (!recovered && !canLogOn(task, date)) return;
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    onToggle(taskLogChanges(task, logs, date));
  };

  const openActions = (e: GestureResponderEvent) => handleActionPress(e, () => {
    if (desktop && actionsRef.current) {
      actionsRef.current.measureInWindow((x, y, width, height) => {
        onActions?.({ right: x + width, top: y, bottom: y + height });
      });
    } else onActions?.();
  });

  return (
    <Card style={{ height: desktop ? plannerCardHeight.compact : plannerCardHeight.regular,
      paddingVertical: 0, paddingHorizontal: spacing.md, ...webSelectionStyle }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Pressable onPress={toggle} disabled={readOnly && !onRecover}
          accessibilityHint={onRecover ? 'Открыть восстановление задачи' : undefined}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, opacity: readOnly && !done && !onRecover ? 0.6 : 1 }}>
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              borderWidth: done ? 0 : 2,
              borderColor: onRecover ? color : c.border,
              backgroundColor: done ? color : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            {done ? <CheckIcon size={16} color="#fff" strokeWidth={3} /> : null}
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              {task.priority ? <TaskPriorityMark priority={task.priority} /> : null}
              <Text variant="label" selectable={false} maxFontSizeMultiplier={desktop ? 1.1 : 1.2} style={{ flex: 1, color: done ? c.textFaint : c.text,
              textDecorationLine: done ? 'line-through' : 'none', fontFamily: typography.regular }} numberOfLines={2}>
                {task.title}
              </Text>
            </View>
            {taskTagLabel(task.tag) ? <Text variant="caption" tone="accent" selectable={false} maxFontSizeMultiplier={desktop ? 1.1 : 1.2}>{taskTagLabel(task.tag)}</Text> : null}
          </View>
        </Pressable>
        {dragHandle}
        {onActions ? (
          <Pressable ref={actionsRef} accessibilityRole="button" accessibilityLabel={`Действия с задачей ${task.title}`} onPress={openActions} hitSlop={{ top: 8, bottom: 8, left: 0, right: 8 }} style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1, padding: 4 })}>
            {desktop ? <Text variant="label" tone="muted" selectable={false}>⋯</Text> : <GearIcon size={22} color={c.textMuted} strokeWidth={1.7} />}
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

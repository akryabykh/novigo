import { View } from 'react-native';

import { spacing } from '../../ui/theme';
import { CalendarScaffold } from '../calendar/CalendarScaffold';
import { useCalendar } from '../calendar/useCalendar';
import { useDesktopPlanner } from '../calendar/useDesktopPlanner';
import { useGoalsPanel } from './useGoalsPanel';
import { useTasksPanel } from './useTasksPanel';

export function PlannerScreen({ section }: { section: 'tasks' | 'goals' }) {
  const desktop = useDesktopPlanner();
  if (desktop) return <DesktopPlanner />;
  return section === 'tasks' ? <TasksPlanner /> : <GoalsPlanner />;
}

function TasksPlanner() {
  const cal = useCalendar();
  const { content, ...panel } = useTasksPanel(cal);
  return <CalendarScaffold cal={cal} {...panel}>{content}</CalendarScaffold>;
}

function GoalsPlanner() {
  const cal = useCalendar();
  const { content, ...panel } = useGoalsPanel(cal);
  return <CalendarScaffold cal={cal} {...panel}>{content}</CalendarScaffold>;
}

function DesktopPlanner() {
  const cal = useCalendar();
  const tasks = useTasksPanel(cal, true);
  const goals = useGoalsPanel(cal, true);

  return (
    <CalendarScaffold
      cal={cal}
      desktop
      rings={tasks.rings}
      goalRings={goals.rings}
      emptyRings={tasks.emptyRings}
      daysWithProgress={new Set([...tasks.daysWithProgress, ...goals.daysWithProgress])}
      restDays={tasks.restDays}
      navigationDisabled={tasks.navigationDisabled || goals.navigationDisabled}
      onSelectScope={cal.setScope}
      isError={tasks.isError || goals.isError}
      isRefetching={tasks.isRefetching || goals.isRefetching}
      refetch={tasks.refetch}
      saveError={tasks.saveError ?? goals.saveError}
      onDismissError={tasks.saveError ? tasks.onDismissError : goals.onDismissError}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xl }}>
        <View style={{ flex: 3, minWidth: 0, gap: spacing.md }}>{tasks.content}</View>
        <View style={{ flex: 2, minWidth: 0, gap: spacing.md }}>{goals.content}</View>
      </View>
    </CalendarScaffold>
  );
}

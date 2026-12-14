import { useLocalSearchParams, useRouter } from 'expo-router';

import { useDesktopPlanner } from '../../../features/calendar/useDesktopPlanner';
import { StatisticsContent } from '../../../features/statistics/StatisticsContent';
import { Screen } from '../../../ui/components';

export default function StatisticsScreen() {
  const desktop = useDesktopPlanner();
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  return (
    <Screen edges={['top']} contentStyle={desktop ? { maxWidth: 1200 } : undefined}>
      <StatisticsContent desktop={desktop} section={section === 'tasks' ? 'tasks' : 'goals'}
        onSectionChange={(value) => router.setParams({ section: value })} />
    </Screen>
  );
}

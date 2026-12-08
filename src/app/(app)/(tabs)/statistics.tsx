import { useLocalSearchParams, useRouter } from 'expo-router';

import { StatisticsContent } from '../../../features/statistics/StatisticsContent';
import { Screen } from '../../../ui/components';

export default function StatisticsScreen() {
  const router = useRouter();
  const { section } = useLocalSearchParams<{ section?: string }>();
  return (
    <Screen edges={['top']}>
      <StatisticsContent section={section === 'tasks' ? 'tasks' : 'goals'}
        onSectionChange={(value) => router.setParams({ section: value })} />
    </Screen>
  );
}

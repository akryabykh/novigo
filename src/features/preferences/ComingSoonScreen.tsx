import { useRouter } from 'expo-router';

import { EmptyState, Screen } from '../../ui/components';
import { FEATURE_TAB_LABELS, type UpcomingTab } from './FeaturePreferences';

export function ComingSoonScreen({ feature }: { feature: UpcomingTab }) {
  const router = useRouter();
  return (
    <Screen contentStyle={{ flexGrow: 1, justifyContent: 'center' }}>
      <EmptyState emoji="◷" title={FEATURE_TAB_LABELS[feature]} subtitle="Скоро в Novigo"
        ctaTitle="В профиль" onCta={() => router.replace('/(app)/(tabs)/profile')} />
    </Screen>
  );
}

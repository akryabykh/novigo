import { ComingSoonScreen } from '../../../features/preferences/ComingSoonScreen';
import { isComingSoon } from '../../../features/preferences/FeaturePreferences';
import { FamilyTasksScreen } from '../../../features/family/FamilyTasksScreen';

export default function FamilyScreen() {
  return isComingSoon('family')
    ? <ComingSoonScreen feature="family" />
    : <FamilyTasksScreen />;
}

import { Platform, useWindowDimensions } from 'react-native';

export function useDesktopPlanner() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 1000;
}

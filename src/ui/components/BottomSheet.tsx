import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing } from '../theme';
import { useColors } from '../theme-provider';
import { Text } from './Text';

export function BottomSheet({ title, onClose, children, desktop = false }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  desktop?: boolean;
}) {
  const c = useColors();
  const { height } = useWindowDimensions();
  return (
    <Modal visible transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: desktop ? 'center' : 'flex-end', alignItems: 'center' }}>
        <Pressable accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onPress={onClose}
          style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.42)' }} />
        <SafeAreaView edges={desktop ? [] : ['bottom']} accessibilityViewIsModal
          style={{ width: '100%', maxWidth: 560, maxHeight: height * 0.82, backgroundColor: c.surface,
            borderTopLeftRadius: radius['2xl'], borderTopRightRadius: radius['2xl'],
            ...(desktop ? { borderRadius: radius['2xl'] } : {}) }}>
          <View style={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="heading" style={{ flex: 1 }} numberOfLines={2}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Закрыть" onPress={onClose}
              style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="heading" tone="muted">×</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.md, gap: spacing.md }}>
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

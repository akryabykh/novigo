import { useEffect, useMemo, useRef } from 'react';
import { PanResponder, Platform, View, type ViewStyle } from 'react-native';

import { Text } from '../../ui/components';

export function TaskDragHandle({ title, onDrag, onDrop }: {
  title: string;
  onDrag: (offset: number) => void;
  onDrop: (offset: number) => void;
}) {
  const callbacks = useRef({ onDrag, onDrop });
  useEffect(() => { callbacks.current = { onDrag, onDrop }; }, [onDrag, onDrop]);
  const { panHandlers } = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, gesture) => callbacks.current.onDrag(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      callbacks.current.onDrop(gesture.dy);
      callbacks.current.onDrag(0);
    },
    onPanResponderTerminate: () => callbacks.current.onDrag(0),
    onPanResponderTerminationRequest: () => false,
  }), []);
  const webStyle = Platform.OS === 'web'
    ? { touchAction: 'none', userSelect: 'none' } as ViewStyle
    : undefined;

  return (
    <View {...panHandlers} accessibilityLabel={`Перетащить задачу «${title}»`}
      style={[{ minWidth: 32, minHeight: 40, alignItems: 'center', justifyContent: 'center' }, webStyle]}>
      <Text variant="label" tone="muted">⠿</Text>
    </View>
  );
}

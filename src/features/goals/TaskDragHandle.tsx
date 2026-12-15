import { useEffect, useMemo, useRef } from 'react';
import { PanResponder, Platform, View, type ViewStyle } from 'react-native';

export function TaskDragHandle({ title, onDrag, onDrop }: {
  title: string;
  onDrag: (offset: number) => void;
  onDrop: (offset: number) => void;
}) {
  const callbacks = useRef({ onDrag, onDrop });
  useEffect(() => { callbacks.current = { onDrag, onDrop }; }, [onDrag, onDrop]);
  const { panHandlers } = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.getSelection()?.removeAllRanges();
    },
    onPanResponderMove: (_, gesture) => callbacks.current.onDrag(gesture.dy),
    onPanResponderRelease: (_, gesture) => {
      callbacks.current.onDrop(gesture.dy);
      callbacks.current.onDrag(0);
    },
    onPanResponderTerminate: () => callbacks.current.onDrag(0),
    onPanResponderTerminationRequest: () => false,
  }), []);
  const webStyle = Platform.OS === 'web'
    ? { touchAction: 'none', userSelect: 'none', WebkitTouchCallout: 'none' } as ViewStyle
    : undefined;

  return (
    <View {...panHandlers} accessibilityLabel={`Перетащить задачу «${title}»`}
      style={[{ width: 48, alignSelf: 'stretch' }, webStyle]} />
  );
}

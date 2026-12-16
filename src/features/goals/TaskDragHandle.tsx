import { useEffect, useMemo, useRef } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

export function TaskDragHandle({ title, desktop, onDrag, onDrop, onCancel }: {
  title: string;
  desktop: boolean;
  onDrag: (offset: number) => void;
  onDrop: (offset: number) => void;
  onCancel: () => void;
}) {
  const callbacks = useRef({ onDrag, onDrop, onCancel });
  useEffect(() => { callbacks.current = { onDrag, onDrop, onCancel }; }, [onDrag, onDrop, onCancel]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan().maxPointers(1).runOnJS(true)
      .onStart(() => {
        if (Platform.OS === 'web' && typeof window !== 'undefined') window.getSelection()?.removeAllRanges();
        callbacks.current.onDrag(0);
      })
      .onUpdate(({ translationY }) => callbacks.current.onDrag(translationY))
      .onEnd(({ translationY }, success) => {
        if (success) callbacks.current.onDrop(translationY);
      })
      .onFinalize(() => callbacks.current.onCancel());
    const mouseLayout = desktop && Platform.OS === 'web' && typeof window !== 'undefined' &&
      window.matchMedia('(pointer: fine)').matches;
    return mouseLayout ? pan.activeOffsetY([-6, 6]).failOffsetX([-10, 10]) : pan.activateAfterLongPress(260);
  }, [desktop]);

  const webStyle = Platform.OS === 'web'
    ? { userSelect: 'none', WebkitTouchCallout: 'none' } as ViewStyle
    : undefined;

  return (
    <GestureDetector gesture={gesture} touchAction="none" userSelect="none">
      <View collapsable={false} accessibilityLabel={`Перетащить задачу «${title}»`}
        style={[{ width: 28, alignSelf: 'stretch' }, webStyle]} />
    </GestureDetector>
  );
}

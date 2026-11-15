import { useState, type ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

// Magnifies everything inside it by one factor (text, icons, images, paddings, controls), so a screen keeps its exact design but is easier to read
// on a large monitor. Used only on large landscape windows (the caller passes `enabled`); when it is off, the children render with no wrapper at
// all, so every other window is untouched.
//
// It works the same way on every platform, so Android gets the same bigger screens as the web:
// - Web: the CSS `zoom` property on one wrapper. Percent sizes still fill the parent, and px sizes inside grow by the factor.
// - Android / iOS (no CSS zoom): the children are laid out in a box that is `factor` times SMALLER than the space they are given, then that box is
//   drawn `factor` times larger with a scale transform from its top-left corner. Touches follow the transform, so every control stays clickable.
//
// mode 'fill': fills the parent (flex: 1) and the children fill it too, so inner ScrollViews scroll in the real visible height.
// mode 'auto': the wrapper takes the children's (scaled) height, for a block inside a column or a ScrollView.
export function ZoomBox({
  enabled,
  factor,
  mode = 'fill',
  style,
  children,
}: {
  enabled: boolean;
  factor: number;
  mode?: 'fill' | 'auto';
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  if (Platform.OS === 'web') {
    return <View style={[mode === 'fill' ? { flex: 1, minHeight: 0, minWidth: 0 } : { width: '100%' }, { zoom: factor } as ViewStyle, style]}>{children}</View>;
  }
  return <NativeZoom factor={factor} mode={mode} style={style}>{children}</NativeZoom>;
}

function NativeZoom({ factor, mode, style, children }: { factor: number; mode: 'fill' | 'auto'; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [innerHeight, setInnerHeight] = useState(0);
  const fill = mode === 'fill';
  return (
    <View
      style={[fill ? { flex: 1, overflow: 'hidden' } : { width: '100%', height: innerHeight * factor }, style]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {box.w > 0 && (!fill || box.h > 0) ? (
        <View
          onLayout={fill ? undefined : (e) => setInnerHeight(e.nativeEvent.layout.height)}
          style={[
            { position: 'absolute', left: 0, top: 0, width: box.w / factor, transform: [{ scale: factor }], transformOrigin: 'top left' },
            fill ? { height: box.h / factor } : null,
          ]}>
          {children}
        </View>
      ) : null}
    </View>
  );
}

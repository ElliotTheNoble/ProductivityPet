import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { AvatarIcon } from '@/utils/family-picker-model';

// One simple, consistent picture for a profile: a flat line-art icon in a pastel circle (the same look for every child, for the parent's own
// space and for "Add a child"). It replaces the emoji avatars; the pastel fill of each child is unchanged. Purely presentational: it is hidden
// from screen readers (the card or chip around it carries the name), and it reads and writes nothing.
const ICON_COLOR = '#5A4577';

export function AnimalAvatar({
  icon,
  fill,
  size = 64,
  color = ICON_COLOR,
  testID,
}: {
  icon: AvatarIcon;
  fill: string;
  size?: number;
  color?: string;
  testID?: string;
}) {
  return (
    <View
      testID={testID}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: fill }]}>
      <MaterialCommunityIcons name={icon} size={Math.round(size * 0.58)} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
});

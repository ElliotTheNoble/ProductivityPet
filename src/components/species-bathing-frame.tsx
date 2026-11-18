import { Image } from 'expo-image';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { bathOverflowAllowance, speciesBathingScale, type SpeciesBathingFrame as Frame } from '@/utils/pet-species-bathing';

// One bathing picture of a newer animal, drawn inside a box of the given size. The scale is the same for every frame of the animal and stage (see
// speciesBathingScale in @/utils/pet-species-bathing.ts), so the pet is the same size in every frame; the picture sits at the bottom centre, where the animal
// stands, so anything bigger than the box (bubbles) grows upward and sideways, and nothing is stretched or cropped. In the Bathroom the bubbles may reach a
// little past the box (less on a short landscape screen, where the tool buttons are close above it); on Home ('clean') it is just the clean pose.
export function SpeciesBathingFrame({ frame, width, height, mode = 'bath' }: { frame: Frame; width: number; height: number; mode?: 'bath' | 'clean' }) {
  const window = useWindowDimensions();
  const scale = speciesBathingScale(frame, width, height, bathOverflowAllowance(window.width, window.height), mode);
  return (
    <View style={[styles.box, { width, height }]} pointerEvents="none">
      <Image source={frame.source} contentFit="fill" style={{ width: frame.width * scale, height: frame.height * scale }} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'flex-end' },
});

import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { getArtworkStage, type PetStage } from '@/utils/pet-stage';
import { DEFAULT_SPECIES, getSpeciesStagePicture, type SpeciesId } from '@/utils/pet-species';

type PetStageIconProps = {
  stage: PetStage;
  size?: number;
  // The animal whose growth picture to show (the kitty when omitted). A newer animal shows ITS OWN picture for Hatchling, Baby, Young and Adult; the Egg is shared by everyone.
  species?: SpeciesId;
};

// assets/images/pets/pet_stages.png is a single 1774x887 illustration with
// all 5 stages laid out left to right (it also has arrows and text labels
// baked in, which we don't use — Pet Progress renders its own labels/arrows
// around this icon). Each stage is revealed via a fixed source-pixel square
// crop, the same sprite-crop technique already used for task_icons.png.
const SOURCE_WIDTH = 1774;
const SOURCE_HEIGHT = 887;
const CROP_SIZE = 460;
const CROP_TOP = 140;
const STAGE_CENTER_X: Record<PetStage, number> = {
  Egg: 178,
  Hatchling: 516,
  Baby: 858,
  Young: 1200,
  Adult: 1569,
};

export function PetStageIcon({ stage, size = 44, species = DEFAULT_SPECIES }: PetStageIconProps) {
  const own = getSpeciesStagePicture(species, stage);
  if (own) {
    return (
      <View style={[styles.frame, styles.ownFrame, { width: size, height: size, borderRadius: size / 2 }]}>
        <Image source={own.source} contentFit="contain" style={{ width: size * 0.9, height: size * 0.9 }} />
      </View>
    );
  }
  const scale = size / CROP_SIZE;
  // Follows the Hatchling/Baby artwork swap so the icon matches the kitty.
  const cropLeft = STAGE_CENTER_X[getArtworkStage(stage)] - CROP_SIZE / 2;

  return (
    <View style={[styles.frame, { width: size, height: size, borderRadius: size / 2 }]}>
      <Image
        source={require('@/assets/images/pets/pet_stages.png')}
        contentFit="fill"
        style={{
          position: 'absolute',
          width: SOURCE_WIDTH * scale,
          height: SOURCE_HEIGHT * scale,
          left: -cropLeft * scale,
          top: -CROP_TOP * scale,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
  },
  // a newer animal's own picture, centred in the round frame
  ownFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

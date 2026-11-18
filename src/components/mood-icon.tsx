import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { usePassiveSelectedSpecies } from '@/hooks/use-pet-family';
import type { Mood } from '@/utils/mood';
import { MOOD_CARD_ART } from '@/utils/pet-species-moods.generated';
import type { SpeciesId } from '@/utils/pet-species';

type MoodIconProps = {
  mood: Mood;
  size?: number;
};

// assets/images/moods/pet_moods.png is a single 1945x809 image containing 6
// rounded-card mood icons (each with its own baked-in pastel background)
// laid out left to right, plus text-label pills below them which we don't
// use — TodayMood renders its own labels. Same sprite-crop technique as
// TaskIcon/PetStageIcon, just with a taller (non-square) crop to match these
// cards' own rounded-rect shape.
const SOURCE_WIDTH = 1945;
const SOURCE_HEIGHT = 809;
const CROP_WIDTH = 320;
const CROP_HEIGHT = 380;
const CROP_TOP = 198;
const MOOD_CENTER_X: Record<Mood, number> = {
  Happy: 187,
  Calm: 505,
  Focused: 817,
  Stressed: 1129,
  Tired: 1440,
  Sick: 1753,
};

// The newer animals' mood cards (see scripts/split-mood-sheets.js): each picture is one card from its top down to just above its English label pill, which the app never
// shows (it draws its own translated labels). The pill hid the card's bottom corners, so they are rounded here when the card is drawn (a display-time mask: the picture
// is untouched). The card is drawn as tall as the kitty's, so rows and pickers keep their height; its width follows its own shape (a little narrower).
const CARD_BOTTOM_RADIUS_PX = 32; // in picture pixels, measured from the cards' own corners
function SpeciesMoodCard({ species, mood, size }: { species: Exclude<SpeciesId, 'cat'>; mood: Mood; size: number }) {
  const picture = MOOD_CARD_ART[species][mood];
  const height = (CROP_HEIGHT * size) / CROP_WIDTH;
  const scale = height / picture.height;
  const cardWidth = picture.cardWidth * scale;
  const overhang = picture.width - picture.cardLeft - picture.cardWidth;
  const radius = CARD_BOTTOM_RADIUS_PX * scale;
  return (
    <View style={{ width: cardWidth, height }}>
      <View style={[styles.frame, { width: cardWidth, height, borderBottomLeftRadius: radius, borderBottomRightRadius: radius }]}>
        <Image
          source={picture.source}
          contentFit="fill"
          style={{ position: 'absolute', width: picture.width * scale, height, left: -picture.cardLeft * scale, top: 0 }}
        />
      </View>
      {overhang > 0 ? (
        // a decoration that spills over the card's edge (the heart beside the Happy card) is drawn whole, beside the rounded card
        <View style={[styles.frame, { position: 'absolute', left: cardWidth, top: 0, width: overhang * scale, height }]}>
          <Image
            source={picture.source}
            contentFit="fill"
            style={{ position: 'absolute', width: picture.width * scale, height, left: -(picture.cardLeft + picture.cardWidth) * scale, top: 0 }}
          />
        </View>
      ) : null}
    </View>
  );
}

export function MoodIcon({ mood, size = 56 }: MoodIconProps) {
  // The currently selected pet's animal picks the artwork (the kitty's own sheet is used exactly as before); nothing saved is touched.
  const species = usePassiveSelectedSpecies();
  if (species !== 'cat') return <SpeciesMoodCard species={species} mood={mood} size={size} />;
  const scale = size / CROP_WIDTH;
  const height = CROP_HEIGHT * scale;
  const cropLeft = MOOD_CENTER_X[mood] - CROP_WIDTH / 2;

  return (
    <View style={[styles.frame, { width: size, height }]}>
      <Image
        source={require('@/assets/images/moods/pet_moods.png')}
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
});

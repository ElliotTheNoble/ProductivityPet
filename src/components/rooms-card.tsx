import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { HoverPressable as Pressable } from '@/components/hover-pressable';

import { ThemedText } from '@/components/themed-text';
import { useT } from '@/i18n';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { getSelectedPet, peekFamily, subscribeToFamily, type FamilyState } from '@/utils/pet-family';
import { DEFAULT_SPECIES, speciesOf, type SpeciesId } from '@/utils/pet-species';
import { ROOM_PREVIEW_ART, type RoomPreviewSlot } from '@/utils/room-preview-art.generated';
import { roomNameLabel, type RoomSlug } from '@/utils/rooms';

export type RoomPreview = {
  name: string;
  // null means "not a /rooms/[room] detail page" — Living Room instead
  // navigates straight back to Home, which already is the living room.
  slug: RoomSlug | null;
  // null only while the pet data has not loaded yet (no picture is drawn then, so a wrong animal's card is never shown)
  source: number | null;
};

// The six room preview cards (Living Room, Study Room, Gym, Bedroom, Bathroom, Cleaning), one set per animal. Each animal has its own sheet of six illustrated cards
// (assets/images/rooms/backgrounds/species_preview_room/), cut by scripts/split-room-previews.js into one WebP per card (assets/images/rooms/previews/<animal>/<room>.webp, see
// @/utils/room-preview-art.generated.ts). Every card has its own baked-in pastel name plate, so no separate text label is drawn. The pictures belong to the ANIMAL, not to the growth
// stage: an Egg, a Hatchling and an Adult of the same animal all see the same six cards, and the cards follow whichever pet is selected.
//
// The internal room identifiers are unchanged: the sixth room is still `kitchen` (its route, its saved tasks and its background picture keep that name); only the name the player SEES is
// "Cleaning" (see roomKitchen in the language files). `name` below is that internal key, not what is displayed.
//
// This preview art is intentionally kept separate from src/utils/rooms.ts's room data (used by the 5 functional room detail pages) — those use full-size backgrounds, not these small
// square preview cards.
const ROOM_DEFINITIONS: { name: string; slug: RoomSlug | null; slot: RoomPreviewSlot }[] = [
  { name: 'Living Room', slug: null, slot: 'living' },
  { name: 'Study Room', slug: 'study-room', slot: 'study' },
  { name: 'Gym', slug: 'gym', slot: 'gym' },
  { name: 'Bedroom', slug: 'bedroom', slot: 'bedroom' },
  { name: 'Bathroom', slug: 'bathroom', slot: 'bathroom' },
  { name: 'Kitchen', slug: 'kitchen', slot: 'cleaning' },
];

// The six cards of one animal, in the order they are shown. `null` (the pet data is not known yet) gives the six cards with no picture.
export function getRoomPreviews(species: SpeciesId | null): RoomPreview[] {
  if (species === null) return ROOM_DEFINITIONS.map((room) => ({ name: room.name, slug: room.slug, source: null }));
  const art = ROOM_PREVIEW_ART[species] ?? ROOM_PREVIEW_ART[DEFAULT_SPECIES];
  return ROOM_DEFINITIONS.map((room) => ({ name: room.name, slug: room.slug, source: art[room.slot].source }));
}

// The kitty's six cards (kept for code that only needs the room list).
export const ROOMS: RoomPreview[] = getRoomPreviews(DEFAULT_SPECIES);

// The animal of the selected pet, or null while the pet data has not loaded yet (read only: nothing is created or written).
function readSpecies(family: FamilyState | null): SpeciesId | null {
  return family ? speciesOf(getSelectedPet(family)) : null;
}

// The six cards of the SELECTED pet, updated at once when another pet is selected. Until the pet data has loaded the cards have no picture (the kitty is never shown first for another
// animal), and a cold start straight into Rooms fills them in a moment later. It only READS the pet data: it never creates or changes a pet.
export function useRoomPreviews(): RoomPreview[] {
  const [species, setSpecies] = useState<SpeciesId | null>(() => readSpecies(peekFamily()));
  useEffect(() => {
    setSpecies(readSpecies(peekFamily()));
    const off = subscribeToFamily((family) => setSpecies(readSpecies(family)));
    // the first load does not announce itself, so until the family is there look again now and then (reading only)
    let timer: ReturnType<typeof setInterval> | null = null;
    if (!peekFamily()) {
      timer = setInterval(() => {
        const family = peekFamily();
        if (family) {
          setSpecies(readSpecies(family));
          if (timer) clearInterval(timer);
        }
      }, 300);
    }
    return () => {
      off();
      if (timer) clearInterval(timer);
    };
  }, []);
  return useMemo(() => getRoomPreviews(species), [species]);
}

const SELECTED_ROOM = 'Living Room';

// How long the tapped card stays highlighted before navigating away — long
// enough to see, short enough not to feel like a delay.
const TAP_HIGHLIGHT_DELAY_MS = 250;

// The room preview cards are now clickable. Living Room goes back to Home
// (the existing living room); the other 5 open their own detail page. The
// cards' own look is unchanged — only a Pressable wrapper was added.
export function RoomsCard() {
  const { t } = useT();
  const theme = useTheme();
  const router = useRouter();
  const rooms = useRoomPreviews();
  const [tappedRoom, setTappedRoom] = useState<string | null>(null);
  const navigateTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (navigateTimeoutRef.current) clearTimeout(navigateTimeoutRef.current);
    };
  }, []);

  function openRoom(slug: RoomSlug | null) {
    if (slug === null) {
      router.push('/');
    } else {
      router.push({ pathname: '/rooms/[room]', params: { room: slug } });
    }
  }

  function handlePressRoom(room: RoomPreview) {
    setTappedRoom(room.name);
    if (navigateTimeoutRef.current) clearTimeout(navigateTimeoutRef.current);
    navigateTimeoutRef.current = setTimeout(() => {
      openRoom(room.slug);
    }, TAP_HIGHLIGHT_DELAY_MS);
  }

  return (
    <ThemedView type="backgroundElementOverlay" style={styles.card}>
      <View style={styles.headerRow}>
        <ThemedText style={styles.title}>{t('roomsWord')}</ThemedText>
        <Pressable
          onPress={() => router.push('/rooms')}
          style={({ pressed }) => pressed && styles.pressed}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            {t('viewAll')}
          </ThemedText>
        </Pressable>
      </View>

      <View style={styles.grid}>
        {rooms.map((room) => {
          const isHighlighted = room.name === SELECTED_ROOM || room.name === tappedRoom;
          return (
            <Pressable
              key={room.name}
              onPress={() => handlePressRoom(room)}
              accessibilityRole="button"
              accessibilityLabel={t('hubEnterLabel', { room: roomNameLabel(room.name) })}
              style={({ pressed }) => [styles.roomItem, pressed && styles.pressed]}>
              <View
                style={[
                  styles.roomPreview,
                  { borderColor: theme.backgroundElement },
                  isHighlighted && { borderColor: theme.accent },
                ]}>
                <Image
                  source={room.source}
                  style={styles.previewImage}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                />
              </View>
            </Pressable>
          );
        })}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: Spacing.four,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  roomItem: {
    width: '31%',
  },
  roomPreview: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: Spacing.three,
    borderWidth: 2,
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
});

import { DEFAULT_SPECIES, speciesOf, type SpeciesId } from '@/utils/pet-species';
import { SpeciesPicker } from '@/components/species-picker';
import { PetNameField } from '@/components/pet-name-field';
import { checkPetName } from '@/utils/pet-name';
import { ZoomBox } from '@/components/zoom-box';
import { LARGE_ZOOM, useLandscapeLayout } from '@/hooks/use-landscape-layout';
import { HoverPressable } from '@/components/hover-pressable';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { hoverLift } from '@/constants/hover';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ConfirmModal } from '@/components/confirm-modal';
import { PetAvatar } from '@/components/pet-avatar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { usePetFamily } from '@/hooks/use-pet-family';
import { useTheme } from '@/hooks/use-theme';
import { tr, useT, type Msg } from '@/i18n';
import {
  MAX_LIVING_PETS,
  adoptNewEgg,
  canAdoptMore,
  getCareSupplies,
  getLivingPets,
  getPetLabel,
  getSelectedPet,
  selectPet,
  type PetRecord,
} from '@/utils/pet-family';
import {
  CRITICAL_TO_DEATH_HOURS,
  GROWTH_UNITS_PER_TASK,
  RECOVERY_NEED_THRESHOLD,
  SICK_TO_CRITICAL_HOURS,
} from '@/utils/pet-family-config';
import { getRenderedStage } from '@/utils/pet-growth';
import { currentSafetyRules } from '@/utils/pet-safety';
import { getMemorialMessage } from '@/utils/pet-life-messages';
import { ensureProfilesReady, scopedKey, writeScoped } from '@/utils/profiles';

// The pet family bar: a slim, pastel strip under the header on the pet pages
// (Home, Rooms, Shop, Stats) where the player switches between pets, adopts a
// new egg, sees a sick pet's warning and countdown, and — for a pet that has
// passed away — reads the memorial and can resurrect it. Everything is derived
// from @/utils/pet-family.ts; this component stores nothing itself.

const HOUR_MS = 3600 * 1000;

const STATUS_COLORS = {
  healthy: '#7FD9B6',
  sick: '#F6C99A',
  critical: '#E86F8E',
  deceased: '#B8AFC4',
} as const;

function petStage(pet: PetRecord) {
  return getRenderedStage(Math.floor(pet.growthUnits / GROWTH_UNITS_PER_TASK), pet.profile.paidStageIndex);
}

function formatRemaining(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return tr('timerDaysHours', { d: days, h: hours });
  if (hours > 0) return tr('timerHoursMinutes', { h: hours, m: minutes });
  return tr('timerMinutes', { m: minutes });
}

// Which memorial toasts were shown belongs to the active profile (see @/utils/profiles.ts).
const MEMORIAL_SEEN_KEY_NAME = 'memorialSeen';
const MEMORIAL_TOAST_MS = 5000;
// Words for a pet's health state (used in the chip's spoken label).
const STATE_KEYS = {
  healthy: 'stateHealthy',
  sick: 'stateSick',
  critical: 'stateCritical',
  deceased: 'stateDeceased',
} as const;

// On Home on a phone held sideways (at least 760 wide), the pet selector and + Adopt an egg live INSIDE the header, under the logo (see app-header.tsx),
// instead of in a separate row of their own; the health and memorial banners stay below the header.
export function usePetControlsInHeader(): boolean {
  const { isLandscape, compact } = useLandscapeLayout();
  const pathname = usePathname();
  return isLandscape && compact && pathname === '/';
}

// part: 'all' (the whole bar, as before), 'controls' (only the selector and the adopt button; rendered by the header) or 'banners' (only the health
// and memorial notes).
export function PetFamilyBar({ part = 'all' }: { part?: 'all' | 'controls' | 'banners' } = {}) {
  // Large desktop windows: the whole bar (pet selector, + Adopt an egg, health note) is magnified to match the main navigation.
  const { large, medium, compact, isLandscape } = useLandscapeLayout();
  const controlsInHeader = usePetControlsInHeader();
  // The chips match the navigation tabs in height and text size (large windows get that from the magnification below). On a phone held sideways
  // they sit toward the right, under the notification bell, and wrap onto another line instead of squeezing.
  const chipText = large ? styles.chipLabel : medium ? styles.chipLabelMedium : styles.chipLabelNav;
  // The same height and side padding as the navigation pills at this size: 36 px (32 px on a phone held sideways, 47 px at 1280 x 720).
  const navHeight = medium ? 47 : isLandscape && compact ? 32 : 36;
  const navPadX = isLandscape && compact ? 12 : Spacing.three;
  const rowRight = isLandscape && compact && !controlsInHeader;
  const theme = useTheme();
  // Phone width: a little more room above the health banner so it sits clearly below
  // the pet chips (desktop spacing is unchanged).
  const isPhone = useWindowDimensions().width < 700;
  // In the Bathroom the banner carries the wipe-down instruction itself (the Bathroom
  // screen hides its separate message on phones), so it never overlaps a second one.
  const pathname = usePathname();
  const inBathroom = pathname.endsWith('/rooms/bathroom');
  const family = usePetFamily();
  const [now, setNow] = useState(() => Date.now());
  const { t } = useT();
  const [adoptOpen, setAdoptOpen] = useState(false);
  // The animal chosen for the new egg (the kitty unless the player picks another).
  const [adoptSpecies, setAdoptSpecies] = useState<SpeciesId>(DEFAULT_SPECIES);
  // The optional name typed for the new pet (blank = none, so the generated label is used).
  const [adoptName, setAdoptName] = useState('');
  const [adoptBusy, setAdoptBusy] = useState(false);
  const [adoptError, setAdoptError] = useState<Msg | null>(null);
  // The memorial message is a temporary notification: shown once when a pet passes away (it is
  // remembered per death so it doesn't return on tab changes or refreshes), gone after ~5 seconds or
  // when tapped. The permanent memorial + Resurrect lives in Stats.
  const [memorialToast, setMemorialToast] = useState<string | null>(null);
  const memorialKey = (() => {
    const pet = family ? getSelectedPet(family) : null;
    return pet && pet.lifecycle.state === 'deceased' ? `${pet.id}|${pet.lifecycle.diedAt ?? ''}` : null;
  })();
  useEffect(() => {
    if (!memorialKey) {
      setMemorialToast(null);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const seenKey = { current: '' };
    ensureProfilesReady()
      .then(() => {
        seenKey.current = scopedKey(MEMORIAL_SEEN_KEY_NAME);
        return AsyncStorage.getItem(seenKey.current);
      })
      .then((raw) => {
        let seen: string[] = [];
        try {
          seen = raw ? (JSON.parse(raw) as string[]) : [];
        } catch {}
        if (cancelled || seen.includes(memorialKey)) return;
        void writeScoped(seenKey.current, JSON.stringify([...seen, memorialKey].slice(-50)));
        setMemorialToast(memorialKey);
        timer = setTimeout(() => setMemorialToast((cur) => (cur === memorialKey ? null : cur)), MEMORIAL_TOAST_MS);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [memorialKey]);

  // A once-a-minute tick keeps the countdowns fresh.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  if (!family) return null;

  // The pet selector and the adopt button belong to the Home living room only; the health and memorial banners below show wherever the bar is.
  const showPetControls = pathname === '/' && part !== 'banners' && !(part === 'all' && controlsInHeader);
  const showBanners = part !== 'controls';
  const selected = getSelectedPet(family);
  const living = getLivingPets(family);
  const canAdopt = canAdoptMore(family);
  const balance = family.wallet.pawTokens;
  const state = selected.lifecycle.state;
  // Which of the three recovery needs are below the recovery level (50), from the pet's real values.
  // When none is, no warning line is shown and the normal recovery check handles the change.
  const lowNeeds = (
    [
      ['needRefHunger', selected.profile.hunger],
      ['needRefCleanliness', selected.profile.cleanliness],
      ['needRefHappiness', selected.profile.happiness],
    ] as const
  )
    .filter(([, value]) => value < RECOVERY_NEED_THRESHOLD)
    .map(([key]) => t(key));
  const needsList =
    lowNeeds.length === 1
      ? lowNeeds[0]
      : lowNeeds.length === 2
        ? t('listTwo', { a: lowNeeds[0], b: lowNeeds[1] })
        : t('listThree', { a: lowNeeds[0], b: lowNeeds[1], c: lowNeeds[2] });
  const needsAttention = lowNeeds.length === 0 ? null : t('checkNeeds', { list: needsList });
  const sickSinceMs = selected.lifecycle.sickSince ? new Date(selected.lifecycle.sickSince).getTime() : NaN;

  async function handleAdopt() {
    if (!checkPetName(adoptName).ok) return;
    setAdoptBusy(true);
    setAdoptError(null);
    const result = await adoptNewEgg(adoptSpecies, adoptName);
    setAdoptBusy(false);
    if (result.ok) {
      setAdoptOpen(false);
    } else {
      setAdoptError(
        result.reason === 'limit'
          ? { key: 'adoptLimit', params: { max: MAX_LIVING_PETS } }
          : result.reason === 'busy'
            ? { key: 'adoptBusy' }
            : result.reason === 'invalid-name'
              ? { key: 'adoptNameInvalid' }
              : { key: 'adoptFail' }
      );
    }
  }

  // Off Home with nothing to warn about, the bar has nothing to show: render NOTHING (an empty bar was a visible strip under the header on the
  // Rooms screen, which has no full-screen picture behind it).
  const barVisible = !(part === 'controls' && !showPetControls) && (showPetControls || (showBanners && (state === 'sick' || state === 'critical' || (state === 'deceased' && memorialToast))));

  // The adoption dialog is NOT part of the bar's layout-dependent content. When the on-screen keyboard shrinks the window below its width, the phone
  // layout flips to "held sideways" and the bar above stops rendering its controls here (they move into the header). If the dialog lived inside that
  // content, it and its name field would be torn down (the keyboard closes), the window would grow back, the dialog would return and refocus the field
  // (the keyboard opens again) - an endless loop. Rendered here, always in the same place, it stays mounted while the layout changes around it.
  const adoptDialog = (
    <ConfirmModal
      visible={adoptOpen}
      title={t('speciesPickTitle')}
      confirmLabel={t('adoptConfirm')}
      busy={adoptBusy}
      confirmDisabled={!checkPetName(adoptName).ok}
      onConfirm={handleAdopt}
      onCancel={() => setAdoptOpen(false)}>
      {/* The web Modal moves keyboard focus to the first focusable thing inside it when it opens, which would be the name field, and on a phone that opens the
          on-screen keyboard at once. The name is optional, so the keyboard should open only when the person taps the field: this holder (focusable by code, not by
          Tab) takes that first focus instead. It keeps the gap the children had, so the dialog looks exactly the same. */}
      <View tabIndex={-1} testID="adopt-dialog-focus-holder" style={styles.adoptDialogBody}>
        <PetNameField value={adoptName} onChangeText={setAdoptName} onSubmit={handleAdopt} disabled={adoptBusy} testID="adopt-name-input" />
        <ThemedText type="small" themeColor="textSecondary">
          {t('speciesPickHelp')}
        </ThemedText>
        <SpeciesPicker value={adoptSpecies} onChange={setAdoptSpecies} disabled={adoptBusy} />
        <ThemedText type="small">
          {t('adoptBody', { max: MAX_LIVING_PETS, count: living.length })}
        </ThemedText>
        {adoptError ? <ThemedText type="small" themeColor="accent">{t(adoptError.key, adoptError.params)}</ThemedText> : null}
      </View>
    </ConfirmModal>
  );

  return (
    <>
    {barVisible ? (
    <ZoomBox enabled={large} factor={LARGE_ZOOM.familyBar} mode="auto">
    <View style={[styles.wrap, part === 'controls' && styles.wrapInHeader]}>
      {showPetControls ? (
      <View style={[styles.row, rowRight && styles.rowRight]}>
        {family.pets.filter((pet) => !pet.retired).map((pet) => {
          const isSelected = pet.id === family.selectedPetId;
          const stage = petStage(pet);
          return (
            <Pressable
              key={pet.id}
              onPress={() => selectPet(pet.id)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={t('petChipLabel', { name: getPetLabel(pet, family.pets), state: t(STATE_KEYS[pet.lifecycle.state]) })}
              style={(state) => [state.pressed && styles.pressed, hoverLift(state, !isSelected)]}>
              <ThemedView
                type="backgroundElementOverlay"
                style={[
                  styles.chip,
                  !large && styles.chipNav,
                  !large && { minHeight: navHeight, paddingHorizontal: navPadX - 2 },
                  styles.pointer,
                  { borderColor: isSelected ? theme.accent : 'transparent' },
                  pet.lifecycle.state === 'deceased' && styles.chipDeceased,
                ]}>
                <View style={[styles.chipAvatar, !large && { width: navHeight - 8, height: navHeight - 8 }]}>
                  <PetAvatar
                    stage={stage}
                    equippedAccessoryIds={stage === 'Egg' ? [] : [pet.equipped.bow, pet.equipped.hat]}
                    size={large ? 34 : navHeight - 10}
                    healthState={pet.lifecycle.state}
                    species={speciesOf(pet)}
                  />
                </View>
                <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[pet.lifecycle.state] }]} />
                <ThemedText type="smallBold" style={chipText}>
                  {getPetLabel(pet, family.pets)}
                </ThemedText>
                {pet.lifecycle.state === 'deceased' ? <ThemedText style={styles.rainbow}>🌈</ThemedText> : null}
              </ThemedView>
            </Pressable>
          );
        })}

        {canAdopt ? (
          <Pressable
            onPress={() => {
              setAdoptError(null);
              setAdoptSpecies(DEFAULT_SPECIES);
              setAdoptName('');
              setAdoptOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={t('adoptEggLabel')}
            style={(state) => [state.pressed && styles.pressed, hoverLift(state)]}>
            <ThemedView type="mint" style={[styles.adoptChip, !large && styles.adoptChipNav, !large && { minHeight: navHeight, paddingHorizontal: navPadX + 2 }, styles.pointer]}>
              <ThemedText type="smallBold" style={large ? undefined : chipText}>{t('adoptEgg')}</ThemedText>
            </ThemedView>
          </Pressable>
        ) : null}
      </View>
      ) : null}

      {showBanners && (state === 'sick' || state === 'critical') ? (
        <View
          style={[
            styles.healthPanel,
            isPhone && styles.healthPanelPhone,
            { backgroundColor: state === 'critical' ? '#FFE3EA' : '#FFF1DE', borderColor: STATUS_COLORS[state] },
          ]}
          accessibilityRole="alert">
          <MaterialCommunityIcons name="heart-pulse" size={22} color={STATUS_COLORS[state]} />
          <View style={styles.healthText}>
            <ThemedText type="smallBold">
              {state === 'critical'
                ? t('bannerCritical', { name: getPetLabel(selected, family.pets) })
                : t('bannerSick', { name: getPetLabel(selected, family.pets) })}
            </ThemedText>
            {needsAttention ? (
              <ThemedText type="small" themeColor="textSecondary">
                {needsAttention}
                {inBathroom && selected.profile.cleanliness < RECOVERY_NEED_THRESHOLD && getCareSupplies(family).washcloth > 0 ? ` ${t('bathroomSickHint')}` : ''}
              </ThemedText>
            ) : null}
          </View>
          {!Number.isNaN(sickSinceMs) && !currentSafetyRules().gentle ? (
            <View style={styles.healthTimer}>
              <Ionicons name="time-outline" size={16} color={STATUS_COLORS[state]} />
              <ThemedText type="smallBold">
                {state === 'sick'
                  ? formatRemaining(sickSinceMs + SICK_TO_CRITICAL_HOURS * HOUR_MS - now)
                  : formatRemaining(sickSinceMs + (SICK_TO_CRITICAL_HOURS + CRITICAL_TO_DEATH_HOURS) * HOUR_MS - now)}
              </ThemedText>
            </View>
          ) : null}
        </View>
      ) : null}

      {showBanners && state === 'deceased' && memorialToast ? (
        <HoverPressable
          onPress={() => setMemorialToast(null)}
          accessibilityRole="alert"
          accessibilityLabel={t('dismissMemorial')}
          style={styles.memorialToastWrap}>
          <View style={[styles.healthPanel, styles.memorialToast, { backgroundColor: '#EFE9FA', borderColor: STATUS_COLORS.deceased }]}>
            <Ionicons name="heart" size={16} color={STATUS_COLORS.deceased} />
            <ThemedText type="small" style={styles.healthText}>
              {getMemorialMessage()}
            </ThemedText>
          </View>
        </HoverPressable>
      ) : null}

    </View>
    </ZoomBox>
    ) : null}
    {adoptDialog}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: 1400,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.one,
    gap: Spacing.one,
  },
  // Inside the header (a phone held sideways): no outer padding or width cap, so it sits flush under the logo.
  wrapInHeader: { width: 'auto', maxWidth: undefined, alignSelf: 'flex-start', paddingHorizontal: 0, paddingBottom: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.two },
  pressed: { opacity: 0.8 },
  pointer: { cursor: 'pointer' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingVertical: 2,
    paddingHorizontal: Spacing.two,
    borderRadius: Spacing.five,
    borderWidth: 2,
  },
  chipDeceased: { opacity: 0.75 },
  chipAvatar: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  chipLabel: { fontSize: 13, lineHeight: 18 },
  // Same text size and about the same height as the Home / Tasks / Rooms tabs (14 px; 17 px at 1280 x 720).
  chipLabelNav: { fontSize: 14, lineHeight: 20 },
  chipLabelMedium: { fontSize: 17, lineHeight: 23 },
  chipNav: { paddingVertical: 0 },
  adoptChipNav: { paddingVertical: 0 },
  rowRight: { justifyContent: 'flex-end' },
  rainbow: { fontSize: 14 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  // At least 44px tall (a comfortable touch target); the look is unchanged.
  adoptChip: { minHeight: 44, justifyContent: 'center', paddingVertical: Spacing.one, paddingHorizontal: Spacing.three, borderRadius: Spacing.five },
  healthPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.two,
    borderWidth: 2,
    borderRadius: Spacing.three,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.two,
  },
  // Floats under the bar so it never pushes the page down or covers the navigation.
  // the adoption dialog's content holder (see adoptDialog): same gap as the dialog body, and no focus outline when it takes the first focus
  adoptDialogBody: { gap: Spacing.two, outlineWidth: 0 },
  memorialToastWrap: { position: 'absolute', left: Spacing.three, right: Spacing.three, top: '100%', zIndex: 40 },
  memorialToast: { shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  healthPanelPhone: { marginTop: Spacing.two },
  healthText: { flexShrink: 1, flexGrow: 1, flexBasis: 160 },
  healthTimer: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});

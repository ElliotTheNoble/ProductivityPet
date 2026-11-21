import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';

import { Button, PageShell } from '@/components/family-ui';
import { HoverPressable as Pressable } from '@/components/hover-pressable';
import { PetAvatar } from '@/components/pet-avatar';
import { PetNameField } from '@/components/pet-name-field';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { usePetFamily } from '@/hooks/use-pet-family';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useTheme } from '@/hooks/use-theme';
import { useT, type Msg } from '@/i18n';
import { keyDirection, stepIndex, swipeDirection, touchPoint, wrapIndex } from '@/utils/first-pet-carousel';
import { chooseStarterPet, isStarterChoiceOpen } from '@/utils/pet-family';
import { checkPetName } from '@/utils/pet-name';
import { SPECIES_IDS, SPECIES_NAME_KEYS } from '@/utils/pet-species';

// "Choose your first pet": shown ONCE to a genuinely new profile (a brand-new install, or a child profile created after the feature started), after the welcome
// flow and before the first pet is cared for. Two steps on this one screen:
//   1. CHOOSE: one big pet at a time, all six animals in a fixed order (Kitty first). The player moves with the arrow buttons, a sideways swipe, or the left / right
//      arrow keys, and goes round (after the last comes the first). Moving never chooses: only the "Choose ..." button does.
//   2. NAME: the chosen pet stays on screen and the player may give it a name (the Phase 11a rules); blank keeps the usual name. Back returns to step 1 (the pet is
//      remembered); Continue saves the species and name on the starter egg (see chooseStarterPet in @/utils/pet-family.ts) and goes Home.
// The starter egg, its progress, tokens and care values stay exactly as they are. A profile that is not eligible (every existing one) is sent straight back to Home
// when this address is opened, and is never asked.
const COUNT = SPECIES_IDS.length;
const ARROW_SIZE = 56;
const SLIDE_PX = 36;

export function FirstPetScreen() {
  const { t } = useT();
  const theme = useTheme();
  const router = useRouter();
  const family = usePetFamily();
  const reducedMotion = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [step, setStep] = useState<'choose' | 'name'>('choose');
  const [index, setIndex] = useState(0);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const open = isStarterChoiceOpen(family);
  const species = SPECIES_IDS[index];
  const speciesName = t(SPECIES_NAME_KEYS[species]);

  // The pet slides in from the side it was moved toward (and fades in); with reduced motion it simply appears.
  const slide = useRef(new Animated.Value(1)).current;
  const fromSide = useRef<-1 | 1>(1);
  useEffect(() => {
    if (reducedMotion) {
      slide.setValue(1);
      return;
    }
    slide.setValue(0);
    Animated.timing(slide, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [index, reducedMotion, slide]);

  function go(direction: -1 | 1) {
    fromSide.current = direction;
    setIndex((current) => stepIndex(current, direction, COUNT));
  }
  function jumpTo(target: number) {
    setIndex((current) => {
      const next = wrapIndex(target, COUNT);
      fromSide.current = next >= current ? 1 : -1;
      return next;
    });
  }

  // Not eligible (an existing profile opened this address, or the choice was already made): back to Home, nothing changes.
  useEffect(() => {
    if (family && !open && !busy) router.replace('/');
  }, [family, open, busy, router]);

  // The arrow keys move the pets on the choose step (web / keyboards). They never act while the name is being typed.
  useEffect(() => {
    if (Platform.OS !== 'web' || step !== 'choose' || typeof document === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const direction = keyDirection(event.key);
      if (direction === 0) return;
      event.preventDefault();
      go(direction);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [step]);

  // A sideways swipe moves the pets; a tap or a vertical scroll never does, and a swipe never chooses.
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swipeHandlers = {
    onTouchStart: (event: unknown) => {
      touchStart.current = touchPoint(event as never, false);
    },
    onTouchEnd: (event: unknown) => {
      const from = touchStart.current;
      touchStart.current = null;
      const to = touchPoint(event as never, true);
      if (!from || !to) return;
      const direction = swipeDirection(to.x - from.x, to.y - from.y);
      if (direction !== 0) go(direction);
    },
    onTouchCancel: () => {
      touchStart.current = null;
    },
  };

  async function start() {
    if (busy || !checkPetName(name).ok) return;
    setBusy(true);
    setError(null);
    const result = await chooseStarterPet(species, name);
    if (result.ok) {
      router.replace('/');
      return;
    }
    setBusy(false);
    if (result.reason === 'not-available') router.replace('/');
    else setError(result.reason === 'invalid-name' ? { key: 'adoptNameInvalid' } : result.reason === 'busy' ? { key: 'firstPetBusy' } : { key: 'firstPetFail' });
  }

  if (!family || !open) return <PageShell>{null}</PageShell>;

  const landscape = width > height;
  // How big the pet may be: as much of the window as is left after the title, the name, the dots and the button (and the two arrows beside it on a narrow screen), never beyond the
  // artwork's own sharpness, and never so small it is hard to see.
  const chooseSize = landscape
    ? Math.max(110, Math.min(width * 0.4, height - 250, 340))
    : Math.max(150, Math.min(width - 2 * Spacing.three - Spacing.three, height - 360, 360));
  const nameSize = landscape ? Math.max(110, Math.min(width * 0.3, height - 150, 260)) : Math.max(120, Math.min(width * 0.55, height * 0.3, 260));

  const petBlock = (size: number, animated: boolean) => (
    <Animated.View
      testID="first-pet-stage"
      accessibilityLabel={t('firstPetPosition', { n: index + 1, total: COUNT, species: speciesName })}
      style={[
        styles.petStage,
        { width: size + Spacing.three, borderColor: theme.accent, backgroundColor: theme.peach },
        animated && !reducedMotion && { opacity: slide, transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [fromSide.current * SLIDE_PX, 0] }) }] },
      ]}>
      <PetAvatar stage="Baby" size={size} species={species} />
    </Animated.View>
  );

  if (step === 'name') {
    return (
      <PageShell maxWidth={landscape ? 860 : 520} compact={landscape} scrollKey="name">
        <View style={[styles.nameBody, landscape && styles.nameBodyLandscape]}>
          <View style={styles.nameColumnPet}>{petBlock(nameSize, false)}</View>
          <View style={styles.nameColumnForm}>
            <ThemedText style={styles.title} accessibilityRole="header">
              {t('firstPetNameTitle', { species: speciesName })}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
              {t('firstPetNameHelp')}
            </ThemedText>
            <PetNameField value={name} onChangeText={setName} onSubmit={() => void start()} disabled={busy} testID="first-pet-name-input" />
            {error ? (
              <ThemedText type="smallBold" accessibilityRole="alert" style={styles.error}>
                {t(error.key, error.params)}
              </ThemedText>
            ) : null}
            <View style={styles.buttonRow}>
              <Button tone="soft" label={t('firstPetBack')} onPress={() => setStep('choose')} disabled={busy} accessibilityLabel={t('firstPetBack')} />
              <Button label={busy ? t('pleaseWait') : t('firstPetContinue')} onPress={() => void start()} disabled={busy || !checkPetName(name).ok} accessibilityLabel={t('firstPetContinue')} />
            </View>
          </View>
        </View>
      </PageShell>
    );
  }

  const arrow = (direction: -1 | 1) => (
    <Pressable
      testID={direction < 0 ? 'first-pet-prev' : 'first-pet-next'}
      onPress={() => go(direction)}
      accessibilityRole="button"
      accessibilityLabel={t(direction < 0 ? 'firstPetPrev' : 'firstPetNext')}
      hitSlop={Spacing.one}
      style={({ pressed }) => [styles.arrow, { backgroundColor: theme.backgroundElement, borderColor: theme.accent }, pressed && styles.pressed]}>
      <Ionicons name={direction < 0 ? 'chevron-back' : 'chevron-forward'} size={30} color={theme.text} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
    </Pressable>
  );

  const petArea = (
    <View style={styles.petColumn}>
      {petBlock(chooseSize, true)}
      <ThemedText style={styles.speciesName} accessibilityLiveRegion="polite" testID="first-pet-species-name">
        {speciesName}
      </ThemedText>
    </View>
  );
  const dots = (
    <View style={styles.dots} accessibilityRole="tablist">
      {SPECIES_IDS.map((id, i) => {
        const selected = i === index;
        return (
          <Pressable
            key={id}
            testID={`first-pet-dot-${id}`}
            onPress={() => jumpTo(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            aria-selected={selected}
            accessibilityLabel={t('firstPetPosition', { n: i + 1, total: COUNT, species: t(SPECIES_NAME_KEYS[id]) })}
            hitSlop={Spacing.two}
            style={styles.dotHit}>
            <View style={[styles.dot, { backgroundColor: selected ? theme.accent : theme.backgroundSelected }, selected && styles.dotSelected]} />
          </Pressable>
        );
      })}
    </View>
  );

  // The whole screen is the swipe area (a sideways swipe anywhere moves the pets). On a phone in portrait the pet takes nearly the full width and the two arrows sit beside the
  // dots below it; on a wide or short screen the arrows stand beside the pet.
  return (
    <PageShell maxWidth={landscape ? 900 : 520} compact={landscape} scrollKey="choose">
      <View testID="first-pet-carousel" style={[styles.chooseBody, { minHeight: Math.max(0, height - (landscape ? 24 : 96)) }]} {...swipeHandlers}>
        <View style={styles.hero}>
          <ThemedText style={[styles.title, landscape && styles.titleCompact]} accessibilityRole="header">
            {t('firstPetTitle')}
          </ThemedText>
          {landscape ? null : (
            <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
              {t('firstPetHint')}
            </ThemedText>
          )}
        </View>
        {landscape ? (
          <>
            <View style={styles.carouselRow}>
              {arrow(-1)}
              {petArea}
              {arrow(1)}
            </View>
            {dots}
          </>
        ) : (
          <>
            {petArea}
            <View style={styles.navRow}>
              {arrow(-1)}
              {dots}
              {arrow(1)}
            </View>
          </>
        )}
        <View style={styles.chooseButton}>
          <Button label={t('firstPetChoose', { species: speciesName })} onPress={() => setStep('name')} accessibilityLabel={t('firstPetChoose', { species: speciesName })} />
        </View>
      </View>
    </PageShell>
  );
}

const styles = StyleSheet.create({
  // touchAction 'pan-y' (web): a sideways drag on this screen belongs to the app (it moves the pets) instead of the browser, which would otherwise treat a swipe to the right as "go back" and leave the screen; vertical scrolling still works.
  chooseBody: { alignItems: 'center', justifyContent: 'center', gap: Spacing.three, width: '100%', touchAction: 'pan-y' as never },
  chooseButton: { alignSelf: 'center' },
  navRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  hero: { alignItems: 'center', gap: Spacing.one, paddingTop: Spacing.two },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800', textAlign: 'center' },
  titleCompact: { fontSize: 22, lineHeight: 28 },
  hint: { textAlign: 'center', maxWidth: 420 },
  carouselRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, width: '100%' },
  petColumn: { alignItems: 'center', gap: Spacing.two, flexShrink: 1 },
  petStage: { alignItems: 'center', justifyContent: 'center', borderRadius: Spacing.five, borderWidth: 3, padding: Spacing.two },
  speciesName: { fontSize: 24, lineHeight: 30, fontWeight: '800', textAlign: 'center' },
  arrow: { width: ARROW_SIZE, height: ARROW_SIZE, borderRadius: ARROW_SIZE / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center', cursor: 'pointer' as never },
  pressed: { opacity: 0.8 },
  dots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  dotHit: { padding: Spacing.two + 3, cursor: 'pointer' as never },
  dot: { width: 10, height: 10, borderRadius: 5 },
  dotSelected: { width: 24 },
  nameBody: { alignItems: 'center', gap: Spacing.three, width: '100%' },
  nameBodyLandscape: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.four },
  nameColumnPet: { alignItems: 'center' },
  nameColumnForm: { gap: Spacing.two, flexShrink: 1, width: '100%', maxWidth: 460 },
  buttonRow: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', justifyContent: 'center' },
  error: { color: '#C0392B' },
});

import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useT } from '@/i18n';
import { tutorialTarget } from '@/utils/tutorial-targets';

// What the pet-care area of Home will look like AFTER the egg hatches, shown while the pet is still an egg: the four need bars (Hunger, Cleanliness, Happiness, Energy) and the three
// buttons (Feed, Play, Rest), drawn the way Home draws them and in the same order and place (under the pet), faded, with a note that they unlock after hatching.
//
// It is only a PICTURE: there is no Pressable inside it, nothing in it reads or writes the pet, the needs, the timers, the tokens or storage, and the real bars and buttons stay hidden for
// an egg exactly as before. The values shown are fixed sample values for the picture, never the pet's own.
//
//  - EggCarePreview:      the picture itself (standalone: the main tutorial can show it anywhere; `containerRef` lets a host such as the tutorial register it as a target).
//  - EggCarePreviewEntry: what an egg's Home shows: a small "After hatching" button under the egg that opens and closes the picture (the open state is just a screen toggle, never saved).

// Windows shorter than this open the picture as a sheet; taller ones (a normal phone in portrait, a big desktop window) show it in place under the egg.
const SHEET_BELOW_HEIGHT = 760;

const SAMPLE = { hunger: 80, cleanliness: 70, happiness: 85, energy: 90 };

export function EggCarePreview({ compact = false, containerRef, testID = 'egg-care-preview' }: { compact?: boolean; containerRef?: (node: unknown) => void; testID?: string }) {
  const { t } = useT();
  const theme = useTheme();
  const bars: { key: string; label: string; percent: number; color: string }[] = [
    { key: 'hunger', label: t('needHunger'), percent: SAMPLE.hunger, color: theme.accent },
    { key: 'cleanliness', label: t('needCleanliness'), percent: SAMPLE.cleanliness, color: theme.sky },
    { key: 'happiness', label: t('needHappiness'), percent: SAMPLE.happiness, color: theme.mint },
    { key: 'energy', label: t('needEnergy'), percent: SAMPLE.energy, color: theme.purple },
  ];
  const text = compact ? styles.textCompact : styles.text;
  return (
    <View
      ref={containerRef as never}
      collapsable={false}
      testID={testID}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${t('eggPreviewTitle')}. ${t('eggPreviewA11y')}`}
      style={[styles.card, { borderColor: theme.accent, backgroundColor: theme.backgroundElement }]}>
      <View style={styles.header} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Ionicons name="lock-closed-outline" size={compact ? 16 : 18} color={theme.text} />
        <ThemedText type="smallBold" style={compact ? styles.titleCompact : styles.title}>
          {t('eggPreviewTitle')}
        </ThemedText>
      </View>
      {/* The picture: not interactive in any way (no Pressable, and touches pass straight through it). */}
      <View testID="egg-care-preview-picture" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.picture}>
        <View style={styles.needsRow}>
          {bars.map((bar) => (
            <View key={bar.key} testID={`egg-care-preview-bar-${bar.key}`} style={styles.needBar}>
              <View style={styles.labelRow}>
                <ThemedText type="smallBold" style={text}>
                  {bar.label}
                </ThemedText>
                <ThemedText type="smallBold" style={text}>
                  {bar.percent}%
                </ThemedText>
              </View>
              <View style={[styles.track, styles.trackContrast]}>
                <View style={{ flex: bar.percent, backgroundColor: bar.color }} />
                <View style={{ flex: 100 - bar.percent }} />
              </View>
            </View>
          ))}
        </View>
        <View style={styles.actionsRow}>
          <ThemedView testID="egg-care-preview-feed" type="accent" style={[styles.button, compact && styles.buttonCompact]}>
            <ThemedText type="smallBold" style={[styles.feedText, text]}>
              {t('careFeed')}
            </ThemedText>
          </ThemedView>
          <ThemedView testID="egg-care-preview-play" type="mint" style={[styles.button, compact && styles.buttonCompact]}>
            <ThemedText type="smallBold" style={text}>
              {t('carePlay')}
            </ThemedText>
          </ThemedView>
          <ThemedView testID="egg-care-preview-rest" type="backgroundSelected" style={[styles.button, compact && styles.buttonCompact]}>
            <ThemedText type="smallBold" style={text}>
              {t('careRest')}
            </ThemedText>
          </ThemedView>
        </View>
      </View>
      <View style={[styles.badge, { backgroundColor: theme.peach }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ThemedText type="smallBold" style={styles.badgeText}>
          {t('eggPreviewBadge')}
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.note} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {t('eggPreviewText')}
      </ThemedText>
    </View>
  );
}

// How far above the entry the real need bars begin (two rows of bars plus the gap above the buttons), so the lit area covers the bars as well as the buttons.
const CARE_BARS_REACH = 128;

export function EggCarePreviewEntry() {
  const { t } = useT();
  const theme = useTheme();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  // A short window (a phone held sideways, a small phone, a short desktop window): Home scales its pet group down to fit the room, so a picture added INSIDE the group would shrink the egg
  // and make the picture's own words tiny. There the picture opens as a sheet over Home instead (full size, dismissed with "Got it", the backdrop or the Back key) and Home itself is not touched.
  const sheet = height < SHEET_BELOW_HEIGHT;
  return (
    <View style={styles.entry}>
      {/* The tutorial's target: the whole place where the four need bars and Feed / Play / Rest appear after hatching (the bars sit above this entry), not just the entry itself. Invisible, never touchable. */}
      <View ref={tutorialTarget('care-row') as never} collapsable={false} pointerEvents="none" style={styles.careArea} />
      <Pressable
        testID="egg-care-preview-toggle"
        onPress={() => setOpen((current) => !current)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        accessibilityLabel={t(open && !sheet ? 'eggPreviewHide' : 'eggPreviewEntry')}
        hitSlop={Spacing.two}
        style={({ pressed }) => [styles.entryButton, { backgroundColor: theme.backgroundElement, borderColor: theme.accent }, pressed && styles.pressed]}>
        <Ionicons name={open && !sheet ? 'chevron-up' : 'information-circle-outline'} size={18} color={theme.text} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
        <ThemedText type="smallBold" style={styles.entryText}>
          {t(open && !sheet ? 'eggPreviewHide' : 'eggPreviewEntry')}
        </ThemedText>
      </Pressable>
      {open && !sheet ? <EggCarePreview /> : null}
      {sheet ? (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} supportedOrientations={['portrait', 'landscape']}>
          <Pressable testID="egg-care-preview-backdrop" accessible={false} onPress={() => setOpen(false)} style={styles.backdrop}>
            <View style={styles.sheet} onStartShouldSetResponder={() => true}>
              <EggCarePreview compact />
              <Pressable
                testID="egg-care-preview-close"
                onPress={() => setOpen(false)}
                accessibilityRole="button"
                accessibilityLabel={t('eggPreviewClose')}
                hitSlop={Spacing.two}
                style={({ pressed }) => [styles.entryButton, { backgroundColor: theme.backgroundElement, borderColor: theme.accent }, pressed && styles.pressed]}>
                <ThemedText type="smallBold" style={styles.entryText}>
                  {t('eggPreviewClose')}
                </ThemedText>
              </Pressable>
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { width: '100%', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.two + 40, zIndex: 1 },
  careArea: { position: 'absolute', left: 0, right: 0, top: -CARE_BARS_REACH, bottom: 0 },
  entryButton: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2, minHeight: 44, paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2, borderRadius: Spacing.five, borderWidth: 2, cursor: 'pointer' as never },
  entryText: { fontSize: 15, lineHeight: 20 },
  pressed: { opacity: 0.8 },
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(60, 40, 70, 0.45)', padding: Spacing.three },
  sheet: { width: '100%', maxWidth: 520, alignItems: 'center', gap: Spacing.two },
  card: { width: '92%', maxWidth: 480, alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: Spacing.four, borderWidth: 2, borderStyle: 'dashed' },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one + 2 },
  title: { fontSize: 16, lineHeight: 22 },
  titleCompact: { fontSize: 15, lineHeight: 20 },
  // the faded picture of the real bars and buttons
  // (the picture is now drawn at full strength: it only looked faded before, which made the labels, percentages and bars hard to read)
  picture: { width: '100%', alignItems: 'center', gap: Spacing.two },
  needsRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: '100%', gap: Spacing.two + 2 },
  needBar: { flexGrow: 1, flexBasis: 100, minWidth: 100, gap: Spacing.half },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' },
  // a white track with a soft plum edge, so the coloured part reads clearly against it
  trackContrast: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#B79AC4' },
  actionsRow: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap', justifyContent: 'center' },
  button: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.two, borderRadius: Spacing.five, borderWidth: 1.5, borderColor: 'rgba(91, 63, 107, 0.35)' },
  buttonCompact: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one + 2 },
  text: { fontSize: 15, lineHeight: 20 },
  textCompact: { fontSize: 14, lineHeight: 18 },
  feedText: { color: '#FFFFFF' },
  badge: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.one, borderRadius: Spacing.five },
  badgeText: { fontSize: 14, lineHeight: 18 },
  note: { textAlign: 'center' },
});

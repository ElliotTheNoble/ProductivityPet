import { usePathname, useRouter } from 'expo-router';
import { useContext } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { useActiveProfileId } from '@/hooks/use-active-profile';
import { useParentAccess } from '@/hooks/use-parent-access';
import { useT } from '@/i18n';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { hasPinVerifier, touchParentSession } from '@/utils/parent-gate';
import { PARENT_TUTORIAL_STEPS } from '@/utils/parent-tutorial-steps';
import { parentTutorialContextAllowed, skipParentTutorial, useParentTutorial } from '@/utils/parent-tutorial';
import { useParentGateWitnessed } from '@/utils/parent-tutorial-gate';
import { resumeParentTour, useParentTourPaused } from '@/utils/parent-tour-pause';

// The "Parent tour paused" bar (Phase 13h-2). It replaces the small floating pill: it sits IN the page flow, under the page and above the bottom edge, so it takes its own strip of the
// screen and can never cover a control (the Replay button, a card, a form). It appears only while a tour that is IN PROGRESS waits for a Resume (after a lock, a refresh or a profile
// change) or is not on its own screen, and only in an open parent area (the same checks as the overlay). Resume and Skip are ordinary buttons the keyboard reaches in page order. It
// changes only the parent tour's own record (@/utils/parent-tutorial.ts) and keeps an open session open.

const BAR_BG = '#FFF1F6';
const BAR_BORDER = '#F3C4D6';
const PINK = '#F28DAE';
const INK = '#5B3F6B';

export function ParentTourPausedBar() {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const tour = useParentTutorial();
  const access = useParentAccess();
  const gateOpen = useParentGateWitnessed();
  const paused = useParentTourPaused();
  const profileId = useActiveProfileId();
  const insets = useContext(SafeAreaInsetsContext);
  const allowed = gateOpen && parentTutorialContextAllowed({ familyModeEnabled: FAMILY_MODE_ENABLED, activeProfileId: profileId, accessState: access.state, hasPin: hasPinVerifier() });
  const step = allowed && tour.loaded && tour.status === 'active' ? PARENT_TUTORIAL_STEPS[tour.step] : null;
  if (!step || (!paused && pathname === step.route)) return null; // nothing to wait for: the tour is live on its own screen (or there is no tour)

  function resume() {
    touchParentSession();
    resumeParentTour();
    if (step && pathname !== step.route) router.replace(step.route as never);
  }
  function skip() {
    touchParentSession();
    skipParentTutorial();
  }

  return (
    <View style={[styles.bar, { paddingBottom: 8 + (insets?.bottom ?? 0), paddingLeft: 12 + (insets?.left ?? 0), paddingRight: 12 + (insets?.right ?? 0) }]} testID="parent-tour-pill-root">
      <Text style={styles.text} accessibilityRole="text">
        {t('ptPausedTitle')}
      </Text>
      <View style={styles.buttons}>
        <Pressable onPress={resume} accessibilityRole="button" style={styles.resume} testID="parent-tour-resume">
          <Text style={styles.resumeText}>{t('tutResume')}</Text>
        </Pressable>
        <Pressable onPress={skip} accessibilityRole="button" style={styles.skip} testID="parent-tour-pill-skip">
          <Text style={styles.skipText}>{t('tutSkip')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 8,
    backgroundColor: BAR_BG,
    borderTopWidth: 2,
    borderTopColor: BAR_BORDER,
  },
  text: { color: INK, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 0 },
  resume: { backgroundColor: PINK, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 14, minHeight: 36, justifyContent: 'center' },
  resumeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  skip: { paddingVertical: 8, paddingHorizontal: 4, minHeight: 36, justifyContent: 'center' },
  skipText: { color: INK, fontSize: 12, textDecorationLine: 'underline' },
});

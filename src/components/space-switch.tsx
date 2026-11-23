import { useRouter } from 'expo-router';
import { useContext, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ConfirmModal } from '@/components/confirm-modal';
import { ThemedText } from '@/components/themed-text';
import { hoverLift } from '@/constants/hover';
import { Spacing } from '@/constants/theme';
import { useLandscapeLayout } from '@/hooks/use-landscape-layout';
import { useT, type StringKey } from '@/i18n';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { getHouseholdIntegrity, hasAnyChildRecord, useHousehold } from '@/utils/household';
import { ShownViewContext, setMainView, type MainView } from '@/utils/main-view';
import { listUnfinishedWork, type UnfinishedKind } from '@/utils/unfinished-work';

// The "My Space | Family" switch in the header (family mode only). It appears only inside the parent's own profile (Main), and only once the family
// has been set up (a parent profile or a child exists), so an adult who never turned Family Mode on sees nothing new. Both halves are the SAME
// profile (see @/utils/main-view.ts): switching changes which one is showing, and nothing else: no profile is created, no saved data is copied or
// moved, and the Parent PIN is not asked again (it was checked to open Main; the parent session it opened covers both halves, and when that
// session ends the whole profile is left for the picker, see @/components/idle-guard.tsx).
//
// Leaving My Space for Family closes the game, so, like the profile chip, it first asks if something unfinished and unsaved would be lost,
// naming exactly what. With nothing unfinished it switches straight away.

const KIND_TEXT: Record<UnfinishedKind, StringKey> = {
  'kitty-catch': 'pcKindKitty',
  'memory-match': 'pcKindMemory',
  bathing: 'pcKindBathing',
  'task-draft': 'pcKindTaskDraft',
  'task-edit': 'pcKindTaskEdit',
  journal: 'pcKindJournal',
};

// `tutorialRef` (only the parent shell passes it) lets the parent tour find the switch; it changes nothing about how the switch works.
export function SpaceSwitch({ tutorialRef }: { tutorialRef?: (node: unknown) => void } = {}) {
  const { t } = useT();
  const router = useRouter();
  const shown = useContext(ShownViewContext);
  const { isLandscape, compact, large } = useLandscapeLayout(); // short landscape only: slimmer pills (portrait never changes)
  const household = useHousehold();
  const [pending, setPending] = useState<readonly UnfinishedKind[] | null>(null);
  if (!FAMILY_MODE_ENABLED || shown === null || !household) return null;
  if (!household.parent && !hasAnyChildRecord(household, getHouseholdIntegrity())) return null;

  function go(target: MainView) {
    setPending(null);
    setMainView(target);
    router.replace(target === 'space' ? '/' : '/dashboard');
  }

  function press(target: MainView) {
    if (target === shown) return;
    const work = target === 'family' ? listUnfinishedWork() : [];
    if (work.length > 0) setPending([...work]);
    else go(target);
  }

  const options: { view: MainView; label: string; hint: string }[] = [
    { view: 'space', label: t('spaceMy'), hint: t('spaceMyHint') },
    { view: 'family', label: t('spaceFamily'), hint: t('spaceFamilyHint') },
  ];
  return (
    <>
      <View ref={tutorialRef as never} collapsable={false} style={styles.group} accessibilityLabel={t('spaceGroupLabel')} testID="space-switch">
        {options.map((o) => {
          const active = o.view === shown;
          return (
            <Pressable
              key={o.view}
              onPress={() => press(o.view)}
              // A real button (not a radio): on the web a radio only answers to Enter, a button answers to Enter and Space. `selected` says which half shows.
              accessibilityRole="button"
              accessibilityLabel={o.label}
              accessibilityHint={o.hint}
              accessibilityState={{ selected: active }}
              style={(state) => [state.pressed && styles.pressed, hoverLift(state, !active)]}>
              <View style={[styles.pill, isLandscape && compact && styles.pillCompact, large && styles.pillLarge, active ? styles.pillActive : styles.pillIdle]}>
                <ThemedText type="smallBold" style={[large && styles.textLarge, active ? styles.activeText : styles.idleText]}>
                  {o.label}
                </ThemedText>
              </View>
            </Pressable>
          );
        })}
      </View>

      {pending ? (
        <ConfirmModal
          visible
          title={t('spaceConfirmTitle')}
          confirmLabel={t('spaceConfirmLeave')}
          cancelLabel={t('pcCancel')}
          onConfirm={() => go('family')}
          onCancel={() => setPending(null)}>
          <ThemedText type="small">{t('pcConfirmIntro')}</ThemedText>
          {pending.map((kind) => (
            <ThemedText key={kind} type="smallBold">
              {`• ${t(KIND_TEXT[kind])}`}
            </ThemedText>
          ))}
          <ThemedText type="small">{t('pcConfirmSaved')}</ThemedText>
        </ConfirmModal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 2,
    borderRadius: Spacing.five,
    borderWidth: 2,
    borderColor: '#C9B6EC',
    backgroundColor: '#EFE9FA',
  },
  pill: { minHeight: 40, paddingHorizontal: Spacing.three, borderRadius: Spacing.five, alignItems: 'center', justifyContent: 'center' },
  // Large desktop windows only.
  pillLarge: { minHeight: 58, paddingHorizontal: Spacing.four },
  textLarge: { fontSize: 21, lineHeight: 28 },
  pillCompact: { minHeight: 32, paddingHorizontal: Spacing.two + 2 },
  pillActive: { backgroundColor: '#A78BDB' },
  pillIdle: { backgroundColor: 'transparent' },
  activeText: { color: '#FFFFFF' },
  idleText: { color: '#46306E' },
  pressed: { opacity: 0.85 },
});

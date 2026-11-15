import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useActiveProfileId } from '@/hooks/use-active-profile';
import { getHouseholdIntegrity, hasAnyChildRecord, useHousehold } from '@/utils/household';
import { ensureMainGrace, isMainGraceReady } from '@/utils/main-grace';
import { ShownViewContext, useMainView, type MainView } from '@/utils/main-view';
import { MAIN_PROFILE_ID } from '@/utils/profiles';

// Family mode only (src/app/_layout.tsx loads this file only behind the flag): which shell the open profile gets.
//  - Main, in a household that has at least one child record, is the parent's own profile. It has TWO halves, both on Main's one set of saved
//    data (no second profile, nothing copied): "Family", the PIN-protected Parent Dashboard in a small separate shell that mounts none of the
//    game (see @/components/parent-shell.tsx), and "My Space", the parent's own game (pets, tasks, rooms, shop, journal, stats, mini-games). Main
//    OPENS on Family, and the header's "My Space | Family" switch (@/components/space-switch.tsx) moves between the two (@/utils/main-view.ts).
//    Only one of them is mounted at a time, so the game's timers, alerts and Pawadise checks run only while My Space is showing, and are
//    cleaned up when Family is shown.
//  - Every other profile (a child; or Main when there is no child record at all, which is the ordinary single-user app) gets the game
//    shell, exactly as before. `renderGame` is only called for them and for My Space.
// The default is chosen once each time a profile is entered (the caller keys this component by the profile), so adding the first child from
// Main does not swap the screen under the person's hands: it takes effect the next time Main is entered. An explicit choice on the switch
// always wins. While Main's household is still being read nothing is mounted.
//
// Opening My Space in a household with children first records the one-time pet grace (see @/utils/main-grace.ts), BEFORE the game mounts, so the
// first catch-up of the parent's pets already respects it. The Parent PIN is not asked again here: reaching Main already required it, and the
// parent session it opened is watched by the idle guard (see @/components/idle-guard.tsx), which returns to the picker when it ends.
export function ShellChooser({ renderGame }: { renderGame: () => ReactNode }) {
  const profileId = useActiveProfileId();
  const household = useHousehold();
  const view = useMainView();
  const decision = useRef<'dashboard' | 'game' | null>(null);
  // Whether the household already had a child when this profile was entered (set with the default below).
  const enteredWithChildren = useRef(false);
  if (decision.current === null) {
    if (profileId !== MAIN_PROFILE_ID) decision.current = 'game';
    else if (household) {
      enteredWithChildren.current = hasAnyChildRecord(household, getHouseholdIntegrity());
      decision.current = enteredWithChildren.current ? 'dashboard' : 'game';
    }
  }
  if (decision.current === null) return <View style={styles.pending} />;
  const isMain = profileId === MAIN_PROFILE_ID;
  const shown: 'dashboard' | 'game' = isMain && view !== null ? (view === 'space' ? 'game' : 'dashboard') : decision.current;
  const shownView: MainView | null = isMain ? (shown === 'game' ? 'space' : 'family') : null;
  const hasChildren = !!household && hasAnyChildRecord(household, getHouseholdIntegrity());

  let content: ReactNode;
  // The one-time grace is for My Space being OPENED in a family: chosen on the switch, or the profile entered with children. An adult who is already
  // playing Main when the first child is added (default view, entered without children) keeps playing: nothing is re-mounted and no grace is recorded.
  const opensInFamily = hasChildren && (view !== null ? view === 'space' : enteredWithChildren.current);
  if (shown === 'game') content = isMain && opensInFamily ? <GraceGate renderGame={renderGame} /> : renderGame();
  else {
    // Loaded only when it is used: the parent shell and the dashboard are not part of the game's start-up.
    const { ParentShell } = require('@/components/parent-shell') as typeof import('@/components/parent-shell');
    content = <ParentShell />;
  }
  // The key makes a switch a clean swap: the one that was showing unmounts (and cleans up) before the other one mounts.
  return (
    <ShownViewContext.Provider value={shownView}>
      <Fragment key={shown}>{content}</Fragment>
    </ShownViewContext.Provider>
  );
}

// Holds My Space back for the moment it takes to know the one-time grace (usually already known: a read of one small record).
function GraceGate({ renderGame }: { renderGame: () => ReactNode }) {
  const [ready, setReady] = useState(isMainGraceReady());
  useEffect(() => {
    if (ready) return undefined;
    let cancelled = false;
    void ensureMainGrace().then(() => {
      if (!cancelled) setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [ready]);
  if (!ready) return <View style={styles.pending} />;
  return <>{renderGame()}</>;
}

const styles = StyleSheet.create({
  pending: { flex: 1 },
});

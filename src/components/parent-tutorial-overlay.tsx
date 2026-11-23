import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useContext, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { ParentApprovePractice, ParentAssignPractice } from '@/components/parent-tutorial-practice';
import { useActiveProfileId } from '@/hooks/use-active-profile';
import { useParentAccess } from '@/hooks/use-parent-access';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useT } from '@/i18n';
import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { hasPinVerifier, touchParentSession } from '@/utils/parent-gate';
import {
  PARENT_TUTORIAL_LENGTH,
  PARENT_TUTORIAL_STEPS,
} from '@/utils/parent-tutorial-steps';
import {
  ensureParentTutorial,
  nextParentTutorialStep,
  parentTutorialContextAllowed,
  previousParentTutorialStep,
  skipParentTutorial,
  useParentTutorial,
} from '@/utils/parent-tutorial';
import { useParentGateWitnessed } from '@/utils/parent-tutorial-gate';
import { pauseParentTour, useParentTourPaused } from '@/utils/parent-tour-pause';
import { ARROW_SIZE, dimPanels, isRectVisible, placeBubbleAvoiding, spotlightRect, type Insets, type Rect } from '@/utils/tutorial-layout';
import { focusableWithin, nextFocusIndex, tutorialKeyAction } from '@/utils/tutorial-keyboard';
import { hasTutorialReveal, measureTutorialTarget, revealTutorialTarget, useTutorialTargetVersion } from '@/utils/tutorial-targets';

// The PARENT tour (Phase 13h-2): dims the Family screens, lights up the real control to explain, and shows a short pastel message. It is drawn by the parent shell (so it can cover the
// header too) but it is only ever SHOWN when ALL of these hold at the same moment:
//   - the content is inside an OPEN Parent Gate (a <ParentGateWitness /> exists: the gate renders its content only while the parent area is open, see @/utils/parent-tutorial-gate.ts);
//   - parentTutorialContextAllowed(): family mode, the parent's own profile (Main), an unlocked parent area, and a Parent PIN;
//   - the tour is active, and not paused (a tour left active is paused until the parent presses Resume, see @/utils/parent-tour-pause.ts).
// The moment the area locks or the profile changes, one of those stops being true and the overlay is gone in the same render: it cannot be acted on.
//
// It shows the REAL controls but never operates them: the dim layer is four panels AROUND the lit control, and the control itself is covered by a blocking view (information steps) or
// by a hotspot that only NAVIGATES (the Family Settings step). Nothing here reads or writes the household, tasks, wallet, settings, the PIN or the player tutorial: it only moves
// the parent tour's own progress (@/utils/parent-tutorial.ts), and it never calls the tutorial reward engine. Valid presses also call touchParentSession(), which keeps an OPEN
// session open and does nothing for an expired one.

const ZERO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
const DIM = 'rgba(70, 45, 90, 0.58)';
const BUBBLE_BG = '#FFF1F6';
const BUBBLE_BORDER = '#F3C4D6';
const PINK = '#F28DAE';
const INK = '#5B3F6B';
const FIND_TIMEOUT_MS = 2500;
const LOST_TIMEOUT_MS = 1500;
const POLL_MS = 350;
const FIND_POLL_MS = 120;
const MAX_HOLE_FRACTION = 0.5; // a tall card is lit only as far as leaves room for the message

type Phase = 'searching' | 'found' | 'missing';

function useSafeInsets(): Insets {
  return useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
}

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
}

function measureOrigin(node: View | null): Promise<{ x: number; y: number }> {
  return new Promise((resolve) => {
    if (!node || typeof node.measureInWindow !== 'function') return resolve({ x: 0, y: 0 });
    let done = false;
    const finish = (x: number, y: number) => {
      if (!done) {
        done = true;
        resolve({ x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 });
      }
    };
    try {
      node.measureInWindow((x, y) => finish(x, y));
    } catch {
      finish(0, 0);
    }
    setTimeout(() => finish(0, 0), 300);
  });
}

function BobbingArrow({ direction, left, top, reduced, label }: { direction: 'up' | 'down' | 'left' | 'right'; left: number; top: number; reduced: boolean; label: string }) {
  const bob = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 520, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [bob, reduced]);
  const distance = bob.interpolate({ inputRange: [0, 1], outputRange: [0, 7] });
  const move =
    direction === 'up' ? { translateY: Animated.multiply(distance, -1) } : direction === 'down' ? { translateY: distance } : direction === 'left' ? { translateX: Animated.multiply(distance, -1) } : { translateX: distance };
  const icon = direction === 'up' ? 'arrow-up' : direction === 'down' ? 'arrow-down' : direction === 'left' ? 'arrow-back' : 'arrow-forward';
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLabel={label}
      style={[styles.arrow, { left, top, width: ARROW_SIZE, height: ARROW_SIZE, borderRadius: ARROW_SIZE / 2 }, { transform: [move] }]}>
      <Ionicons name={icon} size={20} color="#FFFFFF" />
    </Animated.View>
  );
}

export function ParentTutorialOverlay() {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const tour = useParentTutorial();
  const access = useParentAccess();
  const gateOpen = useParentGateWitnessed();
  const paused = useParentTourPaused();
  const profileId = useActiveProfileId();
  const { width, height } = useWindowDimensions();
  const insets = useSafeInsets();
  const reduced = useReducedMotion();
  const targetVersion = useTutorialTargetVersion();

  const rootRef = useRef<View>(null);
  const bubbleRef = useRef<View>(null);
  const keepGoingRef = useRef<View>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [phase, setPhase] = useState<Phase>('searching');
  const [bubbleSize, setBubbleSize] = useState({ width: 300, height: 190 });
  const [asking, setAsking] = useState(false);
  const glow = useRef(new Animated.Value(0)).current;

  // Reads this profile's progress (it starts nothing by itself).
  useEffect(() => {
    void ensureParentTutorial();
  }, [profileId]);

  const allowed = gateOpen && parentTutorialContextAllowed({ familyModeEnabled: FAMILY_MODE_ENABLED, activeProfileId: profileId, accessState: access.state, hasPin: hasPinVerifier() });
  // The parent area stops being open for any reason (a lock, a session that ran out, a state that is not known yet) pauses the tour: after unlocking again the parent chooses Resume or Skip.
  useEffect(() => {
    if (access.state !== 'unlocked') pauseParentTour();
  }, [access.state]);

  const active = allowed && tour.loaded && tour.status === 'active';
  const step = active ? PARENT_TUTORIAL_STEPS[tour.step] : null;
  const onStepScreen = !!step && pathname === step.route;
  const live = !!step && !paused && onStepScreen;
  const stepId = step?.id ?? null;
  // A practice card starts fresh every time its step is shown (the card unmounts when the step, a lock, a profile change or the question closes it).
  const tourKey = `${stepId}`;

  // The tour moves on after its tap step when the parent really arrives where the lit control leads. This is checked whenever the screen or the step changes (not only at the very
  // moment the route changes: the page that arrives may render a moment AFTER the route did, and the tour is hidden until its Parent Gate content is there). Going BACK onto the tap
  // step from the step after it must not bounce forward again, so a Back holds the move-on until the screen has actually left the tap step's destination.
  const holdTap = useRef(false);
  useEffect(() => {
    if (!step || paused || step.kind !== 'tap') {
      holdTap.current = false;
      return;
    }
    if (holdTap.current) {
      if (pathname !== step.tapTo) holdTap.current = false;
      return;
    }
    if (step.tapTo === pathname) nextParentTutorialStep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, stepId, paused, active]);

  // Finds the lit control's real rectangle (and keeps following it). A control that is not there (no child yet, a screen still loading) becomes the "missing" fallback.
  useEffect(() => {
    if (!live || !step) {
      setRect(null);
      return undefined;
    }
    if (!step.target) {
      setRect(null);
      setPhase('missing');
      return undefined;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const started = Date.now();
    let lastSeen = 0;
    let revealTried = false;
    setPhase('searching');
    setRect(null);
    const targetId = step.target;
    async function tick() {
      const [measured, origin] = await Promise.all([measureTutorialTarget(targetId), measureOrigin(rootRef.current)]);
      if (cancelled) return;
      const local = measured ? { x: measured.x - origin.x, y: measured.y - origin.y, width: measured.width, height: measured.height } : null;
      if (isRectVisible(local, { width, height })) {
        lastSeen = Date.now();
        setRect((previous) => (sameRect(previous, local) ? previous : local));
        setPhase('found');
      } else if (!revealTried && hasTutorialReveal(targetId)) {
        // The screen that arrived registers its scroll "reveal" a moment after the route changes: as soon as it exists, scroll the lit control into view (once), then look again.
        revealTried = true;
        await revealTutorialTarget(targetId);
        if (cancelled) return;
      } else if ((lastSeen === 0 && Date.now() - started > FIND_TIMEOUT_MS) || (lastSeen > 0 && Date.now() - lastSeen > LOST_TIMEOUT_MS)) {
        setRect(null);
        setPhase('missing');
      }
      timer = setTimeout(tick, lastSeen > 0 ? POLL_MS : FIND_POLL_MS);
    }
    // The long Family Settings page registers a "reveal" that scrolls the lit control into view first.
    if (hasTutorialReveal(targetId)) {
      void revealTutorialTarget(targetId).then(() => {
        if (!cancelled) void tick();
      });
    } else {
      void tick();
    }
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, stepId, width, height, targetVersion]);

  useEffect(() => {
    if (reduced || !live) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [glow, reduced, live]);

  useEffect(() => {
    setAsking(false);
  }, [stepId, live]);

  // ---- actions (every one is a press by a parent in an open area, so each keeps the open session open) ----
  function touch() {
    touchParentSession();
  }
  function goTap() {
    if (!step || step.kind !== 'tap' || !step.tapTo) return;
    touch();
    router.replace(step.tapTo as never);
  }
  function goNext() {
    if (!step) return;
    touch();
    const next = PARENT_TUTORIAL_STEPS[tour.step + 1];
    if (next && next.route !== pathname) router.replace(next.route as never);
    nextParentTutorialStep();
  }
  function goBack() {
    if (tour.step <= 0) return;
    touch();
    const previous = PARENT_TUTORIAL_STEPS[tour.step - 1];
    if (previous.kind === 'tap' && previous.tapTo === pathname) holdTap.current = true; // (see above)
    previousParentTutorialStep();
    if (previous.route !== pathname) router.replace(previous.route as never);
  }
  function skip() {
    touch();
    skipParentTutorial();
  }
  // ---- web keyboard: the same rules as the player tutorial (arrows on information steps, Escape asks, Tab stays inside, everything behind is unreachable) ----
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !live || !step) return undefined;
    const doc = document;
    const root = rootRef.current as unknown as (HTMLElement & { parentElement: HTMLElement | null }) | null;
    const inerted: Element[] = [];
    const parent = root?.parentElement;
    if (parent) {
      Array.from(parent.children).forEach((child) => {
        if (child !== root && !child.hasAttribute('inert')) {
          child.setAttribute('inert', '');
          inerted.push(child);
        }
      });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        const items = focusableWithin(root);
        const index = nextFocusIndex(items.length, items.indexOf(doc.activeElement), event.shiftKey);
        if (index !== null) {
          event.preventDefault();
          (items[index] as HTMLElement).focus();
        }
        return;
      }
      const action = tutorialKeyAction(event, { kind: step.kind, hasBack: tour.step > 0, asking });
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'ask-skip') setAsking(true);
      else if (action === 'close-ask') setAsking(false);
      else if (action === 'next') goNext();
      else if (action === 'back') goBack();
    };
    const onFocusIn = (event: FocusEvent) => {
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        const items = focusableWithin(root);
        ((items[0] as HTMLElement | undefined) ?? root).focus?.();
      }
    };
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('focusin', onFocusIn, true);
    return () => {
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('focusin', onFocusIn, true);
      inerted.forEach((child) => child.removeAttribute('inert'));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, stepId, asking, tour.step, pathname]);
  useEffect(() => {
    if (Platform.OS !== 'web' || !live) return undefined;
    const timer = setTimeout(() => {
      const target = (asking ? keepGoingRef.current : bubbleRef.current) as unknown as { focus?: () => void } | null;
      target?.focus?.();
    }, 0);
    return () => clearTimeout(timer);
  }, [live, stepId, asking]);

  if (!active || !step) return null;

  // Waiting for a Resume (after a lock, a refresh or a profile change), or not on this step's screen: nothing is dimmed and nothing is drawn here. The "Parent tour paused" bar with Resume and
  // Skip is a separate strip IN the page flow (see @/components/parent-tour-paused-bar.tsx), so it can never cover a control.
  if (paused || !onStepScreen) return null;

  const win = { width, height };
  const compact = height < 480;
  const searching = !!step.target && phase === 'searching';
  const fullHole = phase === 'found' && rect ? spotlightRect(rect, win, MAX_HOLE_FRACTION) : null;
  // A practice card is tall. On a short, wide window (a phone held sideways) the message puts the words and the buttons on the left and the card on the right, so everything fits without
  // scrolling; on a tall window the card sits under the words (the part above the buttons scrolls inside the message if it still does not fit).
  const sideBySide = !!step.simulation && width >= 560 && height < 600;
  const bubbleWidth = sideBySide ? Math.min(720, width - insets.left - insets.right - 24) : Math.min(compact ? 380 : 340, width - insets.left - insets.right - 24);
  const bubbleBox = { width: bubbleWidth, height: bubbleSize.height };
  let { placement, hole } = placeBubbleAvoiding(fullHole, win, insets, bubbleBox);
  // A tall practice card on a very short window can leave no room for the message clear of the lit control. A message must never cover what it lights, so then nothing is lit for that step
  // (the whole screen is dimmed, the message is centred, and a tap step offers "Take me there"): the practice card, not the control, is the lesson.
  if (hole) {
    const overlapX = Math.min(placement.left + bubbleBox.width, hole.x + hole.width) - Math.max(placement.left, hole.x);
    const overlapY = Math.min(placement.top + bubbleBox.height, hole.y + hole.height) - Math.max(placement.top, hole.y);
    if (overlapX > 8 && overlapY > 8) ({ placement, hole } = placeBubbleAvoiding(null, win, insets, bubbleBox));
  }
  const isLast = tour.step === PARENT_TUTORIAL_LENGTH - 1;
  const missing = !!step.target && phase === 'missing' && !searching;
  const needsTakeMe = step.kind === 'tap' && !hole && !searching;

  const skipEl = (
    <Pressable onPress={skip} accessibilityRole="button" style={styles.skipButton} testID="parent-tour-skip">
      <Text style={styles.skipText}>{t('tutSkip')}</Text>
    </Pressable>
  );
  const backEl =
    tour.step > 0 ? (
      <Pressable onPress={goBack} accessibilityRole="button" style={styles.backButton} testID="parent-tour-back">
        <Text style={styles.backText}>{t('tutBack')}</Text>
      </Pressable>
    ) : null;
  const mainEl =
    step.kind === 'info' ? (
      <Pressable onPress={goNext} accessibilityRole="button" style={styles.nextButton} testID="parent-tour-next">
        <Text style={styles.nextText}>{isLast ? t('tutFinish') : t('tutNext')}</Text>
      </Pressable>
    ) : needsTakeMe ? (
      <Pressable onPress={goTap} accessibilityRole="button" style={styles.nextButton} testID="parent-tour-take-me">
        <Text style={styles.nextText}>{t('tutTakeMe')}</Text>
      </Pressable>
    ) : (
      <Text style={styles.tapHint}>{t('tutTapHint')}</Text>
    );

  const practiceEl =
    step.simulation === 'assign' ? <ParentAssignPractice key={tourKey} compact={compact} /> : step.simulation === 'approve' ? <ParentApprovePractice key={tourKey} compact={compact} /> : null;
  const progressEl = (
    <View style={styles.progressRow}>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${((tour.step + 1) / PARENT_TUTORIAL_LENGTH) * 100}%` }]} />
      </View>
      <Text style={styles.progressText}>{t('tutStepOf', { n: tour.step + 1, total: PARENT_TUTORIAL_LENGTH })}</Text>
    </View>
  );
  const buttonsEl = (
    <View style={styles.buttonRow}>
      {skipEl}
      <View style={styles.buttonGroup}>
        {backEl}
        {mainEl}
      </View>
    </View>
  );

  return (
    <View ref={rootRef} pointerEvents="box-none" style={styles.root} testID="parent-tour-overlay">
      {hole ? (
        dimPanels(hole, win).map((panel, index) => (
          <View key={index} onStartShouldSetResponder={() => true} style={[styles.dim, { left: panel.x, top: panel.y, width: panel.width, height: panel.height }]} />
        ))
      ) : (
        <View onStartShouldSetResponder={() => true} style={[styles.dim, StyleSheet.absoluteFill]} />
      )}

      {hole ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.ring,
              { left: hole.x, top: hole.y, width: hole.width, height: hole.height },
              { opacity: reduced ? 1 : glow.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
            ]}
          />
          {step.kind === 'tap' && !asking ? (
            <Pressable
              testID="parent-tour-hotspot"
              onPress={goTap}
              accessibilityRole="button"
              accessibilityLabel={`${t(step.title)}. ${t('tutTapHint')}`}
              style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.width, height: hole.height }}
            />
          ) : (
            // information step: the real control is lit but covered, so nothing behind can be pressed
            <View testID="parent-tour-blocker" onStartShouldSetResponder={() => true} style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.width, height: hole.height }} />
          )}
          {placement.arrow ? <BobbingArrow direction={placement.arrow.direction} left={placement.arrow.left} top={placement.arrow.top} reduced={reduced} label={t('tutArrowLabel')} /> : null}
        </>
      ) : null}

      <View
        ref={bubbleRef}
        testID="parent-tour-bubble"
        role="dialog"
        aria-label={t('ptDialogLabel')}
        tabIndex={-1}
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          setBubbleSize((previous) => (Math.abs(previous.height - h) < 1 && Math.abs(previous.width - w) < 1 ? previous : { width: w, height: h }));
        }}
        style={[styles.bubble, compact && styles.bubbleCompact, { left: placement.left, top: placement.top, width: bubbleWidth }]}>
        {asking ? (
          <>
            <Text style={[styles.bubbleTitle, compact && styles.bubbleTitleCompact]} testID="parent-tour-ask-title">
              {t('tutSkipAskTitle')}
            </Text>
            <Text style={[styles.bubbleText, compact && styles.bubbleTextCompact]}>{t('ptSkipAskText')}</Text>
            <View style={styles.buttonRow}>
              <Pressable
                onPress={() => {
                  setAsking(false);
                  skip();
                }}
                accessibilityRole="button"
                style={styles.skipButton}
                testID="parent-tour-ask-yes">
                <Text style={styles.skipText}>{t('tutSkipAskYes')}</Text>
              </Pressable>
              <Pressable ref={keepGoingRef} onPress={() => setAsking(false)} accessibilityRole="button" style={styles.nextButton} testID="parent-tour-ask-no">
                <Text style={styles.nextText}>{t('tutSkipAskNo')}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            {/* The words and, on the two practice steps, the PRETEND card (see sideBySide above). */}
            {sideBySide ? (
              <View style={styles.sideRow}>
                <View style={styles.sideLeft}>
                  <Text style={[styles.bubbleTitle, compact && styles.bubbleTitleCompact]}>{t(step.title)}</Text>
                  <Text style={[styles.bubbleText, compact && styles.bubbleTextCompact]}>{t(step.text)}</Text>
                  {missing ? (
                    <Text style={[styles.missingNote, compact && styles.bubbleTextCompact]} testID="parent-tour-missing">
                      {t('ptMissingNote')}
                    </Text>
                  ) : null}
                  {progressEl}
                  {buttonsEl}
                </View>
                <ScrollView style={[styles.sideRight, { maxHeight: Math.max(140, height - insets.top - insets.bottom - 56) }]} showsVerticalScrollIndicator={false} testID="parent-tour-body">
                  {practiceEl}
                </ScrollView>
              </View>
            ) : (
              <>
                <ScrollView style={{ maxHeight: Math.max(140, Math.round(height * (compact ? 0.5 : 0.72))) }} contentContainerStyle={styles.bubbleBody} showsVerticalScrollIndicator={false} testID="parent-tour-body">
                  <Text style={[styles.bubbleTitle, compact && styles.bubbleTitleCompact]}>{t(step.title)}</Text>
                  <Text style={[styles.bubbleText, compact && styles.bubbleTextCompact]}>{t(step.text)}</Text>
                  {missing ? (
                    <Text style={[styles.missingNote, compact && styles.bubbleTextCompact]} testID="parent-tour-missing">
                      {t('ptMissingNote')}
                    </Text>
                  ) : null}
                  {practiceEl}
                </ScrollView>
                {progressEl}
                {buttonsEl}
              </>
            )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, zIndex: 1000, elevation: 100 },
  dim: { position: 'absolute', backgroundColor: DIM },
  ring: { position: 'absolute', borderWidth: 3, borderColor: PINK, borderRadius: 16, shadowColor: PINK, shadowOpacity: 0.9, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  arrow: { position: 'absolute', backgroundColor: PINK, alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 6 },
  bubble: {
    position: 'absolute',
    backgroundColor: BUBBLE_BG,
    borderColor: BUBBLE_BORDER,
    borderWidth: 2,
    borderRadius: 22,
    padding: 14,
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  bubbleBody: { gap: 6 },
  sideRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  sideLeft: { flex: 1, gap: 6 },
  sideRight: { flex: 1 },
  bubbleCompact: { padding: 10, gap: 3, borderRadius: 18 },
  bubbleTitleCompact: { fontSize: 16, lineHeight: 20 },
  bubbleTextCompact: { fontSize: 13, lineHeight: 18 },
  bubbleTitle: { color: INK, fontSize: 19, lineHeight: 25, fontWeight: '800' },
  bubbleText: { color: INK, fontSize: 15, lineHeight: 21 },
  missingNote: { color: INK, fontSize: 13, lineHeight: 18, fontStyle: 'italic', opacity: 0.85 },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  progressTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: '#F3DDE8', overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: PINK },
  progressText: { color: INK, fontSize: 12, lineHeight: 16, opacity: 0.8 },
  buttonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  buttonGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  skipButton: { paddingVertical: 8, paddingHorizontal: 4, minHeight: 40, justifyContent: 'center' },
  skipText: { color: INK, fontSize: 13, textDecorationLine: 'underline', opacity: 0.85 },
  backButton: { backgroundColor: '#E6DDF6', borderRadius: 20, paddingVertical: 9, paddingHorizontal: 16, minHeight: 40, justifyContent: 'center' },
  backText: { color: INK, fontSize: 14, fontWeight: '700' },
  nextButton: { backgroundColor: PINK, borderRadius: 20, paddingVertical: 9, paddingHorizontal: 18, minHeight: 40, justifyContent: 'center' },
  nextText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  tapHint: { color: PINK, fontSize: 14, fontWeight: '800' },
});

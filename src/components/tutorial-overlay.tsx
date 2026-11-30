import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useContext, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { EggCarePreview } from '@/components/egg-care-preview';
import { TutorialPractice } from '@/components/tutorial-practice';
import { TutorialRewardCard, type RewardPhase } from '@/components/tutorial-reward-card';
import { useActiveProfileId } from '@/hooks/use-active-profile';
import { usePetFamily } from '@/hooks/use-pet-family';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useT } from '@/i18n';
import { useIsChildProfile } from '@/utils/assigned-tasks';
import { useGameFullscreen } from '@/utils/game-fullscreen';
import { useOnboarding } from '@/utils/onboarding';
import { GROWTH_UNITS_PER_TASK } from '@/utils/pet-family-config';
import { getSelectedPet, hasClaimedTutorialReward } from '@/utils/pet-family';
import { captureProfileOwner, isProfileOwner } from '@/utils/profiles';
import { getRenderedStage } from '@/utils/pet-growth';
import {
  completeTutorialPractice,
  ensureTutorial,
  getTutorial,
  hasPracticedTutorial,
  nextTutorialStep,
  previousTutorialStep,
  reconsiderTutorialOffer,
  skipTutorial,
  useTutorial,
} from '@/utils/tutorial';
import {
  ARROW_SIZE,
  dimPanels,
  isRectVisible,
  placeBubbleAbove,
  placeBubbleAvoiding,
  spotlightRect,
  type Insets,
  type Rect,
} from '@/utils/tutorial-layout';
import { focusableWithin, nextFocusIndex, tutorialKeyAction } from '@/utils/tutorial-keyboard';
import { claimTutorialReward } from '@/utils/tutorial-reward';
import { closeTutorialPanel, openTutorialPanel, useTutorialPanelOpen, type TutorialPanelId } from '@/utils/tutorial-panels';
import { TUTORIAL_LENGTH, TUTORIAL_STEPS, isTutorialRouteAllowed, stepHasNoTarget, stepTextKey, tutorialRewardEligible } from '@/utils/tutorial-steps';
import { hasTutorialReveal, measureTutorialTarget, revealTutorialTarget, useTutorialTargetVersion } from '@/utils/tutorial-targets';

// The first-time tutorial: dims the screen, lights up the one real control to use next (the dim layer has a true hole around it), and shows a short
// pastel message with an animated arrow. It lives in the root layout, so it follows the player from screen to screen.
//
// How the highlighted control stays usable: the dim layer is four panels AROUND the control, so nothing covers it. A 'tap' step puts a transparent hotspot
// in the hole that performs the same navigation as the real control (the real control's own action never runs, so a button that could change pet data is
// never triggered); an 'info' step blocks the hole and the player taps Next. The tutorial advances when the route really changes. Nothing here reads or
// writes pets, tasks, tokens or rewards: it only changes the tutorial record (@/utils/tutorial.ts).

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

// The bobbing arrow between the message and the highlighted control.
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
  // The arrow points TOWARD the control, so it bobs toward it: up-pointing arrows move up, and so on. Always a transform array.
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

export function TutorialOverlay() {
  const { t } = useT();
  const router = useRouter();
  const pathname = usePathname();
  const tutorial = useTutorial();
  const onboarding = useOnboarding();
  const gameFullscreen = useGameFullscreen();
  const { width, height } = useWindowDimensions();
  const insets = useSafeInsets();
  const family = usePetFamily();
  const child = useIsChildProfile();
  const reduced = useReducedMotion();
  const targetVersion = useTutorialTargetVersion();

  const rootRef = useRef<View>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [phase, setPhase] = useState<Phase>('searching');
  const [bubbleSize, setBubbleSize] = useState({ width: 300, height: 190 });
  const glow = useRef(new Animated.Value(0)).current;
  // Web keyboard: the "Skip the tutorial?" question (opened by Escape), and the controls the keyboard focus is moved to.
  const [asking, setAsking] = useState(false);
  // A step that must never cover what it explains (keepClear) starts with the full message above the highlighted area; if that does not fit, it switches to the slim one for this
  // step and window size (the key says which step and size the choice was made for, so it resets by itself when either changes).
  const [slimKey, setSlimKey] = useState<string | null>(null);
  // Phase 13g-3: the starter reward on the Done step. `rewardPhase` is only the card's own state (it starts over whenever the step or the profile changes); the claim itself
  // (wallet + marker + history) is the existing claimTutorialReward engine. Nothing is paid unless the player presses the button.
  const [rewardPhase, setRewardPhase] = useState<RewardPhase>('idle');
  const rewardPhaseRef = useRef<RewardPhase>('idle');
  const claimingRef = useRef(false);
  const bubbleRef = useRef<View>(null);
  const keepGoingRef = useRef<View>(null);

  // Reads this profile's record and, for a genuinely new player or a newly created child, starts the tutorial.
  // (again whenever a different profile becomes the active one: each profile has its own record)
  const profileId = useActiveProfileId();
  // A 'panel' step (a Home side tab): the panel the tutorial itself opened (it closes only that one when the step is left), and whether the step's panel is open right now.
  const openedByTutorial = useRef<TutorialPanelId | null>(null);
  const panelStepId = tutorial.loaded && tutorial.status === 'active' ? (TUTORIAL_STEPS[tutorial.step]?.opens ?? null) : null;
  const panelOpen = useTutorialPanelOpen(panelStepId);
  const stepIdForPanel = tutorial.loaded && tutorial.status === 'active' ? (TUTORIAL_STEPS[tutorial.step]?.id ?? null) : null;
  useEffect(
    () => () => {
      // the step changed (Next, Back), the tutorial ended (Skip, Finish) or this screen went away: whatever the tutorial opened is closed again
      if (openedByTutorial.current) closeTutorialPanel(openedByTutorial.current);
      openedByTutorial.current = null;
    },
    [stepIdForPanel]
  );
  useEffect(() => {
    void ensureTutorial();
  }, [profileId, tutorial.loaded]);
  useEffect(() => {
    if (onboarding?.status) void reconsiderTutorialOffer();
  }, [onboarding?.status]);

  useEffect(() => {
    rewardPhaseRef.current = 'idle';
    setRewardPhase('idle');
  }, [tutorial.step, profileId]);

  const active = tutorial.loaded && tutorial.status === 'active';
  const step = active ? TUTORIAL_STEPS[tutorial.step] : null;
  const sizeKey = `${step?.id ?? ''}:${width}x${height}`;
  const selectedPet = family ? getSelectedPet(family) : null;
  const egg = !!selectedPet && getRenderedStage(Math.floor(selectedPet.growthUnits / GROWTH_UNITS_PER_TASK), selectedPet.profile.paidStageIndex) === 'Egg';
  const who = { child, egg };
  const allowed = isTutorialRouteAllowed(pathname) && !gameFullscreen;
  const onStepScreen = !!step && pathname === step.route;
  // A step that depends on whether the pet is an Egg waits (a moment) for the pet to load rather than guessing.
  const visible = !!step && allowed && onStepScreen && (!step.eggAware || family !== null);
  const noTarget = !!step && stepHasNoTarget(step, who);

  // The tutorial moves on when the player REALLY arrives at the screen a highlighted control leads to (by tapping its hotspot, or the real control
  // after pausing). Only a change of route counts, so going Back (which leaves the route as it is for a moment) never advances by itself.
  const previousPath = useRef(pathname);
  useEffect(() => {
    const before = previousPath.current;
    previousPath.current = pathname;
    if (!step || before === pathname) return;
    if (step.kind === 'tap' && step.tapTo === pathname) nextTutorialStep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // Finds the highlighted control's real rectangle (and keeps following it: loading, sliding panels, rotation, scrolling).
  const stepId = step?.id ?? null;
  useEffect(() => {
    if (!visible || !step) {
      setRect(null);
      return undefined;
    }
    if (noTarget || !step.target) {
      setRect(null);
      setPhase('missing');
      return undefined;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const started = Date.now();
    let lastSeen = 0;
    setPhase('searching');
    setRect(null);
    const targetId = panelOpen && step.panelTarget ? step.panelTarget : step.target;
    async function tick() {
      const [measured, origin] = await Promise.all([measureTutorialTarget(targetId), measureOrigin(rootRef.current)]);
      if (cancelled) return;
      const local = measured ? { x: measured.x - origin.x, y: measured.y - origin.y, width: measured.width, height: measured.height } : null;
      if (isRectVisible(local, { width, height })) {
        lastSeen = Date.now();
        setRect((previous) => (sameRect(previous, local) ? previous : local));
        setPhase('found');
      } else if ((lastSeen === 0 && Date.now() - started > FIND_TIMEOUT_MS) || (lastSeen > 0 && Date.now() - lastSeen > LOST_TIMEOUT_MS)) {
        setRect(null);
        setPhase('missing');
      }
      timer = setTimeout(tick, lastSeen > 0 ? POLL_MS : FIND_POLL_MS);
    }
    // A scrolling screen may register a "reveal" that scrolls the target into view first (see @/utils/tutorial-targets.ts); most targets have none and are measured at once.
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
  }, [visible, stepId, noTarget, width, height, targetVersion, panelOpen]);

  // A gentle pulse on the glowing ring (still when the device asks for reduced motion).
  useEffect(() => {
    if (reduced || !visible) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(glow, { toValue: 0, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [glow, reduced, visible]);

  const win = { width, height };
  const isLast = tutorial.step === TUTORIAL_LENGTH - 1;
  // The practice step: Next waits until the pretend task is done (or "Skip practice" is pressed, which moves on WITHOUT marking the practice done).
  const practiceBlocked = !!step?.practice && !tutorial.practiced;
  // The reward card: on the Done step, for a profile that practiced and has not collected, and while a press is being handled or has just been answered.
  const claimedHere = !!family?.tutorialRewardClaimedAt;
  const rewardEligible = tutorialRewardEligible({ status: tutorial.status, step: tutorial.step, practiced: tutorial.practiced, claimed: claimedHere });
  const showReward = step?.id === 'done' && family !== null && (rewardPhase !== 'idle' || rewardEligible);
  function setRewardState(next: RewardPhase) {
    rewardPhaseRef.current = next;
    setRewardPhase(next);
  }
  async function collectReward() {
    if (claimingRef.current) return; // a second press while one is being handled does nothing
    const retrying = rewardPhaseRef.current === 'failed'; // an earlier attempt of this card was not confirmed: its credit (if any) is saved by this one
    const live = getTutorial();
    if (!tutorialRewardEligible({ status: live.status, step: live.step, practiced: hasPracticedTutorial(), claimed: retrying ? false : hasClaimedTutorialReward() })) return;
    claimingRef.current = true;
    const owner = captureProfileOwner();
    setRewardState('claiming');
    try {
      const result = await claimTutorialReward();
      if (!isProfileOwner(owner)) return; // the profile changed meanwhile: this answer is not for the profile now open
      setRewardState(result === 'failed' ? 'failed' : result === 'paid' || retrying ? 'paid' : 'already');
    } catch {
      if (isProfileOwner(owner)) setRewardState('failed');
    } finally {
      claimingRef.current = false;
    }
  }

  // A 'panel' step's hotspot: open the side tab's panel (the real tab's own handler never runs).
  function openStepPanel() {
    if (!step?.opens) return;
    openedByTutorial.current = step.opens;
    openTutorialPanel(step.opens);
  }
  function goTap() {
    if (!step || step.kind !== 'tap' || !step.tapTo) return;
    if (step.tapMode === 'push') router.push(step.tapTo as never);
    else router.replace(step.tapTo as never);
  }
  function goNext() {
    if (!step || practiceBlocked) return;
    if (step.nextTo) router.replace(step.nextTo as never);
    nextTutorialStep();
  }
  function goBack() {
    if (tutorial.step <= 0) return;
    const previous = TUTORIAL_STEPS[tutorial.step - 1];
    previousTutorialStep();
    if (previous.route !== pathname) router.replace(previous.route as never);
  }
  function resume() {
    if (step && pathname !== step.route) router.replace(step.route as never);
  }

  useEffect(() => {
    if (!visible || !step?.keepClear || slimKey === sizeKey || phase !== 'found' || !rect) return;
    const full = spotlightRect(rect, { width, height }, step.maxHeightFraction ?? 1);
    const w = Math.min(height < 480 ? 380 : 340, width - insets.left - insets.right - 24);
    if (!placeBubbleAbove(full, { width, height }, insets, { width: w, height: bubbleSize.height }, true).fits) setSlimKey(sizeKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, stepId, phase, rect, width, height, bubbleSize.height, slimKey]);

  // ---- web keyboard (see @/utils/tutorial-keyboard.ts) ----
  // While the tutorial dims a screen: Left / Right = Back / Next on information steps, Escape asks whether to skip, Tab stays inside the tutorial, and everything behind the dim
  // layer is made unreachable for the keyboard (and for screen readers). Nothing here runs on phones, and none of it touches pets, tasks or tokens: it only calls the same
  // tutorial actions the buttons call.
  useEffect(() => {
    setAsking(false);
  }, [stepId, visible]);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || !visible || !step) return undefined;
    const doc = document;
    const root = rootRef.current as unknown as (HTMLElement & { parentElement: HTMLElement | null }) | null;
    // 1. what is behind the tutorial cannot be reached: its siblings in the page become inert (restored when the tutorial leaves).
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
    // 2. keys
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
      const action = tutorialKeyAction(event, { kind: step.kind === 'panel' ? 'info' : step.kind, hasBack: tutorial.step > 0, asking, nextBlocked: practiceBlocked });
      if (!action) return;
      event.preventDefault();
      event.stopPropagation();
      if (action === 'ask-skip') setAsking(true);
      else if (action === 'close-ask') setAsking(false);
      else if (action === 'next') {
        if (step.nextTo) router.replace(step.nextTo as never);
        nextTutorialStep();
      } else if (action === 'back') {
        const previous = TUTORIAL_STEPS[tutorial.step - 1];
        previousTutorialStep();
        if (previous && previous.route !== pathname) router.replace(previous.route as never);
      }
    };
    // 3. if the focus ever lands outside the tutorial (a click on a dimmed area, a browser quirk), it is brought back.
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
  }, [visible, stepId, asking, tutorial.step, pathname, practiceBlocked]);
  // Focus moves into the message when a step appears (so a keyboard or screen-reader user starts there), to "Keep going" when the question opens, and back when it closes.
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return undefined;
    const timer = setTimeout(() => {
      const target = (asking ? keepGoingRef.current : bubbleRef.current) as unknown as { focus?: () => void } | null;
      target?.focus?.();
    }, 0);
    return () => clearTimeout(timer);
  }, [visible, stepId, asking]);

  if (!active || !step || !allowed) return null;

  // Not on this step's screen (Android Back, another tab): nothing is dimmed; a small pill offers Resume or Skip. Never a trap.
  if (!onStepScreen) {
    return (
      <View ref={rootRef} pointerEvents="box-none" style={styles.root}>
        <View style={[styles.pill, { bottom: insets.bottom + 12, right: insets.right + 12 }]}>
          <Text style={styles.pillText}>{t('tutPausedTitle')}</Text>
          <Pressable onPress={resume} accessibilityRole="button" style={styles.pillButton}>
            <Text style={styles.pillButtonText}>{t('tutResume')}</Text>
          </Pressable>
          <Pressable onPress={skipTutorial} accessibilityRole="button" style={styles.pillSkip}>
            <Text style={styles.pillSkipText}>{t('tutSkip')}</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!visible) return null; // (an Egg-dependent step waiting for the pet to load)

  const searching = !noTarget && phase === 'searching';
  const fullHole = phase === 'found' && rect ? spotlightRect(rect, win, step.maxHeightFraction ?? 1) : null;
  // A short window (a phone held sideways) gets a more compact message; and if the message still cannot sit clear of a large highlighted area, the
  // highlighted area is trimmed on the message's side so the message never covers it.
  const compact = height < 480;
  const slim = !!step.keepClear && slimKey === sizeKey;
  // An Egg's Care step also shows the existing "after hatching" care picture (the Phase 13d EggCarePreview: a picture only, nothing in it can be pressed or changes anything) INSIDE the
  // message, so no sheet or Modal is involved. On a short, wide window the picture sits beside the text instead of under it, so the message stays short enough for the screen.
  const eggPreview = !!step.eggPreview && egg && !slim;
  const wideEgg = eggPreview && width >= 640 && height < 600;
  const wideRow = wideEgg || ((!!step.practice || showReward) && width >= 560 && height < 600);
  const bubbleWidth = slim || wideRow ? Math.min(720, width - insets.left - insets.right - 24) : Math.min(compact ? 380 : 340, width - insets.left - insets.right - 24);
  const bubbleBox = { width: bubbleWidth, height: bubbleSize.height };
  let placement: ReturnType<typeof placeBubbleAvoiding>['placement'];
  let hole: Rect | null;
  if (step.keepClear && fullHole) {
    // the message goes above the highlighted area and never covers it; only when even the slim message cannot fit there does it fall back to trimming the area
    const above = placeBubbleAbove(fullHole, win, insets, bubbleBox, !slim || step.id === 'care'); // the Care step always keeps its pink arrow
    if (above.fits) {
      placement = above.placement;
      hole = fullHole;
    } else ({ placement, hole } = placeBubbleAvoiding(fullHole, win, insets, bubbleBox));
  } else ({ placement, hole } = placeBubbleAvoiding(fullHole, win, insets, bubbleBox));
  const textKey = stepTextKey(step, who);
  const needsTakeMe = step.kind === 'tap' && !hole && !searching;
  const skipEl = (
    <Pressable onPress={skipTutorial} accessibilityRole="button" style={styles.skipButton} testID="tutorial-skip">
      <Text style={styles.skipText}>{t('tutSkip')}</Text>
    </Pressable>
  );
  const backEl =
    tutorial.step > 0 ? (
      <Pressable onPress={goBack} accessibilityRole="button" style={styles.backButton} testID="tutorial-back">
        <Text style={styles.backText}>{t('tutBack')}</Text>
      </Pressable>
    ) : null;
  const skipPracticeEl = (
    <Pressable onPress={nextTutorialStep} accessibilityRole="button" style={styles.skipPractice} testID="tutorial-practice-skip">
      <Text style={styles.skipText}>{t('tutPracticeSkip')}</Text>
    </Pressable>
  );
  const practiceEl = step.practice ? (
    <View style={styles.practiceWrap}>
      <TutorialPractice child={child} previouslyPracticed={tutorial.practiced} compact={compact} onComplete={completeTutorialPractice} />
      {practiceBlocked ? skipPracticeEl : null}
    </View>
  ) : null;
  const rewardEl = showReward ? <TutorialRewardCard phase={rewardPhase} compact={compact} onCollect={collectReward} /> : null;
  const infoLike = step.kind === 'info' || step.kind === 'panel';
  const mainEl =
    infoLike && practiceBlocked ? (
      <Pressable disabled accessibilityRole="button" accessibilityState={{ disabled: true }} accessibilityHint={t('tutPracticeNextHint')} style={[styles.nextButton, styles.nextDisabled]} testID="tutorial-next">
        <Text style={styles.nextText}>{t('tutNext')}</Text>
      </Pressable>
    ) : infoLike ? (
      <Pressable onPress={goNext} accessibilityRole="button" style={styles.nextButton} testID="tutorial-next">
        <Text style={styles.nextText}>{isLast ? t('tutFinish') : t('tutNext')}</Text>
      </Pressable>
    ) : needsTakeMe ? (
      <Pressable onPress={goTap} accessibilityRole="button" style={styles.nextButton} testID="tutorial-take-me">
        <Text style={styles.nextText}>{t('tutTakeMe')}</Text>
      </Pressable>
    ) : (
      <Text style={styles.tapHint}>{t('tutTapHint')}</Text>
    );
  const progress = (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${((tutorial.step + 1) / TUTORIAL_LENGTH) * 100}%` }]} />
    </View>
  );

  const headEl = (
    <>
      <Text style={[styles.bubbleTitle, compact && styles.bubbleTitleCompact]}>{t(step.title)}</Text>
      <Text style={[styles.bubbleText, compact && styles.bubbleTextCompact]}>{t(textKey)}</Text>

    </>
  );
  const footEl = (
    <>
      <View style={styles.progressRow}>
        {progress}
        <Text style={styles.progressText}>{t('tutStepOf', { n: tutorial.step + 1, total: TUTORIAL_LENGTH })}</Text>
      </View>

      <View style={styles.buttonRow}>
        {skipEl}
        <View style={styles.buttonGroup}>
          {backEl}
          {mainEl}
        </View>
      </View>
    </>
  );
  const previewEl = <EggCarePreview compact testID="tutorial-egg-preview" />;

  return (
    <View ref={rootRef} pointerEvents="box-none" style={styles.root} testID="tutorial-overlay">
      {/* The dim layer: four panels around the highlighted control (a real hole), or one full panel when there is no control to show. */}
      {hole ? (
        dimPanels(hole, win).map((panel, index) => (
          <View
            key={index}
            onStartShouldSetResponder={() => true}
            style={[styles.dim, { left: panel.x, top: panel.y, width: panel.width, height: panel.height }]}
          />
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
          {(step.kind === 'tap' || (step.kind === 'panel' && !panelOpen)) && !asking ? (
            <Pressable
              testID="tutorial-hotspot"
              onPress={step.kind === 'panel' ? openStepPanel : goTap}
              accessibilityRole="button"
              accessibilityLabel={`${t(step.title)}. ${t('tutTapHint')}`}
              style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.width, height: hole.height }}
            />
          ) : (
            <View onStartShouldSetResponder={() => true} style={{ position: 'absolute', left: hole.x, top: hole.y, width: hole.width, height: hole.height }} />
          )}
          {placement.arrow ? (
            <BobbingArrow
              direction={placement.arrow.direction}
              left={placement.arrow.left}
              top={placement.arrow.top}
              reduced={reduced}
              label={t('tutArrowLabel')}
            />
          ) : null}
        </>
      ) : null}

      <View
        ref={bubbleRef}
        testID="tutorial-bubble"
        // A dialog the keyboard and screen readers start in (web: focus moves here when a step appears; it is not in the Tab order itself).
        role="dialog"
        aria-label={t('tutDialogLabel')}
        tabIndex={-1}
        onLayout={(event) => {
          const { width: w, height: h } = event.nativeEvent.layout;
          setBubbleSize((previous) => (Math.abs(previous.height - h) < 1 && Math.abs(previous.width - w) < 1 ? previous : { width: w, height: h }));
        }}
        style={[styles.bubble, compact && styles.bubbleCompact, slim && styles.bubbleSlim, { left: placement.left, top: placement.top, width: bubbleWidth }]}>
        {asking ? (
          <>
            <Text style={[styles.bubbleTitle, compact && styles.bubbleTitleCompact]} testID="tutorial-ask-title">
              {t('tutSkipAskTitle')}
            </Text>
            <Text style={[styles.bubbleText, compact && styles.bubbleTextCompact]}>{t('tutSkipAskText')}</Text>
            <View style={styles.buttonRow}>
              <Pressable onPress={() => { setAsking(false); skipTutorial(); }} accessibilityRole="button" style={styles.skipButton} testID="tutorial-ask-yes">
                <Text style={styles.skipText}>{t('tutSkipAskYes')}</Text>
              </Pressable>
              <Pressable ref={keepGoingRef} onPress={() => setAsking(false)} accessibilityRole="button" style={styles.nextButton} testID="tutorial-ask-no">
                <Text style={styles.nextText}>{t('tutSkipAskNo')}</Text>
              </Pressable>
            </View>
          </>
        ) : slim ? (
          <>
            <View style={styles.slimRow}>
              <Text style={[styles.bubbleText, styles.slimText]}>
                <Text style={styles.slimTitle}>{t(step.title)}  </Text>
                {t(textKey)}
              </Text>
              <View style={styles.slimButtons}>
                {skipEl}
                {backEl}
                {mainEl}
              </View>
            </View>
            <View style={styles.progressRow}>
              {progress}
              <Text style={styles.progressText}>{t('tutStepOf', { n: tutorial.step + 1, total: TUTORIAL_LENGTH })}</Text>
            </View>
          </>
        ) : (
          <>
          {wideRow ? (
            <View style={styles.eggRow}>
              <View style={styles.eggTextCol}>
                {headEl}
                {footEl}
              </View>
              <View style={styles.eggPreviewCol}>{wideEgg ? previewEl : (practiceEl ?? rewardEl)}</View>
            </View>
          ) : (
            <>
              {headEl}
              {eggPreview ? previewEl : null}
              {practiceEl}
              {rewardEl}
              {footEl}
            </>
          )}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Above the header and the routed screen (it is the last thing the root layout draws).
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
  // A phone held sideways: tighter padding and slightly smaller text, still easy to read; the buttons keep a comfortable touch height.
  bubbleCompact: { padding: 10, gap: 3, borderRadius: 18 },
  // The slim message (a step that must not cover what it explains, on a short window): the text and the buttons side by side, with a thin progress line under them.
  bubbleSlim: { padding: 8, gap: 4, borderRadius: 16 },
  slimRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  eggRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eggTextCol: { flex: 1, gap: 6 },
  eggPreviewCol: { flex: 1, alignItems: 'center' },
  slimText: { flex: 1, minWidth: 180, fontSize: 13, lineHeight: 18 },
  slimTitle: { fontWeight: '800', fontSize: 14 },
  slimButtons: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  bubbleTitleCompact: { fontSize: 16, lineHeight: 20 },
  bubbleTextCompact: { fontSize: 13, lineHeight: 18 },
  bubbleTitle: { color: INK, fontSize: 19, lineHeight: 25, fontWeight: '800' },
  bubbleText: { color: INK, fontSize: 15, lineHeight: 21 },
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
  nextDisabled: { opacity: 0.45 },
  practiceWrap: { alignSelf: 'stretch', gap: 2 },
  skipPractice: { paddingVertical: 6, paddingHorizontal: 4, minHeight: 40, justifyContent: 'center', alignSelf: 'flex-start' },
  nextText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  tapHint: { color: PINK, fontSize: 14, fontWeight: '800' },
  pill: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: BUBBLE_BG,
    borderColor: BUBBLE_BORDER,
    borderWidth: 2,
    borderRadius: 24,
    paddingVertical: 6,
    paddingHorizontal: 12,
    elevation: 8,
  },
  pillText: { color: INK, fontSize: 13, fontWeight: '700' },
  pillButton: { backgroundColor: PINK, borderRadius: 16, paddingVertical: 6, paddingHorizontal: 12 },
  pillButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  pillSkip: { paddingVertical: 6, paddingHorizontal: 4 },
  pillSkipText: { color: INK, fontSize: 12, textDecorationLine: 'underline' },
});


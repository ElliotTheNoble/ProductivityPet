import type { StringKey } from '@/i18n';
import type { TutorialPanelId } from '@/utils/tutorial-panels';

// The first-time tutorial: a short guided tour across the real screens. Pure data and small pure helpers (no storage, no React).
//
// Each step belongs to ONE route and points at ONE control (a "target", see @/utils/tutorial-targets.ts):
//  - kind 'tap'  : the player taps the glowing control; a hotspot over it performs the same navigation as the real control (`tapTo`), and the
//                  tutorial moves on when the route really changes to that screen. The real control's own action never runs (so a
//                  control that could change pet data is never triggered by the tutorial).
//  - kind 'info' : the control is only shown and explained; the player taps Next. Next may also navigate (`nextTo`), so the tour moves between screens
//                  without extra "tap Home" steps.
//  - kind 'panel': a Home side tab. The player may tap the glowing tab to OPEN its panel (a hotspot opens it; the real tab's own handler never runs) and look inside while the
//                  explanation stays on screen (the highlight moves to the opened panel and the message moves clear of it). Next, Back and Skip work whether or not it was opened,
//                  and the tutorial closes the panel it opened when the step is left.
// `eggAware` steps behave differently for an Egg (it has no care buttons yet): no target is looked for and the Egg wording is used.

export type TutorialTargetId =
  | 'pet'
  | 'care-row'
  | 'home-tab-progress'
  | 'home-tab-features'
  | 'home-panel-progress'
  | 'home-panel-features'
  | 'play-button'
  | 'tab-tasks'
  | 'tab-rooms'
  | 'tab-shop'
  | 'tab-stats'
  | 'tab-alerts'
  | 'tasks-list'
  | 'rooms-grid'
  | 'games-grid'
  | 'shop-banner'
  | 'stats-main'
  | 'stats-lifetime'
  | 'stats-categories'
  | 'stats-reflect'
  | 'stats-mood'
  | 'stats-review'
  | 'replay-card';

export type TutorialStep = {
  id: string;
  route: string;
  target: TutorialTargetId | null;
  kind: 'tap' | 'info' | 'panel';
  // 'tap' steps: where the highlighted control goes, and how.
  tapTo?: string;
  tapMode?: 'replace' | 'push';
  // 'info' steps: where Next goes (when it leaves the screen).
  nextTo?: string;
  title: StringKey;
  text: StringKey;
  childText?: StringKey;
  eggText?: StringKey;
  // True when an Egg has no such control (care buttons): the step is shown without a target and its wording is the Egg one.
  eggAware?: boolean;
  // With `eggAware`: an Egg still has a place to point at (where the care bars and buttons will appear after hatching), so the step keeps its target for an Egg too.
  eggTarget?: boolean;
  // 'panel' steps: which Home panel the tab opens, and the target that marks the opened panel (so the highlight and the message can move to it).
  opens?: TutorialPanelId;
  panelTarget?: TutorialTargetId;
  // The highlighted area is never taller than this fraction of the window (a whole page of cards would leave no room for the message).
  maxHeightFraction?: number;
  // The message must never cover the highlighted area (the room cards): it sits above it, in a slimmer form on a short window, and the area is never trimmed.
  keepClear?: boolean;
  // An Egg sees the (informational) "after hatching" care picture inside the message on this step; a hatched pet never does.
  eggPreview?: boolean;
  // The message holds the pretend practice task (Phase 13g-2): Next waits until the practice is done (or Skip practice is pressed). Nothing real is created or changed.
  practice?: boolean;
};

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'welcome', route: '/', target: 'pet', kind: 'info', title: 'tutWelcomeTitle', text: 'tutWelcomeText', eggText: 'tutWelcomeEgg' },
  { id: 'care', route: '/', target: 'care-row', kind: 'info', title: 'tutCareTitle', text: 'tutCareText', eggText: 'tutCareEgg', eggAware: true, eggTarget: true, eggPreview: true, keepClear: true },
  { id: 'home-progress', route: '/', target: 'home-tab-progress', kind: 'panel', opens: 'progress', panelTarget: 'home-panel-progress', title: 'tutHomeProgressTitle', text: 'tutHomeProgressText' },
  { id: 'home-features', route: '/', target: 'home-tab-features', kind: 'panel', opens: 'features', panelTarget: 'home-panel-features', title: 'tutHomeFeaturesTitle', text: 'tutHomeFeaturesText' },
  { id: 'tasks-tab', route: '/', target: 'tab-tasks', kind: 'tap', tapTo: '/tasks', tapMode: 'replace', title: 'tutTasksTabTitle', text: 'tutTasksTabText' },
  { id: 'tasks', route: '/tasks', target: 'tasks-list', kind: 'info', title: 'tutTasksTitle', text: 'tutTasksText', childText: 'tutTasksChild', maxHeightFraction: 0.6 },
  { id: 'tasks-practice', route: '/tasks', target: null, kind: 'info', practice: true, title: 'tutPracticeTitle', text: 'tutPracticeText', childText: 'tutPracticeChild' },
  { id: 'rooms-tab', route: '/tasks', target: 'tab-rooms', kind: 'tap', tapTo: '/rooms', tapMode: 'replace', title: 'tutRoomsTabTitle', text: 'tutRoomsTabText' },
  { id: 'rooms', route: '/rooms', target: 'rooms-grid', kind: 'info', nextTo: '/', title: 'tutRoomsTitle', text: 'tutRoomsText', keepClear: true },
  { id: 'play', route: '/', target: 'play-button', kind: 'tap', tapTo: '/mini-games', tapMode: 'push', title: 'tutPlayTitle', text: 'tutPlayText', eggText: 'tutPlayEgg', eggAware: true },
  { id: 'games', route: '/mini-games', target: 'games-grid', kind: 'info', nextTo: '/', title: 'tutGamesTitle', text: 'tutGamesText', eggText: 'tutGamesEgg', maxHeightFraction: 0.5 },
  { id: 'shop-tab', route: '/', target: 'tab-shop', kind: 'tap', tapTo: '/shop', tapMode: 'replace', title: 'tutShopTabTitle', text: 'tutShopTabText' },
  { id: 'shop', route: '/shop', target: 'shop-banner', kind: 'info', title: 'tutShopTitle', text: 'tutShopText' },
  { id: 'stats-tab', route: '/shop', target: 'tab-stats', kind: 'tap', tapTo: '/stats', tapMode: 'replace', title: 'tutStatsTabTitle', text: 'tutStatsTabText' },
  { id: 'stats', route: '/stats', target: 'stats-main', kind: 'info', title: 'tutStatsTitle', text: 'tutStatsText' },
  { id: 'stats-lifetime', route: '/stats', target: 'stats-lifetime', kind: 'info', title: 'tutLifetimeTitle', text: 'tutLifetimeText', keepClear: true },
  { id: 'stats-categories', route: '/stats', target: 'stats-categories', kind: 'info', title: 'tutCategoryTitle', text: 'tutCategoryText', keepClear: true },
  { id: 'stats-reflect', route: '/stats', target: 'stats-reflect', kind: 'info', title: 'tutReflectTitle', text: 'tutReflectText', keepClear: true },
  { id: 'stats-mood', route: '/stats', target: 'stats-mood', kind: 'info', title: 'tutMoodTitle', text: 'tutMoodText', keepClear: true },
  { id: 'stats-review', route: '/stats', target: 'stats-review', kind: 'info', title: 'tutYearTitle', text: 'tutYearText', keepClear: true },
  { id: 'alerts-bell', route: '/stats', target: 'tab-alerts', kind: 'tap', tapTo: '/pet-alerts', tapMode: 'replace', title: 'tutAlertsTitle', text: 'tutAlertsText' },
  { id: 'replay', route: '/pet-alerts', target: 'replay-card', kind: 'info', nextTo: '/', title: 'tutReplayStepTitle', text: 'tutReplayStepText' },
  { id: 'done', route: '/', target: null, kind: 'info', title: 'tutDoneTitle', text: 'tutDoneText' },
];

export const TUTORIAL_LENGTH = TUTORIAL_STEPS.length;

export function clampStepIndex(index: unknown): number {
  const n = typeof index === 'number' && Number.isFinite(index) ? Math.floor(index) : 0;
  return Math.min(TUTORIAL_LENGTH - 1, Math.max(0, n));
}

// ---- stable step ids ----
//
// Every step has a permanent id (the `id` above). Saved progress is written with that id (record version 2), so steps can be inserted or moved later without sending a
// player who is part-way through the tour to the wrong place. An id is never reused for a different step, and a step that is removed leaves its id retired.
//
// Records written before version 2 saved only the position (0-11) in the ORIGINAL 12-step tour. This list is that tour, frozen: it turns an old position into an id, whatever the
// current tour looks like. NEVER edit or reorder it (it describes records that already exist on players' devices).
export const LEGACY_V1_STEP_IDS: readonly string[] = Object.freeze([
  'welcome',
  'care',
  'tasks-tab',
  'tasks',
  'rooms-tab',
  'rooms',
  'play',
  'games',
  'shop',
  'stats-tab',
  'stats',
  'done',
]);

export function stepIndexById(id: unknown, steps: readonly { id: string }[] = TUTORIAL_STEPS): number {
  return typeof id === 'string' ? steps.findIndex((step) => step.id === id) : -1;
}

// Where a saved record's step belongs in the tour `steps` (the current one unless a test passes another):
//  1. a record with a step id (version 2) goes to that step, wherever it now sits;
//  2. an older record (a position only) is read through the frozen original tour, so it lands on the same step it was on;
//  3. anything else (an id that no longer exists, a missing or damaged position) is kept inside the tour, never outside it.
export function resolveStepIndex(
  saved: { step?: unknown; stepId?: unknown },
  steps: readonly { id: string }[] = TUTORIAL_STEPS,
  legacyIds: readonly string[] = LEGACY_V1_STEP_IDS
): number {
  const last = Math.max(0, steps.length - 1);
  const clamp = (value: unknown) => {
    const n = typeof value === 'number' && Number.isFinite(value) ? Math.floor(value) : 0;
    return Math.min(last, Math.max(0, n));
  };
  const byId = stepIndexById(saved.stepId, steps);
  if (byId >= 0) return byId;
  if (typeof saved.stepId !== 'string' && typeof saved.step === 'number' && Number.isInteger(saved.step) && saved.step >= 0 && saved.step < legacyIds.length) {
    const legacy = stepIndexById(legacyIds[saved.step], steps);
    if (legacy >= 0) return legacy;
  }
  return clamp(saved.step);
}

// Phase 13g-3: may this profile collect the tutorial's starter reward right now? Only while the tutorial is BEING TAKEN, standing on the final Done step (reached by the tour, never
// by a record that merely says so after a skip or finish), after the practice task was completed, and while the reward is still unclaimed. A pure rule: the Done step showing is NOT a
// reason to pay by itself, and nothing pays until the player presses the button.
export function tutorialRewardEligible(s: { status: string; step: number; practiced: boolean; claimed: boolean }, steps: readonly { id: string }[] = TUTORIAL_STEPS): boolean {
  return s.status === 'active' && steps[s.step]?.id === 'done' && s.practiced === true && s.claimed === false;
}

// Screens where the tutorial never draws (setup, the parent area and the Parent PIN screens). The tutorial is only for the player's own screens.
const HIDDEN_ROUTES = ['/welcome', '/first-pet', '/parent', '/dashboard', '/parent-security'];

export function isTutorialRouteAllowed(pathname: string): boolean {
  return !HIDDEN_ROUTES.some((route) => pathname === route || pathname.startsWith(`${route}/`));
}

// Which wording a step uses for this player.
export function stepTextKey(step: TutorialStep, who: { child: boolean; egg: boolean }): StringKey {
  if (who.egg && step.eggText) return step.eggText;
  if (who.child && step.childText) return step.childText;
  return step.text;
}

// True when the step should not wait for a target (an Egg has no care buttons or Play button).
export function stepHasNoTarget(step: TutorialStep, who: { egg: boolean }): boolean {
  return step.target === null || (!!step.eggAware && who.egg && !step.eggTarget);
}

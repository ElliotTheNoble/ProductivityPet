import type { StringKey } from '@/i18n';

// The first-time tutorial: a short guided tour across the real screens. Pure data and small pure helpers (no storage, no React).
//
// Each step belongs to ONE route and points at ONE control (a "target", see @/utils/tutorial-targets.ts):
//  - kind 'tap'  : the player taps the glowing control; a hotspot over it performs the same navigation as the real control (`tapTo`), and the
//                  tutorial moves on when the route really changes to that screen. The real control's own action never runs (so a
//                  control that could change pet data is never triggered by the tutorial).
//  - kind 'info' : the control is only shown and explained; the player taps Next. Next may also navigate (`nextTo`), so the tour moves between screens
//                  without extra "tap Home" steps.
// `eggAware` steps behave differently for an Egg (it has no care buttons yet): no target is looked for and the Egg wording is used.

export type TutorialTargetId =
  | 'pet'
  | 'care-row'
  | 'play-button'
  | 'tab-tasks'
  | 'tab-rooms'
  | 'tab-stats'
  | 'tasks-area'
  | 'rooms-grid'
  | 'games-grid'
  | 'shop-banner'
  | 'stats-main';

export type TutorialStep = {
  id: string;
  route: string;
  target: TutorialTargetId | null;
  kind: 'tap' | 'info';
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
  // The highlighted area is never taller than this fraction of the window (a whole page of cards would leave no room for the message).
  maxHeightFraction?: number;
};

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  { id: 'welcome', route: '/', target: 'pet', kind: 'info', title: 'tutWelcomeTitle', text: 'tutWelcomeText', eggText: 'tutWelcomeEgg' },
  { id: 'care', route: '/', target: 'care-row', kind: 'info', title: 'tutCareTitle', text: 'tutCareText', eggText: 'tutCareEgg', eggAware: true },
  { id: 'tasks-tab', route: '/', target: 'tab-tasks', kind: 'tap', tapTo: '/tasks', tapMode: 'replace', title: 'tutTasksTabTitle', text: 'tutTasksTabText' },
  { id: 'tasks', route: '/tasks', target: 'tasks-area', kind: 'info', title: 'tutTasksTitle', text: 'tutTasksText', childText: 'tutTasksChild' },
  { id: 'rooms-tab', route: '/tasks', target: 'tab-rooms', kind: 'tap', tapTo: '/rooms', tapMode: 'replace', title: 'tutRoomsTabTitle', text: 'tutRoomsTabText' },
  { id: 'rooms', route: '/rooms', target: 'rooms-grid', kind: 'info', nextTo: '/', title: 'tutRoomsTitle', text: 'tutRoomsText', maxHeightFraction: 0.45 },
  { id: 'play', route: '/', target: 'play-button', kind: 'tap', tapTo: '/mini-games', tapMode: 'push', title: 'tutPlayTitle', text: 'tutPlayText', eggText: 'tutPlayEgg', eggAware: true },
  { id: 'games', route: '/mini-games', target: 'games-grid', kind: 'info', nextTo: '/shop', title: 'tutGamesTitle', text: 'tutGamesText', eggText: 'tutGamesEgg', maxHeightFraction: 0.5 },
  { id: 'shop', route: '/shop', target: 'shop-banner', kind: 'info', title: 'tutShopTitle', text: 'tutShopText' },
  { id: 'stats-tab', route: '/shop', target: 'tab-stats', kind: 'tap', tapTo: '/stats', tapMode: 'replace', title: 'tutStatsTabTitle', text: 'tutStatsTabText' },
  { id: 'stats', route: '/stats', target: 'stats-main', kind: 'info', nextTo: '/', title: 'tutStatsTitle', text: 'tutStatsText' },
  { id: 'done', route: '/', target: null, kind: 'info', title: 'tutDoneTitle', text: 'tutDoneText' },
];

export const TUTORIAL_LENGTH = TUTORIAL_STEPS.length;

export function clampStepIndex(index: unknown): number {
  const n = typeof index === 'number' && Number.isFinite(index) ? Math.floor(index) : 0;
  return Math.min(TUTORIAL_LENGTH - 1, Math.max(0, n));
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
  return step.target === null || (!!step.eggAware && who.egg);
}

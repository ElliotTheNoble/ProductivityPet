import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import {
  MAIN_PROFILE_ID,
  ensureProfilesReady,
  getActiveProfileId,
  getProfileGeneration,
  isProfileReleased,
  registerProfileStore,
  scopedKey,
  trackOperation,
  writeScoped,
} from '@/utils/profiles';
import { PARENT_TUTORIAL_LENGTH, PARENT_TUTORIAL_STEPS, clampParentStepIndex, resolveParentStepIndex } from '@/utils/parent-tutorial-steps';

// The parent tutorial's saved progress (Phase 13h-1: the foundation; nothing draws it yet).
//
// TWO small records, both in the PARENT'S OWN profile (Main), both separate from the player tutorial's record and from everything else:
//   `parentTutorial`        the progress: status, step (with its permanent id) and whether the automatic offer was dismissed;
//   `parentTutorialOrigin`  the ELIGIBILITY marker: was this family set up from nothing AFTER this feature existed ('new-setup'), or did it already exist
//                           when it was first looked at ('existing')?
// They hold no PIN, recovery code, name, child data, task, balance or any other secret: only the words, numbers and dates described here. Nothing in this
// file reads or writes the household, tasks, the wallet, the Parent PIN or the player tutorial, and nothing here can pay a Paw Token (it never touches the
// tutorial reward engine).
//
// status:
//   'none'      - not started (no record, or only a note that the offer was dismissed);
//   'active'    - being taken (with `step`, so a restart resumes it);
//   'completed' - finished;
//   'skipped'   - skipped.
//
// WHO IS OFFERED THE TOUR (a gentle, dismissible offer, drawn later): only a family whose origin is 'new-setup', whose tour has not started, and whose offer has
// not been dismissed. The origin does NOT depend on when a child was created. It is decided ONCE, the first time the family is looked at (observeFamilySetup):
// a household with no parent profile, no child record and no Parent PIN at that moment is a genuinely new setup; anything else already existed. An existing family,
// a family that has never been looked at, and a record that cannot be read are never offered anything (the safe answer). Dismissing the offer only stops the
// OFFER: Replay (startParentTutorial) is always possible, for every parent, whatever the origin or the status.
//
// WHERE IT MAY RUN: only the parent's own profile (Main). Under any other profile every action here does nothing and nothing is written. The later UI also has to
// check parentTutorialContextAllowed (family mode, Main, and an OPEN parent area with a PIN) before showing anything.

const PROGRESS_KEY_NAME = 'parentTutorial';
const ORIGIN_KEY_NAME = 'parentTutorialOrigin';

export type ParentTutorialStatus = 'none' | 'active' | 'completed' | 'skipped';
export type ParentTutorialState = { status: ParentTutorialStatus; step: number };
export type ParentTutorialOrigin = 'new-setup' | 'existing';

// What the first look at a family needs to know (three yes/no answers; nothing else is read or kept).
export type FamilySetupSnapshot = { hasParentProfile: boolean; hasChildRecord: boolean; hasPin: boolean };

// A genuinely new setup is a household that has nothing yet: no parent profile, no child record, no Parent PIN. Anything else already existed.
export function classifyFamilySetup(snapshot: FamilySetupSnapshot): ParentTutorialOrigin {
  return !snapshot.hasParentProfile && !snapshot.hasChildRecord && !snapshot.hasPin ? 'new-setup' : 'existing';
}

// The ONE place that says whether the parent tutorial may be SHOWN: family mode, the parent's own profile, and an open (unlocked) parent area with a Parent PIN.
// (The later overlay is also mounted inside the Parent Gate, so a locked area never renders it; this is the second, independent check.)
export function parentTutorialContextAllowed(context: { familyModeEnabled: boolean; activeProfileId: string; accessState: string; hasPin: boolean }): boolean {
  return context.familyModeEnabled === true && context.activeProfileId === MAIN_PROFILE_ID && context.accessState === 'unlocked' && context.hasPin === true;
}

const NONE: ParentTutorialState = { status: 'none', step: 0 };

let state: ParentTutorialState = NONE;
let offerDismissedAt: string | null = null;
let origin: ParentTutorialOrigin | null = null;
let loaded = false;
let loadPromise: Promise<ParentTutorialState> | null = null;
const listeners = new Set<() => void>();

export type ParentTutorialSnapshot = ParentTutorialState & { loaded: boolean; origin: ParentTutorialOrigin | null; offerDismissed: boolean; offerAvailable: boolean };

function isMain(): boolean {
  return !isProfileReleased() && getActiveProfileId() === MAIN_PROFILE_ID;
}

function offerIsAvailable(): boolean {
  return loaded && origin === 'new-setup' && state.status === 'none' && offerDismissedAt === null;
}

// What React reads: ONE immutable object, replaced on every change (the hook must return what useSyncExternalStore hands it).
let snapshot: ParentTutorialSnapshot = { ...NONE, loaded: false, origin: null, offerDismissed: false, offerAvailable: false };

function notify(): void {
  snapshot = { status: state.status, step: state.step, loaded, origin, offerDismissed: offerDismissedAt !== null, offerAvailable: offerIsAvailable() };
  listeners.forEach((listener) => listener());
}

function normalizeProgress(raw: unknown): { state: ParentTutorialState; dismissedAt: string | null } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return null;
  if (r.status !== 'none' && r.status !== 'active' && r.status !== 'completed' && r.status !== 'skipped') return null;
  const dismissedAt = typeof r.offerDismissedAt === 'string' && r.offerDismissedAt.length > 0 ? r.offerDismissedAt : null;
  return { state: { status: r.status, step: resolveParentStepIndex({ step: r.step, stepId: r.stepId }) }, dismissedAt };
}

function normalizeOrigin(raw: unknown): ParentTutorialOrigin | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) return null;
  return r.origin === 'new-setup' || r.origin === 'existing' ? r.origin : null;
}

function saveProgress(next: ParentTutorialState, dismissedAt: string | null = offerDismissedAt): void {
  state = next;
  offerDismissedAt = dismissedAt;
  notify();
  try {
    void writeScoped(
      scopedKey(PROGRESS_KEY_NAME),
      JSON.stringify({
        version: 1,
        status: next.status,
        step: next.step,
        stepId: PARENT_TUTORIAL_STEPS[next.step]?.id ?? null,
        ...(dismissedAt ? { offerDismissedAt: dismissedAt } : {}),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch {
    // no profile is open right now: the in-memory state still works for this session
  }
}

async function readJson(key: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // unreadable = nothing known (never an offer, never a crash)
  }
}

async function load(): Promise<ParentTutorialState> {
  await ensureProfilesReady();
  const generation = getProfileGeneration();
  let progressKey: string;
  let originKey: string;
  try {
    progressKey = scopedKey(PROGRESS_KEY_NAME);
    originKey = scopedKey(ORIGIN_KEY_NAME);
  } catch {
    loadPromise = null; // no profile is open (the picker is showing): nothing is read, and the next call tries again
    return state;
  }
  // Only the parent's own profile has these records. Another profile reads nothing and writes nothing.
  const main = getActiveProfileId() === MAIN_PROFILE_ID;
  const progress = main ? normalizeProgress(await readJson(progressKey)) : null;
  const storedOrigin = main ? normalizeOrigin(await readJson(originKey)) : null;
  if (generation !== getProfileGeneration()) {
    loadPromise = null; // the profile changed while reading: this answer belongs to the one that was left
    return load();
  }
  loaded = true;
  state = progress?.state ?? NONE;
  offerDismissedAt = progress?.dismissedAt ?? null;
  origin = storedOrigin;
  notify();
  return state;
}

// Reads this profile's records (once per profile session). Starts nothing and offers nothing by itself.
export function ensureParentTutorial(): Promise<ParentTutorialState> {
  if (loaded) return Promise.resolve(state);
  if (!loadPromise) loadPromise = trackOperation(load());
  return loadPromise;
}

export function getParentTutorial(): ParentTutorialState {
  return state;
}

export function getParentTutorialOrigin(): ParentTutorialOrigin | null {
  return origin;
}

// Should the gentle "Take a quick tour?" offer be drawn right now? (False while loading, for existing families, once started or dismissed, and outside Main.)
export function isParentTutorialOfferAvailable(): boolean {
  return offerIsAvailable();
}

export function subscribeToParentTutorial(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ParentTutorialSnapshot {
  return snapshot;
}

export function useParentTutorial(): ParentTutorialSnapshot {
  return useSyncExternalStore(subscribeToParentTutorial, getSnapshot, getSnapshot);
}

// ---- the eligibility marker ----

// The first look at a family decides whether it is a genuinely new setup. Decided ONCE and then kept: a later look never changes it (a family that was 'existing' never
// becomes new, and a new setup stays new until the tour is started, finished, skipped or the offer is dismissed). Returns the origin, or null outside Main.
// FAILS CLOSED: the answer is only used once it has reached storage. If the marker cannot be saved nothing is remembered and nothing is offered (null); the next first look then
// sees whatever the family has become (which is 'existing'): the safe side.
export async function observeFamilySetup(familySnapshot: FamilySetupSnapshot): Promise<ParentTutorialOrigin | null> {
  await ensureParentTutorial();
  if (!isMain()) return null;
  if (origin !== null) return origin;
  const decided = classifyFamilySetup(familySnapshot);
  let saved = false;
  try {
    saved = await writeScoped(scopedKey(ORIGIN_KEY_NAME), JSON.stringify({ version: 1, origin: decided, observedAt: new Date().toISOString() }));
  } catch {
    saved = false;
  }
  if (!saved || !isMain()) return null;
  if (origin !== null) return origin; // another look decided while this one was saving
  origin = decided;
  notify();
  return decided;
}

// ---- actions (each changes only the parent tutorial's own records, and only in the parent's own profile) ----

// Replay, and accepting the offer: step one. Always possible for a parent, whatever the origin, the status or an earlier dismissal. Never pays or unlocks anything.
export async function startParentTutorial(): Promise<boolean> {
  await ensureParentTutorial();
  if (!isMain()) return false;
  saveProgress({ status: 'active', step: 0 });
  return true;
}

// "Not now" on the offer: stops the OFFER only (Replay is untouched). Only meaningful before the tour has started.
export async function dismissParentTutorialOffer(): Promise<boolean> {
  await ensureParentTutorial();
  if (!isMain() || state.status !== 'none') return false;
  if (offerDismissedAt === null) saveProgress(state, new Date().toISOString());
  return true;
}

export function goToParentTutorialStep(step: number): void {
  if (!loaded || !isMain() || state.status !== 'active') return;
  saveProgress({ status: 'active', step: clampParentStepIndex(step) });
}

export function nextParentTutorialStep(): void {
  if (!loaded || !isMain() || state.status !== 'active') return;
  if (state.step >= PARENT_TUTORIAL_LENGTH - 1) finishParentTutorial();
  else saveProgress({ status: 'active', step: state.step + 1 });
}

export function previousParentTutorialStep(): void {
  if (!loaded || !isMain() || state.status !== 'active') return;
  saveProgress({ status: 'active', step: Math.max(0, state.step - 1) });
}

export function skipParentTutorial(): void {
  if (!loaded || !isMain() || state.status !== 'active') return;
  saveProgress({ status: 'skipped', step: state.step });
}

export function finishParentTutorial(): void {
  if (!loaded || !isMain() || state.status !== 'active') return;
  saveProgress({ status: 'completed', step: PARENT_TUTORIAL_LENGTH - 1 });
}

// A profile switch (or leaving the profile) forgets what was read; the next profile reads its own.
registerProfileStore({
  name: 'parent-tutorial',
  reset: () => {
    state = NONE;
    offerDismissedAt = null;
    origin = null;
    loaded = false;
    loadPromise = null;
    notify();
  },
});

// Tests only.
export function resetParentTutorialForTests(): void {
  state = NONE;
  offerDismissedAt = null;
  origin = null;
  loaded = false;
  loadPromise = null;
  notify();
}

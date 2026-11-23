import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { ensureOnboardingLoaded } from '@/utils/onboarding';
import {
  MAIN_PROFILE_ID,
  ensureProfilesReady,
  getActiveProfileId,
  getProfileGeneration,
  getProfilesStatus,
  registerProfileStore,
  scopedKey,
  subscribeToActiveProfile,
  trackOperation,
  writeScoped,
} from '@/utils/profiles';
import { TUTORIAL_LENGTH, TUTORIAL_STEPS, clampStepIndex, resolveStepIndex } from '@/utils/tutorial-steps';

// The first-time tutorial's saved progress. It lives in ITS OWN storage record, one per profile (the main player's record uses the original key style,
// each child has a separate one), and never reads or writes pets, tasks, Paw Tokens, shop items, rewards or any other progress.
//
// status:
//   'none'      - no record yet (the tutorial has never been offered to this profile);
//   'active'    - being taken (with `step`, so an app restart resumes it);
//   'completed' - finished;
//   'skipped'   - skipped.
//
// Who gets it automatically (once, when there is no record yet):
//   - the main player, only on a genuinely NEW install (the onboarding record says so) once the welcome flow is finished. Someone who already had
//     data when this feature arrived is never started automatically;
//   - a child profile created AFTER this feature first ran on the device (existing children, such as Sarah and Billy, are never interrupted).
// Everyone can replay it from Pet Care & Alerts (no Parent PIN: only this record changes).

const TUTORIAL_KEY_NAME = 'tutorial'; // belongs to the active profile (see @/utils/profiles.ts)
const EPOCH_KEY = '@ProductivityPet:tutorialEpoch'; // device level: when this feature first ran here (children created later are "new")

export type TutorialStatus = 'none' | 'active' | 'completed' | 'skipped';
export type TutorialState = { status: TutorialStatus; step: number };
// (the practice flag is kept beside the state, not in it: see `practiced` below)

const NONE: TutorialState = { status: 'none', step: 0 };

let state: TutorialState = NONE;
let loaded = false;
// Phase 13g-2: has this profile finished the tutorial's pretend practice task? Saved in the same per-profile record, survives refreshes and profile switches, is never cleared by a
// replay, and is only ever set by completing the practice (skipping it never sets it). A missing or damaged value means "not practiced". Nothing here pays or unlocks anything by itself.
let practiced = false;
let loadPromise: Promise<TutorialState> | null = null;
// True when a stored record was found (or one was written): the automatic offer is then never made again.
let decided = false;
const listeners = new Set<() => void>();

// What React reads: ONE immutable object, replaced on every change. (The hook must return what useSyncExternalStore hands it, not read the module's
// variables itself: the React Compiler treats those as constants and would keep showing the first values.)
let snapshot: TutorialState & { loaded: boolean; practiced: boolean } = { ...NONE, loaded: false, practiced: false };

function notify(): void {
  snapshot = { status: state.status, step: state.step, loaded, practiced };
  listeners.forEach((listener) => listener());
}

function normalize(raw: unknown): TutorialState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.status !== 'active' && r.status !== 'completed' && r.status !== 'skipped') return null;
  // Version 2 records carry the step's permanent id; older ones (a position only) are read through the original 12-step tour. See resolveStepIndex.
  return { status: r.status, step: resolveStepIndex({ step: r.step, stepId: r.stepId }) };
}

function save(next: TutorialState): void {
  state = next;
  decided = true;
  notify();
  try {
    void writeScoped(scopedKey(TUTORIAL_KEY_NAME), JSON.stringify({ version: 2, ...next, practiced, stepId: TUTORIAL_STEPS[next.step]?.id ?? null, updatedAt: new Date().toISOString() }));
  } catch {
    // no profile is active right now: the in-memory state still works for this session
  }
}

async function deviceEpoch(): Promise<string> {
  try {
    const stored = await AsyncStorage.getItem(EPOCH_KEY);
    if (stored) return stored;
  } catch {
    // fall through: a device whose storage can't be read is treated as "now", so nobody is interrupted
  }
  const now = new Date().toISOString();
  try {
    await AsyncStorage.setItem(EPOCH_KEY, now);
  } catch {
    // ignored: the next start tries again
  }
  return now;
}

// Whether a profile with no record should be offered the tutorial now.
async function shouldOffer(epoch?: string): Promise<boolean> {
  const profileId = getActiveProfileId();
  if (profileId === MAIN_PROFILE_ID) {
    const onboarding = await ensureOnboardingLoaded();
    return onboarding.fresh === true && (onboarding.status === 'completed' || onboarding.status === 'skipped');
  }
  const record = getProfilesStatus().profiles.find((p) => p.id === profileId);
  return !!record && record.kind === 'child' && !!epoch && record.createdAt > epoch;
}

async function load(): Promise<TutorialState> {
  await ensureProfilesReady();
  // The device-level start marker is written the FIRST time this feature runs here (whichever profile is open), so every child that already exists
  // is older than it and is never interrupted, and every child created afterwards is newer.
  const epoch = await deviceEpoch();
  let stored: TutorialState | null = null;
  let storedPracticed = false;
  let key: string | null = null;
  const generation = getProfileGeneration();
  try {
    key = scopedKey(TUTORIAL_KEY_NAME);
  } catch {
    // No profile is active right now (the picker is showing): nothing is read, and the next call tries again.
    loadPromise = null;
    return state;
  }
  try {
    const raw = await AsyncStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : null;
    stored = raw ? normalize(parsed) : null;
    storedPracticed = !!stored && (parsed as { practiced?: unknown }).practiced === true;
  } catch {
    stored = null;
    storedPracticed = false;
  }
  if (generation !== getProfileGeneration()) {
    // The profile changed while this was reading: this answer belongs to the one that was left, so read again for the one that is active now.
    loadPromise = null;
    return load();
  }
  loaded = true;
  if (stored) {
    state = stored;
    practiced = storedPracticed;
    decided = true;
    notify();
    return state;
  }
  state = NONE;
  practiced = false;
  decided = false;
  try {
    if (key && (await shouldOffer(epoch))) save({ status: 'active', step: 0 });
  } catch {
    // never block the app over the tutorial
  }
  notify();
  return state;
}

// Reads this profile's record (once per profile session) and, if it has none and qualifies, starts the tutorial.
export function ensureTutorial(): Promise<TutorialState> {
  if (loaded) return Promise.resolve(state);
  if (!loadPromise) loadPromise = trackOperation(load());
  return loadPromise;
}

// Called when something the automatic offer depends on changes (the welcome flow finished): offers the tutorial if it now qualifies. Does nothing once a
// record exists, so it can never restart a finished or skipped tutorial.
export async function reconsiderTutorialOffer(): Promise<void> {
  await ensureTutorial();
  if (decided || state.status !== 'none') return;
  try {
    if (await shouldOffer(await deviceEpoch())) save({ status: 'active', step: 0 });
  } catch {
    // ignored
  }
}

export function getTutorial(): TutorialState {
  return state;
}

export function subscribeToTutorial(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): TutorialState & { loaded: boolean; practiced: boolean } {
  return snapshot;
}

export function useTutorial(): TutorialState & { loaded: boolean; practiced: boolean } {
  return useSyncExternalStore(subscribeToTutorial, getSnapshot, getSnapshot);
}

// ---- actions (each changes only this tutorial record) ----

// Replay (Pet Care & Alerts) and the automatic start: step one, nothing else touched.
export function startTutorial(): void {
  save({ status: 'active', step: 0 });
}

export function goToTutorialStep(step: number): void {
  if (state.status !== 'active') return;
  save({ status: 'active', step: clampStepIndex(step) });
}

export function nextTutorialStep(): void {
  if (state.status !== 'active') return;
  if (state.step >= TUTORIAL_LENGTH - 1) finishTutorial();
  else save({ status: 'active', step: state.step + 1 });
}

// The pretend practice task was completed (adult: checked off; child: "approved" by the pretend parent). Saves ONLY the tutorial record. Nothing is paid.
export function completeTutorialPractice(): void {
  if (state.status !== 'active' || practiced) return;
  practiced = true;
  save(state);
}

// Has this profile completed the practice? (false until it has, and while the record is not loaded)
export function hasPracticedTutorial(): boolean {
  return practiced;
}

export function previousTutorialStep(): void {
  if (state.status !== 'active') return;
  save({ status: 'active', step: Math.max(0, state.step - 1) });
}

export function skipTutorial(): void {
  if (state.status !== 'active') return;
  save({ status: 'skipped', step: state.step });
}

export function finishTutorial(): void {
  if (state.status !== 'active') return;
  save({ status: 'completed', step: TUTORIAL_LENGTH - 1 });
}

// Profile switching: forget this profile's record (the next profile reads its own).
registerProfileStore({
  name: 'tutorial',
  reset: () => {
    state = NONE;
    practiced = false;
    loaded = false;
    decided = false;
    loadPromise = null;
    notify();
  },
});

// Tests only.
export function resetTutorialForTests(): void {
  state = NONE;
  practiced = false;
  loaded = false;
  decided = false;
  loadPromise = null;
  notify();
}

// A profile switch (or the first profile becoming active) clears the record above; once the new profile is in place, read ITS record. Without this the
// tutorial would stay "not loaded" after the family picker or a shell change had reset it.
subscribeToActiveProfile(() => {
  void ensureTutorial();
});

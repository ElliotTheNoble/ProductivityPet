import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import {
  DEFAULT_POOP_SETTINGS,
  UNKNOWN_POOP_RULES,
  isValidPoopHours,
  normalizePoopSettings,
  rulesForPoopSettings,
  type PoopRules,
  type PoopSettings,
} from '@/utils/pet-poop-rules';
import { MAIN_PROFILE_ID, captureProfileOwner, ensureProfilesReady, getActiveProfileId, isProfileOwner, isProfileReleased, registerProfileStore, scopedKey, trackOperation, writeScoped } from '@/utils/profiles';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Where the poop settings live, who may change them, and how they become the rules the scheduler uses.
//
//  - An ADULT profile (an independent player, and the main profile) keeps its own settings in its own profile-scoped record (`poopSettings`), like the alert settings. No record = poop
//    ON and Automatic: every existing profile behaves exactly as before.
//  - A CHILD profile's setting belongs to the PARENT: it lives in the household (ChildSettings.poop, see @/utils/household.ts), which only a verified Parent PIN session can change. A
//    child's own storage is never read for it and never written to for it: savePoopSettings refuses in a child's profile, so a child can neither change it nor override it.
//  - Anything that cannot be read safely (the household is still loading, unreadable, lists the child twice or not at all, or no profile is open) is "unknown": no NEW poop is made for
//    that moment. It is never read as Automatic, because a parent may have turned poop off.
export type PoopSource = { rules: PoopRules; changedAt?: string };

const KEY_NAME = 'poopSettings';
const UNKNOWN_SOURCE: PoopSource = { rules: UNKNOWN_POOP_RULES };

let local: PoopSettings | null = null;
const listeners = new Set<(s: PoopSettings) => void>();

function isChildProfile(profileId: string): boolean {
  return FAMILY_MODE_ENABLED && profileId !== MAIN_PROFILE_ID;
}

// This profile's own settings (adults). Read once per profile session, then kept in memory.
export function getPoopSettings(): Promise<PoopSettings> {
  if (local) return Promise.resolve(local);
  return trackOperation(readLocal());
}

async function readLocal(): Promise<PoopSettings> {
  if (local) return local;
  const owner = captureProfileOwner();
  let loaded: PoopSettings = { ...DEFAULT_POOP_SETTINGS };
  try {
    await ensureProfilesReady();
    const stored = await AsyncStorage.getItem(scopedKey(KEY_NAME));
    if (stored) loaded = normalizePoopSettings(JSON.parse(stored));
  } catch {
    loaded = { ...DEFAULT_POOP_SETTINGS }; // unreadable: the default (poop on, Automatic) is what an adult has always had
  }
  if (isProfileOwner(owner)) local = loaded;
  return loaded;
}

export function subscribeToPoopSettings(listener: (s: PoopSettings) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export type SavePoopSettingsResult = { ok: true; settings: PoopSettings } | { ok: false; reason: 'not-allowed' | 'invalid' | 'storage' | 'stale' };

// Whether the open profile may change its own poop settings: everyone with Family Mode off, the main profile, never a child.
export function mayChangeOwnPoopSettings(profileId: string = getActiveProfileId()): boolean {
  if (isProfileReleased()) return false;
  return !isChildProfile(profileId);
}

// Changes this (adult) profile's own settings. Only what changes the poop rules counts as a change (on/off, Automatic/Custom, and the hours while in Custom): then `changedAt` is
// set, the new settings are saved, and the pets get a fresh schedule (applied by the next poop check, which is started right away). Saving the same thing again changes nothing.
// A child's profile is refused.
export function savePoopSettings(patch: Partial<Pick<PoopSettings, 'enabled' | 'mode' | 'intervalHours'>>): Promise<SavePoopSettingsResult> {
  return trackOperation(doSave(patch));
}

async function doSave(patch: Partial<Pick<PoopSettings, 'enabled' | 'mode' | 'intervalHours'>>): Promise<SavePoopSettingsResult> {
  const owner = captureProfileOwner();
  const profileId = getActiveProfileId();
  if (!mayChangeOwnPoopSettings(profileId)) return { ok: false, reason: 'not-allowed' };
  if (patch.intervalHours !== undefined && !isValidPoopHours(patch.intervalHours)) return { ok: false, reason: 'invalid' };
  if (patch.mode !== undefined && patch.mode !== 'automatic' && patch.mode !== 'custom') return { ok: false, reason: 'invalid' };
  const current = await readLocal();
  if (!isProfileOwner(owner)) return { ok: false, reason: 'stale' };
  const merged = normalizePoopSettings({ ...current, ...patch });
  const same = merged.enabled === current.enabled && merged.mode === current.mode && (merged.mode !== 'custom' || merged.intervalHours === current.intervalHours);
  if (same) return { ok: true, settings: current };
  // The change time is what tells a profile its pets need a fresh schedule, so it must differ from the one before even for two changes in the same millisecond.
  const previousMs = current.changedAt ? new Date(current.changedAt).getTime() : Number.NEGATIVE_INFINITY;
  const next: PoopSettings = { ...merged, changedAt: new Date(Math.max(Date.now(), previousMs + 1)).toISOString() };
  const key = scopedKey(KEY_NAME); // fixed now: this can only be written into the profile that is open
  const saved = await writeScoped(key, JSON.stringify(next));
  if (!isProfileOwner(owner)) return { ok: false, reason: 'stale' };
  if (!saved) return { ok: false, reason: 'storage' }; // nothing changed in memory either: the old settings stay
  local = next;
  listeners.forEach((l) => l(next));
  // the new schedule is applied before anything is checked for being overdue
  try {
    void (require('@/utils/pet-poop-check') as typeof import('@/utils/pet-poop-check')).runPoopCheck().catch(() => undefined);
  } catch {
    // the next scheduled check does it
  }
  return { ok: true, settings: next };
}

// ---- the rules in force ----

// What is in memory now (no waiting). Used where a screen needs an answer at once (a clean-up tap); anything not loaded yet is "unknown".
export function poopSourceNow(profileId: string = getActiveProfileId()): PoopSource {
  if (!FAMILY_MODE_ENABLED) return local ? { rules: rulesForPoopSettings(local), ...(local.changedAt ? { changedAt: local.changedAt } : {}) } : UNKNOWN_SOURCE;
  if (isProfileReleased()) return UNKNOWN_SOURCE;
  if (profileId === MAIN_PROFILE_ID) return local ? { rules: rulesForPoopSettings(local), ...(local.changedAt ? { changedAt: local.changedAt } : {}) } : UNKNOWN_SOURCE;
  try {
    const household = require('@/utils/household') as typeof import('@/utils/household');
    const current = household.peekHousehold();
    const info = household.getHouseholdIntegrity();
    if (!current || info.loadFailed || info.duplicateChildIds.includes(profileId)) return UNKNOWN_SOURCE;
    const child = current.children.find((c) => c.id === profileId);
    if (!child || household.isChildArchived(child)) return UNKNOWN_SOURCE;
    const settings = child.settings.poop ?? DEFAULT_POOP_SETTINGS;
    return { rules: rulesForPoopSettings(settings), ...(child.settings.poop?.changedAt ? { changedAt: child.settings.poop.changedAt } : {}) };
  } catch {
    return UNKNOWN_SOURCE;
  }
}

// The same answer after what it depends on has been read (a child's setting lives in the household).
export async function ensurePoopSource(profileId: string = getActiveProfileId()): Promise<PoopSource> {
  if (isProfileReleased()) return UNKNOWN_SOURCE;
  if (isChildProfile(profileId)) {
    try {
      await (require('@/utils/household') as typeof import('@/utils/household')).ensureHouseholdLoaded();
    } catch {
      return UNKNOWN_SOURCE;
    }
  } else {
    await getPoopSettings();
  }
  return poopSourceNow(profileId);
}

registerProfileStore({
  name: 'pet-poop-settings',
  reset: () => {
    local = null;
  },
});

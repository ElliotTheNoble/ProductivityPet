import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { ensureHouseholdLoaded, getHouseholdIntegrity, hasAnyChildRecord } from '@/utils/household';
import { getParentAccess, hasPinVerifier } from '@/utils/parent-gate';
import { observeFamilySetup, type ParentTutorialOrigin } from '@/utils/parent-tutorial';
import { MAIN_PROFILE_ID, getActiveProfileId, isProfileReleased } from '@/utils/profiles';

// The FIRST LOOK at a family (Phase 13h-2): decides, once, whether it is a genuinely new setup (see observeFamilySetup in @/utils/parent-tutorial.ts).
//
// WHEN: the moment the parent's own profile (Main) is open in family mode, which is before the first-time setup can begin (the setup is done FROM Main: the parent profile, then the
// Parent PIN, then the first child). Looked at then, an empty household (no parent profile, no child record, no Parent PIN) is a new setup. A family that already has any of them
// is 'existing', whenever the feature first meets it. After the first look the answer is kept, so adding another child later never turns an existing family into a new one.
//
// FAILS CLOSED: nothing is decided unless everything it depends on could be read: family mode on, Main open, the household read without a failure (an unreadable or duplicate-id
// household counts as "has children"), and the Parent PIN's state known. Anything else, and a marker that cannot be saved, leaves no marker and no automatic offer.
// It reads the household and the PIN's PRESENCE only (never the PIN, a code or any secret), and it changes nothing but the one marker record.
export async function observeNewFamilyIfFirstLook(): Promise<ParentTutorialOrigin | null> {
  try {
    if (!FAMILY_MODE_ENABLED || isProfileReleased() || getActiveProfileId() !== MAIN_PROFILE_ID) return null;
    if (!hasPinVerifier()) return null; // the Parent PIN checker is not ready: the PIN's presence is unknown
    const household = await ensureHouseholdLoaded();
    const integrity = getHouseholdIntegrity();
    if (integrity.loadFailed) return null; // the household could not be read: unknown
    const access = await getParentAccess();
    if (access.state === 'checking') return null;
    const hasPin = access.state !== 'unprotected'; // 'unprotected' = no PIN exists; every other state means one does
    if (isProfileReleased() || getActiveProfileId() !== MAIN_PROFILE_ID) return null; // the profile changed while reading
    return await observeFamilySetup({ hasParentProfile: !!household.parent, hasChildRecord: hasAnyChildRecord(household, integrity), hasPin });
  } catch {
    return null;
  }
}

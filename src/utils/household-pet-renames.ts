import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { acknowledgePetRename, ensureHouseholdLoaded, getHouseholdIntegrity, isChildArchived, peekHousehold, subscribeToHousehold } from '@/utils/household';
import { syncPetAlerts } from '@/utils/pet-alerts';
import { applyParentRename } from '@/utils/pet-family';
import { MAIN_PROFILE_ID, getActiveProfileId, isProfileReleased } from '@/utils/profiles';

// Applying the renames a parent asked for.
//
// Why the CHILD's profile applies them: a profile's pets are part of that profile's own storage and are held in memory only while the profile is open (a change
// made from outside would be overwritten by the open profile's next save, or race with it). The household, which the parent changes, is device level. So a
// parent's rename is ONE saved change in the household (a request, see PetRenameRequest in @/utils/household.ts) and the child's own session then applies it
// to the child's own pet, with the same persistence as every other pet change, and clears exactly that request. This is the same design as collecting approved
// rewards (see @/utils/household-rewards.ts).
//
// What can go wrong, and why nothing is lost:
//  - a newer name: a request is only applied if the pet's name was not set LATER than the request (applyParentRename); otherwise the child's name simply stays and
//    the request is cleared, with no notice to anyone;
//  - a request cancelled or replaced while this runs: the household is read again right before each request is applied, and only a request still there under its
//    exact id is applied (a cancel that arrives after the pet's own save has begun is too late for that one request: the name is applied, and the request cleared);
//  - a failed save: the name goes back (only if nothing newer was set meanwhile), the request stays, and it is tried again (on the next household change or the next time this profile opens);
//  - an interrupted profile switch: nothing is written once the active profile is not the child it was started for;
//  - a restart or a repeat: applying the same request again changes nothing, and clearing a request that is already gone is harmless;
//  - a missing pet: the request is cleared;
//  - only the active CHILD of the household applies anything, and only that child's own requests. Main, an archived child, an unknown profile, an unreadable
//    household and two records sharing an id apply nothing. The child is not told anything when a parent's rename arrives.

let chain: Promise<unknown> = Promise.resolve();

// Applies every waiting rename of the child who is playing right now. Resolves to the number of pets whose name was changed.
export function applyPendingPetRenames(): Promise<number> {
  const run = async (): Promise<number> => {
    if (!FAMILY_MODE_ENABLED) return 0;
    if (isProfileReleased()) return 0;
    const profileId = getActiveProfileId();
    if (profileId === MAIN_PROFILE_ID) return 0;
    const household = await ensureHouseholdLoaded();
    const integrity = getHouseholdIntegrity();
    if (integrity.loadFailed || integrity.duplicateChildIds.includes(profileId)) return 0;
    const child = household.children.find((c) => c.id === profileId);
    if (!child || isChildArchived(child)) return 0;
    let changed = 0;
    // Oldest first, so that if one pet somehow has two requests the newest is the one that stays.
    const waiting = [...(child.petRenames ?? [])].sort((a, b) => (a.requestedAt < b.requestedAt ? -1 : a.requestedAt > b.requestedAt ? 1 : 0));
    for (const request of waiting) {
      if (getActiveProfileId() !== profileId || isProfileReleased()) break; // the child left while this ran: nothing is written into another profile
      // The latest word of the household, read RIGHT before this request is applied (the list above may be a moment old): a request a parent cancelled, or replaced with
      // another (another id), since then is skipped. Only a request that is still there with exactly this id is applied, as it stands now.
      const latest = peekHousehold()?.children.find((c) => c.id === profileId)?.petRenames?.find((r) => r.id === request.id);
      if (!latest) continue;
      const outcome = await applyParentRename(latest.petId, latest.name, latest.requestedAt);
      if (outcome === 'failed' || outcome === 'stale') continue; // nothing was changed; the request stays for the next try
      if (outcome === 'applied') changed += 1;
      // applied, superseded by a newer name, or the pet is gone: this request is dealt with. Only this exact request is cleared.
      await acknowledgePetRename(profileId, request.id);
    }
    if (changed > 0) void syncPetAlerts(); // alerts already scheduled carry the old name
    return changed;
  };
  const next = chain.then(run, run);
  chain = next.catch(() => 0);
  return next.catch(() => 0);
}

// Keeps applying while the app is open: once now and after every household change (a parent asking while the child's session is open somewhere else, a reload...).
// Returns the stop function.
export function startHouseholdPetRenames(): () => void {
  if (!FAMILY_MODE_ENABLED) return () => undefined;
  void applyPendingPetRenames();
  return subscribeToHousehold(() => {
    void applyPendingPetRenames();
  });
}

import { useEffect, useState } from 'react';

import { FAMILY_MODE_ENABLED } from '@/utils/dev-flags';
import { MAIN_PROFILE_ID, getActiveProfileId, isProfileReleased } from '@/utils/profiles';

// Who may RENAME an existing pet.
//
//  - Family Mode off (every real user today): everyone, exactly as before.
//  - The main profile (an adult's, or a parent's own pets): always. A parent never loses the right to rename.
//  - A child's profile: whatever the parent chose for that child ("Child can rename their pets", see ChildSettings.canRenamePets in @/utils/household.ts),
//    which is ON unless the parent turned it off. Anything unknown fails CLOSED: a household that is still loading, unreadable, has two children with the same
//    id, or has no such child counts as "not allowed" for that moment, so a failed read can never let a rename through that a parent switched off.
//
// This only covers RENAMING. Giving a pet its first name (when it is adopted, or the first pet of a new profile) is not a rename and is never limited by it.
export type RenameAccess = 'allowed' | 'off' | 'unknown';

// Reads what is in memory now (the household loads in the background): see ensureRenameAccess for the version that waits for it.
export function renameAccessNow(profileId: string = getActiveProfileId()): RenameAccess {
  if (!FAMILY_MODE_ENABLED) return 'allowed';
  if (isProfileReleased()) return 'unknown'; // nobody is open: nothing may be renamed for anyone
  if (profileId === MAIN_PROFILE_ID) return 'allowed';
  try {
    const household = require('@/utils/household') as typeof import('@/utils/household');
    const current = household.peekHousehold();
    const info = household.getHouseholdIntegrity();
    if (!current || info.loadFailed || info.duplicateChildIds.includes(profileId)) return 'unknown';
    const child = current.children.find((c) => c.id === profileId);
    if (!child) return 'unknown';
    return child.settings.canRenamePets === false ? 'off' : 'allowed';
  } catch {
    return 'unknown';
  }
}

// The same answer after the household has been read (a child's setting lives there). Used by renamePet itself, so the rule holds whatever screen asks.
export async function ensureRenameAccess(profileId: string = getActiveProfileId()): Promise<RenameAccess> {
  if (FAMILY_MODE_ENABLED && !isProfileReleased() && profileId !== MAIN_PROFILE_ID) {
    try {
      await (require('@/utils/household') as typeof import('@/utils/household')).ensureHouseholdLoaded();
    } catch {
      return 'unknown';
    }
  }
  return renameAccessNow(profileId);
}

// For screens: the answer for the open profile, kept current (the parent can change it, and the household can load after the screen opens).
export function useRenameAccess(): RenameAccess {
  const [access, setAccess] = useState<RenameAccess>(() => renameAccessNow());
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      if (!cancelled) setAccess(renameAccessNow());
    };
    refresh();
    let off = () => {};
    if (FAMILY_MODE_ENABLED) {
      try {
        const household = require('@/utils/household') as typeof import('@/utils/household');
        household.ensureHouseholdLoaded().then(refresh, refresh);
        off = household.subscribeToHousehold(refresh);
      } catch {
        // stays as it is: unknown
      }
    }
    return () => {
      cancelled = true;
      off();
    };
  }, []);
  return access;
}

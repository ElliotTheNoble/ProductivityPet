import { useEffect } from 'react';

import { useActiveProfileId } from '@/hooks/use-active-profile';
import { observeNewFamilyIfFirstLook } from '@/utils/parent-tutorial-observer';

// Draws nothing. Mounted by the family-mode shell (src/app/_layout.tsx) once a profile has been chosen: whenever the parent's own profile (Main) is open it makes the one-time
// first look at the family (see @/utils/parent-tutorial-observer.ts). A child profile does nothing.
export function ParentTutorialObserver() {
  const profileId = useActiveProfileId();
  useEffect(() => {
    void observeNewFamilyIfFirstLook();
  }, [profileId]);
  return null;
}

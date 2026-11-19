import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';

import { usePetFamily } from '@/hooks/use-pet-family';
import { isStarterChoiceOpen } from '@/utils/pet-family';
import { useOnboarding } from '@/utils/onboarding';
import { isTutorialRouteAllowed } from '@/utils/tutorial-steps';

export const FIRST_PET_ROUTE = '/first-pet';

// For a profile that has not yet chosen its first pet (see isStarterChoiceOpen): sends it to the "Choose your first pet" screen on its way into the game, and
// returns true while that is needed, so the app shell draws NOTHING of the game (no header, pet bar or screen) in the meantime: the starter egg can never be
// seen, tapped or grown (no task can be completed) before the choice is made. It waits for the welcome flow to be finished (never during it), leaves the parent
// area and the welcome screens alone, and is always false for every profile whose family is not offered the choice: an existing profile is never held or sent anywhere.
export function useFirstPetGate(): boolean {
  const pathname = usePathname();
  const router = useRouter();
  const onboarding = useOnboarding();
  const family = usePetFamily();
  const waiting = !onboarding || onboarding.status === 'pending';
  const mustChoose = !waiting && isStarterChoiceOpen(family) && pathname !== FIRST_PET_ROUTE && isTutorialRouteAllowed(pathname);
  useEffect(() => {
    if (mustChoose) router.replace(FIRST_PET_ROUTE as never); // typed routes are generated when the app starts
  }, [mustChoose, router]);
  return mustChoose;
}

// The same thing as a component that draws nothing (used by the tests).
export function FirstPetGate() {
  useFirstPetGate();
  return null;
}

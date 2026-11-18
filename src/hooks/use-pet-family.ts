import { useEffect, useState } from 'react';

import {
  ensureFamilyLoaded,
  getSelectedPet,
  peekFamily,
  subscribeToFamily,
  type FamilyState,
} from '@/utils/pet-family';
import { DEFAULT_SPECIES, speciesOf, type SpeciesId } from '@/utils/pet-species';

// React access to the pet family (every pet plus the shared wallet). Returns
// null only until the saved family has loaded, then stays live: it updates
// when a pet is adopted, switched, changes health, or is resurrected.
export function usePetFamily(): FamilyState | null {
  const [family, setFamily] = useState<FamilyState | null>(() => peekFamily());
  useEffect(() => {
    let cancelled = false;
    ensureFamilyLoaded()
      .then((loaded) => {
        if (!cancelled) setFamily(peekFamily() ?? loaded);
      })
      .catch(() => {});
    const off = subscribeToFamily(setFamily);
    return () => {
      cancelled = true;
      off();
    };
  }, []);
  return family;
}

// The id of the currently selected pet (null until loaded). Screens that
// load per-pet data once (like the worn hat and bow) re-load it when this
// changes.
export function useSelectedPetId(): string | null {
  const family = usePetFamily();
  return family ? family.selectedPetId : null;
}

// The animal of the currently selected pet (the kitty until the family has loaded, and for every pet saved before species existed).
export function useSelectedSpecies(): SpeciesId {
  const family = usePetFamily();
  return family ? speciesOf(getSelectedPet(family)) : DEFAULT_SPECIES;
}

// Like useSelectedSpecies, but it only LOOKS: it never asks for the family to be loaded or created (usePetFamily does, which saves a first family on a profile that has none).
// For small display-only pictures that appear on screens which must not touch saved pet data (the mood pictures on the Tasks tab). It shows the kitty until the family
// has been loaded by the app itself (which happens when the app starts), then follows the selected pet live.
export function usePassiveSelectedSpecies(): SpeciesId {
  const read = (family: FamilyState | null): SpeciesId => (family ? speciesOf(getSelectedPet(family)) : DEFAULT_SPECIES);
  const [species, setSpecies] = useState<SpeciesId>(() => read(peekFamily()));
  useEffect(() => {
    setSpecies(read(peekFamily()));
    const off = subscribeToFamily((family) => setSpecies(read(family)));
    // the first load does not announce itself, so until the family is there look again now and then (reading only)
    const timer = peekFamily() ? null : setInterval(() => {
      if (peekFamily()) {
        setSpecies(read(peekFamily()));
        if (timer) clearInterval(timer);
      }
    }, 400);
    return () => {
      off();
      if (timer) clearInterval(timer);
    };
  }, []);
  return species;
}

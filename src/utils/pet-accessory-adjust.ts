import type { AccessoryArt } from '@/utils/pet-accessories';
import type { AccessoryPlacement } from '@/utils/pet-accessory-placement';
import { PROFILE_STAGES, type ProfileStage, type ProfileTuning } from '@/utils/pet-accessory-profiles';
import { resolveAccessoryPlacement } from '@/utils/pet-accessory-resolve';
import { SPECIES_IDS, type SpeciesId } from '@/utils/pet-species';

// DEVELOPMENT ONLY (used by the accessory preview's editor; nothing in the real game reads it). The editor never replaces the app's own placement: it takes the placement the app
// WOULD use (resolveAccessoryPlacement) and applies a small "adjustment" on top, so the preview always uses the same positioning calculation as the real screens.
//
// An adjustment (Delta) is what the player changed, in units that are easy to type:
//   dx, dy   how far it moved, in % of the pet's width (what you SEE: 1 = one percent of the pet's width to the right / down)
//   size     100 = unchanged; 110 = ten percent bigger (grows around its own centre)
//   rot      degrees added, clockwise positive
//   sx, sy   horizontal / vertical stretch, 100 = unchanged (independent of each other and of size)
// A category adjustment (all Hats / Bows of one pet at one stage) is applied first, then the accessory's own adjustment on top, so one hat can differ from the others.

export type Delta = { dx: number; dy: number; size: number; rot: number; sx: number; sy: number };
export const ZERO_DELTA: Delta = { dx: 0, dy: 0, size: 100, rot: 0, sx: 100, sy: 100 };
export type Category = 'Hats' | 'Bows';
export const CATEGORIES: readonly Category[] = ['Hats', 'Bows'];
export const DELTA_FIELDS = ['dx', 'dy', 'size', 'rot', 'sx', 'sy'] as const;

export type AdjustmentStore = {
  v: 1;
  /** "species:stage:Category" -> adjustment for every accessory of that category */
  categories: Record<string, Delta>;
  /** "species:stage:accessoryId" -> adjustment for that accessory only */
  accessories: Record<string, Delta>;
  /** "species:stage" -> the head/neck anchor nudges (the existing anchor controls) */
  tunings: Record<string, ProfileTuning>;
};
export const EMPTY_STORE: AdjustmentStore = { v: 1, categories: {}, accessories: {}, tunings: {} };

export const categoryKey = (species: SpeciesId, stage: string, category: Category) => `${species}:${stage}:${category}`;
export const accessoryKey = (species: SpeciesId, stage: string, id: string) => `${species}:${stage}:${id}`;
export const tuningKey = (species: SpeciesId, stage: string) => `${species}:${stage}`;

export function categoryOf(art: AccessoryArt): Category {
  return art.slot === 'headHat' ? 'Hats' : 'Bows';
}

const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;
const num = (s: string | undefined) => (s === undefined ? 0 : parseFloat(s));
export const isZeroDelta = (d: Delta | undefined) => !d || DELTA_FIELDS.every((f) => d[f] === ZERO_DELTA[f]);
const deltaOrZero = (d: Delta | undefined): Delta => ({ ...ZERO_DELTA, ...d });

/** the placement with one adjustment applied (the size grows around the accessory's own centre; marginLeft counts twice in the horizontal centring, so a visible shift is doubled) */
export function applyDelta(placement: AccessoryPlacement, aspect: number, delta: Delta | undefined): AccessoryPlacement {
  if (isZeroDelta(delta)) return placement;
  const d = deltaOrZero(delta);
  const width = num(placement.width);
  const width2 = width * (d.size / 100);
  const marginTop = num(placement.marginTop) + d.dy - (width2 - width) / aspect / 2;
  const marginLeft = num(placement.marginLeft) + 2 * d.dx;
  const rotate = num(placement.rotate) + d.rot;
  const scaleX = (placement.scaleX ?? 1) * (d.sx / 100);
  const scaleY = (placement.scaleY ?? 1) * (d.sy / 100);
  const out: AccessoryPlacement = { width: `${round(width2, 4)}%`, marginTop: `${round(marginTop, 4)}%` };
  if (placement.marginLeft !== undefined || marginLeft !== 0) out.marginLeft = `${round(marginLeft, 4)}%`;
  if (placement.rotate !== undefined || rotate !== 0) out.rotate = `${round(rotate, 3)}deg`;
  if (placement.scaleX !== undefined || scaleX !== 1) out.scaleX = round(scaleX, 4);
  if (placement.scaleY !== undefined || scaleY !== 1) out.scaleY = round(scaleY, 4);
  return out;
}

/** the app's own placement for this accessory with the saved category and individual adjustments applied (the kitty is the reference and is never adjusted) */
export function adjustedPlacement(store: AdjustmentStore, species: SpeciesId, stage: ProfileStage, id: string, art: AccessoryArt, base: AccessoryPlacement): AccessoryPlacement {
  if (species === 'cat') return base;
  const aspect = art.cropWidth / art.cropHeight;
  const withCategory = applyDelta(base, aspect, store.categories[categoryKey(species, stage, categoryOf(art))]);
  return applyDelta(withCategory, aspect, store.accessories[accessoryKey(species, stage, id)]);
}

export function setDelta(store: AdjustmentStore, scope: 'categories' | 'accessories', key: string, delta: Delta): AdjustmentStore {
  const next = { ...store[scope] };
  if (isZeroDelta(delta)) delete next[key];
  else next[key] = { ...ZERO_DELTA, ...delta };
  return { ...store, [scope]: next };
}

export function setTuning(store: AdjustmentStore, key: string, tuning: ProfileTuning): AdjustmentStore {
  const tunings = { ...store.tunings };
  if (Object.keys(tuning).length === 0) delete tunings[key];
  else tunings[key] = tuning;
  return { ...store, tunings };
}

export type ExportedPlacement = { width: number; marginTop: number; marginLeft: number; rotate: number; scaleX: number; scaleY: number };

/** a placement as plain numbers (percent of the pet's width, degrees, stretch factors) */
export function placementNumbers(p: AccessoryPlacement): ExportedPlacement {
  return { width: num(p.width), marginTop: num(p.marginTop), marginLeft: num(p.marginLeft), rotate: num(p.rotate), scaleX: p.scaleX ?? 1, scaleY: p.scaleY ?? 1 };
}

const BASE_NOTE = 'position = marginTop/marginLeft and size = width, all in % of the pet box width (as in pet-accessory-placement.ts); rotate in degrees, clockwise positive; scaleX/scaleY are the independent horizontal/vertical stretch. final = the app placement with the category adjustment, then the accessory adjustment, applied.';

type Entry = { species: SpeciesId; stage: ProfileStage; id: string; category: Category; categoryAdjustment: Delta | null; accessoryAdjustment: Delta | null; base: ExportedPlacement; final: ExportedPlacement };

/** one accessory's full, exact configuration (the base the app computes, both adjustments, and the final numbers) */
export function exportAccessory(store: AdjustmentStore, species: SpeciesId, stage: ProfileStage, id: string, art: AccessoryArt): Entry | null {
  const tuning = store.tunings[tuningKey(species, stage)];
  const resolved = resolveAccessoryPlacement(species, stage, id, tuning);
  if (!resolved) return null;
  const category = categoryOf(art);
  return {
    species,
    stage,
    id,
    category,
    categoryAdjustment: store.categories[categoryKey(species, stage, category)] ?? null,
    accessoryAdjustment: store.accessories[accessoryKey(species, stage, id)] ?? null,
    base: placementNumbers(resolved.placement),
    final: placementNumbers(adjustedPlacement(store, species, stage, id, art, resolved.placement)),
  };
}

/** every adjustment in the store, for sending in one batch: the category adjustments, the anchor nudges, and the exact final configuration of every accessory they touch */
export function exportAll(store: AdjustmentStore, arts: Record<string, AccessoryArt>): object {
  const accessories: Entry[] = [];
  for (const species of SPECIES_IDS) {
    if (species === 'cat') continue;
    for (const stage of PROFILE_STAGES) {
      for (const id of Object.keys(arts)) {
        const category = categoryOf(arts[id]);
        const touched = store.categories[categoryKey(species, stage, category)] || store.accessories[accessoryKey(species, stage, id)];
        if (!touched) continue;
        const entry = exportAccessory(store, species, stage, id, arts[id]);
        if (entry) accessories.push(entry);
      }
    }
  }
  const categories = Object.entries(store.categories).map(([key, adjustment]) => {
    const [species, stage, category] = key.split(':');
    return { species, stage, category, adjustment };
  });
  const anchorTunings = Object.entries(store.tunings).map(([key, tuning]) => {
    const [species, stage] = key.split(':');
    return { species, stage, nudges: tuning };
  });
  return { format: 'productivitypet-accessory-adjustments', version: 1, note: BASE_NOTE, categories, anchorTunings, accessories };
}

// ---- local saving (the browser's localStorage; every read and write is guarded: it can be missing or blocked) ----

// v2: the first round of adjustments is now part of the app (pet-accessory-final-placements.ts), so the preview starts fresh from those final placements.
export const STORAGE_KEY = 'pp-dev-accessory-adjustments-v2';

const isDelta = (v: unknown): v is Delta => !!v && typeof v === 'object' && DELTA_FIELDS.every((f) => typeof (v as Record<string, unknown>)[f] === 'number' && Number.isFinite((v as Record<string, number>)[f]));

/** a saved store read back safely: anything that is not a well-formed adjustment is dropped */
export function parseStore(text: string | null | undefined): AdjustmentStore {
  if (!text) return EMPTY_STORE;
  try {
    const raw = JSON.parse(text) as Partial<AdjustmentStore>;
    const clean = (rec: unknown): Record<string, Delta> => Object.fromEntries(Object.entries((rec && typeof rec === 'object' ? rec : {}) as Record<string, unknown>).filter(([, v]) => isDelta(v))) as Record<string, Delta>;
    const tunings = Object.fromEntries(
      Object.entries((raw.tunings && typeof raw.tunings === 'object' ? raw.tunings : {}) as Record<string, ProfileTuning>).filter(([, v]) => v && typeof v === 'object' && Object.values(v).every((n) => typeof n === 'number' && Number.isFinite(n)))
    );
    return { v: 1, categories: clean(raw.categories), accessories: clean(raw.accessories), tunings };
  } catch {
    return EMPTY_STORE;
  }
}

export function loadStore(): AdjustmentStore {
  try {
    return parseStore(globalThis.localStorage?.getItem(STORAGE_KEY));
  } catch {
    return EMPTY_STORE;
  }
}

export function saveStore(store: AdjustmentStore): boolean {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(store));
    return !!globalThis.localStorage;
  } catch {
    return false;
  }
}


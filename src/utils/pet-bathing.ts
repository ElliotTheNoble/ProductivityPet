import { RECOVERY_NEED_THRESHOLD } from '@/utils/pet-family-config';
import { consumeWashcloth } from '@/utils/pet-family';
import { loadPetProfileWithNeedsUpdate } from '@/utils/pet-needs';
import { clampNeedValue, savePetProfile, type PetProfile } from '@/utils/pet-profile';

// Bathing — the second Pet Care player ACTION, following the exact same
// shape as Feeding's pure calculation (see src/utils/pet-feeding.ts): its
// own small file, pure and side-effect-free, touching only the one need it
// owns. Keeping each action in its own file is what lets Feeding, Bathing,
// and future actions (playing, etc.) be added independently without any
// of them having to be edited when another one is introduced.
//
// Pure, same as applyFeeding: takes a PetProfile, returns a new one (or
// the exact same reference back when nothing changed) — it doesn't load,
// save, or touch lastUpdatedAt itself. A future Bath button only needs to
// load the current profile, call this, and save the result if it differs
// — no UI, inventory, cost, or reward logic lives here yet.

// How many Cleanliness points one bath restores.
export const BATHE_CLEANLINESS_AMOUNT = 25;

// While a pet is Sick or Critical the bathing mini-game is off (this pet only).
export function isBathingPaused(profile: PetProfile): boolean {
  return profile.lifeState === 'sick' || profile.lifeState === 'critical';
}

// The free, always-available way for a Sick or Critical pet to get its
// Cleanliness back up to the recovery level (50) without the bath: one
// gentle wipe-down adds WIPE_CLEANLINESS_AMOUNT. Like feeding it costs no Paw
// Tokens. Touches Cleanliness only — poop piles, needsBath and everything else
// stay as they are. A no-op for a pet that isn't Sick or Critical.
export const WIPE_CLEANLINESS_AMOUNT = 25;

export function applyGentleWipe(profile: PetProfile): PetProfile {
  if (!isBathingPaused(profile)) return profile;
  // Only a pet that actually needs freshening up (Cleanliness below the recovery threshold) is wiped;
  // otherwise nothing changes and no washcloth is consumed (see gentleWipePet).
  if (profile.cleanliness >= RECOVERY_NEED_THRESHOLD) return profile;
  const next = clampNeedValue(profile.cleanliness + WIPE_CLEANLINESS_AMOUNT);
  if (next === profile.cleanliness) return profile;
  return { ...profile, cleanliness: next };
}

// `expectedPetId` is the pet the wipe-down session was started with: if the
// selected pet has changed since (the player switched pets mid-session), nothing
// is awarded.
export async function gentleWipePet(now: Date = new Date(), expectedPetId?: string): Promise<PetProfile> {
  const profile = await loadPetProfileWithNeedsUpdate(now);
  if (expectedPetId !== undefined && profile.petId !== expectedPetId) return profile;
  const wiped = applyGentleWipe(profile);
  if (wiped !== profile) {
    // A completed wipe-down uses up one Gentle Washcloth (never on cancel). Without one
    // nothing is awarded — the Bathroom doesn't offer the mini-game without a washcloth.
    if (!profile.petId || !consumeWashcloth(profile.petId).ok) return profile;
    savePetProfile(wiped);
  }
  return wiped;
}

// Increases Cleanliness by BATHE_CLEANLINESS_AMOUNT, clamped so it never
// exceeds 100. Touches Cleanliness only — Hunger, Happiness, Energy, Paw
// Tokens, isSleeping, isSick, poopPiles, adoptionDate, and lastUpdatedAt
// all pass through unchanged.
export function applyBathing(profile: PetProfile): PetProfile {
  const nextCleanliness = clampNeedValue(profile.cleanliness + BATHE_CLEANLINESS_AMOUNT);
  if (nextCleanliness === profile.cleanliness) return profile;
  return { ...profile, cleanliness: nextCleanliness };
}

// The persistent version of bathing — what a future Bath button actually
// calls. Follows the exact same shape as feedPet() (see pet-feeding.ts):
// loads the current profile through loadPetProfileWithNeedsUpdate (see
// pet-needs.ts) FIRST, so any real elapsed time — including bedtime
// boundaries crossed — is caught up and (if changed) already saved before
// applyBathing ever runs. That ordering matters for the same reason it
// does for feeding: bathing a stale, pre-decay Cleanliness value instead
// of the real current one would effectively let the elapsed window get
// "spent" by the bathe action instead of by actual decay.
//
// applyBathing itself never reads or writes lastUpdatedAt and doesn't
// depend on elapsed time (it's a flat +25, not a rate), so calling it
// after the needs-update load can't cause any decay to be lost or
// double-counted — it only ever changes Cleanliness.
//
// Only saves when Cleanliness actually changed (i.e. wasn't already 100)
// — mirrors feedPet()'s own "same reference back = skip the save"
// convention. savePetProfile stamps lastUpdatedAt to the current time on
// this save, same as every other save in the app; every other field,
// including adoptionDate, Hunger, Happiness, Energy, Paw Tokens,
// isSleeping, isSick, and poopPiles, is preserved exactly as
// loadPetProfileWithNeedsUpdate left it.
export async function bathePet(now: Date = new Date()): Promise<PetProfile> {
  const profile = await loadPetProfileWithNeedsUpdate(now);
  const bathed = applyBathing(profile);
  if (bathed !== profile) {
    savePetProfile(bathed);
  }
  return bathed;
}

// How long (in ms) Kitty keeps showing her final Dry pose after a real
// bath finishes, before reverting to her normal picture. Shared by
// @/components/pet-placeholder.tsx (Home) and @/components/room-pet.tsx
// (the Bathroom) so both compare elapsed time against this exact same
// window — see PetProfile.lastBathCompletedAt's own comment in
// @/utils/pet-profile.ts. Was 30 seconds (30_000), then 30 minutes; now 60 seconds:
// the pet is still "drying" for a minute (clean picture, no worn accessories, no
// trying on or equipping in the Shop), then its normal picture comes back. Only the
// look changes: Cleanliness, needsBath and the bath's other benefits are untouched.
export const BATH_DRY_HOLD_MS = 60 * 1000;

// Simple explanation: true if Kitty should still be showing her final Dry
// picture right now, because she finished a real bath less than
// BATH_DRY_HOLD_MS ago.
// Pure function of a stored timestamp and the current time — never a
// running timer itself, so it gives the right answer immediately after an
// app restart or navigating back to a screen, exactly like
// isShowingHatchIntro's own elapsed-time check in pet-placeholder.tsx.
// '' (never bathed, or bathed before this field existed) always reads as
// false.
export function isShowingBathDryHold(lastBathCompletedAt: string | undefined, now: Date = new Date()): boolean {
  if (!lastBathCompletedAt) return false;
  const completedAtMs = new Date(lastBathCompletedAt).getTime();
  if (Number.isNaN(completedAtMs)) return false;
  const elapsedMs = now.getTime() - completedAtMs;
  return elapsedMs >= 0 && elapsedMs < BATH_DRY_HOLD_MS;
}

// The real "a full bath just finished" event — what the Bathroom's
// animated Soap→Rinse→Dry sequence (@/components/room-detail-screen.tsx)
// calls the moment it reaches its last Dry frame. Deliberately separate
// from applyBathing/bathePet above (which only ever add a flat +25 top-up,
// e.g. for a future quicker partial action) — finishing the REAL sequence
// restores Cleanliness all the way to 100, same as a proper bath actually
// should, and ALSO clears needsBath (bathePet/applyBathing never touch
// needsBath at all — see its own comment in @/utils/pet-profile.ts) and
// stamps lastBathCompletedAt so the final Dry picture keeps showing for
// BATH_DRY_HOLD_MS afterward. Same load-first-then-save shape as every
// other persistent pet-care action in this app (loadPetProfileWithNeedsUpdate
// first, so real elapsed decay is caught up and saved before this runs),
// but — unlike bathePet — always saves, since lastBathCompletedAt always
// changes even on the rare occasion Cleanliness/needsBath already happened
// to be at their finished values.
export async function completeBathing(now: Date = new Date()): Promise<PetProfile> {
  const profile = await loadPetProfileWithNeedsUpdate(now);
  // Bathing is paused while the pet is Sick or Critical (a Gentle Wipe-Down
  // below is used instead), so a bath can never complete for it.
  if (isBathingPaused(profile)) return profile;
  const completed: PetProfile = {
    ...profile,
    cleanliness: clampNeedValue(100),
    needsBath: false,
    lastBathCompletedAt: now.toISOString(),
  };
  savePetProfile(completed);
  return completed;
}

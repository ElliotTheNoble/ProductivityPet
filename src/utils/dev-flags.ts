import type { AccessoryPlacement } from '@/utils/pet-accessory-placement';

// Family mode (shared-device child profiles, the family picker and the parent PIN). OFF for every user, and it CANNOT be on
// in a production build. It is on in exactly two situations:
//  1. A DEVELOPMENT build: it needs __DEV__ AND the environment variable EXPO_PUBLIC_FAMILY_MODE=1 at the moment the development server
//     starts, for example (PowerShell):
//       $env:EXPO_PUBLIC_FAMILY_MODE='1'; npx expo start
//  2. The PROFESSOR DEMO build (the "demo" and "demo-ios" profiles in eas.json, see docs/PROFESSOR-DEMO.md): it needs BOTH
//     EXPO_PUBLIC_FAMILY_MODE=1 AND EXPO_PUBLIC_FAMILY_DEMO=1. Only those two profiles set them; the "production", "preview" and
//     "development" profiles never do, and a test (tests/professor-demo-config.test.ts) fails if they ever did. The two values are written
//     into the app when it is built, so a normal install can never switch it on.
//  EXPO_PUBLIC_FAMILY_MODE alone, or EXPO_PUBLIC_FAMILY_DEMO alone, in a release build does nothing.
// While it is off nothing in the app changes: no PIN checker is registered, the parent area is open exactly as it always was,
// the Parent PIN screens render nothing, and the native authentication / secure-storage modules are never loaded. Do NOT make
// it true for real users until BUG-072 (care warnings and notifications for inactive children) and the real-device checks
// listed in FEATURE-088 and FEATURE-089 are done. On the web it only ever selects the in-memory development preview (see
// @/utils/parent-auth-preview.ts); the web has no secure storage, so family mode is never supported there for real users.
export const FAMILY_MODE_ENABLED: boolean =
  (__DEV__ || process.env.EXPO_PUBLIC_FAMILY_DEMO === '1') && process.env.EXPO_PUBLIC_FAMILY_MODE === '1';

// The PROFESSOR DEMO ON THE WEB only: the Parent PIN is kept in the browser's own storage (see @/utils/parent-auth-web-demo.ts) and is labelled
// "demo only" everywhere it is shown, because a browser has no secure storage. It needs Family Mode AND the demo value, so a normal build (and the
// phone apps, which never read it) can never use it. A web build with Family Mode on that is not a development build can only be the demo (see
// FAMILY_MODE_ENABLED above), so on the web "Family Mode is on" always comes with a Parent PIN of one kind or the other.
export const WEB_DEMO_PIN: boolean = FAMILY_MODE_ENABLED && process.env.EXPO_PUBLIC_FAMILY_DEMO === '1';

// Every gameplay test control below (free tokens, unowned hats, growth without tasks, forced sickness, stage and hatch previews)
// is switched OFF whenever family mode is on, even in a development build, so a child profile can never be given
// an advantage by a leftover test button or helper. With family mode off (every real user today) each flag keeps the value it has
// always had.
export const GAMEPLAY_CHEATS_ALLOWED: boolean = !FAMILY_MODE_ENABLED;

// Temporary development/testing flags — none of these belong in a real
// release build. Each one is meant to be flipped to false (or this file
// deleted and its imports removed) once the thing it unblocks is done.
// Keeping them in one small, obviously-named file makes them easy to find
// and remove later, instead of scattering `true`/`false` constants across
// unrelated modules.

// When true, @/utils/pet-equipment.ts's equipAccessory() skips its normal
// "must already own this item" check — letting any Pet Accessory be
// equipped for visual testing without actually purchasing it first. This
// exists so hat placements (see @/utils/pet-accessories.ts) can be tuned
// on the real Baby pet without spending Paw Tokens on every hat first.
//
// What this flag does NOT do, by design:
// - It never writes to the real owned-items record (@/utils/shop-inventory.ts)
//   — equipping this way does not mark anything as purchased/owned.
// - It never touches Paw Tokens — no purchase call is made at all.
// - It does not change what "✓ Owned" means anywhere in the Shop.
// Turn this back to false (or delete this flag and the `if` that reads
// it in pet-equipment.ts, plus the dev-only Shop button that uses it in
// shop-screen.tsx) once all hat placements are tuned.
export const DEV_ALLOW_UNOWNED_ACCESSORY_EQUIP: boolean = GAMEPLAY_CHEATS_ALLOWED;

// Read by pet-placeholder.tsx ONLY while DEV_ALLOW_UNOWNED_ACCESSORY_EQUIP
// is true, and ONLY for a headHat item that has no placementOverrides of
// its own yet — so an untuned hat shows up somewhere on the Baby pet
// (using the approved Cat-Ear Beanie placement as a rough starting point)
// instead of staying invisible, making it possible to actually see what
// needs tuning. Purely a render-time fallback: it is never written into
// PET_ACCESSORY_ART, never becomes a real placementOverride, and an item
// that does have its own override always uses that instead, never this.
// Once DEV_ALLOW_UNOWNED_ACCESSORY_EQUIP goes back to false, this stops
// being read at all and untuned hats simply go back to rendering nothing,
// same as before this fallback existed. Delete alongside that flag.
export const DEV_UNTUNED_HEADHAT_FALLBACK_PLACEMENT: AccessoryPlacement = {
  width: '76%',
  marginTop: '13%',
  marginLeft: '4%',
  rotate: '2deg',
};

// When true, @/utils/pet-growth.ts's getGrowthEligibility() skips the
// completed-task-count requirement (30 tasks for Baby -> Young, 40 for
// Young -> Adult) — so a paid growth upgrade can be tested without
// actually completing that many real tasks first.
//
// What this flag does NOT do, by design:
// - It never skips or discounts the Paw Token cost — growPet() still
//   charges the real 500/1,000 tokens and still fails with
//   'insufficient-funds' if the profile doesn't have enough.
// - It never writes paidStageIndex itself or bypasses growPet()'s own
//   serialized read-check-spend-write cycle — a bypassed-eligibility grow
//   is otherwise a completely normal, fully-charged upgrade.
// Turn this back to false (or delete this flag and the check that reads
// it in pet-growth.ts) once Baby -> Young -> Adult has been tested.
export const DEV_BYPASS_GROWTH_TASK_REQUIREMENT: boolean = GAMEPLAY_CHEATS_ALLOWED;

// When true, shows a TEMPORARY "Dev: +1,500 Paw Tokens" button on Home
// (next to the growth test control — see handleDevAddTestTokens in
// src/app/index.tsx) that adds DEV_TEST_PAW_TOKEN_GRANT_AMOUNT tokens
// directly to the real saved Pet Profile, purely so the paid Baby->Young
// (500) and Young->Adult (1,000) growth upgrades can both be tested
// without having actually earned that many tokens through real task/
// appointment completions first.
//
// What this flag does NOT do, by design:
// - It does not change REGULAR_TASK_REWARD/IMPORTANT_TASK_REWARD/
//   APPOINTMENT_REWARD in @/utils/paw-tokens.ts, or anything about how
//   real Paw Tokens are normally earned.
// - It does not change any Shop item price or any growth cost.
// - It is not shown to, or usable by, anyone unless this flag is true —
//   it's an explicit, visible test button, not a silent/automatic grant.
// Turn this back to false (or delete this flag, DEV_TEST_PAW_TOKEN_GRANT_AMOUNT,
// and the button + handler in src/app/index.tsx) once growth testing is done.
export const DEV_ENABLE_TEST_PAW_TOKEN_GRANT: boolean = GAMEPLAY_CHEATS_ALLOWED;
export const DEV_TEST_PAW_TOKEN_GRANT_AMOUNT = 1500;

// When true, shows a TEMPORARY "Dev: Pet Stage Preview" control on Home
// that lets any pet stage (Egg/Hatchling/Baby/Young/Adult) be shown on the
// main pet image + its accessory placement, for visual testing — e.g.
// checking a hat's placement on Baby without needing to actually reach
// Baby through real (or dev-bypassed) progression first.
//
// What this flag does NOT do, by design:
// - It never writes to the real saved Pet Profile — completedTaskCount
//   (derived from real tasks) and paidStageIndex are completely untouched,
//   so no real progression is gained, lost, or skipped.
// - It never calls growPet() or spends/refunds Paw Tokens.
// - It never changes what Pet Progress (Home) or the Stats page's own
//   stage math shows — both keep reflecting the real saved progression
//   exactly as before, regardless of what's being previewed.
// - It is purely local React state (src/app/index.tsx) — never persisted,
//   so a page reload (or its own "Reset to actual stage" button) always
//   returns to the real rendered stage.
// Turn this back to false (or delete this flag and the control + state in
// src/app/index.tsx) once stage/accessory-placement testing is done.
export const DEV_ENABLE_STAGE_PREVIEW: boolean = GAMEPLAY_CHEATS_ALLOWED;

// When true, shows a TEMPORARY "Dev: Dirty Kitty testing" card on Home
// with buttons that write directly to the real saved Pet Profile: set
// Cleanliness to exactly DEV_DIRTY_TEST_CLEANLINESS_VALUE (20, the dirty
// threshold itself — see DIRTY_CLEANLINESS_THRESHOLD in
// @/utils/pet-needs.ts), restore Cleanliness to 100, add/clear poop piles
// (including specific sizes and a "fast-forward" accumulation simulator —
// see @/utils/pet-poop.ts), and reset needsBath — so the Dirty Kitty art
// swap (Living Room + Bathroom), the gradual Happiness/Energy penalty, and
// poop-pile accumulation can all be tested without waiting for real decay
// or real elapsed hours.
//
// What this flag does NOT do, by design:
// - It never touches Hunger, Happiness, Energy, pawTokens, paidStageIndex,
//   or any other field — each button writes only the field(s) it names.
// - Each button is an explicit, visible, user-pressed action — nothing
//   here runs automatically or on a timer.
// - It is not shown to, or usable by, anyone unless this flag is true.
// Turn this back to false (or delete this flag, DEV_DIRTY_TEST_CLEANLINESS_VALUE,
// and the card + handlers in src/app/index.tsx) once dirty-state/poop
// testing is done.
export const DEV_ENABLE_DIRTY_TEST_CONTROLS: boolean = GAMEPLAY_CHEATS_ALLOWED;
export const DEV_DIRTY_TEST_CLEANLINESS_VALUE = 20;

// When true, shows a TEMPORARY "Dev: Preview Hatching Transition" button
// on Home that plays the ~5-second "just hatched" picture-then-fade
// animation (see HATCHLING_INTRO_DURATION_MS in
// @/components/pet-placeholder.tsx) on demand, without waiting for a real
// Egg-to-Hatchling hatch.
//
// What this flag does NOT do, by design:
// - It never writes to the real saved Pet Profile — petProfile.hatchedAt,
//   completedTaskCount, and paidStageIndex are completely untouched, so
//   no real progression (or real hatch record) is gained, lost, or faked.
// - It is purely local React state (src/app/index.tsx) — never
//   persisted, so a page reload always clears the preview.
// - It forces the pet shown to Hatchling only while the preview is
//   active, separately from (and without touching) the regular Pet Stage
//   Preview (DEV_ENABLE_STAGE_PREVIEW above).
// Turn this back to false (or delete this flag and the button + state in
// src/app/index.tsx) once the hatching transition has been tested.
export const DEV_ENABLE_HATCH_INTRO_PREVIEW: boolean = GAMEPLAY_CHEATS_ALLOWED;


// TEMPORARY, testing only. When true, the Pet Health Alerts page
// (src/components/pet-alerts-screen.tsx) shows developer buttons that set the
// selected pet's needs to 0 and fast-forward its sickness clock, so Sick,
// Critical, death and resurrection can be tried without waiting 24 / 96 hours.
// They go through the normal lifecycle rules (nothing is faked), but they do
// change the selected pet's real saved needs/clock — turn this off for release.
export const DEV_ENABLE_LIFECYCLE_TEST_CONTROLS: boolean = GAMEPLAY_CHEATS_ALLOWED;

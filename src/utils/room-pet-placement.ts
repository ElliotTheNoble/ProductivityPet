import { getArtworkStage, type PetStage } from '@/utils/pet-stage';
import type { RoomSlug } from '@/utils/rooms';

// Centralized, stage-aware configuration for where/how big Kitty renders
// in each of the 5 Room detail pages (Study Room, Gym, Bedroom, Kitchen —
// each with their own dedicated activity sprite sheet, see
// @/utils/room-pet-art.ts — and Bathroom, which instead reuses the same
// shared "normal" pet art every stage already has via
// @/components/pet-placeholder.tsx, since it has no activity sheet of its
// own yet). This config is deliberately keyed by the full RoomSlug (not
// the narrower, sprite-art-only RoomPetSlug) precisely so it covers
// Bathroom too — positioning is a room-level concern independent of which
// art-rendering mechanism @/components/room-pet.tsx picks for that room.
// Previously these were a scattered set of per-room constants
// (ROOM_PET_AREA_OVERRIDE, BEDROOM_WIDE_DESKTOP_*, KITCHEN_*) directly in
// room-detail-screen.tsx — relocated and generalized here into one
// config + one resolver function, with the exact same resulting numbers
// for every room/stage combination that existed before (see
// ROOM_PET_PLACEMENTS below — nothing about Study Room/Gym/Bedroom/
// Kitchen's current on-screen position or size changed by this refactor).
//
// ADJUSTING ONE STAGE IN ONE ROOM: add (or edit) that stage's entry inside
// that one room's own `stageAdjustments` in ROOM_PET_PLACEMENTS below —
// e.g. to make Adult Kitty sit 10px higher in the Kitchen than Kitchen's
// base position, without touching Baby/Young/any other stage or any other
// room:
//
//   kitchen: {
//     ...,
//     stageAdjustments: { Adult: { offsetYPx: 10 } },
//   }
//
// Every stage with no entry (and every room's stageAdjustments is empty
// by default) falls back to that room's own base numbers untouched.

// Optional, additive fine-tuning for one specific growth stage within one
// room. Every field is optional — a stage only needs the ones it actually
// wants to change from the room's base placement.
export type PetStageAdjustment = {
  // Added to the room's total horizontal rightward shift, in px.
  offsetXPx?: number;
  // Shifts Kitty vertically by this many px, positive moving her further
  // UP the screen. Applied as a translateY transform on her box (see
  // resolveRoomPetPlacement), not added to the room's own paddingBottom —
  // paddingBottom can't go negative, so a room with a small base value
  // (e.g. Kitchen's 32px) combined with a stage wanting to move DOWN by
  // more than that would silently fail to move at all if this used
  // padding instead. A transform works the same way regardless of sign,
  // magnitude, or the room's own base paddingBottomPx.
  offsetYPx?: number;
  // Multiplies the room's base widthPercent/maxWidthPx. Omitted (or 1)
  // means "same size as this room's base"; 1.15 means 15% larger, etc.
  // Different growth-stage artwork can have different amounts of
  // transparent padding baked into its own crop (see
  // @/utils/room-pet-art.ts's measured crops) — this is what lets a
  // stage whose art sits smaller/larger within its own crop box be
  // nudged to read as a consistent size without needing a whole separate
  // crop re-measurement.
  scale?: number;
};

export type RoomPetPlacement = {
  // Horizontal anchor for styles.petArea's alignItems in
  // room-detail-screen.tsx. 'center' is the original shared default;
  // 'flex-start' + paddingLeftPercent is what Bedroom uses instead, to
  // sit Kitty near the left-side pillows rather than screen-center.
  horizontalAlign: 'center' | 'flex-start';
  // Only meaningful when horizontalAlign is 'flex-start' — how far in
  // from the left edge, as a PERCENTAGE of the available width (not a
  // fixed px value), so it scales with screen width the same way the
  // rest of this responsive layout does.
  paddingLeftPercent?: number;
  // An unconditional extra rightward nudge in px, applied at every
  // window width (Kitchen's case) — on top of whatever
  // horizontalAlign/paddingLeftPercent already produce.
  shiftRightPx?: number;
  // An EXTRA rightward nudge that only applies once the window is at
  // least this wide (Bedroom's case): the percentage-based inset reads
  // correctly on a half-screen-ish window, but needs an additional fixed
  // push on a genuinely wide full-screen desktop window, where the same
  // percentage translates to a much bigger pixel gap.
  wideDesktop?: { breakpointPx: number; extraShiftRightPx: number };
  // Vertical anchor — styles.petArea's paddingBottom. Larger values move
  // Kitty further up (she's bottom-anchored).
  paddingBottomPx: number;
  // Phone-width windows only (below PHONE_BREAKPOINT_PX): replaces paddingBottomPx, for a
  // room whose floor sits higher up the phone-cropped background (Kitchen).
  phonePaddingBottomPx?: number;
  // Base box size as a percentage of the room's own available width,
  // capped at a px maximum — the same "responsive but not unbounded"
  // sizing every other responsive box in this app already uses. The box
  // stays square (aspectRatio: 1, set once in room-detail-screen.tsx's
  // styles.petBox, not duplicated per room here); RoomPet contain-fits
  // its actual sprite crop inside that box without stretching regardless
  // of the box's size (see @/components/room-pet.tsx).
  widthPercent: number;
  maxWidthPx: number;
  // Optional per-stage fine-tuning — see PetStageAdjustment above. Empty/
  // omitted by default everywhere; only add an entry for a stage that
  // actually needs something different from this room's base numbers.
  stageAdjustments?: Partial<Record<PetStage, PetStageAdjustment>>;
  // Phone-width windows only (below PHONE_BREAKPOINT_PX), non-Egg stages: an extra size factor
  // on top of the stage's own scale. The Gym has no stage scale of its own (Study Room 1.2,
  // Bedroom 1.15, Kitchen/Bathroom bigger boxes), so its kitty looked small on a phone.
  phoneScale?: number;
};

// The single source of truth for every room's pet placement. Study
// Room/Gym use the plain shared defaults this whole system originally
// had; Bedroom and Kitchen carry forward the exact values reached after
// several rounds of manual visual tuning (see room-detail-screen.tsx's
// git history / chat log if these are ever in question) — this refactor
// only changes WHERE those numbers live, not what they resolve to for any
// room/stage combination tested so far (no stageAdjustments are populated
// yet for any room, so every stage currently renders identically to its
// room's base placement).
// Same width the Home screen treats as "narrow" (WIDE_LAYOUT_BREAKPOINT in app/index.tsx).
const PHONE_BREAKPOINT_PX = 700;
// A small rightward bias is kept on phones (Kitchen's rug is on the right) but it must
// never push the pet box past the screen edge.
const PHONE_MAX_SHIFT_RIGHT_PX = 60;

export const ROOM_PET_PLACEMENTS: Record<RoomSlug, RoomPetPlacement> = {
  'study-room': {
    horizontalAlign: 'center',
    paddingBottomPx: 32,
    widthPercent: 55,
    maxWidthPx: 320,
    // All 4 non-Egg stages ~20% bigger, position otherwise untouched (no
    // offsetXPx/offsetYPx on any of them) — this deliberately keeps both
    // anchors Study Room already uses exactly as they were:
    // - Horizontal: horizontalAlign is 'center' (flexbox centering), so a
    //   wider box still grows symmetrically outward from the same
    //   horizontal center — no offsetXPx needed to compensate.
    // - Vertical: paddingBottomPx (32) is unchanged, so the box's BOTTOM
    //   edge — where Kitty's feet/resting point sit — stays exactly
    //   where it was; a taller box only extends upward from that same
    //   anchored bottom (the same mechanism already used for Kitchen's
    //   and Bedroom's own scale adjustments), which is what keeps a
    //   standing/sitting character looking like she grew in place rather
    //   than floating or sinking.
    stageAdjustments: {
      Hatchling: { scale: 1.2 },
      Baby: { scale: 1.2 },
      Young: { scale: 1.2 },
      Adult: { scale: 1.2 },
    },
  },
  gym: {
    horizontalAlign: 'center',
    paddingBottomPx: 32,
    widthPercent: 55,
    maxWidthPx: 320,
    // Same size as the Study Room kitty (its 1.2 stage scale) on phones; desktop / landscape unchanged.
    phoneScale: 1.2,
  },
  bedroom: {
    horizontalAlign: 'flex-start',
    paddingLeftPercent: 18,
    wideDesktop: { breakpointPx: 1000, extraShiftRightPx: 200 },
    paddingBottomPx: 270,
    widthPercent: 55,
    maxWidthPx: 320,
    // All 4 non-Egg stages confirmed to have the correct HORIZONTAL
    // position already (the 18% inset + wideDesktop nudge above, both
    // untouched and still applying identically regardless of stage) — so
    // every stage here only sets offsetYPx (+30, higher/further from the
    // bottom) and scale (1.15, +15%), never offsetXPx. Applied uniformly
    // to all 4 since the request was "all four stages," not any one in
    // particular.
    stageAdjustments: {
      Hatchling: { offsetYPx: 30, scale: 1.15 },
      Baby: { offsetYPx: 30, scale: 1.15 },
      Young: { offsetYPx: 30, scale: 1.15 },
      Adult: { offsetYPx: 30, scale: 1.15 },
    },
  },
  kitchen: {
    horizontalAlign: 'center',
    shiftRightPx: 280,
    paddingBottomPx: 32,
    // On a phone the background is re-framed onto the rug (see _layout.tsx), and the
    // kitty rests on that rug instead of sitting at the very bottom of the screen.
    phonePaddingBottomPx: 48,
    widthPercent: 79,
    maxWidthPx: 460,
    // Hatchling sat too high and too far left relative to Kitchen's base
    // position for the other stages — a negative offsetYPx moves her down
    // (see PetStageAdjustment.offsetYPx above for why this is applied as
    // a transform rather than added to paddingBottom); offsetXPx adds to
    // Kitchen's own rightward shiftRightPx, moving her further right by
    // that same amount (history: 60px -> 120px -> 180px). Size is
    // untouched (no scale).
    //
    // Baby sat too far left as well (independent of Hatchling's own
    // adjustment above — each stage's entry is self-contained) — nudged
    // further right, same offsetXPx mechanism, no vertical/size change
    // (history: 60px -> 120px).
    //
    // Young sat too far left too — nudged right, same mechanism,
    // independent of Hatchling/Baby's own entries (history: 60px ->
    // 120px -> 140px).
    //
    // Adult sat too far left too — nudged right, same mechanism,
    // independent of every other stage's own entry (history: 60px ->
    // 120px, this pass).
    //
    // Egg has no stageAdjustments entry anywhere and always uses the
    // shared Egg art instead (see @/components/room-pet.tsx) — keeps
    // Kitchen's plain base placement exactly as before.
    stageAdjustments: {
      Hatchling: { offsetYPx: -60, offsetXPx: 180 },
      Baby: { offsetXPx: 120 },
      Young: { offsetXPx: 140 },
      Adult: { offsetXPx: 120 },
    },
  },
  // Base position is a starting guess, not yet visually confirmed
  // (this room's background hasn't been tuned against like the other 4
  // were) — centered, with a slightly larger paddingBottomPx than the
  // 32px plain default (Study Room/Gym) as a first guess at sitting her
  // up off the very bottom edge, roughly where a tub's basin might be.
  bathroom: {
    horizontalAlign: 'center',
    paddingBottomPx: 48,
    widthPercent: 50,
    maxWidthPx: 300,
    // All 4 non-Egg stages ~25% bigger, position otherwise untouched (no
    // offsetXPx/offsetYPx) — same reasoning as Study Room's own 20%
    // increase: horizontalAlign is 'center', so a wider box still grows
    // symmetrically from the same horizontal center, and
    // paddingBottomPx (48) is unchanged, so the box's bottom edge — where
    // Kitty's feet/resting point sit — stays exactly where it was; a
    // taller box only extends upward from that same anchored bottom.
    // Egg never reads this (it uses the separate shared Egg art path in
    // @/components/room-pet.tsx, with no stage-adjustment concept at
    // all), so its size/artwork are completely unaffected.
    stageAdjustments: {
      Hatchling: { scale: 1.25 },
      Baby: { scale: 1.25 },
      Young: { scale: 1.25 },
      Adult: { scale: 1.25 },
    },
  },
};

export type ResolvedRoomPetPlacement = {
  areaStyle: {
    paddingBottom: number;
    alignItems: 'center' | 'flex-start';
    paddingLeft?: `${number}%`;
  };
  // Large desktop Bathroom (a stage with bathing tools) only: how far above the bottom edge the tools sit, clear of the bigger pet.
  toolsBottomPx?: number;
  boxStyle: {
    width: `${number}%` | number;
    maxWidth: number;
    marginLeft?: number;
    transform: [{ translateY: number }];
  };
};

// Combines a room's base placement with (if present) the CURRENTLY
// DISPLAYED growth stage's own adjustment, plus the current window width
// (for Bedroom's wide-desktop nudge), into the exact style values
// room-detail-screen.tsx applies to petArea/petBox.
//
// `stage` should be whatever stage is actually being rendered — the real
// rendered stage, or the dev-only Pet Stage Preview override when one is
// active (see @/utils/dev-stage-preview.ts) — room-detail-screen.tsx
// already computes that single `displayedStage` value for the art itself,
// so passing the same value here keeps positioning and artwork always in
// sync, including while previewing. This function only ever READS the
// config above; it never writes anywhere, so previewing a different stage
// through it can't affect real saved growth stage, paid upgrades, Paw
// Tokens, or any other progress.
// Bedroom EGG on a desktop-sized landscape window only (wider than tall, at least 900 wide and 600 tall; phones, portrait and every other stage and room
// are not affected): the egg is bigger and sits on the middle of the mattress instead of toward its left end. Everything is derived from the
// window size, because the bed in the background is drawn at a size that follows the window:
// - size: 42% of the window height (never smaller than the old 320 px box, never more than 480), kept square.
// - horizontal: the egg's centre is 43% of the way across the window, which is the middle of the mattress at common desktop shapes.
// - vertical: the bottom of the box is 25% of the window height above the bottom edge (it was a fixed 270 px, which floated her above the
//   bed on a short window). The box only grows upward from there, and 42% of the height keeps her top clear of the header and the task panel.
const LARGE_DESKTOP_PET_MIN_WIDTH_PX = 1440;
const LARGE_DESKTOP_PET_SCALE = 1.3;
const LARGE_DESKTOP_PET_ROOMS: readonly RoomSlug[] = ['study-room', 'gym', 'bathroom'];
// The Bathroom's bathing tools (and their instruction line) sit above the pet, so a bigger bathroom pet may only grow as far as leaves room for them
// under the header: about 318 px of the window height is kept for the header (96), the tools (about 150), gaps and the pet's own bottom margin.
const BATHROOM_RESERVED_HEIGHT_PX = 318;
const BATHROOM_TOOLS_GAP_PX = 12;
// A phone held sideways (915 x 412 and the like) is too short for the bigger egg, so it keeps its existing placement.

function resolveBasePlacement(
  roomSlug: RoomSlug,
  stage: PetStage,
  windowWidth: number,
  windowHeight?: number
): ResolvedRoomPetPlacement {
  const placement = ROOM_PET_PLACEMENTS[roomSlug];
  // Tuned against each kitty PICTURE, so look it up through the Hatchling/
  // Baby artwork swap (see getArtworkStage in pet-stage.ts).
  const adjustment = placement.stageAdjustments?.[getArtworkStage(stage)];
  const isPhone = windowWidth < PHONE_BREAKPOINT_PX;
  // Large desktop landscape windows only (>= 1440 wide): the pet is bigger in the rooms that have no special placement of their own (Study
  // Room, Gym). Bedroom and Kitchen keep their own numbers, and the Bathroom keeps its size because its tool buttons are laid out around it.
  const largeDesktop =
    windowHeight !== undefined && windowWidth > windowHeight && windowWidth >= LARGE_DESKTOP_PET_MIN_WIDTH_PX && LARGE_DESKTOP_PET_ROOMS.includes(roomSlug);
  // Every growth stage gets the same proportional enlargement (so the pet stays visually consistent as she grows), on top of that stage's own
  // scale. The Bathroom's stages with bathing tools are limited by the window height, see BATHROOM_RESERVED_HEIGHT_PX.
  const stageBase = placement.maxWidthPx * (adjustment?.scale ?? 1);
  const bathroomLimited = largeDesktop && roomSlug === 'bathroom' && stage !== 'Egg' && windowHeight !== undefined;
  const largeScale = !largeDesktop
    ? 1
    : bathroomLimited
      ? Math.min(LARGE_DESKTOP_PET_SCALE, Math.max(1, ((windowHeight as number) - BATHROOM_RESERVED_HEIGHT_PX) / stageBase))
      : LARGE_DESKTOP_PET_SCALE;
  const scale = (adjustment?.scale ?? 1) * (isPhone && getArtworkStage(stage) !== 'Egg' ? placement.phoneScale ?? 1 : 1) * largeScale;

  let shiftRightPx = (placement.shiftRightPx ?? 0) + (adjustment?.offsetXPx ?? 0);
  if (placement.wideDesktop && windowWidth >= placement.wideDesktop.breakpointPx) {
    shiftRightPx += placement.wideDesktop.extraShiftRightPx;
  }

  // The fixed pixel shifts (Kitchen's rightward 280px + per-stage offsets) were tuned
  // for a desktop-width window. On a phone they pushed the kitty off the right edge
  // of the screen (and made the page scroll sideways), so below the phone breakpoint
  // the shift is capped so the pet stays on the visible scene. Desktop is unchanged.
  if (windowWidth < PHONE_BREAKPOINT_PX) shiftRightPx = Math.min(shiftRightPx, PHONE_MAX_SHIFT_RIGHT_PX);

  // Kitchen's Hatchling-picture adjustment moves her DOWN 60px (desktop tuning); on a phone,
  // where the floor is re-framed higher, that pushed her into the Back button, so a
  // downward nudge is ignored below the phone breakpoint.
  const offsetYPx =
    windowWidth < PHONE_BREAKPOINT_PX ? Math.max(adjustment?.offsetYPx ?? 0, 0) : adjustment?.offsetYPx ?? 0;

  return {
    toolsBottomPx: bathroomLimited ? placement.paddingBottomPx + Math.round(stageBase * largeScale) + BATHROOM_TOOLS_GAP_PX : undefined,
    areaStyle: {
      // Room-level only — NEVER adjusted by a stage's offsetYPx (see why
      // below, at boxStyle.transform).
      paddingBottom:
        windowWidth < PHONE_BREAKPOINT_PX && placement.phonePaddingBottomPx !== undefined
          ? placement.phonePaddingBottomPx
          : placement.paddingBottomPx,
      alignItems: placement.horizontalAlign,
      paddingLeft:
        placement.horizontalAlign === 'flex-start' && placement.paddingLeftPercent !== undefined
          ? `${placement.paddingLeftPercent}%`
          : undefined,
    },
    boxStyle: {
      width: `${placement.widthPercent * scale}%`,
      maxWidth: placement.maxWidthPx * scale,
      marginLeft: shiftRightPx !== 0 ? shiftRightPx : undefined,
      // A stage's offsetYPx is applied as a translateY transform on the
      // box, NOT added to paddingBottom above — paddingBottom can't go
      // negative (React Native clamps/ignores it), so a room with a small
      // base paddingBottomPx (e.g. Kitchen's 32px) combined with a stage
      // wanting to move DOWN by more than that would silently fail to
      // move at all if this used padding. A transform has no such floor
      // in either direction, so offsetYPx works the same way (positive =
      // up) regardless of the room's own base paddingBottomPx or how big
      // the adjustment is. translateY itself is inverted (screen-down is
      // positive Y) since offsetYPx's own convention is "positive = up".
      // ALWAYS an array (a zero translate when there is no offset), never undefined: when a style's `transform` goes from an array to nothing between
      // two renders (a rotation, a different window size), React Native's attribute diff passes null to processTransform, whose dev validation calls
      // `null.forEach` and shows "Render Error: Cannot read property 'forEach' of null" (seen on Android in the Kitchen and Bathroom).
      transform: [{ translateY: offsetYPx !== 0 ? -offsetYPx : 0 }],
    },
  };
}

// ---- Per window-size tuning (landscape only) ----
// Each landscape size class has its own numbers, because the room pictures are framed differently at each shape and the pet must not block the
// navigation, the task panel or the bathing tools. Portrait, and any landscape window that is none of these classes, keep the base placement above.
// Every number is a fraction of the window HEIGHT, so every growth stage (Egg, Hatchling, Baby, Young, Adult) gets the same proportional change on
// top of its own picture scale; the box stays square, so no picture is ever stretched.
export type PetSizeClass = 'phone' | 'tablet' | 'desktop' | 'large';

export function petSizeClassFor(windowWidth: number, windowHeight: number): PetSizeClass | null {
  if (!(windowWidth > windowHeight)) return null;
  if (windowWidth >= 600 && windowHeight < 480) return 'phone'; // 667 x 375, 800 x 360, 915 x 412
  if (windowWidth >= 1440 && windowHeight >= 600) return 'large';
  if (windowWidth >= 900 && windowHeight >= 600) return windowHeight < 650 ? 'tablet' : 'desktop'; // 1024 x 600 / 1280 x 720
  return null;
}

// The Bedroom pet (all stages): box height fraction, and how far above the bottom edge (fraction of the height) the box rests, so she sits on the
// mattress; her horizontal centre is 43% across the window (the middle of the bed).
const BEDROOM_TUNING: Record<PetSizeClass, { box: number; bottom: number; max: number }> = {
  phone: { box: 0.4, bottom: 0.23, max: 200 },
  tablet: { box: 0.46, bottom: 0.19, max: 300 },
  desktop: { box: 0.44, bottom: 0.2, max: 340 },
  large: { box: 0.5, bottom: 0.21, max: 620 },
};
const BEDROOM_CENTER_X = 0.43;
// Other rooms on a phone held sideways: the pet box is capped at this fraction of the height (times the stage's own picture scale).
const PHONE_BOX_FRACTION: Record<RoomSlug, number> = { 'study-room': 0.4, gym: 0.42, bedroom: 0.4, kitchen: 0.46, bathroom: 0.34 };
// 1024 x 600: Study Room and Kitchen are a little smaller.
const TABLET_BOX_FACTOR: Partial<Record<RoomSlug, number>> = { 'study-room': 0.88, kitchen: 0.88 };

function resolveTunedPlacement(
  roomSlug: RoomSlug,
  stage: PetStage,
  windowWidth: number,
  windowHeight?: number
): ResolvedRoomPetPlacement {
  const base = resolveBasePlacement(roomSlug, stage, windowWidth, windowHeight);
  if (windowHeight === undefined) return base;
  const cls = petSizeClassFor(windowWidth, windowHeight);
  if (!cls) return base;
  const adjScale = ROOM_PET_PLACEMENTS[roomSlug].stageAdjustments?.[getArtworkStage(stage)]?.scale ?? 1;

  if (roomSlug === 'bedroom') {
    const t = BEDROOM_TUNING[cls];
    const box = Math.round(Math.min(t.max * adjScale, windowHeight * t.box * adjScale));
    return {
      areaStyle: { paddingBottom: Math.round(windowHeight * t.bottom), alignItems: 'flex-start' },
      boxStyle: { width: box, maxWidth: box, marginLeft: Math.max(0, Math.round(windowWidth * BEDROOM_CENTER_X - box / 2)), transform: [{ translateY: 0 }] },
    };
  }

  const w = base.boxStyle.width;
  const baseBox = Math.min(typeof w === 'number' ? w : (parseFloat(w) / 100) * windowWidth, base.boxStyle.maxWidth);
  if (cls === 'phone') {
    const box = Math.round(Math.min(baseBox, windowHeight * PHONE_BOX_FRACTION[roomSlug] * adjScale));
    return {
      ...base,
      // the bathing tools sit just above the (smaller) pet instead of at a fixed height
      toolsBottomPx: roomSlug === 'bathroom' && stage !== 'Egg' ? base.areaStyle.paddingBottom + box + BATHROOM_TOOLS_GAP_PX : base.toolsBottomPx,
      boxStyle: { ...base.boxStyle, width: box, maxWidth: box },
    };
  }
  if (cls === 'tablet' && TABLET_BOX_FACTOR[roomSlug]) {
    const box = Math.round(baseBox * (TABLET_BOX_FACTOR[roomSlug] as number));
    return { ...base, boxStyle: { ...base.boxStyle, width: box, maxWidth: box } };
  }
  return base;
}

// ---- Per size AND growth-stage refinements (landscape only) ----
// On top of the size-class numbers above, each window size has its own small corrections for the Egg and for a hatched pet (Hatchling, Baby, Young,
// Adult: every stage after the egg gets the same correction, so the pet stays visually consistent as she grows):
//   mul   = size factor for the pet box (1.1 = 10% bigger); the box stays square, so nothing is stretched and accessories scale with it
//   up    = move up by this many px (negative = down), applied as a transform so it never changes the layout around her
//   left  = move left by this many px of margin (about half as many px on screen: the box is centred)
// A room or size with no entry is unchanged. Sizes are matched by the window, not by a device name.
export type PetSizeKey = 'p667' | 'p800' | 'p915' | 'tablet' | 'desktop' | 'laptop' | 'large';
type StageTweak = { mul?: number; up?: number; left?: number };
type RoomTweaks = Partial<Record<RoomSlug, StageTweak>>;
type SizeTweaks = { egg?: RoomTweaks; hatched?: RoomTweaks };

const EVERY_ROOM: RoomSlug[] = ['study-room', 'gym', 'bedroom', 'kitchen', 'bathroom'];
function allRooms(t: StageTweak, except: RoomSlug[] = []): RoomTweaks {
  const out: RoomTweaks = {};
  for (const room of EVERY_ROOM) if (!except.includes(room)) out[room] = { ...t };
  return out;
}
function merge(...parts: RoomTweaks[]): RoomTweaks {
  const out: RoomTweaks = {};
  for (const part of parts) for (const room of Object.keys(part) as RoomSlug[]) out[room] = { ...(out[room] ?? {}), ...(part[room] as StageTweak) };
  return out;
}

export const PET_SIZE_TWEAKS: Record<PetSizeKey, SizeTweaks> = {
  // 667 x 375: the egg is bigger everywhere, the Bathroom egg the most and a little higher; the Kitchen egg a little lower; the Bedroom egg keeps resting
  // on the mattress.
  p667: { egg: merge(allRooms({ mul: 1.25 }), { bathroom: { mul: 1.5, up: 14 }, kitchen: { up: -24 } }), hatched: { bathroom: { mul: 1.08 } } },
  // 800 x 360: egg bigger; Kitchen and Bathroom eggs a little lower. Hatched: a little bigger; the Kitchen hatchling well to the left.
  p800: {
    egg: merge(allRooms({ mul: 1.25 }), { kitchen: { up: -24 }, bathroom: { mul: 1.38, up: -24 } }),
    hatched: merge(allRooms({ mul: 1.1 }), { kitchen: { left: 240 }, bathroom: { mul: 1.18 } }),
  },
  // 915 x 412: the egg is significantly bigger (never taller than 60% of the window, so it clears the header and the task button); Kitchen and Bathroom
  // eggs a little lower. Hatched: a little bigger; the Kitchen hatchling well to the left.
  p915: {
    egg: merge(allRooms({ mul: 1.45 }), { kitchen: { up: -14 }, bathroom: { mul: 1.6, up: -14 } }),
    hatched: merge(allRooms({ mul: 1.1 }), { kitchen: { left: 240 }, bathroom: { mul: 1.18 } }),
  },
  // 1024 x 600: Bedroom egg a tiny bit higher, Bathroom egg a little lower; Bedroom hatchling a little higher.
  tablet: { egg: { bedroom: { up: 12 }, bathroom: { up: -28 } }, hatched: { bedroom: { up: 20 } } },
  // 1280 x 720: eggs a little higher and bigger (not the Kitchen: it keeps its size); the Bedroom egg higher still, the Bathroom egg a little lower.
  // Bedroom hatchling a little higher.
  desktop: { egg: merge(allRooms({ up: 16 }), allRooms({ mul: 1.1 }, ['kitchen']), { bedroom: { up: 30 }, bathroom: { up: -4 } }), hatched: { bedroom: { up: 25 } } },
  // A full laptop window (1440+ wide and at most 800 tall, e.g. 1536 x 730): the hatchling is a little bigger in every room except the Bedroom.
  laptop: { hatched: allRooms({ mul: 1.1 }, ['bedroom']) },
  large: {},
};

export function petSizeKeyFor(windowWidth: number, windowHeight: number): PetSizeKey | null {
  const cls = petSizeClassFor(windowWidth, windowHeight);
  if (!cls) return null;
  if (cls === 'phone') return windowWidth < 740 ? 'p667' : windowWidth < 860 ? 'p800' : 'p915';
  if (cls === 'large') return windowHeight <= 800 ? 'laptop' : 'large';
  return cls;
}

export function resolveRoomPetPlacement(
  roomSlug: RoomSlug,
  stage: PetStage,
  windowWidth: number,
  windowHeight?: number
): ResolvedRoomPetPlacement {
  const tuned = resolveTunedPlacement(roomSlug, stage, windowWidth, windowHeight);
  if (windowHeight === undefined) return tuned;
  const key = petSizeKeyFor(windowWidth, windowHeight);
  if (!key) return tuned;
  const tweak = PET_SIZE_TWEAKS[key][stage === 'Egg' ? 'egg' : 'hatched']?.[roomSlug];
  if (!tweak) return tuned;

  const w = tuned.boxStyle.width;
  const box = Math.min(typeof w === 'number' ? w : (parseFloat(w) / 100) * windowWidth, tuned.boxStyle.maxWidth);
  let newBox = tweak.mul ? Math.round(box * tweak.mul) : box;
  // On a phone held sideways no pet box is taller than 60% of the window, so it stays under the header and clear of the task button.
  if (tweak.mul && (key === 'p667' || key === 'p800' || key === 'p915')) newBox = Math.max(box, Math.min(newBox, Math.round(windowHeight * 0.6)));
  // The Bathroom's bathing tools (about 150 px tall) sit just above the pet and must stay under the header (about 96 px): a bigger pet never pushes
  // them past that, so the box only grows as far as leaves room for them.
  if (roomSlug === 'bathroom' && stage !== 'Egg' && tweak.mul) {
    const room = windowHeight - 96 - 150 - BATHROOM_TOOLS_GAP_PX - tuned.areaStyle.paddingBottom - (tweak.up ?? 0);
    newBox = Math.max(box, Math.min(newBox, Math.round(room)));
  }
  const oldMargin = tuned.boxStyle.marginLeft ?? 0;
  // A Bedroom box is placed by its centre, so growing it keeps the same centre.
  const margin = roomSlug === 'bedroom' ? Math.max(0, Math.round(oldMargin - (newBox - box) / 2)) : Math.max(0, oldMargin - (tweak.left ?? 0));
  const baseUp = tuned.boxStyle.transform ? -tuned.boxStyle.transform[0].translateY : 0;
  const up = baseUp + (tweak.up ?? 0);
  const bathroomTools = roomSlug === 'bathroom' && stage !== 'Egg';
  return {
    ...tuned,
    toolsBottomPx: bathroomTools ? tuned.areaStyle.paddingBottom + newBox + up + BATHROOM_TOOLS_GAP_PX : tuned.toolsBottomPx,
    boxStyle: {
      ...tuned.boxStyle,
      ...(tweak.mul ? { width: newBox, maxWidth: newBox } : null),
      marginLeft: margin > 0 ? margin : undefined,
      transform: [{ translateY: up !== 0 ? -up : 0 }],
    },
  };
}

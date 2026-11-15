import AsyncStorage from '@react-native-async-storage/async-storage';

// The one-time pet grace for the parent's own space ("Main") in a family (family mode only).
//
// Why: once a household has a child, Main opens as the Parent Dashboard only, so Main's own pets are not loaded while a parent only looks at the
// dashboard. A pet keeps aging by the clock all the same, and Main plays by the original (Classic) rules, so an adult who comes back to "My Space"
// after days could find a pet that would have passed away while it was out of reach.
//
// What it does: the FIRST time My Space opens in a household that has children, this records "now" once. From then on Main's pets cannot pass away
// before CRITICAL_TO_DEATH_HOURS after that moment (the same "not before" rule the children's Gentle-to-Classic switch uses: see classicSince in
// @/utils/pet-safety.ts and @/utils/pet-lifecycle-core.ts). It is recorded BEFORE My Space mounts, so the first catch-up already respects it.
//
// What it does NOT do: it never changes a pet, its age, its needs or its saved state; it never revives a pet that has already passed away; it
// never refills anything; and it is written at most once, so opening My Space again, switching views, or restarting the app never extends it.
// Only a pet's death is held back, and only until that one moment passes. Gentle and Classic settings are untouched (children keep theirs).
//
// Fails safe: if the record cannot be read or written, the grace is still applied for this run (in memory), never skipped.
export const MAIN_GRACE_KEY = '@ProductivityPet:mainGrace';

type GraceRecord = { version: 1; since: string };

let since: number | null = null;
let ready: Promise<void> | null = null;

// The moment the grace began (ms), or null when it was never recorded (every adult who has not opened My Space in a household with children).
export function getMainGraceSince(): number | null {
  return since;
}

export function isMainGraceReady(): boolean {
  return since !== null;
}

function parse(raw: string | null): number | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<GraceRecord>;
    if (r && r.version === 1 && typeof r.since === 'string') {
      const ms = new Date(r.since).getTime();
      if (Number.isFinite(ms)) return ms;
    }
  } catch {
    // falls through
  }
  return null;
}

// Reads the record, or writes it once if there is none. Safe to call any number of times: the work happens once per run, and an existing
// record is never rewritten. Resolves when Main's rules know the answer.
export function ensureMainGrace(now: number = Date.now()): Promise<void> {
  if (!ready) {
    ready = (async () => {
      let raw: string | null;
      try {
        raw = await AsyncStorage.getItem(MAIN_GRACE_KEY);
      } catch {
        since = now; // unreadable: protect the pets for this run; nothing is written over what may be there
        return;
      }
      const existing = parse(raw);
      if (existing !== null) {
        since = existing;
        return;
      }
      since = now; // none recorded (or a damaged one, which counts as "now"): the pets are protected from this moment on
      if (raw !== null) return; // a damaged record is not overwritten
      const record: GraceRecord = { version: 1, since: new Date(now).toISOString() };
      try {
        await AsyncStorage.setItem(MAIN_GRACE_KEY, JSON.stringify(record));
      } catch {
        // kept in memory for this run
      }
    })();
  }
  return ready;
}

// For tests.
export function resetMainGraceForTests(): void {
  since = null;
  ready = null;
}

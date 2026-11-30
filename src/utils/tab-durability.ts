// The durability marker (web, family mode only). A tab that is hidden, suspended or frozen cannot answer "please save and let go". What the switching tab needs to
// know is only whether that tab holds anything that exists nowhere else, and that can be written down AHEAD of time, in a place the switching tab can read without the
// old tab running at all: one small localStorage key, productivitypet-tab-status.
//
//   The owner (and only the owner) keeps it up to date:
//     clean       nothing is waiting to be saved: no tracked write or operation in flight, no state change not yet handed to storage, no save that FAILED and was not
//                 replaced by a later one that worked, and no unfinished work in memory (a game round, a bath, a task being written or edited, a journal reflection).
//     dirty       any of the above exists. A change is announced BEFORE it happens (noteMutation), so the marker is dirty before the first byte of state moves.
//     hidden      the tab is not on screen (visibilitychange / pagehide / freeze). Together with clean, this means nothing can be happening in it that is not saved.
//     epoch       the tab's fencing epoch (see the tab lock module): which lock owner wrote it.
//     seq         counts every real change, so a reader can tell that nothing moved between two reads.
//
//   Nothing here is a lock and nothing here ever decides by itself. A reader trusts the marker only when ALL of this holds: it is well formed, its epoch is the CURRENT
//   owner's epoch (a marker left by an older owner, or written by a stale tab, never counts), it says clean, it says hidden, and it reports no unfinished work. Anything
//   else (no marker, an older format, a failed read) is "cannot be verified", and the person is warned exactly as before.
//
//   Safety rules this file keeps:
//     - a tab that does not hold the lock RIGHT NOW (checked against the epoch on every write) never writes the marker, and never replaces a newer owner's marker;
//     - "clean" is only ever written when pending work, failed saves and unfinished work are all gone, and it is recomputed from those facts every time, never remembered;
//     - the marker is kept up to date continuously (every change), not only at the browser's lifecycle events, so a browser that skips them cannot make it wrong.

export const TAB_STATUS_KEY = 'productivitypet-tab-status';

export type TabStatusMarker = {
  v: 1;
  epoch: number;
  clean: boolean;
  hidden: boolean;
  unfinished: number;
  at: number;
  seq: number;
};

export type DurabilityDeps = {
  // true only while this document holds the lock AND its epoch is still the newest (TabLock.isOwner)
  isOwner: () => boolean;
  epoch: () => number | null;
  // the newest epoch stored by any tab (synchronous)
  readEpoch: () => number | null;
  read: () => string | null;
  write: (value: string) => void;
  now: () => number;
  // anything still on its way to storage (tracked writes and operations, a state change not handed over yet, a raw write in flight)
  pending: () => boolean;
  // a save that failed and has not been replaced by one that worked
  failed: () => boolean;
  // how many kinds of unfinished work are held in memory
  unfinished: () => number;
  isHidden: () => boolean;
  // everything that can change the answers above (work, unfinished work); called synchronously, before the change proceeds when it is a mutation
  subscribe: (listener: () => void) => () => void;
};

const parse = (raw: string | null): TabStatusMarker | null => {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as Partial<TabStatusMarker> | null;
    if (!m || m.v !== 1) return null;
    if (typeof m.epoch !== 'number' || typeof m.seq !== 'number' || typeof m.unfinished !== 'number' || typeof m.clean !== 'boolean' || typeof m.hidden !== 'boolean') return null;
    return m as TabStatusMarker;
  } catch {
    return null;
  }
};

// The reader's rule. Returns the marker only when saved progress can be VERIFIED; null means "cannot verify" (warn).
export function verifyMarker(raw: string | null, currentEpoch: number | null): TabStatusMarker | null {
  const marker = parse(raw);
  if (!marker || currentEpoch === null) return null;
  if (marker.epoch !== currentEpoch) return null; // belongs to some other owner: not evidence about this one
  if (!marker.clean || !marker.hidden || marker.unfinished !== 0) return null;
  return marker;
}

export class DurabilityMonitor {
  private seq = 0;
  private lastShape = '';
  private stop: (() => void) | null = null;

  constructor(private readonly deps: DurabilityDeps) {}

  // Starts keeping the marker (called when this document becomes the owner).
  start(): void {
    if (this.stop) return;
    this.stop = this.deps.subscribe(() => this.refresh());
    this.refresh();
  }

  stopMonitoring(): void {
    this.stop?.();
    this.stop = null;
  }

  // Recomputes "clean" from the facts and writes the marker when something changed. Also called at visibilitychange / pagehide / freeze (not relied on alone).
  refresh(): void {
    const { deps } = this;
    const clean = !deps.pending() && !deps.failed() && deps.unfinished() === 0;
    this.write(clean);
  }

  private write(clean: boolean): void {
    const { deps } = this;
    if (!deps.isOwner()) return; // a stale or released tab never touches the marker
    const epoch = deps.epoch();
    if (epoch === null || deps.readEpoch() !== epoch) return;
    const existing = parse(deps.read());
    if (existing && existing.epoch > epoch) return; // never replace a newer owner's marker
    const hidden = deps.isHidden();
    const unfinished = deps.unfinished();
    const shape = `${epoch}|${clean}|${hidden}|${unfinished}`;
    if (shape === this.lastShape && existing?.epoch === epoch) return; // nothing changed: no churn
    this.lastShape = shape;
    this.seq = Math.max(this.seq, existing?.epoch === epoch ? existing.seq : 0) + 1;
    const marker: TabStatusMarker = { v: 1, epoch, clean, hidden, unfinished, at: deps.now(), seq: this.seq };
    try {
      deps.write(JSON.stringify(marker));
    } catch {
      this.lastShape = ''; // the marker could not be written: the next change tries again, and a reader finds an older (or no) marker and warns
    }
  }
}

// The real browser.
export function browserDurabilityEnv(): Pick<DurabilityDeps, 'read' | 'write' | 'now' | 'isHidden'> | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  return {
    read: () => {
      try {
        return window.localStorage.getItem(TAB_STATUS_KEY);
      } catch {
        return null;
      }
    },
    write: (value) => window.localStorage.setItem(TAB_STATUS_KEY, value),
    now: () => Date.now(),
    isHidden: () => document.visibilityState === 'hidden',
  };
}

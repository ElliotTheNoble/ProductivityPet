import { applyPoopRulesChange, type PoopScheduleOutcome } from '@/utils/pet-family';
import { getRenderedStage } from '@/utils/pet-growth';
import { loadPetProfileWithNeedsUpdate } from '@/utils/pet-needs';
import { getPetProfile } from '@/utils/pet-profile';
import { checkForPoopAccumulation, freshPoopSchedule } from '@/utils/pet-poop';
import { ensurePoopSource, type PoopSource } from '@/utils/pet-poop-settings';
import { captureProfileOwner, isProfileOwner, isProfileReleased } from '@/utils/profiles';
import { getCachedTasks } from '@/utils/task-storage';
import { getCompletedTaskCount } from '@/utils/tasks';

// The one poop check, used at launch, when another pet is selected, on the 60-second tick and when the app comes back to the foreground (see src/app/_layout.tsx).
//
// Order, always: (1) if the poop settings changed since this profile's pets were last scheduled, they get a fresh schedule FIRST (reconcilePoopSchedule); (2) only then is the schedule
// checked for anything overdue, with the rules now in force. So a change never makes poop appear because of an old schedule, and turning poop on again, or changing the interval, never
// brings poop right away.
//
// Checks never overlap: they run one after the other, and a check that is already waiting for its turn does the job of any that is asked for meanwhile (so a tick and a foreground event in the
// same moment make one check, and two checks can never both read the same schedule and each add a pile). Each one reads the pet again when it starts and saves the schedule change and the
// new pile together, so a due event is only ever made once.
//
// It only ever works on the profile that is open: if that changes while it waits, it stops without writing anything. The rules come from @/utils/pet-poop-settings.ts (an adult's own settings,
// a child's from the parent's household record; anything unreadable means "no new poop for now").

let chain: Promise<void> = Promise.resolve();
let waiting: Promise<void> | null = null;
let waitingNeedsUpdate = false;

export type PoopCheckOptions = {
  // Launch / a different pet selected: also catch the pet's needs up to now first (as the app has always done at that point). The tick does not need it: it has just done so.
  needsUpdate?: boolean;
};

export function runPoopCheck(options: PoopCheckOptions = {}): Promise<void> {
  if (options.needsUpdate) waitingNeedsUpdate = true;
  if (waiting) return waiting;
  const mine: Promise<void> = chain
    .then(() => {
      if (waiting === mine) waiting = null;
      const needsUpdate = waitingNeedsUpdate;
      waitingNeedsUpdate = false;
      return doCheck(needsUpdate);
    })
    .catch(() => undefined);
  waiting = mine;
  chain = mine;
  return mine;
}

// If the settings changed since the pets were last scheduled, gives the living pets a fresh schedule under the rules now in force. Settings that were never changed (every existing profile)
// change nothing here.
export function reconcilePoopSchedule(source: PoopSource, now: Date): Promise<PoopScheduleOutcome> {
  if (!source.changedAt || source.rules.kind === 'unknown') return Promise.resolve('unchanged');
  const rules = source.rules;
  return applyPoopRulesChange(source.changedAt, (profile) => freshPoopSchedule(profile, rules, now));
}

async function doCheck(needsUpdate: boolean): Promise<void> {
  if (isProfileReleased()) return;
  const owner = captureProfileOwner();
  const now = new Date();
  const first = needsUpdate ? await loadPetProfileWithNeedsUpdate(now) : await getPetProfile();
  if (!isProfileOwner(owner)) return;
  if (first.lifeState === 'deceased') return;

  const source = await ensurePoopSource();
  if (!isProfileOwner(owner)) return;
  if (source.rules.kind === 'unknown') return; // cannot be read safely right now: no new poop, and nothing is rescheduled

  const outcome = await reconcilePoopSchedule(source, now);
  if (!isProfileOwner(owner)) return;
  if (outcome === 'failed' || outcome === 'stale') return; // the schedule is not certain: try again at the next check

  const profile = await getPetProfile(); // after the schedule change
  if (!isProfileOwner(owner)) return;
  if (profile.lifeState === 'deceased') return;
  const tasks = await getCachedTasks();
  if (!isProfileOwner(owner)) return;
  const growthCount = profile.growthCredit !== undefined ? Math.floor(profile.growthCredit) : getCompletedTaskCount(tasks);
  await checkForPoopAccumulation(getRenderedStage(growthCount, profile.paidStageIndex), now, source.rules);
}

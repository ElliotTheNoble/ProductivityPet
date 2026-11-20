import { DAY, HOUR, T0, iso, profile } from './helpers';
import {
  AUTOMATIC_POOP_RULES,
  DEFAULT_POOP_SETTINGS,
  MAX_POOP_INTERVAL_HOURS,
  MIN_POOP_INTERVAL_HOURS,
  OFF_POOP_RULES,
  UNKNOWN_POOP_RULES,
  clampPoopHours,
  isValidPoopHours,
  normalizePoopSettings,
  poopMayHappen,
  rulesForPoopSettings,
  type PoopRules,
} from '@/utils/pet-poop-rules';
import {
  POOP_CLEANUP_ACTIONS,
  POOP_EVENT_MAX_INTERVAL_HOURS,
  POOP_EVENT_MIN_INTERVAL_HOURS,
  POOP_PILE_ACCUMULATION_INTERVAL_HOURS,
  applyAddPoopPile,
  applyCleanUpPile,
  applyClearAllPiles,
  applyDevFastForwardAccumulation,
  applyPoopAccumulation,
  freshPoopSchedule,
} from '@/utils/pet-poop';
import { MAX_POOP_PILES, type PetProfile, type PoopPile } from '@/utils/pet-profile';

// The poop rules, with no storage or screens: the Automatic schedule exactly as it has always been, Custom intervals of 1 to 24 hours, Off, and the limits that apply to all of them.

const NOW = new Date(T0);
const at = (hours: number) => iso(T0 + hours * HOUR);
const pile = (n: number, createdAt = T0): PoopPile => ({ id: `pile-${n}`, size: 'small', cleanupRemaining: 1, createdAt: iso(createdAt), offsetXPx: -120 + n * 5, offsetYPx: 20 });
const piles = (n: number) => Array.from({ length: n }, (_, i) => pile(i + 1));
const withProfile = (over: Partial<PetProfile> = {}) => profile({ nextPoopEventAt: at(1), ...over });
const custom = (hours: number): PoopRules => rulesForPoopSettings({ enabled: true, mode: 'custom', intervalHours: hours });

let randomSpy: jest.SpyInstance;
beforeEach(() => {
  randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5); // a random wait is then exactly the middle of its range
});
afterEach(() => randomSpy.mockRestore());

describe('the settings and the rules they make', () => {
  test('the default is poop ON, Automatic, with 4 hours ready for when Custom is first chosen, and no change time', () => {
    expect(DEFAULT_POOP_SETTINGS).toEqual({ enabled: true, mode: 'automatic', intervalHours: 4 });
    expect(rulesForPoopSettings(DEFAULT_POOP_SETTINGS)).toEqual(AUTOMATIC_POOP_RULES);
    expect(normalizePoopSettings(undefined)).toEqual(DEFAULT_POOP_SETTINGS);
    expect(normalizePoopSettings(null)).toEqual(DEFAULT_POOP_SETTINGS);
    expect(normalizePoopSettings('garbage')).toEqual(DEFAULT_POOP_SETTINGS);
    expect(normalizePoopSettings({})).toEqual(DEFAULT_POOP_SETTINGS);
  });

  test('Off, Custom and Automatic become the right rules; every hour from 1 to 24 is a valid Custom interval', () => {
    expect(rulesForPoopSettings({ enabled: false, mode: 'automatic', intervalHours: 4 })).toEqual(OFF_POOP_RULES);
    expect(rulesForPoopSettings({ enabled: false, mode: 'custom', intervalHours: 6 })).toEqual(OFF_POOP_RULES); // Off wins over Custom
    for (let hours = MIN_POOP_INTERVAL_HOURS; hours <= MAX_POOP_INTERVAL_HOURS; hours += 1) {
      expect(isValidPoopHours(hours)).toBe(true);
      expect(rulesForPoopSettings({ enabled: true, mode: 'custom', intervalHours: hours })).toEqual({ kind: 'custom', intervalMs: hours * HOUR });
    }
    expect([0, 25, -1, 1.5, NaN, Infinity, '3', null, undefined].map(isValidPoopHours)).toEqual(Array(9).fill(false));
  });

  test('saved settings that are wrong fall back part by part: nothing is guessed, and a Custom interval outside 1 to 24 becomes the default', () => {
    expect(normalizePoopSettings({ enabled: 'no', mode: 'turbo', intervalHours: 99 })).toEqual(DEFAULT_POOP_SETTINGS);
    expect(normalizePoopSettings({ enabled: false, mode: 'custom', intervalHours: 6, changedAt: at(0) })).toEqual({ enabled: false, mode: 'custom', intervalHours: 6, changedAt: at(0) });
    expect(normalizePoopSettings({ mode: 'custom', intervalHours: 0 }).intervalHours).toBe(4);
    expect(normalizePoopSettings({ changedAt: '' })).toEqual(DEFAULT_POOP_SETTINGS);
    expect(clampPoopHours(0)).toBe(1);
    expect(clampPoopHours(30)).toBe(24);
    expect(clampPoopHours(5.6)).toBe(6);
    expect(clampPoopHours(NaN)).toBe(4);
  });

  test('only Automatic and Custom let poop happen; Off and "cannot be read" do not', () => {
    expect([AUTOMATIC_POOP_RULES, custom(3), OFF_POOP_RULES, UNKNOWN_POOP_RULES].map(poopMayHappen)).toEqual([true, true, false, false]);
  });
});

describe('Automatic: the existing schedule is unchanged', () => {
  test('the numbers are still 3 to 8 hours for the first pile and 2 hours for the next', () => {
    expect([POOP_EVENT_MIN_INTERVAL_HOURS, POOP_EVENT_MAX_INTERVAL_HOURS, POOP_PILE_ACCUMULATION_INTERVAL_HOURS]).toEqual([3, 8, 2]);
  });

  test('asking with no rules and asking for Automatic are the same thing', () => {
    for (const p of [withProfile(), withProfile({ poopPiles: piles(2) }), withProfile({ nextPoopEventAt: '' })]) {
      for (const hours of [0, 1.5, 9]) {
        const sameIds = (x: PetProfile) => ({ ...x, poopPiles: x.poopPiles.map((q) => ({ ...q, id: 'x' })) }); // a new pile's id comes from a counter, so it differs between two calls
        expect(sameIds(applyPoopAccumulation(p, 'Adult', new Date(T0 + hours * HOUR), AUTOMATIC_POOP_RULES))).toEqual(sameIds(applyPoopAccumulation(p, 'Adult', new Date(T0 + hours * HOUR))));
      }
    }
  });

  test('a clean floor: nothing before the scheduled moment; at it, one pile and the second is scheduled 2 hours later', () => {
    const p = withProfile({ nextPoopEventAt: at(5) });
    expect(applyPoopAccumulation(p, 'Adult', new Date(T0 + 4.99 * HOUR))).toBe(p);
    const made = applyPoopAccumulation(p, 'Adult', new Date(T0 + 5 * HOUR));
    expect(made.poopPiles).toHaveLength(1);
    expect(made.needsBath).toBe(true);
    expect(made.nextPoopEventAt).toBe(at(7));
  });

  test('a missing schedule picks a random 3 to 8 hours (a clean floor) or 2 hours (piles already there) from now, and makes nothing', () => {
    const clean = applyPoopAccumulation(withProfile({ nextPoopEventAt: '' }), 'Adult', NOW);
    expect(clean.poopPiles).toHaveLength(0);
    expect(clean.nextPoopEventAt).toBe(at(5.5)); // the middle of 3 to 8
    const dirty = applyPoopAccumulation(withProfile({ nextPoopEventAt: '', poopPiles: piles(1) }), 'Adult', NOW);
    expect(dirty.poopPiles).toHaveLength(1);
    expect(dirty.nextPoopEventAt).toBe(at(2));
  });

  test('with piles already down, the app closed for 5 hours catches up with one pile per missed 2 hours, up to the limit (this is Automatic only)', () => {
    const p = withProfile({ nextPoopEventAt: at(-5), poopPiles: piles(1) });
    const caught = applyPoopAccumulation(p, 'Adult', NOW);
    expect(caught.poopPiles).toHaveLength(4); // the schedule was due at -5h, -3h and -1h: three more piles
    expect(caught.nextPoopEventAt).toBe(at(1));
    const lots = applyPoopAccumulation(withProfile({ nextPoopEventAt: at(-40), poopPiles: piles(1) }), 'Adult', NOW);
    expect(lots.poopPiles).toHaveLength(MAX_POOP_PILES);
  });

  test('a clean-up reschedules as it always has: a clean floor waits a random 3 to 8 hours, a floor with piles left waits 2', () => {
    const one = withProfile({ poopPiles: [pile(1)] });
    expect(applyCleanUpPile(one, 'pile-1', NOW).nextPoopEventAt).toBe(at(5.5));
    const two = withProfile({ poopPiles: piles(2) });
    expect(applyCleanUpPile(two, 'pile-1', NOW).nextPoopEventAt).toBe(at(2));
    const medium = withProfile({ poopPiles: [{ ...pile(1), size: 'medium', cleanupRemaining: 2 }] });
    expect(applyCleanUpPile(medium, 'pile-1', NOW).nextPoopEventAt).toBe(medium.nextPoopEventAt); // a click that leaves the pile there does not reschedule
    expect(POOP_CLEANUP_ACTIONS).toEqual({ small: 1, medium: 2, large: 3 });
  });
});

describe('Custom: exactly the chosen interval, one pile at a time', () => {
  test.each([1, 2, 6, 24])('%i hours: a missing schedule starts one for exactly that long from now, and makes no pile', (hours) => {
    const result = applyPoopAccumulation(withProfile({ nextPoopEventAt: '' }), 'Adult', NOW, custom(hours));
    expect(result.poopPiles).toHaveLength(0);
    expect(result.nextPoopEventAt).toBe(at(hours));
  });

  test('1 hour: nothing until it is due, then one pile, and the next event is exactly 1 hour after that moment', () => {
    const p = withProfile({ nextPoopEventAt: at(1) });
    expect(applyPoopAccumulation(p, 'Adult', new Date(T0 + 59 * 60 * 1000), custom(1))).toBe(p);
    const due = applyPoopAccumulation(p, 'Adult', new Date(T0 + HOUR), custom(1));
    expect(due.poopPiles).toHaveLength(1);
    expect(due.needsBath).toBe(true);
    expect(due.nextPoopEventAt).toBe(at(2));
    // 1 hour later again: the second pile, and so on (so a floor fills at one pile an hour)
    const second = applyPoopAccumulation(due, 'Adult', new Date(T0 + 2 * HOUR), custom(1));
    expect(second.poopPiles).toHaveLength(2);
    expect(second.nextPoopEventAt).toBe(at(3));
  });

  test('24 hours: not due one minute early, due on the minute, and the next event is 24 hours after that', () => {
    const p = withProfile({ nextPoopEventAt: at(24) });
    expect(applyPoopAccumulation(p, 'Adult', new Date(T0 + 24 * HOUR - 60 * 1000), custom(24))).toBe(p);
    const due = applyPoopAccumulation(p, 'Adult', new Date(T0 + 24 * HOUR), custom(24));
    expect(due.poopPiles).toHaveLength(1);
    expect(due.nextPoopEventAt).toBe(at(48));
  });

  test('missed events: after being away a long time ONE pile is made on return and the next event is scheduled from that moment; no catch-up piles', () => {
    const away = withProfile({ nextPoopEventAt: at(-30), poopPiles: piles(1) });
    const back = applyPoopAccumulation(away, 'Adult', NOW, custom(2)); // 30 hours overdue, an event every 2 hours: Automatic would make four more piles
    expect(back.poopPiles).toHaveLength(2);
    expect(back.nextPoopEventAt).toBe(at(2));
    const clean = applyPoopAccumulation(withProfile({ nextPoopEventAt: at(-100) }), 'Adult', NOW, custom(1));
    expect(clean.poopPiles).toHaveLength(1);
    expect(clean.nextPoopEventAt).toBe(at(1));
    expect(applyPoopAccumulation(clean, 'Adult', NOW, custom(1))).toBe(clean); // looking again makes nothing more
  });

  test('the limit of 5 piles applies: at 5 nothing is made and the schedule is left; cleaning one starts a new interval from the clean-up', () => {
    const four = withProfile({ nextPoopEventAt: at(-1), poopPiles: piles(MAX_POOP_PILES - 1) });
    const five = applyPoopAccumulation(four, 'Adult', NOW, custom(1));
    expect(five.poopPiles).toHaveLength(MAX_POOP_PILES);
    const stillFive = applyPoopAccumulation({ ...five, nextPoopEventAt: at(-1) }, 'Adult', NOW, custom(1));
    expect(stillFive.poopPiles).toHaveLength(MAX_POOP_PILES);
    expect(stillFive.nextPoopEventAt).toBe(at(-1)); // untouched
    const cleaned = applyCleanUpPile(stillFive, stillFive.poopPiles[0].id, NOW, custom(3));
    expect(cleaned.poopPiles).toHaveLength(MAX_POOP_PILES - 1);
    expect(cleaned.nextPoopEventAt).toBe(at(3)); // exactly the interval from the clean-up, with piles left or not
    const lastOne = applyCleanUpPile(withProfile({ poopPiles: [pile(1)] }), 'pile-1', NOW, custom(3));
    expect(lastOne.nextPoopEventAt).toBe(at(3));
  });

  test('the same gates as ever: a sleeping pet, an Egg, a Sick or Critical pet make nothing and keep their schedule', () => {
    const due = { nextPoopEventAt: at(-1) };
    for (const p of [withProfile({ ...due, isSleeping: true }), withProfile({ ...due, lifeState: 'sick' }), withProfile({ ...due, lifeState: 'critical' })]) {
      expect(applyPoopAccumulation(p, 'Adult', NOW, custom(1))).toBe(p);
    }
    const egg = withProfile(due);
    expect(applyPoopAccumulation(egg, 'Egg', NOW, custom(1))).toBe(egg);
  });

  test('every stage makes a pile in Custom (the schedule does not depend on the stage or the animal)', () => {
    for (const stage of ['Hatchling', 'Baby', 'Young', 'Adult'] as const) {
      expect(applyPoopAccumulation(withProfile({ nextPoopEventAt: at(-1) }), stage, NOW, custom(1)).poopPiles).toHaveLength(1);
    }
  });
});

describe('Off, and "cannot be read": no new poop, nothing else touched', () => {
  test.each([['Off', OFF_POOP_RULES], ['unknown', UNKNOWN_POOP_RULES]] as const)('%s: an overdue schedule makes nothing, and the schedule, the piles and the dirty state are left exactly as they are', (_name, rules) => {
    for (const p of [withProfile({ nextPoopEventAt: at(-9) }), withProfile({ nextPoopEventAt: at(-9), poopPiles: piles(3), needsBath: true }), withProfile({ nextPoopEventAt: '' })]) {
      expect(applyPoopAccumulation(p, 'Adult', NOW, rules)).toBe(p);
    }
  });

  test('piles that are already down stay until they are cleaned, and cleaning them works as ever without scheduling anything', () => {
    const p = withProfile({ nextPoopEventAt: '', poopPiles: piles(2), needsBath: true });
    const cleaned = applyCleanUpPile(p, 'pile-1', NOW, OFF_POOP_RULES);
    expect(cleaned.poopPiles.map((x) => x.id)).toEqual(['pile-2']);
    expect(cleaned.nextPoopEventAt).toBe('');
    expect(cleaned.needsBath).toBe(true); // cleaning the floor never bathes the pet
    const last = applyCleanUpPile(cleaned, 'pile-2', NOW, OFF_POOP_RULES);
    expect(last.poopPiles).toEqual([]);
    expect(last.nextPoopEventAt).toBe('');
    expect(applyCleanUpPile(withProfile({ poopPiles: [pile(1)] }), 'pile-1', NOW, UNKNOWN_POOP_RULES).nextPoopEventAt).toBe(at(1)); // unknown leaves the schedule as it was
  });
});

describe('a fresh schedule', () => {
  test('Automatic: a random 3 to 8 hours on a clean floor, 2 hours with piles; Custom: the interval from now whatever is on the floor; Off: none', () => {
    const clean = withProfile();
    const dirty = withProfile({ poopPiles: piles(2) });
    expect(freshPoopSchedule(clean, AUTOMATIC_POOP_RULES, NOW)).toBe(at(5.5));
    expect(freshPoopSchedule(dirty, AUTOMATIC_POOP_RULES, NOW)).toBe(at(2));
    expect(freshPoopSchedule(clean, custom(7), NOW)).toBe(at(7));
    expect(freshPoopSchedule(dirty, custom(7), NOW)).toBe(at(7));
    expect(freshPoopSchedule(clean, OFF_POOP_RULES, NOW)).toBe('');
    expect(freshPoopSchedule(clean, UNKNOWN_POOP_RULES, NOW)).toBe('');
  });

  test('a fresh schedule is never "due" at the moment it is made, so turning poop on or changing the interval never makes a pile right away', () => {
    for (const rules of [AUTOMATIC_POOP_RULES, custom(1), custom(24)]) {
      const p = withProfile({ nextPoopEventAt: freshPoopSchedule(withProfile(), rules, NOW) });
      expect(applyPoopAccumulation(p, 'Adult', NOW, rules)).toBe(p);
      expect(applyPoopAccumulation(p, 'Adult', new Date(T0 + 30 * 60 * 1000), rules)).toBe(p);
    }
  });
});

describe('the developer tools stay independent of the settings', () => {
  test('adding a pile, fast-forwarding and clearing work as ever (they take no rules: they are test tools), even when a profile has poop turned off', () => {
    const p = withProfile({ nextPoopEventAt: '' });
    const added = applyAddPoopPile(p, 'Adult', NOW, 'small');
    expect(added.poopPiles).toHaveLength(1);
    expect(added.nextPoopEventAt).toBe(at(POOP_PILE_ACCUMULATION_INTERVAL_HOURS));
    expect(applyDevFastForwardAccumulation(withProfile({ nextPoopEventAt: at(3) }), 'Adult', NOW).poopPiles).toHaveLength(1);
    const cleared = applyClearAllPiles(added, NOW);
    expect(cleared.poopPiles).toEqual([]);
    expect(cleared.nextPoopEventAt).toBe(at(5.5));
    expect(applyAddPoopPile(withProfile({ poopPiles: piles(MAX_POOP_PILES) }), 'Adult', NOW)).toEqual(withProfile({ poopPiles: piles(MAX_POOP_PILES) }));
    expect(DAY).toBe(24 * HOUR);
  });
});

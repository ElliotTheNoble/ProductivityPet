// How often pets poop: the settings a player (or, for a child, a parent) can choose, and the rules they turn into. Pure data and functions only (no storage, no profiles),
// so the household record, the settings store and the scheduler can all share them without importing each other.
//
//  - ON or OFF. ON is the default. OFF makes no NEW poop; piles already on the floor stay until they are cleaned, and the pet stays as dirty as it was.
//  - AUTOMATIC (the default, and exactly how poop has always worked): the first pile of a clean floor comes after a random 3 to 8 hours, then another pile every 2 hours while
//    it is not cleaned, up to MAX_POOP_PILES.
//  - CUSTOM: every event comes exactly `intervalHours` (1 to 24) after the moment it was scheduled, the first one included, and a pile that is due makes at most ONE pile when the
//    pet is next looked at (no catch-up), after which the next event is scheduled from that moment. The same limit of MAX_POOP_PILES applies.
//  - `changedAt` is when the settings were last changed on purpose. Whenever it differs from the one a profile's pets were last scheduled for, every living pet gets a fresh schedule
//    (see reconcilePoopSchedule in @/utils/pet-poop-check.ts). Absent = never changed (every existing profile): nothing is rescheduled and poop behaves as it always did.

export const MIN_POOP_INTERVAL_HOURS = 1;
export const MAX_POOP_INTERVAL_HOURS = 24;
// Where the stepper starts when a player first chooses Custom.
export const DEFAULT_CUSTOM_POOP_INTERVAL_HOURS = 4;

export type PoopMode = 'automatic' | 'custom';

export type PoopSettings = {
  enabled: boolean;
  mode: PoopMode;
  // Used only in Custom mode: a whole number of hours, 1 to 24.
  intervalHours: number;
  changedAt?: string;
};

export const DEFAULT_POOP_SETTINGS: PoopSettings = { enabled: true, mode: 'automatic', intervalHours: DEFAULT_CUSTOM_POOP_INTERVAL_HOURS };

// What the scheduler works with:
//  automatic / custom: poop is on;  off: no new poop;  unknown: the settings cannot be read safely right now (a child's household record is loading or unreadable), so no
//  new poop is made for that moment (never a fall-back to Automatic).
export type PoopRules = { kind: 'automatic' } | { kind: 'custom'; intervalMs: number } | { kind: 'off' } | { kind: 'unknown' };

export const AUTOMATIC_POOP_RULES: PoopRules = { kind: 'automatic' };
export const OFF_POOP_RULES: PoopRules = { kind: 'off' };
export const UNKNOWN_POOP_RULES: PoopRules = { kind: 'unknown' };

export function isValidPoopHours(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= MIN_POOP_INTERVAL_HOURS && value <= MAX_POOP_INTERVAL_HOURS;
}

// Keeps a stepper's value inside 1 to 24.
export function clampPoopHours(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CUSTOM_POOP_INTERVAL_HOURS;
  return Math.min(MAX_POOP_INTERVAL_HOURS, Math.max(MIN_POOP_INTERVAL_HOURS, Math.round(value)));
}

// Whatever was saved, made into valid settings: anything missing or wrong falls back to the default for that part (ON, Automatic, 4 hours), nothing else is guessed.
export function normalizePoopSettings(raw: unknown): PoopSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    enabled: r.enabled !== false,
    mode: r.mode === 'custom' ? 'custom' : 'automatic',
    intervalHours: isValidPoopHours(r.intervalHours) ? r.intervalHours : DEFAULT_CUSTOM_POOP_INTERVAL_HOURS,
    ...(typeof r.changedAt === 'string' && r.changedAt ? { changedAt: r.changedAt } : {}),
  };
}

export function rulesForPoopSettings(settings: PoopSettings): PoopRules {
  if (!settings.enabled) return OFF_POOP_RULES;
  if (settings.mode === 'custom') return { kind: 'custom', intervalMs: clampPoopHours(settings.intervalHours) * 60 * 60 * 1000 };
  return AUTOMATIC_POOP_RULES;
}

// Whether the rules let new poop be made at all right now.
export function poopMayHappen(rules: PoopRules): boolean {
  return rules.kind === 'automatic' || rules.kind === 'custom';
}

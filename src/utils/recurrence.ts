// Family Mode: recurring tasks and family events (appointments, birthdays). PURE rules only (dates in, answers out): nothing here reads or writes storage, so
// every rule can be tested alone. The saved records live in the household (see @/utils/household.ts).
//
// Dates are local calendar dates written 'YYYY-MM-DD'; a time of day is 'HH:MM'. Days of the week use JavaScript's numbering: 0 = Sunday ... 6 = Saturday.

export type RecurrenceRule =
  | { kind: 'daily' }
  | { kind: 'weekly' } // the weekday of the start date
  | { kind: 'monthly' } // the day of the month of the start date (the last day of a shorter month)
  | { kind: 'custom'; days: number[] }; // chosen weekdays

export type RecurringStatus = 'active' | 'paused' | 'stopped';

// A recurring assignment. It is only the RULE: each day it comes due, one ordinary household task (an "occurrence") is made from it, so approval, rewards and
// duplicate protection are exactly the ones every task already has. Completing an occurrence never touches the series.
export type RecurringTask = {
  id: string;
  text: string;
  room?: string;
  important?: boolean;
  reward: number;
  rule: RecurrenceRule;
  startDate: string;
  endDate?: string; // the last day it may come due; absent = until a parent stops it
  status: RecurringStatus;
  createdAt: string;
  // The newest date an occurrence was made for (so a date is never made twice, even from two tabs or after a restart).
  lastGeneratedDate?: string;
};

export const MAX_RECURRING_PER_CHILD = 30;
// A phone that was off for a long time makes at most this many missed occurrences when it is opened again (the rest are not made up).
export const MAX_CATCH_UP_DAYS = 31;
// Missed occurrences kept per child as history; the oldest beyond this are dropped.
export const MAX_MISSED_PER_CHILD = 200;

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidISODate(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  const m = ISO.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const date = new Date(y, mo - 1, d);
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
}

export function isValidTime(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

export function toISODate(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const m = ISO.exec(iso)!;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addDays(iso: string, n: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

export function weekdayOf(iso: string): number {
  return parseISODate(iso).getDay();
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function isValidRule(rule: unknown): rule is RecurrenceRule {
  if (!rule || typeof rule !== 'object') return false;
  const r = rule as { kind?: unknown; days?: unknown };
  if (r.kind === 'daily' || r.kind === 'weekly' || r.kind === 'monthly') return true;
  if (r.kind !== 'custom' || !Array.isArray(r.days) || r.days.length === 0) return false;
  return r.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) && new Set(r.days).size === r.days.length;
}

// The rule with its days sorted (custom), so two equal rules look equal.
export function cleanRule(rule: RecurrenceRule): RecurrenceRule {
  return rule.kind === 'custom' ? { kind: 'custom', days: [...rule.days].sort((a, b) => a - b) } : { kind: rule.kind };
}

// Does the rule make an occurrence on this date? (Only the rule: the start and end dates are checked by the caller / isDueOn.)
export function ruleHitsDate(rule: RecurrenceRule, startDate: string, date: string): boolean {
  switch (rule.kind) {
    case 'daily':
      return true;
    case 'weekly':
      return weekdayOf(date) === weekdayOf(startDate);
    case 'monthly': {
      const d = parseISODate(date);
      const wanted = parseISODate(startDate).getDate();
      return d.getDate() === Math.min(wanted, daysInMonth(d.getFullYear(), d.getMonth()));
    }
    case 'custom':
      return rule.days.includes(weekdayOf(date));
  }
}

export function isDueOn(series: Pick<RecurringTask, 'rule' | 'startDate' | 'endDate'>, date: string): boolean {
  if (date < series.startDate) return false;
  if (series.endDate && date > series.endDate) return false;
  return ruleHitsDate(series.rule, series.startDate, date);
}

// The dates an ACTIVE series still has to make occurrences for, oldest first, up to and including `today`: after the last date made (or from the start date),
// never more than MAX_CATCH_UP_DAYS back, never after the end date.
export function datesToGenerate(series: RecurringTask, today: string): string[] {
  if (series.status !== 'active') return [];
  const earliest = addDays(today, -(MAX_CATCH_UP_DAYS - 1));
  let from = series.lastGeneratedDate ? addDays(series.lastGeneratedDate, 1) : series.startDate;
  if (from < series.startDate) from = series.startDate;
  if (from < earliest) from = earliest;
  const last = series.endDate && series.endDate < today ? series.endDate : today;
  const out: string[] = [];
  for (let d = from; d <= last; d = addDays(d, 1)) if (isDueOn(series, d)) out.push(d);
  return out;
}

// ---- family events (appointments and birthdays) ----

export type FamilyEventKind = 'appointment' | 'birthday';
// Minutes before the event the in-app reminder starts showing. null = no reminder.
export const REMINDER_CHOICES: readonly (number | null)[] = [null, 0, 60, 1440, 10080];

export type FamilyEvent = {
  id: string;
  kind: FamilyEventKind;
  title: string; // an appointment's title, or the birthday person's name
  date: string; // an appointment's date; a birthday's date (its year only says where it started: it repeats every year)
  time?: string; // appointments only
  location?: string; // appointments only
  notes?: string;
  reminderMinutes: number | null;
  childIds: string[]; // the children who can see it
  createdAt: string;
};

export const MAX_EVENTS = 100;

// When does the event next happen on or after `today`? Appointments: their date (null once it has passed). Birthdays: the next time the month and day come round
// (29 February falls on 28 February in a year that has none).
export function nextOccurrence(event: Pick<FamilyEvent, 'kind' | 'date'>, today: string): string | null {
  if (event.kind === 'appointment') return event.date >= today ? event.date : null;
  const start = parseISODate(event.date);
  const todayYear = parseISODate(today).getFullYear();
  for (let year = todayYear; year <= todayYear + 1; year += 1) {
    const day = Math.min(start.getDate(), daysInMonth(year, start.getMonth()));
    const candidate = toISODate(new Date(year, start.getMonth(), day));
    if (candidate >= today && candidate >= event.date) return candidate;
  }
  return null;
}

// How many days from `today` until `date` (0 = today).
export function daysUntil(date: string, today: string): number {
  return Math.round((parseISODate(date).getTime() - parseISODate(today).getTime()) / 86400000);
}

// Is the in-app reminder showing for this occurrence right now? From `reminderMinutes` before the start (a birthday starts at the start of its day; an appointment
// at its time, or the start of its day when it has no time) until the end of that day.
export function isReminding(event: Pick<FamilyEvent, 'kind' | 'time' | 'reminderMinutes'>, occurrence: string, now: Date): boolean {
  if (event.reminderMinutes === null) return false;
  const day = parseISODate(occurrence);
  const [hh, mm] = event.kind === 'appointment' && event.time ? event.time.split(':').map(Number) : [0, 0];
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm).getTime();
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const t = now.getTime();
  return t >= start - event.reminderMinutes * 60000 && t < end;
}

export type UpcomingEvent = { event: FamilyEvent; date: string; daysAway: number; reminding: boolean };

// The events one child can see, soonest first, within `withinDays` of today.
export function upcomingEventsFor(events: readonly FamilyEvent[], childId: string, now: Date, withinDays = 90, limit = 8): UpcomingEvent[] {
  const today = toISODate(now);
  const out: UpcomingEvent[] = [];
  for (const event of events) {
    if (!event.childIds.includes(childId)) continue;
    const date = nextOccurrence(event, today);
    if (!date) continue;
    const daysAway = daysUntil(date, today);
    if (daysAway > withinDays) continue;
    out.push({ event, date, daysAway, reminding: isReminding(event, date, now) });
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || (a.event.time ?? '').localeCompare(b.event.time ?? '') || a.event.createdAt.localeCompare(b.event.createdAt));
  return out.slice(0, limit);
}

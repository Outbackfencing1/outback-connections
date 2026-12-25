// lib/work-calendar.ts
// The booked or free calendar: the weeks to show, when someone is next free,
// and whether what they told us is recent enough to repeat. Pure, so the
// fencer's page, the farmer's page, the ranking and the tests all agree.
// Every day here is a plain YYYY-MM-DD in Sydney time.

export type WorkCalendar = {
  /** Days they said they're booked. */
  booked_days: string[];
  /** When they last told us anything. */
  updated_at: string;
};

/** After this many days with no word, we say so instead of repeating it. */
export const FRESH_DAYS = 30;
/** Weeks a fencer can fill in. */
export const EDIT_WEEKS = 13;
/** Weeks a farmer sees. */
export const SHOW_WEEKS = 6;
/** How far ahead "next free" looks. Same as what they can fill in. */
const LOOK_WEEKS = EDIT_WEEKS;
/** Free weekdays that make a week worth calling free. */
const ENOUGH_DAYS = 3;

const DAY = 86_400_000;
const at = (ymd: string): number => Date.parse(`${ymd}T00:00:00Z`);
export const addDays = (ymd: string, n: number): string => new Date(at(ymd) + n * DAY).toISOString().slice(0, 10);

/** The Monday of the week a day is in. */
export function mondayOf(ymd: string): string {
  return addDays(ymd, -((new Date(at(ymd)).getUTCDay() + 6) % 7));
}

const part = (ymd: string, o: Intl.DateTimeFormatOptions): string =>
  new Intl.DateTimeFormat("en-AU", { timeZone: "UTC", ...o }).format(at(ymd));
/** "12 January" */
export const dayMonth = (ymd: string): string => part(ymd, { day: "numeric", month: "long" });
/** "Tuesday 12 January", for screen readers. */
export const longDay = (ymd: string): string => part(ymd, { weekday: "long", day: "numeric", month: "long" });

export type Week = {
  monday: string;
  /** "12 to 18 January", "28 December to 3 January" */
  label: string;
  days: { day: string; date: number; booked: boolean; past: boolean }[];
};

function weekLabel(monday: string): string {
  const sunday = addDays(monday, 6);
  const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7);
  return `${sameMonth ? Number(monday.slice(8)) : dayMonth(monday)} to ${dayMonth(sunday)}`;
}

/** This week and the ones after it, Monday to Sunday. */
export function weeksFrom(today: string, booked: readonly string[], count: number): Week[] {
  const taken = new Set(booked);
  const start = mondayOf(today);
  return Array.from({ length: count }, (_, w) => {
    const monday = addDays(start, w * 7);
    return {
      monday,
      label: weekLabel(monday),
      days: Array.from({ length: 7 }, (_, d) => {
        const day = addDays(monday, d);
        return { day, date: Number(day.slice(8)), booked: taken.has(day), past: day < today };
      }),
    };
  });
}

/** The first week with at least three free weekdays left. Null: none in sight. */
export function nextFreeWeek(today: string, booked: readonly string[]): { monday: string; weeksAway: number } | null {
  const weeks = weeksFrom(today, booked, LOOK_WEEKS);
  const i = weeks.findIndex((w) => w.days.slice(0, 5).filter((d) => !d.past && !d.booked).length >= ENOUGH_DAYS);
  return i < 0 ? null : { monday: weeks[i].monday, weeksAway: i };
}

export function isFresh(c: Pick<WorkCalendar, "updated_at">, now: Date = new Date()): boolean {
  const age = now.getTime() - new Date(c.updated_at).getTime();
  return Number.isFinite(age) && age <= FRESH_DAYS * DAY;
}

export type FreeLine = { fresh: boolean; headline: string; detail: string };

/**
 * What a farmer reads. Null when they've never said, because then we don't know
 * and there's nothing honest to show.
 */
export function freeLine(c: WorkCalendar | null | undefined, today: string, now: Date = new Date()): FreeLine | null {
  if (!c) return null;
  const said = dayMonth(sydneyDay(new Date(c.updated_at)));
  if (!isFresh(c, now)) {
    return { fresh: false, headline: "Ask when they're free", detail: `They last updated their calendar on ${said}.` };
  }
  const next = nextFreeWeek(today, c.booked_days);
  const headline = !next
    ? "Booked for the next three months"
    : next.weeksAway === 0
      ? "Next free: this week"
      : `Next free: week of ${dayMonth(next.monday)}`;
  return { fresh: true, headline, detail: `From their own calendar, updated ${said}.` };
}

function sydneyDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/**
 * Weeks until they're free, for the order of the list. Undefined when we don't
 * know or it's out of date: not knowing never moves anyone up or down.
 */
export function weeksUntilFree(c: WorkCalendar | null | undefined, today: string, now: Date = new Date()): number | undefined {
  if (!c || !isFresh(c, now)) return undefined;
  return nextFreeWeek(today, c.booked_days)?.weeksAway ?? LOOK_WEEKS;
}

/** One tap: a day or up to two weeks of them. Null when it isn't something we can save. */
export function checkDays(days: unknown, today: string): string[] | null {
  if (!Array.isArray(days) || days.length > 14) return null;
  const last = addDays(mondayOf(today), EDIT_WEEKS * 7 - 1);
  const ok = days.every((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(at(d)) && d >= mondayOf(today) && d <= last);
  return ok ? [...new Set(days as string[])] : null;
}

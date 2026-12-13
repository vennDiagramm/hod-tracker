/**
 * Kingdom Time (KT = UTC-2) helpers. AD days reset at 00:00 KT (10:00 AM PHT).
 * Trick: shift "now" by -2h, then read it with getUTC* methods = the KT clock.
 * Weeks are stored by their Monday date ("2026-11-30"); labels are computed.
 */

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAYS)[number];

export const DAY_NAMES: Record<Day, string> = {
  mon: "Monday", tue: "Tuesday", wed: "Wednesday",
  thu: "Thursday", fri: "Friday", sat: "Saturday",
};

const DAY_MS = 86_400_000;
const KT_OFFSET_MS = -2 * 60 * 60 * 1000;
const TRACKING_START = Date.UTC(2026, 10, 23); // Mon Nov 23, 2026 = Week 1 (months are 0-based)

export type Week = { monday: number; todayIndex: number }; // todayIndex: Mon=0 … Sat=5, Sun=6

/** The current AD week, in Kingdom Time. */
export function currentWeek(nowMs = Date.now()): Week {
  const kt = new Date(nowMs + KT_OFFSET_MS);
  const today = Date.UTC(kt.getUTCFullYear(), kt.getUTCMonth(), kt.getUTCDate());
  const todayIndex = (kt.getUTCDay() + 6) % 7; // JS: Sun=0 → shift so Mon=0
  return { monday: today - todayIndex * DAY_MS, todayIndex };
}

/** Storage key for a week: its Monday date, "2026-11-30". */
export const weekId = (monday: number) => new Date(monday).toISOString().slice(0, 10);

/** Turns a stored week id back into a timestamp. */
export const mondayOf = (id: string) => Date.parse(`${id}T00:00:00Z`);

export const weekNumber = (monday: number) =>
  Math.floor((monday - TRACKING_START) / (7 * DAY_MS)) + 1;

const fmt = (ms: number) =>
  new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Week 2 · Nov 30 – Dec 5" */
export const weekLabel = (monday: number) =>
  `Week ${weekNumber(monday)} · ${fmt(monday)} – ${fmt(monday + 5 * DAY_MS)}`;

/** "Nov 30" */
export const dayDate = (monday: number, day: Day) =>
  fmt(monday + DAYS.indexOf(day) * DAY_MS);

/** "Monday · KT Nov 30" */
export const dayLabel = (monday: number, day: Day) =>
  `${DAY_NAMES[day]} · KT ${dayDate(monday, day)}`;

/** Has this day ended, is it in progress, or hasn't it started? */
export function dayStatus(day: Day, week: Week = currentWeek()): "ended" | "today" | "future" {
  const i = DAYS.indexOf(day);
  return i < week.todayIndex ? "ended" : i === week.todayIndex ? "today" : "future";
}

/**
 * Parses a string into a Day, or returns null if it isn't a valid day name.
 */
export function parseDay(input: string): Day | null {
  const typed = input.trim().toLowerCase();
  if (typed.length < 3) return null;
  // "wed", "wedn", "wednesday" all start the word "wednesday"; "wedding" doesn't.
  return DAYS.find((d) => DAY_NAMES[d].toLowerCase().startsWith(typed)) ?? null;
}

/** Move a week's Monday by n weeks (n = -1 → last week). */
export const shiftWeeks = (monday: number, n: number) => monday + n * 7 * DAY_MS;

/** Has this day of the given week fully ended in KT? Past weeks: always; future weeks: never. */
/** When a day of a week ends in KT, as Unix seconds (for Discord's <t:…> times). */
export function dayEndUnix(week: string, day: Day): number {
  return Math.floor((mondayOf(week) + (DAYS.indexOf(day) + 1) * DAY_MS - KT_OFFSET_MS) / 1000);
}

export function isDayOver(week: string, day: Day, now: Week = currentWeek()): boolean {
  const monday = mondayOf(week);
  if (monday < now.monday) return true;
  if (monday > now.monday) return false;
  return dayStatus(day, now) === "ended";
}

/** Today's date in KT, as "2026-12-04". */
export const ktToday = (nowMs = Date.now()) =>
  new Date(nowMs + KT_OFFSET_MS).toISOString().slice(0, 10);

/** "2026-12-04" → "Dec 4" */
export const shortDate = (iso: string) => fmt(Date.parse(`${iso}T00:00:00Z`));

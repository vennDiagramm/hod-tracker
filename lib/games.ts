/**
 * Game calendar: the Survival Battle (SB) schedule and how each Alliance Duel (AD)
 * day matches it. Pure data + helpers (no database).
 * Edit this file when the game changes: every card and the daily post read from it.
 * All times are Kingdom Time (KT = UTC-2); slots start every 4 hours.
 */
import type { Day } from "./time";

export type SbTheme = "territory" | "soldiers" | "research" | "raven" | "heroes";

export const SB_THEMES: Record<SbTheme, { name: string; emoji: string }> = {
  territory: { name: "Build Territory", emoji: "🏰" },
  soldiers: { name: "Train Soldiers", emoji: "⚔️" },
  research: { name: "Technology Research", emoji: "🔬" },
  raven: { name: "Enhance Raven", emoji: "🪶" },
  heroes: { name: "Enhance Heroes", emoji: "🦸" },
};

/** Slot start hours (KT). */
export const SB_HOURS = [0, 4, 8, 12, 16, 20] as const;

/** SB themes by weekday (0 = Sunday … 6 = Saturday), one per slot in SB_HOURS order. */
export const SB_SCHEDULE: SbTheme[][] = [
  ["territory", "soldiers", "research", "raven", "heroes", "territory"], // Sunday
  ["heroes", "territory", "soldiers", "research", "raven", "heroes"],    // Monday
  ["territory", "soldiers", "research", "raven", "heroes", "territory"], // Tuesday
  ["soldiers", "research", "raven", "heroes", "territory", "soldiers"],  // Wednesday
  ["research", "raven", "heroes", "territory", "soldiers", "research"],  // Thursday
  ["raven", "heroes", "territory", "soldiers", "research", "raven"],     // Friday
  ["heroes", "territory", "soldiers", "research", "raven", "heroes"],    // Saturday
];

export type AdDayInfo = {
  number: number;            // Day 1 = Monday
  name: string;              // the AD theme
  emoji: string;
  sbMatch: SbTheme[];        // SB slots that also count for this AD day
  sbExtra?: { themes: SbTheme[]; note: string }; // optional extra SB slots
  note?: string;             // anything else to know
  anyTime: string[];         // tasks that count any time that day
  tips: string[];            // from the alliance infographics (to be filled in)
};

export const AD_DAYS: Record<Day, AdDayInfo> = {
  mon: {
    number: 1, name: "Enhance Raven", emoji: "🪶",
    sbMatch: ["raven"],
    sbExtra: { themes: ["heroes"], note: "only if you need more points" },
    anyTime: ["Complete Falcon quests", "Gathering"],
    tips: [],
  },
  tue: {
    number: 2, name: "Build Territory", emoji: "🏰",
    sbMatch: ["territory"],
    anyTime: ["UR Covert Operations", "UR Caravan", "Recruiting Survivors"],
    tips: [],
  },
  wed: {
    number: 3, name: "Technology Research", emoji: "🔬",
    sbMatch: ["research"],
    anyTime: ["Complete Falcon quests", "Opening Raven Gear"],
    tips: [],
  },
  thu: {
    number: 4, name: "Enhance Heroes", emoji: "🦸",
    sbMatch: ["heroes"],
    anyTime: ["Consuming Shards", "Using skill badges"],
    tips: [],
  },
  fri: {
    number: 5, name: "Train Soldiers", emoji: "⚔️",
    sbMatch: ["soldiers", "territory", "research"],
    anyTime: ["Complete Falcon quests"],
    tips: [],
  },
  sat: {
    number: 6, name: "Killing Event / Raid", emoji: "💀",
    sbMatch: [],
    note: "No Survival Battle match. Speedups of all types count.",
    anyTime: ["UR Covert Operations", "UR Caravan"],
    tips: [],
  },
};

const KT_OFFSET_MS = -2 * 60 * 60 * 1000;
const HOUR_MS = 3_600_000;

/** A KT calendar date as "YYYY-MM-DD", shifted by `offsetDays` from today (KT). */
export function ktDate(offsetDays = 0, nowMs = Date.now()): string {
  return new Date(nowMs + KT_OFFSET_MS + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Weekday of a KT date: 0 = Sunday … 6 = Saturday. */
export const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The AD day key for a KT date, or null on Sunday. */
export function adDayOf(date: string): Day | null {
  const keys: (Day | null)[] = [null, "mon", "tue", "wed", "thu", "fri", "sat"];
  return keys[weekdayOf(date)];
}

/** Unix seconds when an SB slot starts (KT date + hour), for Discord's local-time stamps. */
export const slotUnix = (date: string, hour: number) =>
  Math.floor((Date.parse(`${date}T00:00:00Z`) - KT_OFFSET_MS + hour * HOUR_MS) / 1000);

/** "04:00" */
export const hh = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

/** The SB slots of a KT date: hour, theme and start time. */
export function sbSlots(date: string) {
  return SB_SCHEDULE[weekdayOf(date)].map((theme, i) => ({
    hour: SB_HOURS[i], theme, start: slotUnix(date, SB_HOURS[i]),
  }));
}

/** Hours (KT) on that weekday when any of these SB themes run. */
export const hoursFor = (weekday: number, themes: SbTheme[]) =>
  SB_SCHEDULE[weekday].flatMap((t, i) => (themes.includes(t) ? [SB_HOURS[i]] : []));

/**
 * Caravan days: one run a day, 1 Driver seat + 1 VIP seat.
 *   16:00 KT on Mon / Wed / Fri / Sun · 21:00 KT on Tue / Thu / Sat
 * A seat is taken once a request for it is approved. VIP takes the VIP seat, Driver the
 * Driver seat, Epic Pass both. How far ahead people can book (7 or 14 days) is a setting
 * the developer changes with /dev caravan-days.
 * Days are KT dates ("2026-12-30").
 */
import { db } from "./firebase";
import { ktDate, weekdayOf } from "./games";
import type { Item } from "./dragonPoints";

export type Seat = "driver" | "vip";
const DAY = 24 * 60 * 60 * 1000;
const KT_TO_UTC = 2 * 60 * 60 * 1000;

/** Which seats a package takes. */
export const seatsOf = (item: Item): Seat[] => (item === "vip" ? ["vip"] : item === "driver" ? ["driver"] : ["driver", "vip"]);

/** The run's hour in KT: 16 on Mon/Wed/Fri/Sun, 21 on Tue/Thu/Sat. */
export const runHour = (day: string) => ([0, 1, 3, 5].includes(weekdayOf(day)) ? 16 : 21);

/** When the run starts (ms). */
export const runStart = (day: string) => Date.parse(`${day}T00:00:00Z`) + runHour(day) * 60 * 60 * 1000 + KT_TO_UTC;

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Wed Dec 30 · 16:00 KT" */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAY[d.getUTCDay()]} ${MONTH[d.getUTCMonth()]} ${d.getUTCDate()} · ${runHour(day)}:00 KT`;
}

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** The next `count` runs that haven't started yet (today's stays until it starts). */
export function upcomingDays(count: number, now = Date.now()): string[] {
  let day = ktDate(0, now);
  if (runStart(day) <= now) day = addDays(day, 1);
  return Array.from({ length: count }, (_, i) => addDays(day, i));
}

/** Has this run already started? */
export const isPast = (day: string, now = Date.now()) => runStart(day) <= now;

/** A booking as far as seats go: what was bought, for which day, by whom. */
export type Booking = { n: number; item: Item; day?: string; buyerId: string; partnerId?: string };

/** Who holds each seat on a day (approved bookings only). Ignores ticket `except`. */
export function seatHolders(day: string, approved: Booking[], except?: number): Partial<Record<Seat, Booking>> {
  const out: Partial<Record<Seat, Booking>> = {};
  for (const b of approved) {
    if (b.day !== day || b.n === except) continue;
    for (const s of seatsOf(b.item)) out[s] ??= b;
  }
  return out;
}

/** The seats this package would need that are already taken that day. */
export const takenFor = (item: Item, day: string, approved: Booking[], except?: number): Seat[] =>
  seatsOf(item).filter((s) => seatHolders(day, approved, except)[s]);

/** The soonest run after `day` (or from today), at `hour` if given, where every seat the package needs is free. */
export function nextFreeDay(item: Item, after: string | null, approved: Booking[], now = Date.now(), except?: number, hour?: number): string | null {
  const days = upcomingDays(60, now).filter((d) => (!after || d > after) && (!hour || runHour(d) === hour));
  return days.find((d) => !takenFor(item, d, approved, except).length) ?? null;
}

/** "VIP free · Driver taken" */
export function seatText(day: string, approved: Booking[]): string {
  const h = seatHolders(day, approved);
  return `Driver ${h.driver ? "taken" : "free"} · VIP ${h.vip ? "taken" : "free"}`;
}

// ---- Setting: how far ahead (developer) --------------------------------------------

const settings = () => db.collection("settings").doc("caravan");

export async function getBookingDays(): Promise<7 | 14> {
  return ((await settings().get()).data()?.days as number) === 14 ? 14 : 7;
}

export async function setBookingDays(days: 7 | 14) {
  await settings().set({ days }, { merge: true });
}

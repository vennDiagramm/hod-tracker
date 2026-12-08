/**
 * Turns screenshot readings into clean rows: merges overlapping screenshots,
 * converts numbers, and matches names to the roster.
 * Pure functions (no database), so the upload page runs them in the browser
 * and re-runs them instantly when a leader fixes a name or a day.
 */
import { normalize } from "../names";
import { rankCandidates } from "../match";
import { parseAmount } from "../amount";
import { POINTS } from "../points";
import type { Member } from "../roster";
import type { Day } from "../time";
import type { ScreenReading } from "./reader";

/** The roster as the browser gets it. */
export type RosterLite = Pick<Member, "id" | "name" | "key" | "nicknames">;

// ---- Names -------------------------------------------------------------------------

export type NameMatch = {
  status: "auto" | "check" | "unknown";
  memberId: string | null;                      // set when status = "auto"
  candidates: { id: string; name: string; score: number }[];
};

/**
 * auto    = exact name/nickname, or a clear best match → saved without asking
 * check   = a likely match, but a leader should confirm
 * unknown = nobody on the roster looks like this
 */
export function matchName(readName: string, roster: RosterLite[]): NameMatch {
  const ranked = rankCandidates(readName, roster.map((m) => ({ ...m, active: true })), 3);
  const candidates = ranked.map((c) => ({ id: c.member.id, name: c.member.name, score: c.score }));
  const [best, second] = candidates;

  if (!best || best.score < 60) return { status: "unknown", memberId: null, candidates };
  const clear = !second || second.score < best.score;
  if (best.score === 100 || (best.score >= 90 && clear)) return { status: "auto", memberId: best.id, candidates };
  return { status: "check", memberId: null, candidates };
}

/** A leader's decision for a read name: a member id, or "ignore". */
export type Picks = Record<string, string>;

/** The member a read name stands for, after the leader's picks. null = not saved. */
export function resolveName(key: string, match: NameMatch, picks: Picks): string | null {
  const pick = picks[key];
  if (pick === "ignore") return null;
  return pick ?? match.memberId;
}

// ---- Alliance Duel -----------------------------------------------------------------

export type AdImage = { id: string; reading: ScreenReading | null; dayOverride: Day | null };

export type AdRow = { day: Day; name: string; key: string; score: number };

export type AdCollected = {
  rows: AdRow[];                                // one per (day, read name); overlaps merged
  unsorted: string[];                           // image ids with no day: the leader must pick one
  skipped: { id: string; reason: string }[];    // images that aren't the AD daily ranking
};

export function collectAd(images: AdImage[]): AdCollected {
  const byKey = new Map<string, AdRow>();
  const unsorted: string[] = [];
  const skipped: { id: string; reason: string }[] = [];

  for (const img of images) {
    const r = img.reading;
    if (!r) continue;
    if (r.screen === "ad_weekly" && !img.dayOverride) {
      skipped.push({ id: img.id, reason: "Weekly tab (only Daily counts)" });
      continue;
    }
    if (r.screen !== "ad_daily" && r.screen !== "ad_weekly" && !img.dayOverride) {
      skipped.push({ id: img.id, reason: "Not an AD ranking screen" });
      continue;
    }
    const day = img.dayOverride ?? r.day;
    if (!day) {
      unsorted.push(img.id);
      continue;
    }
    for (const row of r.rows) {
      const score = parseAmount(row.value);
      const key = normalize(row.name);
      if (score === null || !key) continue;
      const id = `${day}|${key}`;
      const prev = byKey.get(id);
      // The same row on two overlapping screenshots: keep one (the higher score, in case one was mid-update).
      if (!prev || score > prev.score) byKey.set(id, { day, name: row.name, key, score });
    }
  }
  return { rows: [...byKey.values()], unsorted, skipped };
}

/** Final AD entries to save: one per member per day (highest score if a member appears twice). */
export function finalAd(rows: AdRow[], matches: Record<string, NameMatch>, picks: Picks) {
  const best = new Map<string, { memberId: string; day: Day; score: number }>();
  for (const row of rows) {
    const memberId = resolveName(row.key, matches[row.key], picks);
    if (!memberId) continue;
    const id = `${memberId}|${row.day}`;
    const prev = best.get(id);
    if (!prev || row.score > prev.score) best.set(id, { memberId, day: row.day, score: row.score });
  }
  return [...best.values()];
}

// ---- Cheese Trap -------------------------------------------------------------------

export type CheeseRow = { name: string; key: string; damage: number };

export type CheeseCollected = { rows: CheeseRow[]; skipped: { id: string; reason: string }[] };

export function collectCheese(images: { id: string; reading: ScreenReading | null }[]): CheeseCollected {
  const byKey = new Map<string, CheeseRow>();
  const skipped: { id: string; reason: string }[] = [];
  for (const img of images) {
    const r = img.reading;
    if (!r) continue;
    if (r.screen !== "cheese") {
      skipped.push({ id: img.id, reason: "Not a Cheese Trap reward screen" });
      continue;
    }
    for (const row of r.rows) {
      const damage = parseAmount(row.value);
      const key = normalize(row.name);
      if (damage === null || !key) continue;
      const prev = byKey.get(key);
      if (!prev || damage > prev.damage) byKey.set(key, { name: row.name, key, damage });
    }
  }
  return { rows: [...byKey.values()], skipped };
}

/** Final Cheese entries for one run: one per member. */
export function finalCheese(rows: CheeseRow[], matches: Record<string, NameMatch>, picks: Picks) {
  const best = new Map<string, number>();
  for (const row of rows) {
    const memberId = resolveName(row.key, matches[row.key], picks);
    if (!memberId) continue;
    best.set(memberId, Math.max(best.get(memberId) ?? 0, row.damage));
  }
  return [...best].map(([memberId, damage]) => ({ memberId, damage }));
}

/** Cheese points for one run: 10 at/above max, 5 below max or when max isn't known yet. */
export const reachedMax = (damage: number, maxAmount: number | null) =>
  maxAmount !== null && damage >= maxAmount;

export const cheeseRunPoints = (damage: number, maxAmount: number | null) =>
  POINTS.cheeseJoined + (reachedMax(damage, maxAmount) ? POINTS.cheeseMaxRewards : 0);

// ---- KvK top 100 --------------------------------------------------------------------

export type KvkRow = { name: string; key: string; points: number };

/** Everyone read from KvK ranking screenshots (overlaps merged). */
export function collectKvk(images: { id: string; reading: ScreenReading | null }[]): { rows: KvkRow[]; skipped: { id: string; reason: string }[] } {
  const byKey = new Map<string, KvkRow>();
  const skipped: { id: string; reason: string }[] = [];
  for (const img of images) {
    const r = img.reading;
    if (!r) continue;
    if (r.screen !== "kvk") {
      skipped.push({ id: img.id, reason: "Not a KvK ranking screen" });
      continue;
    }
    for (const row of r.rows) {
      const key = normalize(row.name);
      if (!key) continue;
      const points = parseAmount(row.value) ?? 0;
      const prev = byKey.get(key);
      if (!prev || points > prev.points) byKey.set(key, { name: row.name, key, points });
    }
  }
  return { rows: [...byKey.values()], skipped };
}

/**
 * Members who made the top 100. The ranking also lists other alliances, so a name
 * nobody on the roster resembles is skipped without asking.
 */
export function finalKvk(rows: KvkRow[], matches: Record<string, NameMatch>, picks: Picks): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const id = resolveName(row.key, matches[row.key], picks);
    if (id) ids.add(id);
  }
  return [...ids];
}

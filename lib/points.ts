/**
 * Event point rules in one place. Change a number here to change the rule.
 * Pure functions only (no database), so they can be tested without Firebase.
 */

export const POINTS = {
  cheeseJoined: 5,      // joined a Cheese Trap run
  cheeseMaxRewards: 5,  // extra, only if joined AND reached max rewards
  elixirJoined: 10,     // joined Elixir Scramble (Main or Sub)
  elixirNoShow: 0,      // didn't show: no points, no penalty (R4 decision, Dec 2026). Still marked 🚫 for the record.
  kvkJoined: 20,        // took part in KvK
  kvkTop100: 10,        // extra for reaching the top 100 (top 100 counts as taking part too)
} as const;

/** KvK for one member in one week. Top 100 implies taking part. */
export type KvkMark = { joined: boolean; top100: boolean; rank?: number };

export function kvkPoints(mark: KvkMark | undefined): number {
  if (!mark || (!mark.joined && !mark.top100)) return 0;
  return POINTS.kvkJoined + (mark.top100 ? POINTS.kvkTop100 : 0);
}

/** A leader's bonus (or, later, a deduction) given in a week. */
export type Bonus = { points: number; reason: string; by: string; at: number };

export const bonusPoints = (bonuses: Record<string, Bonus> = {}) =>
  Object.values(bonuses).reduce((sum, b) => sum + b.points, 0);

import type { Member } from "./roster";

/** One member's marks across a week's cheese runs: run number ("1", "2"…) → mark. Present = joined. */
export type CheeseMark = { max: boolean; damage?: number }; // damage: kept when read from a screenshot
export type CheeseMarks = Record<string, CheeseMark>;

export type ElixirRole = "main" | "sub";
export type ElixirReg = { role: ElixirRole; joined: boolean; excused: boolean };

/**
 * joined   → took part (+10)
 * no-show  → Main, didn't take part, not excused, and Friday is over (−5)
 * excused  → Main, didn't take part, excused by leadership (0)
 * pending  → hasn't joined yet and Friday KT isn't over (0 for now)
 * absent   → Sub who didn't take part (0)
 * none     → not registered (0)
 */
export type ElixirState = "joined" | "no-show" | "excused" | "pending" | "absent" | "none";

/** Points from all of a member's cheese runs this week. */
export function cheesePoints(marks: CheeseMarks = {}): number {
  return Object.values(marks).reduce(
    (sum, m) => sum + POINTS.cheeseJoined + (m.max ? POINTS.cheeseMaxRewards : 0),
    0,
  );
}

/**
 * Where a member stands in Elixir Scramble.
 * @param settled  true once Friday (KT) of that week has ended; no-shows only count after that.
 */
export function elixirState(reg: ElixirReg | undefined, settled: boolean): ElixirState {
  if (!reg) return "none";
  if (reg.joined) return "joined";
  if (!settled) return "pending";
  if (reg.role === "sub") return "absent";
  return reg.excused ? "excused" : "no-show";
}

export function elixirPoints(state: ElixirState): number {
  if (state === "joined") return POINTS.elixirJoined;
  if (state === "no-show") return POINTS.elixirNoShow;
  return 0;
}

/** AD + cheese + elixir + KvK + bonuses: the week's Dragon Points, never below 0. */
export const weeklyTotal = (ad: number, cheese: number, elixir: number, kvk = 0, bonus = 0) =>
  Math.max(0, ad + cheese + elixir + kvk + bonus);

// ---- Dragon Points ---------------------------------------------------------------------

export type Balance = { member: Member; earned: number; spent: number; balance: number; rank: number };

/**
 * Ranks balances high to low; ties share a rank (1, 1, 3) and are listed alphabetically.
 * Pure, so it can be tested without the database.
 */
export function rankBalances(
  members: Member[],
  earned: Record<string, number>,
  spent: Record<string, number>,
): Balance[] {
  const rows = members.map((member) => {
    const e = earned[member.id] ?? 0;
    const s = spent[member.id] ?? 0;
    return { member, earned: e, spent: s, balance: e - s, rank: 0 };
  }).sort((a, b) =>
    b.balance - a.balance ||
    a.member.name.localeCompare(b.member.name, "en", { sensitivity: "base" }));
  rows.forEach((r, i) => { r.rank = i > 0 && r.balance === rows[i - 1].balance ? rows[i - 1].rank : i + 1; });
  return rows;
}


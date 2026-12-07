/**
 * Event point rules in one place. Change a number here to change the rule.
 * Pure functions only (no database), so they can be tested without Firebase.
 */

export const POINTS = {
  cheeseJoined: 5,      // joined a Cheese Trap run
  cheeseMaxRewards: 5,  // extra, only if joined AND reached max rewards
  elixirJoined: 10,     // joined Elixir Scramble (Main or Sub)
  elixirNoShow: -5,     // Main/Starter who didn't show (not excused). Maybe -10 later.
} as const;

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

/** AD + cheese + elixir, never below 0. */
export const weeklyTotal = (ad: number, cheese: number, elixir: number) =>
  Math.max(0, ad + cheese + elixir);

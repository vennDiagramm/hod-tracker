/**
 * Weekly standings: AD + Cheese + Elixir per member, ranked.
 * Ties share a rank and are listed alphabetically (like the alliance's Excel).
 */
import { listMembers, type Member } from "./roster";
import type { Cell } from "./entries";
import { getWeekData } from "./events";
import { gradeOf } from "./scoring";
import { bonusPoints, cheesePoints, elixirPoints, elixirState, kvkPoints, weeklyTotal, type Bonus, type CheeseMarks, type ElixirState, type KvkMark } from "./points";
import { DAYS, isDayOver, type Day } from "./time";

/**
 * "total" = AD + Cheese + Elixir points (default) · "ad" = AD grade points only ·
 * "score" = AD in-game score, week total (days logged without a score count as 0).
 * "dp" = Dragon Points balance since Week 1 (lib/dragonPoints.ts; weekStandings treats it as total).
 */
export type Mode = "total" | "ad" | "score" | "dp";

export type Standing = {
  member: Member;
  points: number;   // what the ranking uses (total or AD, depending on mode)
  rank: number;
  ad: number;
  score: number;    // AD in-game score, week total
  cheese: number;
  elixir: number;
  kvk: number;
  bonus: number;
  kvkMark: KvkMark | undefined;
  bonuses: Record<string, Bonus>;
  cells: Partial<Record<Day, Cell>>;
  cheeseMarks: CheeseMarks;
  elixirState: ElixirState;
};

/**
 * @param includeAllActive  true for the current week: active members with nothing
 *                          logged yet still appear (with 0). Past weeks show only
 *                          members who have something recorded that week.
 */
export async function weekStandings(week: string, includeAllActive: boolean, mode: Mode = "total"): Promise<Standing[]> {
  const [data, members] = await Promise.all([getWeekData(week), listMembers(true)]);
  const settled = isDayOver(week, "fri"); // Elixir no-shows count only after Friday KT

  const rows: Standing[] = members
    .filter((m) =>
      data.cells[m.id] || data.cheese[m.id] || data.elixir[m.id] || data.kvk[m.id] || data.bonus[m.id] ||
      (includeAllActive && m.active))
    .map((m) => {
      const cells = data.cells[m.id] ?? {};
      const ad = DAYS.reduce((sum, d) => sum + (cells[d] ? gradeOf(cells[d]!.tier).points : 0), 0)
        + (data.adAdjust[m.id] ?? 0); // leader's correction, if any
      const cheeseMarks = data.cheese[m.id] ?? {};
      const cheese = cheesePoints(cheeseMarks);
      const state = elixirState(data.elixir[m.id], settled);
      const elixir = elixirPoints(state);
      const score = DAYS.reduce((sum, d) => sum + (cells[d]?.score ?? 0), 0);
      const kvkMark = data.kvk[m.id];
      const kvk = kvkPoints(kvkMark);
      const bonuses = data.bonus[m.id] ?? {};
      const bonus = bonusPoints(bonuses);
      const points = mode === "ad" ? ad : mode === "score" ? score : weeklyTotal(ad, cheese, elixir, kvk, bonus);
      return { member: m, points, rank: 0, ad, score, cheese, elixir, kvk, bonus, kvkMark, bonuses, cells, cheeseMarks, elixirState: state };
    })
    .sort((a, b) =>
      b.points - a.points ||
      a.member.name.localeCompare(b.member.name, "en", { sensitivity: "base" }));

  // Shared ranks: 1, 1, 1, 4 … (the next rank skips past the tie).
  rows.forEach((r, i) => {
    r.rank = i > 0 && r.points === rows[i - 1].points ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

/**
 * Weekly standings: AD + Cheese + Elixir per member, ranked.
 * Ties share a rank and are listed alphabetically (like the alliance's Excel).
 */
import { listMembers, type Member } from "./roster";
import type { Cell } from "./entries";
import { getWeekData } from "./events";
import { gradeOf } from "./scoring";
import { cheesePoints, elixirPoints, elixirState, weeklyTotal, type CheeseMarks, type ElixirState } from "./points";
import { DAYS, isDayOver, type Day } from "./time";

/**
 * "total" = AD + Cheese + Elixir points (default) · "ad" = AD grade points only ·
 * "score" = AD in-game score, week total (days logged without a score count as 0).
 */
export type Mode = "total" | "ad" | "score";

export type Standing = {
  member: Member;
  points: number;   // what the ranking uses (total or AD, depending on mode)
  rank: number;
  ad: number;
  score: number;    // AD in-game score, week total
  cheese: number;
  elixir: number;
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
      data.cells[m.id] || data.cheese[m.id] || data.elixir[m.id] || (includeAllActive && m.active))
    .map((m) => {
      const cells = data.cells[m.id] ?? {};
      const ad = DAYS.reduce((sum, d) => sum + (cells[d] ? gradeOf(cells[d]!.tier).points : 0), 0)
        + (data.adAdjust[m.id] ?? 0); // leader's correction, if any
      const cheeseMarks = data.cheese[m.id] ?? {};
      const cheese = cheesePoints(cheeseMarks);
      const state = elixirState(data.elixir[m.id], settled);
      const elixir = elixirPoints(state);
      const score = DAYS.reduce((sum, d) => sum + (cells[d]?.score ?? 0), 0);
      const points = mode === "ad" ? ad : mode === "score" ? score : weeklyTotal(ad, cheese, elixir);
      return { member: m, points, rank: 0, ad, score, cheese, elixir, cells, cheeseMarks, elixirState: state };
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

/**
 * Weekly standings: points per member, ranked.
 * Ties share a rank and are listed alphabetically (like the alliance's Excel).
 */
import { listMembers, type Member } from "./roster";
import { getWeekCells, type Cell } from "./entries";
import { gradeOf } from "./scoring";
import { DAYS, type Day } from "./time";

export type Standing = {
  member: Member;
  points: number;
  rank: number;
  cells: Partial<Record<Day, Cell>>;
};

/**
 * @param includeAllActive  true for the current week: active members with nothing
 *                          logged yet still appear (with 0). Past weeks show only
 *                          members who have entries that week.
 */
export async function weekStandings(week: string, includeAllActive: boolean): Promise<Standing[]> {
  const [cells, members] = await Promise.all([getWeekCells(week), listMembers(true)]);

  const rows: Standing[] = members
    .filter((m) => cells[m.id] || (includeAllActive && m.active))
    .map((m) => {
      const c = cells[m.id] ?? {};
      const points = DAYS.reduce((sum, d) => sum + (c[d] ? gradeOf(c[d]!.tier).points : 0), 0);
      return { member: m, points, rank: 0, cells: c };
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

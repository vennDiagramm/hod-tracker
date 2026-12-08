/**
 * Data for the public leaderboard page (/leaderboard), as plain JSON.
 * Server only (reads Firestore through weekStandings).
 */
import { weekStandings, type Mode } from "./standings";
import { getWeekData } from "./events";
import { gradeOf, type Grade } from "./scoring";
import { DAYS, currentWeek, mondayOf, shiftWeeks, weekId, weekLabel, weekNumber, type Day } from "./time";
import type { ElixirState } from "./points";

export type BoardRow = {
  position: number;           // 1, 2, 3 … in list order, even when tied
  name: string;
  points: number;
  ad: number;
  score: number;              // AD in-game score, week total
  topDays: Day[];             // days this member had the highest AD score
  noScoreDays: Day[];         // days logged by grade only (count as 0 in the score ranking)
  cheese: number;
  elixir: number;
  days: Partial<Record<Day, { grade: Grade; points: number; score: number | null }>>;
  cheeseRuns: { run: string; max: boolean; damage: number | null }[];
  elixirState: ElixirState;
};

export type Board = {
  week: string;
  label: string;
  isCurrent: boolean;
  view: Mode;
  updatedAt: number | null;    // ms; when scores were last saved for this week
  rows: BoardRow[];
  weeks: { id: string; label: string }[]; // newest first, for the week picker
};

/** Every tracked week, newest first. */
export function allWeeks(): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  for (let m = currentWeek().monday; weekNumber(m) >= 1; m = shiftWeeks(m, -1)) {
    out.push({ id: weekId(m), label: weekLabel(m) });
  }
  return out;
}

export async function getBoard(weekParam: unknown, viewParam: unknown): Promise<Board> {
  const weeks = allWeeks();
  const current = weeks[0]?.id ?? weekId(currentWeek().monday);
  const week = typeof weekParam === "string" && weeks.some((w) => w.id === weekParam) ? weekParam : current;
  const view: Mode = viewParam === "ad" ? "ad" : viewParam === "score" ? "score" : "total";

  const [standings, data] = await Promise.all([weekStandings(week, week === current, view), getWeekData(week)]);

  // Highest AD score of each day, for the little "1" on that day's square.
  const best = Object.fromEntries(DAYS.map((d) => [d, Math.max(0, ...standings.map((s) => s.cells[d]?.score ?? 0))]));

  return {
    week,
    label: weekLabel(mondayOf(week)),
    isCurrent: week === current,
    view,
    updatedAt: data.updatedAt,
    weeks,
    rows: standings.map((s, i) => ({
      position: i + 1,
      name: s.member.name,
      points: s.points,
      ad: s.ad,
      score: s.score,
      topDays: DAYS.filter((d) => best[d] > 0 && s.cells[d]?.score === best[d]),
      noScoreDays: DAYS.filter((d) => s.cells[d] && typeof s.cells[d]!.score !== "number"),
      cheese: s.cheese,
      elixir: s.elixir,
      days: Object.fromEntries(
        DAYS.filter((d) => s.cells[d]).map((d) => {
          const cell = s.cells[d]!;
          return [d, { ...gradeOf(cell.tier), score: typeof cell.score === "number" ? cell.score : null }];
        }),
      ),
      cheeseRuns: Object.entries(s.cheeseMarks)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([run, mark]) => ({ run, max: mark.max, damage: typeof mark.damage === "number" ? mark.damage : null })),
      elixirState: s.elixirState,
    })),
  };
}

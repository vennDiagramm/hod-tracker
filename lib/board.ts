/**
 * Data for the public leaderboard page (/leaderboard), as plain JSON.
 * Server only (reads Firestore through weekStandings).
 */
import { weekStandings, type Mode } from "./standings";
import { getWeekData } from "./events";
import { gradeOf, type Grade } from "./scoring";
import { DAYS, currentWeek, mondayOf, shiftWeeks, shortDate, weekId, weekLabel, weekNumber, type Day } from "./time";
import type { ElixirState } from "./points";
import { balancesUpdatedAt, getBalances, trackedWeeks } from "./dragonPoints";

export type BoardRow = {
  position: number;           // 1, 2, 3 … in list order, even when tied
  name: string;
  points: number;
  ad: number;
  score: number;              // AD in-game score, week total
  dayRanks: Partial<Record<Day, number>>; // 1, 2 or 3: this member's place among that day's AD scores
  noScoreDays: Day[];         // days logged by grade only (count as 0 in the score ranking)
  cheese: number;
  elixir: number;
  kvk: number;                // KvK points this week (+20 joined, +10 more for top 100)
  kvkTop100: boolean;
  bonus: number;              // leaders' bonuses this week
  bonusReasons: string[];
  earned: number;             // Dragon Points view: all weeks' totals since Week 1
  spent: number;              // Dragon Points view: seats bought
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
  // "ad" is the old grade-points view; links to it now show the in-game score.
  const view: Mode = viewParam === "ad" || viewParam === "score" ? "score" : viewParam === "dp" ? "dp" : "total";
  if (view === "dp") return dragonBoard(weeks, current);

  const [standings, data] = await Promise.all([weekStandings(week, week === current, view), getWeekData(week)]);

  // Each day's AD scores, high to low, for the little 1 / 2 / 3 on that day's square.
  // Ties share a place, like the ranking (1, 1, 3).
  const dayScores = Object.fromEntries(DAYS.map((d) => [d,
    standings.map((s) => s.cells[d]?.score ?? 0).filter((n) => n > 0).sort((a, b) => b - a)]));
  const dayRanks = (cells: (typeof standings)[number]["cells"]) => {
    const out: Partial<Record<Day, number>> = {};
    for (const d of DAYS) {
      const score = cells[d]?.score;
      if (typeof score !== "number" || score <= 0) continue;
      const place = dayScores[d].findIndex((n) => n === score) + 1;
      if (place >= 1 && place <= 3) out[d] = place;
    }
    return out;
  };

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
      dayRanks: dayRanks(s.cells),
      noScoreDays: DAYS.filter((d) => s.cells[d] && typeof s.cells[d]!.score !== "number"),
      cheese: s.cheese,
      elixir: s.elixir,
      kvk: s.kvk,
      kvkTop100: !!s.kvkMark?.top100,
      bonus: s.bonus,
      bonusReasons: Object.values(s.bonuses).sort((a, b) => a.at - b.at)
        .map((b) => `${b.points > 0 ? "+" : ""}${b.points}${b.reason ? ` ${b.reason}` : ""}`),
      earned: s.points,
      spent: 0,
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

/** The Dragon Points board: everyone's balance since Week 1 (earned − spent). */
async function dragonBoard(weeks: { id: string; label: string }[], current: string): Promise<Board> {
  const [balances, updatedAt] = await Promise.all([getBalances(), balancesUpdatedAt()]);
  const first = trackedWeeks()[0] ?? current;
  return {
    week: current,
    label: `Since Week 1 (${shortDate(first)})`,
    isCurrent: true,
    view: "dp",
    updatedAt,
    weeks,
    rows: balances.map((b, i) => ({
      position: i + 1,
      name: b.member.name,
      points: b.balance,
      ad: 0, score: 0, dayRanks: {}, noScoreDays: [], cheese: 0, elixir: 0,
      kvk: 0, kvkTop100: false, bonus: 0, bonusReasons: [],
      earned: b.earned,
      spent: b.spent,
      days: {}, cheeseRuns: [], elixirState: "none",
    })),
  };
}

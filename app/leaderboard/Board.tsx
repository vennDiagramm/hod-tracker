"use client";
/**
 * The leaderboard page's view: week picker, Total / AD toggle, search,
 * and a tap-to-open breakdown per member.
 * AD ranks by the in-game score; 1 / 2 / 3 on a day = that day's top three scores.
 */
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Board as BoardData, BoardRow } from "@/lib/board";
import { DAYS, DAY_NAMES } from "@/lib/time";
import { shortAmount, formatAmount } from "@/lib/amount";
import { TIERS } from "@/lib/scoring";

const GRADE_STYLE: Record<string, string> = {
  A: "bg-emerald-500 text-white",
  B: "bg-yellow-400 text-yellow-950",
  C: "bg-orange-500 text-white",
  X: "bg-red-500 text-white",
};
const EMPTY = "bg-zinc-200 dark:bg-zinc-800 text-zinc-400";
const MEDAL = ["🥇", "🥈", "🥉"];
const MEDAL_RING = [
  "ring-2 ring-amber-400/70 bg-amber-50 dark:bg-amber-950/30",
  "ring-2 ring-zinc-300 bg-zinc-50 dark:bg-zinc-800/40",
  "ring-2 ring-orange-300/70 bg-orange-50 dark:bg-orange-950/30",
];

const ELIXIR_TEXT: Record<string, string> = {
  joined: "Joined (+10)",
  "no-show": "No-show (−5)",
  excused: "Excused (0)",
  pending: "Registered, not joined yet",
  absent: "Sub, didn't join (0)",
  none: "Not registered",
};

const PLACE = ["1st", "2nd", "3rd"];
/** In the AD view: the day's place (1–3) shown on the square, with a ring. */
const placeOf = (row: BoardRow, d: (typeof DAYS)[number], view: BoardData["view"]) =>
  view === "score" ? row.dayRanks[d] : undefined;
const RING = "ring-2 ring-zinc-900 dark:ring-white";

/** The ranking value: points, or the in-game score in the AD view. */
const valueText = (row: BoardRow, view: BoardData["view"]) =>
  view === "score" ? shortAmount(row.points) : String(row.points);

function DaySquares({ row, view }: { row: BoardRow; view: BoardData["view"] }) {
  return (
    <div className="flex gap-0.5" aria-label="Alliance Duel grades, Monday to Saturday">
      {DAYS.map((d) => {
        const day = row.days[d];
        const place = placeOf(row, d, view);
        return (
          <span key={d} title={`${DAY_NAMES[d]}: ${day ? day.grade : "not logged"}${place ? ` · ${PLACE[place - 1]} that day` : ""}`}
            className={`grid h-4 w-4 place-items-center rounded-[3px] text-[10px] font-bold leading-none ${day ? GRADE_STYLE[day.grade] : EMPTY}`}>
            {place ?? ""}
          </span>
        );
      })}
    </div>
  );
}

function Breakdown({ row, view }: { row: BoardRow; view: BoardData["view"] }) {
  return (
    <div className="mt-3 space-y-3 text-sm">
      <div className="grid grid-cols-6 gap-1 text-center">
        {DAYS.map((d) => {
          const day = row.days[d];
          const place = placeOf(row, d, view);
          return (
            <div key={d} className="rounded-lg bg-zinc-100 dark:bg-zinc-800/60 py-1.5">
              <div className="text-[11px] text-zinc-500">{DAY_NAMES[d].slice(0, 3)}</div>
              <div className={`mx-auto my-1 grid h-6 w-6 place-items-center rounded-md text-xs font-semibold ${day ? GRADE_STYLE[day.grade] : EMPTY} ${place ? RING : ""}`}>
                {place ?? (day ? day.grade : "–")}
              </div>
              <div className="text-[11px] tabular-nums text-zinc-500">{day?.score != null ? shortAmount(day.score) : day ? `${day.points} pts` : ""}</div>
            </div>
          );
        })}
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
        <div className="rounded-lg bg-zinc-100 dark:bg-zinc-800/60 p-2"><dt className="text-[11px] text-zinc-500">{view === "score" ? "AD score" : "Alliance Duel"}</dt><dd className="font-semibold tabular-nums" title={view === "score" ? formatAmount(row.score) : undefined}>{view === "score" ? shortAmount(row.score) : row.ad}</dd></div>
        <div className={`rounded-lg bg-zinc-100 dark:bg-zinc-800/60 p-2 ${view !== "total" ? "opacity-50" : ""}`}><dt className="text-[11px] text-zinc-500">Cheese</dt><dd className="font-semibold tabular-nums">{row.cheese}</dd></div>
        <div className={`rounded-lg bg-zinc-100 dark:bg-zinc-800/60 p-2 ${view !== "total" ? "opacity-50" : ""}`}><dt className="text-[11px] text-zinc-500">Elixir</dt><dd className="font-semibold tabular-nums">{row.elixir}</dd></div>
        <div className={`rounded-lg bg-zinc-100 dark:bg-zinc-800/60 p-2 ${view !== "total" ? "opacity-50" : ""}`}><dt className="text-[11px] text-zinc-500">KvK</dt><dd className="font-semibold tabular-nums">{row.kvk}</dd></div>
        <div className={`rounded-lg bg-zinc-100 dark:bg-zinc-800/60 p-2 ${view !== "total" ? "opacity-50" : ""}`}><dt className="text-[11px] text-zinc-500">Bonus</dt><dd className="font-semibold tabular-nums">{row.bonus}</dd></div>
      </dl>

      <div>
        <div className="text-[11px] text-zinc-500">Cheese Trap runs</div>
        {row.cheeseRuns.length ? (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {row.cheeseRuns.map((r) => (
              <li key={r.run} className="rounded-full bg-zinc-100 dark:bg-zinc-800/60 px-2.5 py-1 text-xs">
                🧀 Run {r.run} · {r.max ? "max (+10)" : "joined (+5)"}{r.damage != null ? ` · ${shortAmount(r.damage)}` : ""}
              </li>
            ))}
          </ul>
        ) : <p className="text-zinc-500">None this week</p>}
      </div>

      <div>
        <div className="text-[11px] text-zinc-500">Elixir Scramble</div>
        <p>{ELIXIR_TEXT[row.elixirState] ?? row.elixirState}</p>
      </div>

      <div>
        <div className="text-[11px] text-zinc-500">KvK</div>
        <p>{row.kvk ? (row.kvkTop100 ? "Took part, top 100 (+30)" : "Took part (+20)") : "Not recorded"}</p>
      </div>

      {row.bonusReasons.length > 0 && (
        <div>
          <div className="text-[11px] text-zinc-500">Bonuses</div>
          <ul className="mt-1 space-y-0.5">{row.bonusReasons.map((b, i) => <li key={i}>⭐ {b}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** Computer screens: everything in one table, no tapping needed. Also used on the home page. */
export function WideTable({ rows, view, medals }: { rows: BoardRow[]; view: BoardData["view"]; medals: boolean }) {
  return (
    <div className="hidden overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 lg:block">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
          <tr>
            <th className="w-14 px-3 py-3 text-left">#</th>
            <th className="px-3 py-3 text-left">Player</th>
            {DAYS.map((d) => <th key={d} className="w-20 px-1 py-3 text-center">{DAY_NAMES[d].slice(0, 3)}</th>)}
            {view === "total" && <th className="w-16 px-2 py-3 text-right">AD</th>}
            {view === "total" && <th className="w-28 px-2 py-3 text-right">Cheese</th>}
            {view === "total" && <th className="w-20 px-2 py-3 text-right">Elixir</th>}
            {view === "total" && <th className="w-20 px-2 py-3 text-right">KvK</th>}
            {view === "total" && <th className="w-20 px-2 py-3 text-right">Bonus</th>}
            <th className="w-24 px-4 py-3 text-right">{view === "total" ? "Total" : "Score"}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r) => {
            const top = medals && r.position <= 3 ? r.position - 1 : -1;
            return (
              <tr key={r.name} className={top >= 0 ? ["bg-amber-50 dark:bg-amber-950/20", "bg-zinc-50 dark:bg-zinc-800/30", "bg-orange-50 dark:bg-orange-950/20"][top] : "bg-white dark:bg-zinc-950"}>
                <td className="px-3 py-2 text-lg font-bold tabular-nums text-zinc-500">{top >= 0 ? MEDAL[top] : r.position}</td>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                {DAYS.map((d) => {
                  const day = r.days[d];
                  const place = placeOf(r, d, view);
                  return (
                    <td key={d} className="px-1 py-2 text-center">
                      <div title={place ? `${PLACE[place - 1]} that day` : undefined}
                        className={`mx-auto grid h-6 w-6 place-items-center rounded-md text-xs font-semibold ${day ? GRADE_STYLE[day.grade] : EMPTY} ${place ? RING : ""}`}>
                        {place ?? (day ? day.grade : "–")}
                      </div>
                      <div className="mt-0.5 text-[11px] tabular-nums text-zinc-500">{day?.score != null ? shortAmount(day.score) : ""}</div>
                    </td>
                  );
                })}
                {view === "total" && <td className="px-2 py-2 text-right tabular-nums">{r.ad}</td>}
                {view === "total" && (
                  <td className="px-2 py-2 text-right tabular-nums" title={r.cheeseRuns.map((c) => `Run ${c.run}: ${c.max ? "max" : "joined"}`).join(", ")}>
                    <span className="mr-1">{"🧀".repeat(r.cheeseRuns.length)}</span>{r.cheese}
                  </td>
                )}
                {view === "total" && (
                  <td className="px-2 py-2 text-right tabular-nums" title={ELIXIR_TEXT[r.elixirState]}>
                    <span className="mr-1">{r.elixirState === "joined" ? "🧪" : r.elixirState === "no-show" ? "🚫" : ""}</span>{r.elixir}
                  </td>
                )}
                {view === "total" && (
                  <td className="px-2 py-2 text-right tabular-nums" title={r.kvk ? (r.kvkTop100 ? "Took part, top 100" : "Took part") : undefined}>
                    <span className="mr-1">{r.kvk ? (r.kvkTop100 ? "⚔️💯" : "⚔️") : ""}</span>{r.kvk}
                  </td>
                )}
                {view === "total" && (
                  <td className="px-2 py-2 text-right tabular-nums" title={r.bonusReasons.join("\n") || undefined}>
                    <span className="mr-1">{r.bonus > 0 ? "⭐" : ""}</span>{r.bonus}
                  </td>
                )}
                <td className="px-4 py-2 text-right text-lg font-bold tabular-nums" title={view === "score" ? formatAmount(r.points) : undefined}>{valueText(r, view)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Dragon Points: one simple table for every screen size (rank, name, earned, spent, balance). */
function DragonTable({ rows, medals }: { rows: BoardRow[]; medals: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-sm">
        <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900">
          <tr>
            <th className="w-12 px-3 py-3 text-left">#</th>
            <th className="px-3 py-3 text-left">Player</th>
            <th className="w-20 px-2 py-3 text-right">Earned</th>
            <th className="w-20 px-2 py-3 text-right">Spent</th>
            <th className="w-20 px-3 py-3 text-right">DP</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r) => {
            const top = medals && r.position <= 3 ? r.position - 1 : -1;
            return (
              <tr key={r.name} className={top >= 0 ? ["bg-amber-50 dark:bg-amber-950/20", "bg-zinc-50 dark:bg-zinc-800/30", "bg-orange-50 dark:bg-orange-950/20"][top] : "bg-white dark:bg-zinc-950"}>
                <td className="px-3 py-2 text-lg font-bold tabular-nums text-zinc-500">{top >= 0 ? MEDAL[top] : r.position}</td>
                <td className="truncate px-3 py-2 font-medium">{r.name}</td>
                <td className="px-2 py-2 text-right tabular-nums text-zinc-500">{r.earned}</td>
                <td className="px-2 py-2 text-right tabular-nums text-zinc-500">{r.spent ? `−${r.spent}` : "–"}</td>
                <td className="px-3 py-2 text-right text-lg font-bold tabular-nums">{r.points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Board({ board }: { board: BoardData }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const go = (week: string, view: string) =>
    router.push(`/leaderboard?week=${week}${view === "total" ? "" : `&view=${view}`}`);

  const q = query.trim().toLowerCase();
  const rows = q ? board.rows.filter((r) => r.name.toLowerCase().includes(q)) : board.rows;
  const logged = board.rows.filter((r) => r.points !== 0 || Object.keys(r.days).length).length;

  return (
    <main className="mx-auto max-w-2xl p-4 pb-12 lg:max-w-6xl lg:p-8">
      <header className="mb-4">
        <Link href="/" className="mb-1 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={20} height={20} className="h-5 w-5" />
          House of Dragons
        </Link>
        <h1 className="text-2xl font-bold">{board.view === "score" ? "Alliance Duel ranking" : board.view === "dp" ? "Dragon Points" : "Weekly ranking"}</h1>
        <p className="text-sm text-zinc-500">
          {board.label}
          {board.isCurrent && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">Live</span>}
        </p>
      </header>

      <div className="sticky top-0 z-10 -mx-4 mb-4 space-y-2 bg-white/90 px-4 py-2 backdrop-blur dark:bg-zinc-950/90">
        <div className="flex gap-2">
          <select aria-label="Week" className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-700"
            value={board.week} disabled={board.view === "dp"} onChange={(e) => go(e.target.value, board.view)}>
            {board.weeks.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
          </select>
          <div className="flex rounded-lg bg-zinc-100 p-1 text-sm dark:bg-zinc-900" role="tablist" aria-label="Points">
            {(["total", "score", "dp"] as const).map((v) => (
              <button key={v} role="tab" aria-selected={board.view === v} onClick={() => go(board.week, v)}
                className={`rounded-md px-3 py-1 ${board.view === v ? "bg-white font-medium shadow-sm dark:bg-zinc-800" : "text-zinc-500"}`}>
                {v === "total" ? "Total" : v === "score" ? "AD" : "DP"}
              </button>
            ))}
          </div>
        </div>
        <input className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
          placeholder="Find a member" aria-label="Find a member" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {board.rows.length === 0 && <p className="text-zinc-500">Nothing logged for this week yet.</p>}
      {board.rows.length > 0 && rows.length === 0 && <p className="text-zinc-500">No one matches “{query}”.</p>}

      {rows.length > 0 && board.view === "dp" && <DragonTable rows={rows} medals={!q} />}
      {rows.length > 0 && board.view !== "dp" && <WideTable rows={rows} view={board.view} medals={!q} />}

      <ol className={`space-y-2 lg:hidden ${board.view === "dp" ? "hidden" : ""}`}>
        {rows.map((row) => {
          const top = row.position <= 3 && !q ? row.position - 1 : -1;
          const isOpen = open === row.name;
          return (
            <li key={row.name} className={`rounded-xl border border-zinc-200 p-3 dark:border-zinc-800 ${top >= 0 ? MEDAL_RING[top] : "bg-white dark:bg-zinc-900"}`}>
              <button className="flex w-full items-center gap-3 text-left" aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : row.name)}>
                <span className="w-8 shrink-0 text-center text-lg font-bold tabular-nums text-zinc-500">
                  {top >= 0 ? MEDAL[top] : row.position}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{row.name}</span>
                  <span className="mt-1 flex items-center gap-2">
                    <DaySquares row={row} view={board.view} />
                    {board.view === "total" && (
                      <span className="text-xs">
                        {"🧀".repeat(row.cheeseRuns.length)}
                        {row.elixirState === "joined" ? "🧪" : row.elixirState === "no-show" ? "🚫" : ""}
                        {row.kvk ? "⚔️" : ""}
                        {row.bonus > 0 ? "⭐" : ""}
                      </span>
                    )}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-xl font-bold tabular-nums">{valueText(row, board.view)}</span>
                  <span className="block text-[11px] text-zinc-500">{board.view === "score" ? "score" : "pts"}</span>
                </span>
              </button>
              {isOpen && <Breakdown row={row} view={board.view} />}
            </li>
          );
        })}
      </ol>

      <footer className="mt-6 space-y-1 text-xs text-zinc-500">
        {board.view === "dp" && <p>Dragon Points = every week&apos;s total since Week 1, minus caravan VIP, driver and Epic Pass bought.</p>}
        <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${board.view === "dp" ? "hidden" : ""}`}>
          {(["A", "B", "C", "X"] as const).map((g) => (
            <span key={g} className="inline-flex items-center gap-1"><span className={`h-3 w-3 rounded-[3px] ${GRADE_STYLE[g]}`} /> {g}</span>
          ))}
          <span className="inline-flex items-center gap-1"><span className={`h-3 w-3 rounded-[3px] ${EMPTY}`} /> not logged</span>
          <span>🧀 cheese run</span><span>🧪 elixir</span><span>🚫 no-show</span><span>⚔️ KvK</span><span>💯 top 100</span><span>⭐ bonus</span>
        </p>
        <p>{board.rows.length} members · {logged} with points · ties listed alphabetically<span className="lg:hidden"> · tap a name for details</span></p>
        {board.view === "score" && <p>AD ranks by in-game points, week total · 1 / 2 / 3 on a day = that day&apos;s top three scores</p>}
        <p>AD per day: A {formatAmount(TIERS[8])}+ = 15 · B {formatAmount(TIERS[5])}+ = 10 · C {formatAmount(TIERS[2])}+ = 5</p>
      </footer>
    </main>
  );
}

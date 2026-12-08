/**
 * /leaderboard: the public weekly leaderboard (anyone with the link).
 *   ?week=YYYY-MM-DD  any tracked week (default: this week)
 *   ?view=score       Alliance Duel by in-game points (default: total; old ?view=ad links show this too)
 *   ?view=dp          Dragon Points balance since Week 1
 */
import { Suspense } from "react";
import type { Metadata } from "next";
import { getBoard } from "@/lib/board";
import Board from "./Board";

export const metadata: Metadata = {
  title: "HoD · Weekly Leaderboard",
  robots: { index: false, follow: false },
};

async function Data({ searchParams }: { searchParams: PageProps<"/leaderboard">["searchParams"] }) {
  const { week, view } = await searchParams;
  return <Board board={await getBoard(week, view)} />;
}

export default function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-2xl p-4 text-zinc-500">Loading the leaderboard…</main>}>
      <Data searchParams={searchParams} />
    </Suspense>
  );
}

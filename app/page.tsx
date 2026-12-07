/**
 * Home page (/): today's Alliance Duel, Survival Battle right now, and the top 5.
 * Data comes fresh on every visit; times show in the visitor's own time zone.
 */
import { Suspense } from "react";
import { connection } from "next/server";
import { getHome } from "@/lib/home";
import HomeView from "./HomeView";

async function Data() {
  await connection(); // "today" depends on when someone visits, so never prerender this
  return <HomeView data={await getHome()} />;
}

export default function Home() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-2xl p-4 text-zinc-500">Loading…</main>}>
      <Data />
    </Suspense>
  );
}

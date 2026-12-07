/**
 * /roster?t=<token>: add, remove and restore members. The token comes from /roster manage in Discord.
 */
import { Suspense } from "react";
import type { Metadata } from "next";
import RosterApp from "./RosterApp";

export const metadata: Metadata = {
  title: "HoD Tracker · Roster",
  robots: { index: false, follow: false },
  referrer: "no-referrer", // the link carries the leader's token: never pass it on
};

async function WithToken({ searchParams }: { searchParams: PageProps<"/roster">["searchParams"] }) {
  const t = (await searchParams).t;
  return <RosterApp token={typeof t === "string" ? t : ""} />;
}

export default function RosterPage({ searchParams }: PageProps<"/roster">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-xl p-4 text-zinc-500">Loading…</main>}>
      <WithToken searchParams={searchParams} />
    </Suspense>
  );
}

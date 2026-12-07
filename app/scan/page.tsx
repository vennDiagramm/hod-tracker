/**
 * /scan?t=<token>: the leaders' upload page. The token comes from /scan in Discord.
 */
import { Suspense } from "react";
import type { Metadata } from "next";
import ScanApp from "./ScanApp";

export const metadata: Metadata = {
  title: "HoD Tracker · Upload screenshots",
  robots: { index: false, follow: false },
  referrer: "no-referrer", // the link carries the leader's token: never pass it on
};

async function WithToken({ searchParams }: { searchParams: PageProps<"/scan">["searchParams"] }) {
  const t = (await searchParams).t;
  return <ScanApp token={typeof t === "string" ? t : ""} />;
}

export default function ScanPage({ searchParams }: PageProps<"/scan">) {
  return (
    <Suspense fallback={<main className="mx-auto max-w-xl p-4 text-zinc-500">Loading…</main>}>
      <WithToken searchParams={searchParams} />
    </Suspense>
  );
}

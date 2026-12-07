"use client";
/**
 * The home page's view. The clock runs in the browser: the current Survival Battle
 * slot, countdowns and local times update every second. Until the browser takes
 * over, times show in Kingdom Time only.
 */
import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { HomeData, HomeSlot } from "@/lib/home";
import { WideTable } from "./leaderboard/Board";

const card = "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900";
const MEDAL = ["🥇", "🥈", "🥉"];
const SLOT_SECONDS = 4 * 3600;

/** Seconds since 1970, ticking every second in the browser; null while rendering on the server. */
function useNow(): number | null {
  return useSyncExternalStore(
    (tick) => { const t = setInterval(tick, 1000); return () => clearInterval(t); },
    () => Math.floor(Date.now() / 1000),
    () => null,
  );
}

const kt = (hour: number) => `${String(hour).padStart(2, "0")}:00 KT`;
const local = (unix: number) => new Date(unix * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "1h 05m" / "12m 30s" */
function countdown(seconds: number) {
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m ${String(s).padStart(2, "0")}s`;
}

function SlotTime({ s, now }: { s: HomeSlot; now: number | null }) {
  return (
    <span className="tabular-nums">
      <span className="font-medium">{kt(s.hour)}</span>
      {now !== null && <span className="text-zinc-500"> · {local(s.start)} your time</span>}
    </span>
  );
}

function TodayAd({ data, now }: { data: HomeData; now: number | null }) {
  const ad = data.ad;
  if (!ad) {
    return (
      <section className={card}>
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Alliance Duel</p>
        <h2 className="mt-1 text-xl font-semibold">Rest day</h2>
        <p className="mt-1 text-sm text-zinc-500">No Alliance Duel on Sunday. Day 1 starts at the next reset.</p>
      </section>
    );
  }
  return (
    <section className={card}>
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Today&apos;s Alliance Duel · Day {ad.number}</p>
      <h2 className="mt-1 text-xl font-semibold">{ad.emoji} {ad.name}</h2>
      {ad.picture && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ad.picture} alt={`Alliance Duel Day ${ad.number}: ${ad.name}`} className="mt-3 w-full rounded-lg border border-zinc-200 dark:border-zinc-800" />
      )}
      <h3 className="mt-4 text-sm font-medium">{ad.windows.length ? "Survival Battle best match" : "Survival Battle"}</h3>
      {ad.windows.length ? (
        <ul className="mt-1 space-y-1 text-sm">
          {ad.windows.map((s) => <li key={s.hour}>{s.emoji} {s.name} · <SlotTime s={s} now={now} /></li>)}
        </ul>
      ) : null}
      {ad.extra.length > 0 && (
        <div className="mt-2 text-sm text-zinc-500">
          <p>Extra, {ad.extraNote}:</p>
          <ul className="space-y-1">{ad.extra.map((s) => <li key={s.hour}>{s.emoji} {s.name} · <SlotTime s={s} now={now} /></li>)}</ul>
        </div>
      )}
      {ad.note && <p className="mt-2 text-sm text-zinc-500">{ad.note}</p>}
    </section>
  );
}

function SbNow({ data, now }: { data: HomeData; now: number | null }) {
  const current = now === null ? -1 : data.slots.findLastIndex((s) => s.start <= now && now < s.start + SLOT_SECONDS);
  const nextSlot = now === null ? null : data.slots.find((s) => s.start > now) ?? data.tomorrowFirst;
  const cur = current >= 0 ? data.slots[current] : null;

  return (
    <section className={card}>
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Survival Battle now</p>
      {cur && now !== null ? (
        <>
          <h2 className="mt-1 text-xl font-semibold">{cur.emoji} {cur.name}{cur.match && " ⭐"}</h2>
          <p className="text-sm text-zinc-500 tabular-nums">Ends in {countdown(cur.start + SLOT_SECONDS - now)}</p>
        </>
      ) : (
        <h2 className="mt-1 text-xl font-semibold text-zinc-400">…</h2>
      )}
      {nextSlot && now !== null && (
        <p className="mt-2 text-sm">
          Next: {nextSlot.emoji} {nextSlot.name} <span className="text-zinc-500 tabular-nums">in {countdown(Math.max(0, nextSlot.start - now))}</span>
        </p>
      )}

      <ul className="mt-4 divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
        {data.slots.map((s, i) => (
          <li key={s.hour} className={`flex items-center justify-between gap-2 py-1.5 ${i === current ? "font-semibold" : ""} ${now !== null && s.start + SLOT_SECONDS <= now ? "text-zinc-400" : ""}`}>
            <span>{i === current ? "▸ " : ""}{s.emoji} {s.name}{s.match && " ⭐"}</span>
            <SlotTime s={s} now={now} />
          </li>
        ))}
      </ul>
      {data.ad && <p className="mt-2 text-xs text-zinc-500">⭐ also counts for today&apos;s Alliance Duel</p>}
    </section>
  );
}

/** Phones: the top 5 as a short list. */
function TopFive({ data }: { data: HomeData }) {
  const b = { ...data.board, top: data.board.top.slice(0, 5) };
  return (
    <section className={card}>
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Top 5 · {b.label}</p>
      {b.top.length ? (
        <ol className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
          {b.top.map((r) => (
            <li key={r.position} className="flex items-center gap-3 py-2">
              <span className="w-7 text-center text-lg tabular-nums text-zinc-500">{MEDAL[r.position - 1] ?? r.position}</span>
              <span className="flex-1 truncate font-medium">{r.name}</span>
              <span className="text-lg font-bold tabular-nums">{r.points}</span>
            </li>
          ))}
        </ol>
      ) : <p className="mt-2 text-sm text-zinc-500">Nothing logged yet this week.</p>}
      <Link href={`/leaderboard?week=${b.week}`} className="mt-3 inline-block text-sm font-medium underline decoration-dotted">
        Full leaderboard · all {b.total} members →
      </Link>
    </section>
  );
}

/** Computers: the top 10 across the full width, as on the leaderboard page. */
function TopTen({ data }: { data: HomeData }) {
  const b = data.board;
  return (
    <section className={card}>
      <div className="mb-3 flex items-baseline justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">Top 10 · {b.label}</p>
        <Link href={`/leaderboard?week=${b.week}`} className="text-sm font-medium underline decoration-dotted">Full leaderboard · all {b.total} members →</Link>
      </div>
      {b.top.length ? <WideTable rows={b.top} view="total" medals /> : <p className="text-sm text-zinc-500">Nothing logged yet this week.</p>}
    </section>
  );
}

export default function HomeView({ data }: { data: HomeData }) {
  const now = useNow();
  const ktClock = now === null ? "" : new Date((now - 2 * 3600) * 1000).toISOString().slice(11, 16);

  return (
    <main className="mx-auto w-full max-w-2xl p-4 pb-12 lg:max-w-5xl lg:p-8">
      <header className="mb-6 flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="House of Dragons banner" width={56} height={56} className="h-14 w-14 shrink-0 rounded-2xl bg-zinc-900 p-1.5 dark:bg-zinc-800" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">House of Dragons</h1>
          <p className="text-sm text-zinc-500">{data.dateLabel}{ktClock && <> · <span className="tabular-nums">{ktClock} KT now</span></>}</p>
        </div>
        <Link href="/leaderboard" className="hidden rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 sm:block dark:border-zinc-700 dark:hover:bg-zinc-800">Leaderboard</Link>
      </header>

      {/* Computers: [Alliance Duel][Survival Battle], then the top 10 across the full width.
          Phones: one column, with a short top 5. */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <TodayAd data={data} now={now} />
        <SbNow data={data} now={now} />
        <div className="lg:hidden"><TopFive data={data} /></div>
        <div className="hidden lg:col-span-2 lg:block"><TopTen data={data} /></div>
      </div>

      <footer className="mt-8 text-xs text-zinc-500">
        Kingdom Time (KT) = UTC−2 · reset at 00:00 KT. In Discord, try /help.
      </footer>
    </main>
  );
}

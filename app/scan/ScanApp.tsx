"use client";
/**
 * The upload page: drop screenshots → read them → check names → save.
 * Reading happens in batches of up to 10 screenshots (one AI request each).
 * Merging and name matching run here in the browser, so fixes apply instantly;
 * the server recalculates every point when saving.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { DAYS, DAY_NAMES, type Day } from "@/lib/time";
import { tierOf, gradeOf } from "@/lib/scoring";
import { parseAmount, formatAmount, shortAmount } from "@/lib/amount";
import {
  collectAd, collectCheese, collectKvk, finalAd, finalCheese, finalKvk, matchName, cheeseRunPoints,
  type NameMatch, type Picks, type RosterLite,
} from "@/lib/scan/merge";
import type { ScreenReading } from "@/lib/scan/reader";

// ---- Types --------------------------------------------------------------------------

type Session = {
  leader: string;
  expiresAt: number;
  weeks: { id: string; label: string; cheeseRuns: { run: number; date: string | null; level: string; maxAmount: number | null }[] }[];
  roster: RosterLite[];
  levelMax: Record<string, number>;
};

type Shot = {
  id: string;
  file: File;
  url: string;                       // preview
  reading: ScreenReading | null;
  status: "new" | "reading" | "done" | "error";
  dayOverride: Day | null;
};

type RunCard = { clientId: string; run: number | null; level: string; maxText: string; shots: Shot[] };

type SaveResult = {
  kvkTop100: number;
  adSaved: number;
  adReplaced: number;
  cheeseRuns: { run: number; saved: number; maxCount: number; isNew: boolean }[];
};

const BATCH = 10;
/** When Google's reader is busy: wait this many seconds, then try the batch again. */
const BUSY_WAITS = [10, 20, 40];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);
const newRun = (): RunCard => ({ clientId: uid(), run: null, level: "", maxText: "", shots: [] });

// ---- Image helpers --------------------------------------------------------------------

/** Shrinks a screenshot to 800px wide JPEG: still readable, much smaller to send. */
async function compress(file: File): Promise<{ mime: string; base64: string }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 800 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob: Blob = await new Promise((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Could not read image"))), "image/jpeg", 0.85));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { mime: "image/jpeg", base64: btoa(binary) };
}

const toShots = (files: FileList | null): Shot[] =>
  Array.from(files ?? [])
    .filter((f) => f.type.startsWith("image/"))
    .map((file) => ({ id: uid(), file, url: URL.createObjectURL(file), reading: null, status: "new", dayOverride: null }));

// ---- Small UI pieces ------------------------------------------------------------------

const card = "rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4";
const btn = "rounded-lg border border-zinc-300 dark:border-zinc-700 px-3 py-2 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50";
const btnMain = "rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 px-4 py-2.5 text-sm font-medium disabled:opacity-50";
const input = "rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm";

function FilePicker({ label, onFiles }: { label: string; onFiles: (s: Shot[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={btn} onClick={() => ref.current?.click()}>＋ {label}</button>
      <input
        ref={ref} type="file" accept="image/*" multiple hidden
        onChange={(e) => { onFiles(toShots(e.target.files)); e.target.value = ""; }}
      />
    </>
  );
}

function Thumbs({ shots, onRemove }: { shots: Shot[]; onRemove: (id: string) => void }) {
  if (!shots.length) return null;
  return (
    <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {shots.map((s) => (
        <div key={s.id} className="relative shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.url} alt="" className="h-24 w-12 rounded object-cover object-top border border-zinc-200 dark:border-zinc-800" />
          <span className="absolute bottom-0 inset-x-0 text-[10px] text-center bg-black/60 text-white rounded-b">
            {s.status === "done" ? "✓" : s.status === "reading" ? "…" : s.status === "error" ? "!" : ""}
          </span>
          <button
            aria-label="Remove screenshot"
            className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-zinc-800 text-white text-xs"
            onClick={() => onRemove(s.id)}
          >×</button>
        </div>
      ))}
    </div>
  );
}

/** Who a read name belongs to: shows the match, or a picker when a leader must decide. */
function NamePicker({
  readKey, match, picks, roster, setPick,
}: {
  readKey: string; match: NameMatch; picks: Picks; roster: RosterLite[];
  setPick: (key: string, value: string | null) => void;
}) {
  const pick = picks[readKey];
  const [open, setOpen] = useState(false);
  const chosen = pick ?? match.memberId ?? "";
  const nameOf = (id: string) => roster.find((m) => m.id === id)?.name ?? "?";

  if (!open && chosen && chosen !== "ignore") {
    return (
      <button className="text-left underline decoration-dotted" onClick={() => setOpen(true)}>
        {nameOf(chosen)}{pick ? " ✎" : ""}
      </button>
    );
  }
  if (!open && chosen === "ignore") {
    return <button className="text-left text-zinc-500 underline decoration-dotted" onClick={() => setOpen(true)}>Ignored</button>;
  }

  const others = roster.filter((m) => !match.candidates.some((c) => c.id === m.id));
  return (
    <select
      className={`${input} w-full ${chosen ? "" : "border-amber-500"}`}
      value={chosen}
      onChange={(e) => { setPick(readKey, e.target.value || null); setOpen(false); }}
    >
      <option value="">Choose…</option>
      {match.candidates.length > 0 && (
        <optgroup label="Did you mean">
          {match.candidates.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      )}
      <optgroup label="Everyone">
        {others.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </optgroup>
      <option value="ignore">Ignore (not in the alliance)</option>
    </select>
  );
}

// ---- The page -----------------------------------------------------------------------

export default function ScanApp({ token }: { token: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState(token ? "" : "This page needs a link from /scan in Discord.");
  const [week, setWeek] = useState("");
  const [adShots, setAdShots] = useState<Shot[]>([]);
  const [runs, setRuns] = useState<RunCard[]>([]);
  const [kvkShots, setKvkShots] = useState<Shot[]>([]);
  const [picks, setPicks] = useState<Picks>({});
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState<SaveResult | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Load the session once.
  useEffect(() => {
    if (!token) return;
    fetch(`/api/scan/session?t=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? "Could not load.");
        setSession(data);
        setWeek(data.weeks[0]?.id ?? "");
      })
      .catch((e) => setError(e.message));
  }, [token]);

  // A clock for "link expires in …".
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const roster = useMemo(() => session?.roster ?? [], [session]);
  const weekInfo = session?.weeks.find((w) => w.id === week);

  // ---- Derived results (re-run on every change) ----
  const ad = useMemo(() => collectAd(adShots.map((s) => ({ id: s.id, reading: s.reading, dayOverride: s.dayOverride }))), [adShots]);
  const cheese = useMemo(() => runs.map((r) => collectCheese(r.shots.map((s) => ({ id: s.id, reading: s.reading })))), [runs]);
  const kvk = useMemo(() => collectKvk(kvkShots.map((s) => ({ id: s.id, reading: s.reading }))), [kvkShots]);

  const matches = useMemo(() => {
    const out: Record<string, NameMatch> = {};
    const names = [...ad.rows, ...cheese.flatMap((c) => c.rows), ...kvk.rows];
    for (const r of names) out[r.key] ??= matchName(r.name, roster);
    return out;
  }, [ad, cheese, kvk, roster]);

  // KvK lists other alliances too: names nobody on the roster resembles are skipped, not asked about.
  const kvkOnly = useMemo(() => {
    const elsewhere = new Set([...ad.rows, ...cheese.flatMap((c) => c.rows)].map((r) => r.key));
    return new Set(kvk.rows.map((r) => r.key).filter((k) => !elsewhere.has(k)));
  }, [ad, cheese, kvk]);

  const undecided = useMemo(() => {
    const keys = new Set([...ad.rows, ...cheese.flatMap((c) => c.rows), ...kvk.rows].map((r) => r.key));
    return [...keys].filter((k) =>
      !picks[k] && matches[k]?.status !== "auto" && !(kvkOnly.has(k) && matches[k]?.status === "unknown"));
  }, [ad, cheese, kvk, kvkOnly, matches, picks]);

  const allShots = [...adShots, ...runs.flatMap((r) => r.shots), ...kvkShots];
  const unread = allShots.filter((s) => s.status === "new" || s.status === "error");
  const hasResults = allShots.some((s) => s.reading);
  const expired = session ? now > session.expiresAt : false;

  const setPick = (key: string, value: string | null) =>
    setPicks((p) => { const n = { ...p }; if (value) n[key] = value; else delete n[key]; return n; });

  const updateShot = (id: string, patch: Partial<Shot>) => {
    setAdShots((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setKvkShots((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setRuns((list) => list.map((r) => ({ ...r, shots: r.shots.map((s) => (s.id === id ? { ...s, ...patch } : s)) })));
  };
  const updateRun = (clientId: string, patch: Partial<RunCard>) =>
    setRuns((list) => list.map((r) => (r.clientId === clientId ? { ...r, ...patch } : r)));

  // ---- Reading ----
  async function readAll() {
    setError("");
    const groups: { kind: "ad" | "cheese" | "kvk"; shots: Shot[] }[] = [
      { kind: "ad", shots: adShots.filter((s) => s.status === "new" || s.status === "error") },
      ...runs.map((r) => ({ kind: "cheese" as const, shots: r.shots.filter((s) => s.status === "new" || s.status === "error") })),
      { kind: "kvk", shots: kvkShots.filter((s) => s.status === "new" || s.status === "error") },
    ];
    const batches = groups.flatMap((g) =>
      Array.from({ length: Math.ceil(g.shots.length / BATCH) }, (_, i) => ({ kind: g.kind, shots: g.shots.slice(i * BATCH, i * BATCH + BATCH) })));

    for (let b = 0; b < batches.length; b++) {
      const { kind, shots } = batches[b];
      setBusy(`Reading batch ${b + 1} of ${batches.length}…`);
      shots.forEach((s) => updateShot(s.id, { status: "reading" }));
      try {
        const images = await Promise.all(shots.map((s) => compress(s.file)));
        let res: Response;
        let data: { error?: string; readings?: ScreenReading[] };
        for (let attempt = 0; ; attempt++) {
          res = await fetch("/api/scan/read", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ t: token, kind, images }),
          });
          data = await res.json().catch(() => ({}));
          if (res.status !== 503 || attempt >= BUSY_WAITS.length) break;
          // Busy: count down, then send the same batch again.
          for (let s = BUSY_WAITS[attempt]; s > 0; s--) {
            setBusy(`Google's reader is busy. Trying batch ${b + 1} of ${batches.length} again in ${s}s…`);
            await sleep(1000);
          }
          setBusy(`Reading batch ${b + 1} of ${batches.length}…`);
        }
        if (!res.ok) throw new Error(data.error ?? "Reading failed.");
        const readings: ScreenReading[] = data.readings ?? [];
        shots.forEach((s, i) => {
          const reading = readings.find((r) => r.image === i) ?? null;
          updateShot(s.id, { reading, status: reading ? "done" : "error" });
        });
      } catch (e) {
        shots.forEach((s) => updateShot(s.id, { status: "error" }));
        setError(`${(e as Error).message} Screenshots marked "!" can be read again: tap Read screenshots again in a few minutes.`);
        if (/limit|expired/i.test((e as Error).message)) break;
      }
    }
    setBusy("");
  }

  // ---- Saving ----
  async function save() {
    setError("");
    setBusy("Saving…");
    try {
      const body = {
        t: token,
        week,
        ad: finalAd(ad.rows, matches, picks),
        cheese: runs.map((r, i) => ({
          clientId: r.clientId,
          run: r.run,
          level: r.level,
          maxAmount: parseAmount(r.maxText),
          entries: finalCheese(cheese[i].rows, matches, picks),
        })).filter((r) => r.entries.length || r.run),
        kvk: finalKvk(kvk.rows, matches, picks),
      };
      const res = await fetch("/api/scan/save", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Saving failed.");
      setSaved(data);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy("");
  }

  // ---- Screens ----
  if (error && !session) {
    return <main className="mx-auto max-w-xl p-4"><div className={card}><p>{error}</p></div></main>;
  }
  if (!session) return <main className="mx-auto max-w-xl p-4 text-zinc-500">Loading…</main>;

  if (saved) {
    return (
      <main className="mx-auto max-w-xl p-4 space-y-4">
        <div className={card}>
          <h1 className="text-lg font-semibold">Saved</h1>
          <ul className="mt-2 space-y-1 text-sm">
            <li>Alliance Duel: {saved.adSaved} results{saved.adReplaced ? ` (${saved.adReplaced} replaced older values)` : ""}</li>
            {saved.cheeseRuns.map((r) => (
              <li key={r.run}>Cheese {r.run}{r.isNew ? " (new run)" : ""}: {r.saved} members, {r.maxCount} at max rewards</li>
            ))}
            {saved.kvkTop100 > 0 && <li>KvK: {saved.kvkTop100} members in the top 100 (+30 each)</li>}
          </ul>
          <p className="mt-3 text-sm text-zinc-500">Check it in Discord with /leaderboards. Run /scan again for the next upload.</p>
        </div>
      </main>
    );
  }

  const minutesLeft = Math.max(0, Math.round((session.expiresAt - now) / 60_000));
  const adByDay = DAYS.map((d) => ({ day: d, rows: ad.rows.filter((r) => r.day === d) })).filter((g) => g.rows.length);
  const adAttention = adShots.filter((s) => ad.unsorted.includes(s.id) || ad.skipped.some((k) => k.id === s.id));

  return (
    <main className="mx-auto max-w-xl p-4 space-y-4 pb-28">
      <header>
        <h1 className="text-xl font-semibold">Upload screenshots</h1>
        <p className="text-sm text-zinc-500">
          {session.leader} · {expired ? "link expired: run /scan again" : `link works for ${minutesLeft} more min`}
        </p>
      </header>

      <div className={card}>
        <label className="text-sm font-medium" htmlFor="week">Week</label>
        <select id="week" className={`${input} mt-1 w-full`} value={week} onChange={(e) => setWeek(e.target.value)}>
          {session.weeks.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
        </select>
      </div>

      {/* ---- Alliance Duel ---- */}
      <section className={card}>
        <h2 className="font-medium">Alliance Duel</h2>
        <p className="text-sm text-zinc-500">Daily tab only. Any days, any order: the day is read from the screenshot.</p>
        <div className="mt-3"><FilePicker label="Add AD screenshots" onFiles={(s) => setAdShots((l) => [...l, ...s])} /></div>
        <Thumbs shots={adShots} onRemove={(id) => setAdShots((l) => l.filter((s) => s.id !== id))} />

        {adAttention.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-sm font-medium text-amber-600">Pick a day for these</p>
            {adAttention.map((s) => (
              <div key={s.id} className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.url} alt="" className="h-16 w-8 rounded object-cover object-top" />
                <span className="text-xs text-zinc-500 flex-1">
                  {ad.skipped.find((k) => k.id === s.id)?.reason ?? "Day tab not visible"}
                </span>
                <select className={input} value={s.dayOverride ?? ""}
                  onChange={(e) => updateShot(s.id, { dayOverride: (e.target.value || null) as Day | null })}>
                  <option value="">Skip</option>
                  {DAYS.map((d) => <option key={d} value={d}>{DAY_NAMES[d]}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}

        {adByDay.map(({ day, rows }) => (
          <div key={day} className="mt-4">
            <h3 className="text-sm font-medium">{DAY_NAMES[day]} · {rows.length} read</h3>
            <table className="mt-1 w-full text-sm table-fixed">
              <tbody>
                {[...rows].sort((a, b) => b.score - a.score).map((r) => {
                  const { grade, points } = gradeOf(tierOf(r.score));
                  const m = matches[r.key];
                  const needs = !picks[r.key] && m.status !== "auto";
                  return (
                    <tr key={`${day}${r.key}`} className={`border-t border-zinc-100 dark:border-zinc-800 ${needs ? "bg-amber-50 dark:bg-amber-950/30" : ""}`}>
                      <td className="py-1.5 pr-2 w-[42%]">
                        <NamePicker readKey={r.key} match={m} picks={picks} roster={roster} setPick={setPick} />
                        {(picks[r.key] || m.status !== "auto") && <div className="text-xs text-zinc-500 truncate">read: {r.name}</div>}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{formatAmount(r.score)}</td>
                      <td className="py-1.5 text-right w-16">{grade} · {points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>

      {/* ---- Cheese Trap ---- */}
      <section className={card}>
        <h2 className="font-medium">Cheese Trap</h2>
        <p className="text-sm text-zinc-500">One card per run. Shown in the screenshots = 5 points, at or above the max reward = 10.</p>

        {runs.map((r, i) => {
          const maxAmount = parseAmount(r.maxText);
          const rows = cheese[i]?.rows ?? [];
          const existing = weekInfo?.cheeseRuns ?? [];
          return (
            <div key={r.clientId} className="mt-4 rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
              <div className="flex items-center justify-between">
                <select className={input} value={r.run ?? ""}
                  onChange={(e) => {
                    const run = e.target.value ? Number(e.target.value) : null;
                    const info = existing.find((x) => x.run === run);
                    updateRun(r.clientId, {
                      run,
                      level: info?.level ?? r.level,
                      maxText: info?.maxAmount != null ? formatAmount(info.maxAmount) : r.maxText,
                    });
                  }}>
                  <option value="">New run</option>
                  {existing.map((x) => (
                    <option key={x.run} value={x.run}>
                      Add to Cheese {x.run}{x.date ? ` · ${x.date.slice(5)}` : ""}{x.level ? ` · Lv ${x.level}` : ""}
                    </option>
                  ))}
                </select>
                <button className="text-sm text-zinc-500" onClick={() => setRuns((l) => l.filter((x) => x.clientId !== r.clientId))}>Remove</button>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="text-xs text-zinc-500">Trap level
                  <input className={`${input} mt-1 w-full`} inputMode="numeric" value={r.level} placeholder="12"
                    onChange={(e) => {
                      const level = e.target.value.trim();
                      const remembered = session.levelMax[level];
                      updateRun(r.clientId, {
                        level,
                        maxText: !r.maxText && remembered ? formatAmount(remembered) : r.maxText,
                      });
                    }} />
                </label>
                <label className="text-xs text-zinc-500">Max reward at
                  <input className={`${input} mt-1 w-full`} value={r.maxText} placeholder="550M"
                    onChange={(e) => updateRun(r.clientId, { maxText: e.target.value })} />
                </label>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                {r.maxText.trim() === ""
                  ? "No max yet: everyone shown gets 5. You can add it later."
                  : maxAmount === null ? "⚠️ Not a number. Try 550M, 1.2B or 550,000,000."
                  : `Max reward: ${formatAmount(maxAmount)} ✓`}
              </p>

              <div className="mt-3"><FilePicker label="Add screenshots" onFiles={(s) => updateRun(r.clientId, { shots: [...r.shots, ...s] })} /></div>
              <Thumbs shots={r.shots} onRemove={(id) => updateRun(r.clientId, { shots: r.shots.filter((s) => s.id !== id) })} />
              {(cheese[i]?.skipped.length ?? 0) > 0 && (
                <p className="mt-2 text-xs text-amber-600">{cheese[i].skipped.length} screenshot(s) didn&apos;t look like a Cheese Trap reward screen and were skipped.</p>
              )}

              {rows.length > 0 && (
                <table className="mt-3 w-full text-sm table-fixed">
                  <tbody>
                    {[...rows].sort((a, b) => b.damage - a.damage).map((row) => {
                      const m = matches[row.key];
                      const needs = !picks[row.key] && m.status !== "auto";
                      return (
                        <tr key={row.key} className={`border-t border-zinc-100 dark:border-zinc-800 ${needs ? "bg-amber-50 dark:bg-amber-950/30" : ""}`}>
                          <td className="py-1.5 pr-2 w-[50%]">
                            <NamePicker readKey={row.key} match={m} picks={picks} roster={roster} setPick={setPick} />
                            {(picks[row.key] || m.status !== "auto") && <div className="text-xs text-zinc-500 truncate">read: {row.name}</div>}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{shortAmount(row.damage)}</td>
                          <td className="py-1.5 text-right w-12">{cheeseRunPoints(row.damage, maxAmount)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          );
        })}
        <div className="mt-3"><button className={btn} onClick={() => setRuns((l) => [...l, newRun()])}>＋ Add run</button></div>
      </section>

      {/* ---- KvK top 100 ---- */}
      <section className={card}>
        <h2 className="font-medium">KvK top 100</h2>
        <p className="text-sm text-zinc-500">
          The KvK personal ranking. Our members shown get took part + top 100 (+30). Other alliances are skipped.
          Took part only (+20) is recorded with /kvk record.
        </p>
        <div className="mt-3"><FilePicker label="Add KvK screenshots" onFiles={(s) => setKvkShots((l) => [...l, ...s])} /></div>
        <Thumbs shots={kvkShots} onRemove={(id) => setKvkShots((l) => l.filter((s) => s.id !== id))} />
        {kvk.skipped.length > 0 && (
          <p className="mt-2 text-xs text-amber-600">{kvk.skipped.length} screenshot(s) didn&apos;t look like a KvK ranking and were skipped.</p>
        )}
        {(() => {
          const ours = kvk.rows.filter((r) => !(kvkOnly.has(r.key) && matches[r.key]?.status === "unknown" && !picks[r.key]));
          const others = kvk.rows.length - ours.length;
          if (!kvk.rows.length) return null;
          return (
            <>
              <table className="mt-3 w-full text-sm table-fixed">
                <tbody>
                  {[...ours].sort((a, b) => b.points - a.points).map((row) => {
                    const m = matches[row.key];
                    const needs = !picks[row.key] && m.status !== "auto";
                    return (
                      <tr key={row.key} className={`border-t border-zinc-100 dark:border-zinc-800 ${needs ? "bg-amber-50 dark:bg-amber-950/30" : ""}`}>
                        <td className="py-1.5 pr-2 w-[60%]">
                          <NamePicker readKey={row.key} match={m} picks={picks} roster={roster} setPick={setPick} />
                          {(picks[row.key] || m.status !== "auto") && <div className="text-xs text-zinc-500 truncate">read: {row.name}</div>}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">{shortAmount(row.points)}</td>
                        <td className="py-1.5 text-right w-12">+30</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {others > 0 && <p className="mt-2 text-xs text-zinc-500">{others} name(s) from other alliances skipped.</p>}
            </>
          );
        })()}
      </section>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {/* ---- Action bar ---- */}
      <div className="fixed bottom-0 inset-x-0 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 p-3">
        <div className="mx-auto max-w-xl flex items-center gap-3">
          <span className="text-sm text-zinc-500 flex-1">
            {busy || (unread.length
              ? `${unread.length} screenshot(s) to read (${Math.ceil(unread.length / BATCH)} request${unread.length > BATCH ? "s" : ""})`
              : undecided.length ? `${undecided.length} name(s) to check` : hasResults ? "Ready to save" : "Add screenshots to start")}
          </span>
          {unread.length > 0 ? (
            <button className={btnMain} disabled={!!busy || expired} onClick={readAll}>Read screenshots</button>
          ) : (
            <button className={btnMain} disabled={!!busy || expired || !hasResults || undecided.length > 0} onClick={save}>Save all</button>
          )}
        </div>
      </div>
    </main>
  );
}

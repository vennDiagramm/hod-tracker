"use client";
/**
 * The roster page: add new joiners, remove leavers, restore people who come back.
 * Removing archives a member; nothing is ever deleted.
 */
import { useEffect, useState } from "react";
import type { RosterLite } from "@/lib/scan/merge";

type Lists = { roster: RosterLite[]; archived: RosterLite[] };
type Session = Lists & { leader: string; expiresAt: number };

const card = "rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4";
const btnMain = "rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 px-4 py-2.5 text-sm font-medium disabled:opacity-50";
const input = "rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm";

/** The roster list: add new joiners, remove leavers (archived, history kept), restore returners. */
function RosterPanel({
  token, roster, archived, onChange,
}: {
  token: string; roster: RosterLite[]; archived: RosterLite[];
  onChange: (lists: { roster: RosterLite[]; archived: RosterLite[] }) => void;
}) {
  const [name, setName] = useState("");
  const [filter, setFilter] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  async function act(action: "add" | "remove" | "restore", payload: { name?: string; memberId?: string }) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/roster", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token, action, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Couldn't change the roster.");
      onChange({ roster: data.roster, archived: data.archived });
      setNote({ text: data.message });
      if (action === "add") setName("");
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    }
    setConfirm(null);
    setBusy(false);
  }

  const q = filter.trim().toLowerCase();
  const shown = q ? roster.filter((m) => m.name.toLowerCase().includes(q)) : roster;
  // Typing a name that belongs to someone archived: offer to bring them back.
  const returning = name.trim() ? archived.find((m) => m.name.toLowerCase() === name.trim().toLowerCase()) : undefined;

  return (
    <section className={card}>
      <h2 className="font-medium">Roster · {roster.length} members</h2>

      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) act("add", { name }); }}>
        <input className={`${input} flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full in-game name" aria-label="New member's in-game name" />
        <button className={btnMain} disabled={busy || !name.trim()}>{returning ? "Restore" : "Add"}</button>
      </form>
      {returning && <p className="mt-1 text-xs text-zinc-500">{returning.name} was in the alliance before: their old record comes back.</p>}
      {note && <p className={`mt-2 text-sm ${note.bad ? "text-red-600" : "text-green-700 dark:text-green-400"}`}>{note.text}</p>}

      <input className={`${input} mt-4 w-full`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search the roster" aria-label="Search the roster" />
      <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
        {shown.map((m) => (
          <li key={m.id} className="flex items-center justify-between py-2">
            <span>{m.name}{m.nicknames.length ? <span className="text-zinc-500"> · {m.nicknames.join(", ")}</span> : null}</span>
            {confirm === m.id ? (
              <span className="flex gap-2">
                <button className="text-sm text-zinc-500" onClick={() => setConfirm(null)}>Cancel</button>
                <button className="text-sm text-red-600 font-medium" disabled={busy} onClick={() => act("remove", { memberId: m.id })}>Confirm remove</button>
              </span>
            ) : (
              <button className="text-sm text-zinc-500 hover:text-red-600" onClick={() => setConfirm(m.id)}>Remove</button>
            )}
          </li>
        ))}
        {shown.length === 0 && <li className="py-2 text-zinc-500">No one matches.</li>}
      </ul>

      {archived.length > 0 && (
        <div className="mt-4">
          <button className="text-sm text-zinc-500 underline decoration-dotted" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? "Hide" : "Show"} former members ({archived.length})
          </button>
          {showArchived && (
            <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800 text-sm">
              {archived.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2 text-zinc-500">
                  <span>{m.name}</span>
                  <button className="text-sm underline decoration-dotted" disabled={busy} onClick={() => act("restore", { memberId: m.id })}>Restore</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-zinc-500">Removed members keep their points for this week and past weeks, and drop off the leaderboard from next week.</p>
    </section>
  );
}


export default function RosterApp({ token }: { token: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState(token ? "" : "This page needs a link from /roster manage in Discord.");

  useEffect(() => {
    if (!token) return;
    fetch(`/api/roster?t=${encodeURIComponent(token)}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error ?? "Could not load.");
        setSession(data);
      })
      .catch((e) => setError(e.message));
  }, [token]);

  if (error) return <main className="mx-auto max-w-xl p-4"><div className={card}><p>{error}</p></div></main>;
  if (!session) return <main className="mx-auto max-w-xl p-4 text-zinc-500">Loading…</main>;

  return (
    <main className="mx-auto max-w-xl p-4 space-y-4">
      <header>
        <h1 className="text-xl font-semibold">Roster</h1>
        <p className="text-sm text-zinc-500">{session.leader} · link works until {new Date(session.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>
      </header>
      <RosterPanel token={token} roster={session.roster} archived={session.archived}
        onChange={(lists: Lists) => setSession((s) => (s ? { ...s, ...lists } : s))} />
    </main>
  );
}

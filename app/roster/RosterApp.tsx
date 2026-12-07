"use client";
/**
 * The roster page (/roster-manage): add new joiners, remove leavers, restore people
 * who come back, and add or remove nicknames. Removing archives a member; nothing
 * is ever deleted.
 * Phones: a numbered list; tap a member to edit. Computers: a numbered table.
 */
import { useEffect, useState } from "react";
import type { RosterLite } from "@/lib/scan/merge";
import { normalize } from "@/lib/names";

type Lists = { roster: RosterLite[]; archived: RosterLite[] };
type Session = Lists & { leader: string; expiresAt: number };
type Action = "add" | "remove" | "restore" | "nickname-add" | "nickname-remove";
type Act = (action: Action, payload: { name?: string; memberId?: string; nickname?: string }) => Promise<boolean>;

const card = "rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4";
const btnMain = "rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 px-4 py-2.5 text-sm font-medium disabled:opacity-50";
const input = "rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent px-3 py-2 text-sm";
const chip = "inline-flex items-center gap-1 rounded-full bg-zinc-100 dark:bg-zinc-800 px-2.5 py-0.5 text-xs";

const byName = (a: RosterLite, b: RosterLite) => normalize(a.name).localeCompare(normalize(b.name));

/** Nickname chips with ×, plus a small box to add one. */
function Nicknames({ m, act, busy }: { m: RosterLite; act: Act; busy: boolean }) {
  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {m.nicknames.map((n) => (
        <span key={n} className={chip}>
          {n}
          <button aria-label={`Remove nickname ${n}`} className="text-zinc-400 hover:text-red-600" disabled={busy}
            onClick={() => act("nickname-remove", { memberId: m.id, nickname: n })}>×</button>
        </span>
      ))}
      {adding ? (
        <form className="flex items-center gap-1" onSubmit={async (e) => {
          e.preventDefault();
          if (value.trim() && await act("nickname-add", { memberId: m.id, nickname: value })) { setValue(""); setAdding(false); }
        }}>
          <input autoFocus className="w-28 rounded-md border border-zinc-300 dark:border-zinc-700 bg-transparent px-2 py-0.5 text-xs"
            value={value} onChange={(e) => setValue(e.target.value)} placeholder="nickname" aria-label={`New nickname for ${m.name}`} />
          <button className="text-xs font-medium" disabled={busy || !value.trim()}>Add</button>
          <button type="button" className="text-xs text-zinc-500" onClick={() => { setAdding(false); setValue(""); }}>Cancel</button>
        </form>
      ) : (
        <button className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100" onClick={() => setAdding(true)}>+ nickname</button>
      )}
    </div>
  );
}

/** Remove, with a confirm step so a stray tap can't kick anyone. */
function RemoveButton({ m, act, busy }: { m: RosterLite; act: Act; busy: boolean }) {
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <span className="flex gap-3 whitespace-nowrap">
      <button className="text-sm text-zinc-500" onClick={() => setConfirm(false)}>Cancel</button>
      <button className="text-sm text-red-600 font-medium" disabled={busy} onClick={() => act("remove", { memberId: m.id })}>Confirm remove</button>
    </span>
  ) : (
    <button className="text-sm text-zinc-500 hover:text-red-600" onClick={() => setConfirm(true)}>Remove</button>
  );
}

function RosterPanel({ token, lists, onChange }: { token: string; lists: Lists; onChange: (l: Lists) => void }) {
  const [name, setName] = useState("");
  const [filter, setFilter] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const act: Act = async (action, payload) => {
    setBusy(true);
    setNote(null);
    let ok = false;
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
      ok = true;
    } catch (e) {
      setNote({ text: (e as Error).message, bad: true });
    }
    setBusy(false);
    return ok;
  };

  // Numbered A–Z (capitals and accents ignored); the number stays the same while searching.
  const numbered = [...lists.roster].sort(byName).map((m, i) => ({ m, n: i + 1 }));
  const q = normalize(filter);
  const shown = q ? numbered.filter(({ m }) => normalize(m.name).includes(q) || m.nicknames.some((k) => k.includes(q))) : numbered;
  const returning = name.trim() ? lists.archived.find((m) => normalize(m.name) === normalize(name)) : undefined;

  return (
    <section className={card}>
      <h2 className="font-medium">{lists.roster.length} members</h2>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) act("add", { name }); }}>
          <input className={`${input} min-w-0 flex-1`} value={name} onChange={(e) => setName(e.target.value)} placeholder="Add a member: full in-game name" aria-label="New member's in-game name" />
          <button className={btnMain} disabled={busy || !name.trim()}>{returning ? "Restore" : "Add"}</button>
        </form>
        <input className={input} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search names and nicknames" aria-label="Search the roster" />
      </div>
      {returning && <p className="mt-1 text-xs text-zinc-500">{returning.name} was in the alliance before: their old record comes back.</p>}
      {note && <p className={`mt-2 text-sm ${note.bad ? "text-red-600" : "text-green-700 dark:text-green-400"}`}>{note.text}</p>}

      {/* Phones: tap a member to edit nicknames or remove them. */}
      <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800 text-sm lg:hidden">
        {shown.map(({ m, n }) => (
          <li key={m.id} className="py-2">
            <button className="flex w-full items-baseline gap-2 text-left" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
              <span className="w-6 shrink-0 text-right text-xs tabular-nums text-zinc-400">{n}</span>
              <span className="flex-1">{m.name}{m.nicknames.length ? <span className="text-zinc-500"> · {m.nicknames.join(", ")}</span> : null}</span>
            </button>
            {open === m.id && (
              <div className="mt-2 ml-8 flex flex-col gap-2">
                <Nicknames m={m} act={act} busy={busy} />
                <div><RemoveButton m={m} act={act} busy={busy} /></div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* Computers: everything in one table, edit in place. */}
      <table className="mt-4 hidden w-full text-sm lg:table">
        <thead className="text-left text-xs uppercase tracking-wide text-zinc-500">
          <tr className="border-b border-zinc-200 dark:border-zinc-800">
            <th className="w-10 py-2 pr-2 text-right font-normal">#</th>
            <th className="w-72 px-3 py-2 font-normal">In-game name</th>
            <th className="px-3 py-2 font-normal">Nicknames</th>
            <th className="w-40 py-2 text-right font-normal" />
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {shown.map(({ m, n }) => (
            <tr key={m.id}>
              <td className="py-2 pr-2 text-right text-xs tabular-nums text-zinc-400">{n}</td>
              <td className="px-3 py-2 font-medium">{m.name}</td>
              <td className="px-3 py-2"><Nicknames m={m} act={act} busy={busy} /></td>
              <td className="py-2 text-right"><RemoveButton m={m} act={act} busy={busy} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && <p className="py-3 text-sm text-zinc-500">No one matches.</p>}

      {lists.archived.length > 0 && (
        <div className="mt-4">
          <button className="text-sm text-zinc-500 underline decoration-dotted" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? "Hide" : "Show"} former members ({lists.archived.length})
          </button>
          {showArchived && (
            <ul className="mt-2 grid gap-x-8 text-sm lg:grid-cols-3">
              {[...lists.archived].sort(byName).map((m) => (
                <li key={m.id} className="flex items-center justify-between border-b border-zinc-100 py-2 text-zinc-500 dark:border-zinc-800">
                  <span>{m.name}</span>
                  <button className="text-sm underline decoration-dotted" disabled={busy} onClick={() => act("restore", { memberId: m.id })}>Restore</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="mt-4 text-xs text-zinc-500">Removed members keep their points for this week and past weeks, and drop off the leaderboard from next week. Nicknames help /scan and the commands find people.</p>
    </section>
  );
}

export default function RosterApp({ token }: { token: string }) {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState(token ? "" : "This page needs a link from /roster-manage in Discord.");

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
    <main className="mx-auto max-w-xl space-y-4 p-4 lg:max-w-6xl lg:p-8">
      <header>
        <h1 className="text-xl font-semibold">Roster</h1>
        <p className="text-sm text-zinc-500">{session.leader} · link works until {new Date(session.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>
      </header>
      <RosterPanel token={token} lists={session} onChange={(lists) => setSession((s) => (s ? { ...s, ...lists } : s))} />
    </main>
  );
}

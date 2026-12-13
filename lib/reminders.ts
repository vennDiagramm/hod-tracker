/**
 * Reminders: private messages from the bot 30, 15, 5 and 2 minutes before a game event.
 *
 *   Elixir Scramble: anyone opts in with their group (Fridays, KT)
 *     "18"     +18 KT every week
 *     "turns"  +9 / +23 KT taking turns: odd weeks +9 (Week 3), even weeks +23 (Week 4)
 *   Personal: "Cheese at +22 KT every 1 day", made and seen only by its owner.
 *
 * A free outside timer (cron-job.org) calls /api/schedule/reminders every minute;
 * each call sends the pings that fell due since the last call.
 * Everything is kept in ONE document (settings/reminders), so a call costs two reads.
 * Server only (the pure parts are tested in scripts/test-reminders.ts).
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { currentWeek, shiftWeeks, weekNumber } from "./time";

export const PING_MINUTES = [30, 15, 5, 2] as const;
export const MAX_PERSONAL = 5;

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
const KT_TO_UTC = 2 * 60 * MIN; // KT is UTC−2: 00:00 KT = 02:00 UTC

export type ElixirGroup = "18" | "turns";
export type Personal = {
  what: string;    // e.g. "Cheese"
  minute: number;  // minutes after 00:00 KT, e.g. 22:00 → 1320
  every: number;   // days between, 1–14
  anchor: string;  // KT date of the first one, "2026-12-12"
};
export type UserReminders = {
  name: string;                       // Discord name, for logs
  elixir?: ElixirGroup;
  personal?: Record<string, Personal>;
  dm?: string;                        // their DM channel id, saved after the first message
};
export type AllReminders = Record<string, UserReminders>; // Discord user id → settings

export type Due = { userId: string; title: string; start: number; minutesBefore: number };

// ---- Times (pure) ------------------------------------------------------------------

/** "+22", "22", "22:30", "+9:05" → minutes after 00:00 KT, or null. */
export function parseKtTime(text: string): number | null {
  const m = text.trim().match(/^\+?(\d{1,2})(?::(\d{2}))?$/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h <= 23 && min <= 59 ? h * 60 + min : null;
}

/** 1320 → "+22", 1350 → "+22:30" (how the alliance writes KT times). */
export const ktLabel = (minute: number) =>
  `+${Math.floor(minute / 60)}${minute % 60 ? `:${String(minute % 60).padStart(2, "0")}` : ""}`;

/** A KT date ("2026-12-12") and minutes after midnight KT → real time (ms). */
const ktToMs = (isoDate: string, minute: number) => Date.parse(`${isoDate}T00:00:00Z`) + minute * MIN + KT_TO_UTC;

/** Elixir Scramble start for a group in the week starting `monday` (KT Monday as UTC-midnight ms). */
export function elixirStart(monday: number, group: ElixirGroup): number {
  const hour = group === "18" ? 18 : weekNumber(monday) % 2 === 1 ? 9 : 23;
  return monday + 4 * DAY + hour * 60 * MIN + KT_TO_UTC; // Friday
}

/** A personal reminder's starts between two times (ms). */
export function personalStarts(p: Personal, from: number, to: number): number[] {
  const first = ktToMs(p.anchor, p.minute);
  const step = p.every * DAY;
  const out: number[] = [];
  for (let k = Math.max(0, Math.ceil((from - first) / step)); first + k * step <= to; k++) out.push(first + k * step);
  return out;
}

/** The next start of a personal reminder after `now`. */
export const nextPersonal = (p: Personal, now: number) => personalStarts(p, now, now + 15 * DAY)[0] ?? null;

/** The next Elixir start for a group after `now`. */
export function nextElixir(group: ElixirGroup, now: number): number {
  const monday = currentWeek(now).monday;
  const thisWeek = elixirStart(monday, group);
  return thisWeek > now ? thisWeek : elixirStart(shiftWeeks(monday, 1), group);
}

/** Every ping due in (from, to]. */
export function duePings(all: AllReminders, from: number, to: number): Due[] {
  const lookahead = Math.max(...PING_MINUTES) * MIN;
  const out: Due[] = [];
  const add = (userId: string, title: string, start: number) => {
    for (const m of PING_MINUTES) {
      const at = start - m * MIN;
      if (at > from && at <= to) out.push({ userId, title, start, minutesBefore: m });
    }
  };
  const monday = currentWeek(from).monday;
  for (const [userId, u] of Object.entries(all)) {
    if (u.elixir) {
      for (const w of [shiftWeeks(monday, -1), monday, shiftWeeks(monday, 1)]) {
        add(userId, `Elixir Scramble (${u.elixir === "18" ? "+18" : weekNumber(w) % 2 === 1 ? "+9" : "+23"} KT)`, elixirStart(w, u.elixir));
      }
    }
    for (const p of Object.values(u.personal ?? {})) {
      for (const s of personalStarts(p, from, to + lookahead)) add(userId, `${p.what} (${ktLabel(p.minute)} KT)`, s);
    }
  }
  return out;
}

// ---- Storage -------------------------------------------------------------------------

const doc = () => db.collection("settings").doc("reminders");
const tickDoc = () => db.collection("settings").doc("reminderTick");

export async function getAll(): Promise<AllReminders> {
  return ((await doc().get()).data()?.users as AllReminders) ?? {};
}

export async function getUser(userId: string): Promise<UserReminders | null> {
  return (await getAll())[userId] ?? null;
}

/** Merges changes into one user's settings. A field set to null is removed. */
export async function updateUser(userId: string, name: string, changes: Record<string, unknown>) {
  const patch: Record<string, unknown> = { name };
  for (const [k, v] of Object.entries(changes)) patch[k] = v === null ? FieldValue.delete() : v;
  await doc().set({ users: { [userId]: patch } }, { merge: true });
}

/**
 * Claims the time window since the last call, so two calls never send the same ping.
 * Returns null if another call just ran. Never looks back more than 5 minutes,
 * so a long outage doesn't fire old pings all at once.
 */
export async function claimWindow(now: number): Promise<{ from: number; to: number } | null> {
  return db.runTransaction(async (tx) => {
    const last = ((await tx.get(tickDoc())).data()?.last as number) ?? now - MIN;
    if (now - last < 20 * 1000) return null;
    tx.set(tickDoc(), { last: now });
    return { from: Math.max(last, now - 5 * MIN), to: now };
  });
}

// ---- Sending -------------------------------------------------------------------------

async function discord(path: string, body: object) {
  const res = await fetch(`https://discord.com/api/v10${path}`, {
    method: "POST",
    headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return res.json();
}

/** Sends a private message; opens (and saves) the DM channel the first time. */
export async function sendDm(userId: string, content: string, known?: UserReminders | null) {
  let channel = known?.dm;
  if (!channel) {
    channel = (await discord("/users/@me/channels", { recipient_id: userId })).id as string;
    await doc().set({ users: { [userId]: { dm: channel } } }, { merge: true });
  }
  await discord(`/channels/${channel}/messages`, { content, allowed_mentions: { parse: [] } });
}

export function pingText(d: Due): string {
  const s = Math.floor(d.start / 1000);
  const icon = d.minutesBefore <= 2 ? "🚨" : d.minutesBefore <= 5 ? "⏰" : "🔔";
  return `${icon} **${d.title}** starts <t:${s}:R> (<t:${s}:t>)`;
}

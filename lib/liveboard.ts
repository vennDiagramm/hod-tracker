/**
 * The leaderboard picture in Discord.
 *  - /leaderboards posts it (one page of 20, ◀ ▶ to flip, a button to the web page).
 *  - /leaderboards-live posts a "live board" the bot keeps up to date: after every save,
 *    each live board is redrawn and its message edited (like reprinting the noticeboard).
 * Which week a board shows: this week once anything is saved for it, otherwise last week
 * (so on Monday morning the board keeps last week's final results until the first score).
 * Button id: bd:<live|post>:<total|score>:<week|current>:<page>
 * Server only.
 */
import { createHash } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { getWeekData } from "./events";
import { getBoard } from "./board";
import { pageCount } from "./boardImage";
import { row, text, type V2 } from "./discord";
import { siteUrl } from "./scan/token";
import { currentWeek, shiftWeeks, weekId, weekNumber } from "./time";
import type { Mode } from "./standings";

const boards = () => db.collection("liveBoards");

/** This week if anything has been saved for it yet, otherwise last week. */
export async function boardWeek(): Promise<string> {
  const now = currentWeek().monday;
  const thisWeek = weekId(now);
  const last = shiftWeeks(now, -1);
  if (weekNumber(last) < 1) return thisWeek;
  const d = await getWeekData(thisWeek);
  const hasData = Object.keys(d.cells).length + Object.keys(d.cheese).length + Object.keys(d.elixir).length > 0;
  return hasData ? thisWeek : weekId(last);
}

/** The Discord message: the picture, "updated" time, and ◀ ▶ / web buttons. */
export async function boardMessage(opts: { live: boolean; mode: Mode; week: string | null; page: number }): Promise<V2> {
  const week = opts.week ?? (await boardWeek());
  if (opts.mode === "ad") opts = { ...opts, mode: "score" }; // boards saved before "AD only" was removed
  const board = await getBoard(week, opts.mode);
  const pages = pageCount(board);
  const page = Math.min(Math.max(opts.page, 0), pages - 1);

  const base = siteUrl();
  const view = opts.mode === "total" ? "" : `&view=${opts.mode}`;
  // "v" is a fingerprint of the scores: it changes only when the scores do. Same scores →
  // same address → the picture comes straight from cache (fast flips). New scores → new
  // address → Discord fetches the fresh picture.
  const v = createHash("sha1").update(JSON.stringify([board.label, board.view, board.rows])).digest("base64url").slice(0, 12);

  // Live boards also mark each day's top 3 AD scores (1 / 2 / 3) on the squares.
  const imageUrl = (p: number) => `${base}/api/board/image?week=${week}${view}&page=${p}&v=${v}${opts.live && opts.mode !== "dp" ? "&places=1" : ""}`;
  const image = imageUrl(page);
  // The website has the same views: Total, AD (in-game score) and Dragon Points.
  const web = `${base}/leaderboard?week=${week}${view}`;
  const id = (p: number) => `bd:${opts.live ? "live" : "post"}:${opts.mode}:${opts.live ? "current" : week}:${p}`;

  // The picture sits outside the colored frame so Discord shows it at full width.
  return {
    components: [
      { type: 12, items: [{ media: { url: image }, description: `${board.label} leaderboard, page ${page + 1}` }] }, // 12 = media gallery
      // When the scores last changed (not when this picture was made), so flipping pages doesn't reset it.
      text(`-# ${opts.live ? "Live board · " : ""}${board.updatedAt ? `${opts.mode === "dp" ? "Points" : "Scores"} updated <t:${Math.floor(board.updatedAt / 1000)}:R>` : board.label}`),
      row(
        { type: 2, style: 2, label: "◀ Prev", custom_id: id(page - 1), disabled: page === 0 },
        { type: 2, style: 2, label: `${page + 1} / ${pages}`, custom_id: `${id(page)}:noop`, disabled: true },
        { type: 2, style: 2, label: "Next ▶", custom_id: id(page + 1), disabled: page >= pages - 1 },
        { type: 2, style: 5, label: "Web", url: web }, // 5 = link button
      ),
    ],
  };
}

// ---- Live boards ------------------------------------------------------------------

export type LiveBoard = { channelId: string; messageId: string; mode: Mode; page: number };

/** Remembers a live board; one per channel (an older one there stops updating). */
export async function saveLiveBoard(b: LiveBoard, by: string) {
  const old = await boards().where("channelId", "==", b.channelId).get();
  const batch = db.batch();
  old.docs.forEach((d) => batch.delete(d.ref));
  batch.set(boards().doc(b.messageId), { ...b, by, createdAt: FieldValue.serverTimestamp() });
  await batch.commit();
}

/** Remembers which page a live board is on, so updates keep that page. */
export async function setLiveBoardPage(messageId: string, page: number) {
  const ref = boards().doc(messageId);
  if ((await ref.get()).exists) await ref.update({ page });
}

/** Redraws every live board. Called after anything is saved. Never throws. */
export async function refreshLiveBoards(): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    console.warn("refreshLiveBoards: DISCORD_BOT_TOKEN is not set; live boards can't update.");
    return;
  }
  const snap = await boards().get().catch((err) => { console.error("refreshLiveBoards", err); return null; });
  if (!snap) return;
  // One board at a time, each on its own: one failing never stops the others.
  for (const doc of snap.docs) {
    const b = doc.data() as LiveBoard;
    try {
      const msg = await boardMessage({ live: true, mode: b.mode, week: null, page: b.page ?? 0 });
      const send = () => fetch(`https://discord.com/api/v10/channels/${b.channelId}/messages/${b.messageId}`, {
        method: "PATCH",
        headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ components: msg.components, flags: 1 << 15 }),
      });
      let res = await send();
      // Discord busy or asking us to slow down: wait a moment, try once more.
      if (res.status === 429 || res.status >= 500) {
        const wait = Number((await res.json().catch(() => ({})))?.retry_after ?? 1);
        await new Promise((r) => setTimeout(r, Math.min(5, Math.max(0.5, wait)) * 1000));
        res = await send();
      }
      if (res.status === 404) await doc.ref.delete(); // the message was deleted: stop updating it
      else if (!res.ok) console.error("refreshLiveBoards", b.channelId, b.mode, res.status, await res.text());
    } catch (err) {
      console.error("refreshLiveBoards", b.channelId, b.mode, err);
    }
  }
}

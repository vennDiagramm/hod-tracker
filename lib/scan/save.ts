/**
 * Saves what a leader confirmed on the upload page.
 * Everything is recalculated here from the raw numbers; the browser's points
 * are only a preview and are never trusted.
 * Server only.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebase";
import { weekDoc } from "../entries";
import { getWeekData } from "../events";
import { listMembers } from "../roster";
import { tierOf, gradeOf } from "../scoring";
import { DAYS, ktToday, type Day } from "../time";
import { reachedMax } from "./merge";

export type AdInput = { memberId: string; day: Day; score: number };
export type CheeseInput = {
  clientId: string;          // the page's id for this run card: makes "Save" safe to press twice
  run: number | null;        // null = start a new run
  level: string;             // Cheese Trap level as typed ("12"); "" if not given
  maxAmount: number | null;  // max-reward damage; null = not known yet
  entries: { memberId: string; damage: number }[];
};

export type SaveResult = {
  kvkTop100: number;         // members marked top 100 in KvK
  adSaved: number;
  adReplaced: number;        // entries that already had a different value
  cheeseRuns: { run: number; saved: number; maxCount: number; isNew: boolean }[];
};

const settingsDoc = () => db.collection("settings").doc("cheese");

/** Saved max-reward amount per Cheese Trap level: { "12": 550000000 }. */
export async function getLevelMax(): Promise<Record<string, number>> {
  return ((await settingsDoc().get()).data()?.levelMax as Record<string, number>) ?? {};
}

const isWholeNumber = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

export async function saveScan(week: string, by: string, ad: AdInput[], cheese: CheeseInput[], kvk: string[] = []): Promise<SaveResult> {
  const known = new Set((await listMembers(true)).map((m) => m.id));
  const before = await getWeekData(week);
  const loggedBy = `${by} (scan)`;

  // ---- Alliance Duel: one entry per member per day ----
  const adClean = new Map<string, AdInput>();
  for (const e of ad) {
    if (!known.has(e.memberId) || !DAYS.includes(e.day) || !isWholeNumber(e.score)) continue;
    const id = `${e.memberId}_${e.day}`;
    const prev = adClean.get(id);
    if (!prev || e.score > prev.score) adClean.set(id, e);
  }

  let adReplaced = 0;
  const entries = [...adClean.values()];
  // Firestore allows 500 writes per batch; each entry is one write, plus the week summary.
  for (let i = 0; i < entries.length; i += 400) {
    const chunk = entries.slice(i, i + 400);
    const batch = db.batch();
    const cells: Record<string, Record<string, object>> = {};
    for (const e of chunk) {
      const tier = tierOf(e.score);
      const { grade, points } = gradeOf(tier);
      const old = before.cells[e.memberId]?.[e.day];
      if (old && old.score !== e.score) adReplaced++;
      (cells[e.memberId] ??= {})[e.day] = { score: e.score, tier, source: "score" };
      batch.set(weekDoc(week).collection("entries").doc(`${e.memberId}_${e.day}`), {
        memberId: e.memberId, day: e.day, score: e.score, tier, source: "score",
        grade, points, loggedBy, loggedAt: FieldValue.serverTimestamp(),
      });
    }
    batch.set(weekDoc(week), { cells, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    await batch.commit();
  }

  // ---- Cheese Trap: one run at a time ----
  const cheeseRuns: SaveResult["cheeseRuns"] = [];
  const levelMaxUpdates: Record<string, number> = {};

  for (const c of cheese) {
    const maxAmount = isWholeNumber(c.maxAmount) ? c.maxAmount : null;
    const level = String(c.level ?? "").trim().slice(0, 10);
    const marks = new Map<string, number>();
    for (const e of c.entries ?? []) {
      if (known.has(e.memberId) && isWholeNumber(e.damage)) {
        marks.set(e.memberId, Math.max(marks.get(e.memberId) ?? 0, e.damage));
      }
    }

    const run = await db.runTransaction(async (tx) => {
      const ref = weekDoc(week);
      const snap = await tx.get(ref);
      const data = snap.data() ?? {};
      const runs = (data.cheeseRuns as number | undefined) ?? 0;

      // Saved before (a repeated Save)? Reuse that run instead of starting another.
      const clientId = String(c.clientId ?? "").replace(/[^\w-]/g, "").slice(0, 40);
      const seen = clientId ? (data.cheeseRunIds?.[clientId] as number | undefined) : undefined;
      const chosen = seen ?? c.run;

      // An existing run must exist; otherwise start the next one.
      const isNew = !(chosen && Number.isInteger(chosen) && chosen >= 1 && chosen <= runs);
      const n = isNew ? runs + 1 : chosen!;

      const cheeseField: Record<string, Record<string, object>> = {};
      let maxCount = 0;
      for (const [memberId, damage] of marks) {
        const max = reachedMax(damage, maxAmount);
        if (max) maxCount++;
        cheeseField[memberId] = { [n]: { max, damage } };
      }

      // A max entered later re-checks everyone already saved in this run.
      if (!isNew && maxAmount !== null) {
        const existing = (data.cheese ?? {}) as Record<string, Record<string, { max: boolean; damage?: number }>>;
        for (const [memberId, runsOf] of Object.entries(existing)) {
          const mark = runsOf?.[n];
          if (!mark || marks.has(memberId) || typeof mark.damage !== "number") continue;
          cheeseField[memberId] = { [n]: { max: reachedMax(mark.damage, maxAmount), damage: mark.damage } };
        }
      }

      tx.set(ref, {
        ...(isNew ? { cheeseRuns: n, cheeseRunDates: { [n]: ktToday() }, cheeseRunBy: { [n]: loggedBy } } : {}),
        ...(clientId ? { cheeseRunIds: { [clientId]: n } } : {}),
        ...(level ? { cheeseRunLevel: { [n]: level } } : {}),
        ...(maxAmount !== null || isNew ? { cheeseRunMax: { [n]: maxAmount } } : {}),
        cheese: cheeseField,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      return { run: n, saved: marks.size, maxCount, isNew };
    });

    cheeseRuns.push(run);
    if (level && maxAmount !== null) levelMaxUpdates[level] = maxAmount;
  }

  if (Object.keys(levelMaxUpdates).length) {
    await settingsDoc().set({ levelMax: levelMaxUpdates, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }

  // ---- KvK top 100: took part + top 100 ----
  const kvkIds = [...new Set(kvk.filter((id) => typeof id === "string" && known.has(id)))];
  if (kvkIds.length) {
    await weekDoc(week).set({
      kvk: Object.fromEntries(kvkIds.map((id) => [id, { joined: true, top100: true }])),
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  return { adSaved: entries.length, adReplaced, cheeseRuns, kvkTop100: kvkIds.length };
}

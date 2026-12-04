/**
 * Daily AD entries: weeks/{mondayDate}/entries/{memberId}_{day}
 * Grade and points are stored for easy reading, but always derived from tier.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { gradeOf, type Grade } from "./scoring";
import type { Day } from "./time";

export type Source = "score" | "grade" | "points";
export type EntryValue = { score: number | null; tier: number; source: Source };
export type Entry = EntryValue & {
  memberId: string; day: Day; grade: Grade; points: number; loggedBy: string;
};

/** One day's result as kept in the week's summary grid. */
export type Cell = { score: number | null; tier: number; source: Source };

/** memberId → day → cell */
export type WeekCells = Record<string, Partial<Record<Day, Cell>>>;

export const weekDoc = (week: string) => db.collection("weeks").doc(week);
export const entryDoc = (week: string, memberId: string, day: Day) =>
  weekDoc(week).collection("entries").doc(`${memberId}_${day}`);

export async function getEntry(week: string, memberId: string, day: Day): Promise<Entry | null> {
  const snap = await entryDoc(week, memberId, day).get();
  return snap.exists ? (snap.data() as Entry) : null;
}

/** Saves (or overwrites) one entry. Both writes succeed or neither does. */
export async function saveEntry(week: string, memberId: string, day: Day, value: EntryValue, loggedBy: string) {
  const { grade, points } = gradeOf(value.tier);
  const batch = db.batch();
  // Summary grid on the week doc (1 read for leaderboards instead of ~576).
  batch.set(weekDoc(week), {
    updatedAt: FieldValue.serverTimestamp(),
    cells: { [memberId]: { [day]: { score: value.score, tier: value.tier, source: value.source } } },
  }, { merge: true });
  batch.set(entryDoc(week, memberId, day), {
    memberId, day, ...value, grade, points, loggedBy,
    loggedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
}

/** The week's summary grid: one read. */
export async function getWeekCells(week: string): Promise<WeekCells> {
  const snap = await weekDoc(week).get();
  return (snap.data()?.cells as WeekCells) ?? {};
}

/** Rebuilds a week's summary grid from its entries (repair tool; reads every entry once). */
export async function rebuildSummary(week: string): Promise<number> {
  const snap = await weekDoc(week).collection("entries").get();
  const cells: WeekCells = {};
  for (const doc of snap.docs) {
    const e = doc.data() as Entry;
    (cells[e.memberId] ??= {})[e.day] = { score: e.score, tier: e.tier, source: e.source };
  }
  // mergeFields replaces "cells" completely, so nothing stale survives.
  await weekDoc(week).set({ cells, updatedAt: FieldValue.serverTimestamp() }, { mergeFields: ["cells", "updatedAt"] });
  return snap.size;
}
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
  batch.set(weekDoc(week), { updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  batch.set(entryDoc(week, memberId, day), {
    memberId, day, ...value, grade, points, loggedBy,
    loggedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();
}
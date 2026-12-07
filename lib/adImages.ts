/**
 * The alliance's daily AD infographics, stored in Firestore (not in the repo).
 * Uploaded once with /dev ad-images; reused every week.
 * A picture is split into ~900 KB pieces because a Firestore record holds at most 1 MB:
 *   adImages/<day>              { contentType, size, chunks, version, filename }
 *   adImages/<day>/chunks/<n>   { data: bytes }
 * Served at /api/ad-image/<day>?v=<version>.
 * Server only.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { DAYS, type Day } from "./time";

const CHUNK = 900_000;
const MAX_BYTES = 8_000_000;
const images = () => db.collection("adImages");

export type AdImageInfo = { contentType: string; size: number; chunks: number; version: number; filename: string };

/** "AD-Monday.png", "ad_mon.jpg", "AD Tuesday (1).png" → the day; null if no day name is in it. */
export function dayFromFilename(filename: string): Day | null {
  const m = filename.toLowerCase().match(/(mon|tue|wed|thu|fri|sat)/);
  return m ? (m[1] as Day) : null;
}

export async function saveAdImage(day: Day, filename: string, contentType: string, bytes: Buffer): Promise<AdImageInfo> {
  if (!DAYS.includes(day)) throw new Error("Unknown day.");
  if (bytes.length > MAX_BYTES) throw new Error(`${filename} is too big (max 8 MB).`);
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(contentType)) throw new Error(`${filename} isn't a PNG, JPG, WebP or GIF picture.`);

  const ref = images().doc(day);
  const old = (await ref.get()).data() as AdImageInfo | undefined;
  const chunks = Math.ceil(bytes.length / CHUNK);

  // Pieces first, then the record that points at them, so a half-finished upload is never served.
  for (let i = 0; i < chunks; i++) {
    await ref.collection("chunks").doc(String(i)).set({ data: bytes.subarray(i * CHUNK, (i + 1) * CHUNK) });
  }
  for (let i = chunks; i < (old?.chunks ?? 0); i++) await ref.collection("chunks").doc(String(i)).delete();

  const info: AdImageInfo = { contentType, size: bytes.length, chunks, version: Date.now(), filename };
  await ref.set({ ...info, updatedAt: FieldValue.serverTimestamp() });
  return info;
}

export async function adImageInfo(day: Day): Promise<AdImageInfo | null> {
  return ((await images().doc(day).get()).data() as AdImageInfo | undefined) ?? null;
}

export async function loadAdImage(day: Day): Promise<{ info: AdImageInfo; bytes: Buffer } | null> {
  const info = await adImageInfo(day);
  if (!info) return null;
  const parts = await Promise.all(
    Array.from({ length: info.chunks }, (_, i) => images().doc(day).collection("chunks").doc(String(i)).get()),
  );
  const bytes = Buffer.concat(parts.map((p) => Buffer.from(p.data()?.data ?? [])));
  return { info, bytes };
}

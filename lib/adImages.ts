/**
 * The alliance's daily AD pictures, stored in Firestore (not in the repo).
 * Seven days (Sunday = Day 0 prep), each in English and French.
 * Uploaded once with /dev ad-images; reused every week.
 * A picture is split into ~900 KB pieces because a Firestore record holds at most 1 MB:
 *   adImages/<key>              { contentType, size, chunks, version, filename }
 *   adImages/<key>/chunks/<n>   { data: bytes }
 * Keys: "mon" (English), "mon-fr" (French) … "sun", "sun-fr".
 * Served at /api/ad-image/<key>?v=<version>.
 * Server only.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { POST_DAYS, type PostDay } from "./dailyText";

const CHUNK = 900_000;
const MAX_BYTES = 8_000_000;
const images = () => db.collection("adImages");

export type Lang = "en" | "fr";
export type ImageKey = PostDay | `${PostDay}-fr`;
export type AdImageInfo = { contentType: string; size: number; chunks: number; version: number; filename: string };

export const imageKey = (day: PostDay, lang: Lang): ImageKey => (lang === "fr" ? `${day}-fr` : day);
export const ALL_KEYS: ImageKey[] = POST_DAYS.flatMap((d) => [imageKey(d, "en"), imageKey(d, "fr")]);
export const isImageKey = (k: string): k is ImageKey => (ALL_KEYS as string[]).includes(k);

/**
 * The day and language in a file name:
 * "ad-mon.png" → Monday, English · "ad-fri-fr.png" → Friday, French ·
 * "ad-sun-prep.png" → Sunday · "AD-Thursday.png" → Thursday. null if no day is in it.
 */
export function keyFromFilename(filename: string): ImageKey | null {
  const name = filename.toLowerCase().replace(/\.[a-z0-9]+$/, "");
  const m = name.match(/(sun|mon|tue|wed|thu|fri|sat)/);
  if (!m) return null;
  const french = /(^|[-_ .(])(fr|french|francais|français)([-_ .)]|$)/.test(name);
  return imageKey(m[1] as PostDay, french ? "fr" : "en");
}

export async function saveAdImage(key: ImageKey, filename: string, contentType: string, bytes: Buffer): Promise<AdImageInfo> {
  if (!isImageKey(key)) throw new Error("Unknown day.");
  if (bytes.length > MAX_BYTES) throw new Error(`${filename} is too big (max 8 MB).`);
  if (!/^image\/(png|jpe?g|webp|gif)$/.test(contentType)) throw new Error(`${filename} isn't a PNG, JPG, WebP or GIF picture.`);

  const ref = images().doc(key);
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

export async function adImageInfo(key: ImageKey): Promise<AdImageInfo | null> {
  return ((await images().doc(key).get()).data() as AdImageInfo | undefined) ?? null;
}

export async function loadAdImage(key: ImageKey): Promise<{ info: AdImageInfo; bytes: Buffer } | null> {
  const info = await adImageInfo(key);
  if (!info) return null;
  const parts = await Promise.all(
    Array.from({ length: info.chunks }, (_, i) => images().doc(key).collection("chunks").doc(String(i)).get()),
  );
  const bytes = Buffer.concat(parts.map((p) => Buffer.from(p.data()?.data ?? [])));
  return { info, bytes };
}

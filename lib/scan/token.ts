/**
 * Upload links: /scan hands a leader a link with a signed token in it.
 * The token says who the leader is and when the link expires; the signature
 * (HMAC with SCAN_SECRET) means nobody can make or change one without the secret.
 * Server only.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

export type ScanToken = {
  uid: string;   // Discord user id
  name: string;  // display name, for "loggedBy"
  exp: number;   // expiry, ms since epoch
};

export const LINK_MINUTES = 60;

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");

function secret(): string {
  const s = process.env.SCAN_SECRET;
  if (!s || s.length < 16) throw new Error("SCAN_SECRET is missing or shorter than 16 characters.");
  return s;
}

const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

export function makeToken(uid: string, name: string, nowMs = Date.now()): string {
  const body = b64(JSON.stringify({ uid, name, exp: nowMs + LINK_MINUTES * 60_000 } satisfies ScanToken));
  return `${body}.${sign(body)}`;
}

/** The token's contents, or null if it was tampered with or has expired. */
export function readToken(token: unknown, nowMs = Date.now()): ScanToken | null {
  if (typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;

  const expected = Buffer.from(sign(body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;

  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString()) as ScanToken;
    return typeof data.exp === "number" && data.exp > nowMs ? data : null;
  } catch {
    return null;
  }
}

/** The public address of this site, for building links. */
export function siteUrl(): string {
  const url = process.env.APP_URL
    ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  if (!url) throw new Error("Set APP_URL to the site's address, e.g. https://hod-tracker.vercel.app");
  return url.replace(/\/$/, "");
}

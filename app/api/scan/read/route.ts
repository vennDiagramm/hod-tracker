/**
 * POST /api/scan/read  { t, kind: "ad" | "cheese", images: [{ mime, base64 }] }
 * Reads one batch of screenshots (up to 10) with the screenshot reader.
 * The page sends batches one after another, so each request stays short.
 */
import { readToken } from "@/lib/scan/token";
import { readScreenshots, type Image } from "@/lib/scan/reader";

export const maxDuration = 60;

const MAX_IMAGES = 10;
const MIMES = ["image/jpeg", "image/png", "image/webp"];

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!readToken(body?.t)) return Response.json({ error: "This link has expired. Run /scan in Discord for a new one." }, { status: 401 });

  const kind = body?.kind;
  if (kind !== "ad" && kind !== "cheese") return Response.json({ error: "Unknown kind." }, { status: 400 });

  const images: Image[] = (Array.isArray(body?.images) ? body.images : [])
    .filter((i: any) => MIMES.includes(i?.mime) && typeof i?.base64 === "string" && i.base64.length > 0)
    .slice(0, MAX_IMAGES);
  if (!images.length) return Response.json({ error: "No images." }, { status: 400 });

  try {
    return Response.json({ readings: await readScreenshots(kind, images) });
  } catch (err) {
    console.error("scan/read", err);
    const message = err instanceof Error ? err.message : "Reading failed.";
    const busy = /429|quota|RESOURCE_EXHAUSTED/i.test(message);
    return Response.json(
      { error: busy ? "The screenshot reader hit its free daily limit. Try again later or tomorrow." : message },
      { status: busy ? 429 : 502 },
    );
  }
}

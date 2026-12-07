/**
 * GET /api/ad-image/<day>?v=<version>: one day's AD infographic (see lib/adImages.ts).
 * The version in the address changes when the picture is replaced, so caches can keep it.
 */
import { loadAdImage } from "@/lib/adImages";
import { DAYS, type Day } from "@/lib/time";

export async function GET(_req: Request, { params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!DAYS.includes(day as Day)) return new Response("Unknown day.", { status: 404 });
  const image = await loadAdImage(day as Day);
  if (!image) return new Response("No picture for this day yet.", { status: 404 });
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "Content-Type": image.info.contentType,
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}

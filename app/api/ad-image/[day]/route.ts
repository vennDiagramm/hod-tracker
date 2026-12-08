/**
 * GET /api/ad-image/<key>?v=<version>: one AD picture ("mon", "mon-fr" … "sun-fr"; see lib/adImages.ts).
 * The version in the address changes when the picture is replaced, so caches can keep it.
 */
import { isImageKey, loadAdImage } from "@/lib/adImages";

export async function GET(_req: Request, { params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  if (!isImageKey(day)) return new Response("Unknown picture.", { status: 404 });
  const image = await loadAdImage(day);
  if (!image) return new Response("No picture for this day yet.", { status: 404 });
  return new Response(new Uint8Array(image.bytes), {
    headers: {
      "Content-Type": image.info.contentType,
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
    },
  });
}

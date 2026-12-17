/**
 * GET /api/schedule/ad-daily: run by the Vercel schedule in vercel.json at each
 * reset (00:00 KT = 02:00 UTC, every day). Posts the day's AD message and pictures in every
 * channel set up with /ad-daily, then redraws the live boards (so Monday shows the new week).
 * Safe to run twice: each channel gets one post a day.
 * Only Vercel's scheduler can call it (Authorization: Bearer CRON_SECRET).
 */
import { postAdDaily } from "@/lib/commands/gameCards";
import { refreshLiveBoards } from "@/lib/liveboard";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await postAdDaily();
  console.log("ad-daily", result);
  // A new day (and on Mondays a new week): redraw the live boards even if nothing was saved yet.
  await refreshLiveBoards();
  return Response.json(result);
}

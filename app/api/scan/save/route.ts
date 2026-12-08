/**
 * POST /api/scan/save  { t, week, ad: [{ memberId, day, score }], cheese: [{ run, level, maxAmount, entries }], kvk: [memberId] }
 * Saves what the leader confirmed. Points are recalculated on the server.
 */
import { readToken } from "@/lib/scan/token";
import { isScanWeek } from "@/lib/scan/weeks";
import { saveScan } from "@/lib/scan/save";
import { refreshLiveBoards } from "@/lib/liveboard";
import { after } from "next/server";

export const maxDuration = 60;

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = readToken(body?.t);
  if (!token) return Response.json({ error: "This link has expired. Run /scan in Discord for a new one, then upload again." }, { status: 401 });
  if (!isScanWeek(body?.week)) return Response.json({ error: "That week can't be changed here." }, { status: 400 });

  const ad = Array.isArray(body?.ad) ? body.ad.slice(0, 2000) : [];
  const cheese = Array.isArray(body?.cheese) ? body.cheese.slice(0, 20) : [];
  const kvk = Array.isArray(body?.kvk) ? body.kvk.slice(0, 200) : [];

  try {
    const result = await saveScan(body.week, token.name, ad, cheese, kvk);
    after(refreshLiveBoards); // redraw the live boards once the page has its answer
    return Response.json(result);
  } catch (err) {
    console.error("scan/save", err);
    return Response.json({ error: "Saving failed partway. Press Save again: it is safe to repeat and will not double-count." }, { status: 500 });
  }
}

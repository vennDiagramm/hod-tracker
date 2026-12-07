/**
 * GET /api/scan/session?t=<token>
 * Everything the upload page needs to start: who is signed in, the roster,
 * the weeks it may write to, existing Cheese runs, and saved max rewards per level.
 */
import { readToken } from "@/lib/scan/token";
import { scanWeeks } from "@/lib/scan/weeks";
import { getLevelMax } from "@/lib/scan/save";
import { listMembers } from "@/lib/roster";
import { getWeekData } from "@/lib/events";


export async function GET(req: Request) {
  const token = readToken(new URL(req.url).searchParams.get("t"));
  if (!token) return Response.json({ error: "This link has expired. Run /scan in Discord for a new one." }, { status: 401 });

  const weeks = scanWeeks();
  const [members, levelMax, ...weekData] = await Promise.all([
    listMembers(),
    getLevelMax(),
    ...weeks.map((w) => getWeekData(w.id)),
  ]);

  return Response.json({
    leader: token.name,
    expiresAt: token.exp,
    weeks: weeks.map((w, i) => ({
      ...w,
      cheeseRuns: Array.from({ length: weekData[i].cheeseRuns }, (_, k) => {
        const run = String(k + 1);
        return {
          run: k + 1,
          date: weekData[i].cheeseRunDates[run] ?? null,
          level: weekData[i].cheeseRunLevel[run] ?? "",
          maxAmount: weekData[i].cheeseRunMax[run] ?? null,
        };
      }),
    })),
    roster: members.map((m) => ({ id: m.id, name: m.name, key: m.key, nicknames: m.nicknames })),
    levelMax,
  });
}

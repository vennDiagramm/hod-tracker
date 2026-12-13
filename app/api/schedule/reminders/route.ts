/**
 * GET /api/schedule/reminders: called every minute by a free outside timer (cron-job.org),
 * with the header Authorization: Bearer CRON_SECRET. Sends every reminder ping
 * (30 / 15 / 5 / 2 minutes before) that fell due since the last call.
 * Safe to call twice: each window of time is handled once.
 */
import { claimWindow, duePings, getAll, pingText, sendDm } from "@/lib/reminders";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const window = await claimWindow(Date.now());
  if (!window) return Response.json({ skipped: "another call just ran" });

  const all = await getAll();
  const due = duePings(all, window.from, window.to);
  let sent = 0;
  const failed: string[] = [];
  for (const d of due) {
    try {
      await sendDm(d.userId, pingText(d), all[d.userId]);
      sent++;
    } catch (err) {
      failed.push(`${all[d.userId]?.name ?? d.userId}: ${(err as Error).message.slice(0, 120)}`);
    }
  }
  if (due.length) console.log("reminders", { sent, failed });
  return Response.json({ due: due.length, sent, failed });
}

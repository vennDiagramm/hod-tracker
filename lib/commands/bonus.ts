/**
 * /bonus give   (leadership) a member gets bonus Dragon Points this week, with a reason
 *               (e.g. +10 for the most votes, +5 good behaviour). Negative numbers work too,
 *               for deductions, once leadership confirms them.
 * /bonus undo   removes that member's latest bonus this week.
 * /bonus list   this week's bonuses.
 * Bonuses count in the week's total, so they also add to the Dragon Points balance.
 */
import { reply, isLeader, escapeMd, whoIs } from "../discord";
import { resolveMember, listMembers } from "../roster";
import { currentWeek, shiftWeeks, weekId, weekLabel, weekNumber } from "../time";
import { addBonus, getWeekData, removeBonus } from "../events";

const MAX = 50;

function pickWeek(which: unknown): string | null {
  const now = currentWeek().monday;
  const monday = which === "last" ? shiftWeeks(now, -1) : now;
  return weekNumber(monday) >= 1 ? weekId(monday) : null;
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;

export async function handleBonus(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can give bonuses.");
  const sub = interaction.data.options?.[0];
  const opt = (name: string) => sub?.options?.find((o: any) => o.name === name)?.value;

  const week = pickWeek(opt("week"));
  if (!week) return reply("No tracked data for that week.");
  const label = weekLabel(Date.parse(`${week}T00:00:00Z`));

  if (sub?.name === "list") {
    const [data, members] = await Promise.all([getWeekData(week), listMembers(true)]);
    const name = (id: string) => escapeMd(members.find((m) => m.id === id)?.name ?? "?");
    const lines = Object.entries(data.bonus)
      .flatMap(([id, list]) => Object.values(list).map((b) => ({ id, ...b })))
      .sort((a, b) => a.at - b.at)
      .map((b) => `⭐ **${name(b.id)}** ${signed(b.points)}${b.reason ? ` · ${escapeMd(b.reason)}` : ""} · by ${escapeMd(b.by)}`);
    return reply(`⭐ **Bonuses** · ${label}\n${lines.join("\n") || "None yet."}`.slice(0, 1990));
  }

  const member = await resolveMember(String(opt("member") ?? ""));
  if (!member) return reply("❓ I couldn't find that member. Pick one from the suggestions as you type.");

  if (sub?.name === "undo") {
    const mine = Object.entries((await getWeekData(week)).bonus[member.id] ?? {}).sort(([, a], [, b]) => a.at - b.at);
    const last = mine[mine.length - 1];
    if (!last) return reply(`ℹ️ **${escapeMd(member.name)}** has no bonus in ${label}.`);
    await removeBonus(week, member.id, last[0]);
    return reply(`↩️ Removed **${escapeMd(member.name)}**'s ${signed(last[1].points)}${last[1].reason ? ` (${escapeMd(last[1].reason)})` : ""} · ${label}`);
  }

  // give
  const points = Number(opt("points"));
  if (!Number.isInteger(points) || points === 0 || Math.abs(points) > MAX) {
    return reply(`❓ Points must be a whole number from −${MAX} to ${MAX}, not 0.`);
  }
  const reason = String(opt("reason") ?? "").trim().slice(0, 80);
  await addBonus(week, member.id, points, reason, whoIs(interaction));
  return reply(`⭐ **${escapeMd(member.name)}** ${signed(points)}${reason ? ` · ${escapeMd(reason)}` : ""} · ${label}`);
}

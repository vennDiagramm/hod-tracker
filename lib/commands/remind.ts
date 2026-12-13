/**
 * /remind: private reminders from the bot, 30 / 15 / 5 / 2 minutes before. For everyone.
 *   /remind elixir group     +18 every week · +9 / +23 taking turns · off
 *   /remind add what at every start   a personal repeating reminder, e.g. Cheese at +22 every 1 day
 *   /remind list             your reminders and when the next ones are
 *   /remind remove number    delete a personal reminder (number from the list)
 *   /remind test             sends you a DM now, to check the bot can reach you
 * Times are KT, written like the alliance does: +22 means 22:00 KT.
 */
import { reply, escapeMd } from "../discord";
import { ktDate } from "../games";
import {
  MAX_PERSONAL, PING_MINUTES, getUser, ktLabel, nextElixir, nextPersonal, parseKtTime, sendDm, updateUser,
  type ElixirGroup, type Personal,
} from "../reminders";

const userOf = (interaction: any) => interaction.member?.user ?? interaction.user;
const when = (ms: number) => `<t:${Math.floor(ms / 1000)}:F> (<t:${Math.floor(ms / 1000)}:R>)`;
const PINGS = PING_MINUTES.join(", ");

export async function handleRemind(interaction: any) {
  const user = userOf(interaction);
  const uid: string = user.id;
  const name: string = user.global_name ?? user.username ?? uid;
  const sub = interaction.data.options?.[0];
  const opt = (n: string) => sub?.options?.find((o: any) => o.name === n)?.value;
  const now = Date.now();

  if (sub?.name === "elixir") {
    const group = opt("group") as ElixirGroup | "off";
    if (group === "off") {
      await updateUser(uid, name, { elixir: null });
      return reply("🔕 No more Elixir reminders.");
    }
    if (group !== "18" && group !== "turns") return reply("❓ Pick a group.");
    await updateUser(uid, name, { elixir: group });
    const label = group === "18" ? "+18 KT every Friday" : "+9 / +23 KT, taking turns each week";
    return reply(`🧪 Elixir reminders on: **${label}**.\nNext: ${when(nextElixir(group, now))}\nYou'll get a DM ${PINGS} minutes before. Run \`/remind test\` once to check I can reach you.`);
  }

  if (sub?.name === "add") {
    const what = String(opt("what") ?? "").trim().slice(0, 40);
    const minute = parseKtTime(String(opt("at") ?? ""));
    const every = Number(opt("every") ?? 1);
    if (!what) return reply("❓ Say what it's for, e.g. Cheese.");
    if (minute === null) return reply("❓ Write the KT time like +22 or 22:30.");
    if (!Number.isInteger(every) || every < 1 || every > 14) return reply("❓ Every must be 1 to 14 days.");

    const mine = (await getUser(uid))?.personal ?? {};
    if (Object.keys(mine).length >= MAX_PERSONAL) return reply(`❓ You have ${MAX_PERSONAL} already. Remove one first.`);

    // First one: today (KT) at that time, or tomorrow if picked or if today's time has passed.
    const today = ktDate(0, now);
    const tomorrow = ktDate(1, now);
    const p: Personal = { what, minute, every, anchor: opt("start") === "tomorrow" ? tomorrow : today };
    if (nextPersonal(p, now) === null) p.anchor = tomorrow;
    const id = `p${now.toString(36)}`;
    await updateUser(uid, name, { personal: { ...mine, [id]: p } });
    const repeat = every === 1 ? "every day" : `every ${every} days`;
    return reply(`⏰ **${escapeMd(what)}** at **${ktLabel(minute)} KT**, ${repeat}.\nNext: ${when(nextPersonal(p, now)!)}\nDMs ${PINGS} minutes before.`);
  }

  if (sub?.name === "remove") {
    const n = Number(opt("number"));
    const u = await getUser(uid);
    const entries = Object.entries(u?.personal ?? {});
    const hit = entries[n - 1];
    if (!hit) return reply("❓ No reminder with that number. See `/remind list`.");
    const rest = Object.fromEntries(entries.filter(([id]) => id !== hit[0]));
    await updateUser(uid, name, { personal: rest });
    return reply(`🗑️ Removed **${escapeMd(hit[1].what)}** (${ktLabel(hit[1].minute)} KT).`);
  }

  if (sub?.name === "test") {
    try {
      await sendDm(uid, "✅ Test from HoD Tracker: reminders can reach you here.", await getUser(uid));
      return reply("📬 Sent! Check your DMs.");
    } catch {
      return reply("⚠️ I couldn't DM you. In Discord: this server's name → Privacy Settings → turn on **Direct Messages**, then try again.");
    }
  }

  // list
  const u = await getUser(uid);
  const lines: string[] = [];
  if (u?.elixir) lines.push(`🧪 **Elixir** (${u.elixir === "18" ? "+18 KT" : "+9 / +23 KT taking turns"}) · next ${when(nextElixir(u.elixir, now))}`);
  Object.values(u?.personal ?? {}).forEach((p, i) => {
    const repeat = p.every === 1 ? "every day" : `every ${p.every} days`;
    lines.push(`**${i + 1}.** ⏰ **${escapeMd(p.what)}** ${ktLabel(p.minute)} KT, ${repeat} · next ${when(nextPersonal(p, now)!)}`);
  });
  if (!lines.length) return reply("No reminders yet. Try `/remind elixir` or `/remind add`.");
  return reply(`🔔 **Your reminders** (DMs ${PINGS} min before)\n${lines.join("\n")}`);
}

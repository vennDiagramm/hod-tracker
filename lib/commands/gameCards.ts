/**
 * Game calendar cards (data in lib/games.ts):
 *   /sb        Survival Battle schedule for one day, ◀ ▶ to move between days (private)
 *   /ad-guide  every AD day with its matching SB slots and any-time tasks (private)
 *   /ad-daily  (leadership) posts the day's AD infographic + SB best match here at each reset, Mon–Sat
 *   /dev ad-images  (developer) uploads the 6 infographics once; they're reused every week
 * Times show in KT and in each viewer's own time zone (Discord <t:…> stamps).
 * Button ids: sb:<YYYY-MM-DD> (flip the card) · sb:open:<YYYY-MM-DD> (open a new private card)
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebase";
import { reply, isLeader, whoIs, row, text, divider, container, replyV2, updateV2, type V2 } from "../discord";
import { DAYS, DAY_NAMES, shortDate } from "../time";
import { AD_DAYS, SB_THEMES, ktDate, weekdayOf, adDayOf, sbSlots, hoursFor, hh, type SbTheme } from "../games";
import { adImageInfo, dayFromFilename, saveAdImage } from "../adImages";
import { siteUrl } from "../scan/token";
import { after } from "next/server";

const CARD_COLOR = 0x5865f2;
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const theme = (t: SbTheme) => `${SB_THEMES[t].emoji} ${SB_THEMES[t].name}`;
const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// ---- /sb -------------------------------------------------------------------------

export function sbCard(date: string, nowMs = Date.now()): V2 {
  const today = ktDate(0, nowMs);
  const nowSec = Math.floor(nowMs / 1000);
  const slots = sbSlots(date);
  const ad = adDayOf(date);
  const adMatch = ad ? AD_DAYS[ad].sbMatch : [];
  const current = slots.findLastIndex((s) => s.start <= nowSec && nowSec < s.start + 4 * 3600);
  const next = slots.findIndex((s) => s.start > nowSec);

  const lines = slots.map((s, i) => {
    const mark = i === current ? " · **now**" : i === next ? " · next" : "";
    const star = adMatch.includes(s.theme) ? " ⭐" : "";
    const line = `\`${hh(s.hour)} KT\` <t:${s.start}:t> · ${theme(s.theme)}${star}${mark}`;
    return i === current ? `**▸** ${line}` : line;
  });

  const relative = date === today ? "Today" : date === shiftDate(today, -1) ? "Yesterday" : date === shiftDate(today, 1) ? "Tomorrow" : "";
  const adLine = ad
    ? `⭐ = also counts for Alliance Duel Day ${AD_DAYS[ad].number} (${AD_DAYS[ad].name})`
    : "No Alliance Duel on Sunday";

  return {
    components: [container(CARD_COLOR, [
      text(`## ⚔️ Survival Battle\n**${WEEKDAY[weekdayOf(date)]} · KT ${shortDate(date)}**${relative ? ` · ${relative}` : ""}`),
      divider(),
      text(lines.join("\n")),
      divider(),
      text(`-# ${adLine}\n-# First time is Kingdom Time, second is your own time`),
      row(
        { type: 2, style: 2, label: "◀ Previous day", custom_id: `sb:${shiftDate(date, -1)}` },
        { type: 2, style: date === today ? 1 : 2, label: "Today", custom_id: `sb:${today}`, disabled: date === today },
        { type: 2, style: 2, label: "Next day ▶", custom_id: `sb:${shiftDate(date, 1)}` },
      ),
    ])],
  };
}

export const handleSb = () => replyV2(sbCard(ktDate()), true);

export function handleSbButton(interaction: any) {
  const parts = String(interaction.data.custom_id).split(":");
  const open = parts[1] === "open";
  const date = open ? parts[2] : parts[1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return reply("❓ Unknown day.");
  // From the daily post: open a new private card. From an /sb card: flip it in place.
  return open ? replyV2(sbCard(date), true) : updateV2(sbCard(date));
}

// ---- /ad-guide ---------------------------------------------------------------------

/** "🪶 Enhance Raven 16:00" for one AD day's SB match on its weekday. */
function matchText(day: (typeof DAYS)[number]): string {
  const info = AD_DAYS[day];
  const weekday = DAYS.indexOf(day) + 1; // mon = 1 … sat = 6
  if (!info.sbMatch.length) return info.note ?? "No Survival Battle match.";
  const main = info.sbMatch.map((t) => `${theme(t)} ${hoursFor(weekday, [t]).map(hh).join(", ")}`).join(" · ");
  const extra = info.sbExtra
    ? `\n-# Also: ${info.sbExtra.themes.map((t) => `${theme(t)} ${hoursFor(weekday, [t]).map(hh).join(", ")}`).join(" · ")}, ${info.sbExtra.note}`
    : "";
  return `SB match (KT): ${main}${extra}${info.note ? `\n-# ${info.note}` : ""}`;
}

export function adGuideCard(nowMs = Date.now()): V2 {
  const today = adDayOf(ktDate(0, nowMs));
  const blocks = DAYS.map((d) => {
    const info = AD_DAYS[d];
    const head = `${d === today ? "▸ " : ""}**Day ${info.number} · ${DAY_NAMES[d]} · ${info.emoji} ${info.name}**${d === today ? " · today" : ""}`;
    return `${head}\n${matchText(d)}\nAny time: ${info.anyTime.join(", ")}`;
  });
  return {
    components: [container(CARD_COLOR, [
      text("## 🗡️ Alliance Duel guide"),
      divider(),
      ...blocks.flatMap((b, i) => (i ? [divider(), text(b)] : [text(b)])),
      divider(),
      text("-# Times are Kingdom Time (00:00 KT = 10:00 AM PHT). /sb shows them in your own time."),
      row({ type: 2, style: 2, label: "Today's Survival Battle", custom_id: `sb:open:${ktDate(0, nowMs)}` }),
    ])],
  };
}

export const handleAdGuide = () => replyV2(adGuideCard(), true);

// ---- Daily AD post -----------------------------------------------------------------

/**
 * The post at reset for one AD day (a KT date, Mon–Sat): the alliance's infographic
 * for that day (if uploaded with /dev ad-images), then the Survival Battle best match.
 */
export async function adDailyCard(date: string): Promise<V2 | null> {
  const day = adDayOf(date);
  if (!day) return null;
  const info = AD_DAYS[day];
  const picture = await adImageInfo(day);

  const slots = sbSlots(date);
  const line = (s: (typeof slots)[number]) => `\`${hh(s.hour)} KT\` <t:${s.start}:t> · ${theme(s.theme)}`;
  const windows = slots.filter((s) => info.sbMatch.includes(s.theme)).map(line);
  const extra = info.sbExtra ? slots.filter((s) => info.sbExtra!.themes.includes(s.theme)).map(line) : [];

  const match = windows.length
    ? `**Survival Battle best match**\n${windows.join("\n")}` +
      (extra.length ? `\n-# Extra, ${info.sbExtra!.note}:\n${extra.join("\n")}` : "") +
      (info.note ? `\n-# ${info.note}` : "")
    : `**Survival Battle**\n${info.note ?? "No Survival Battle match today."}`;

  return {
    components: [
      ...(picture
        ? [{ type: 12, items: [{ media: { url: `${siteUrl()}/api/ad-image/${day}?v=${picture.version}` }, description: `Alliance Duel Day ${info.number}: ${info.name}` }] }]
        : []),
      container(CARD_COLOR, [
        text(`### ${info.emoji} Alliance Duel · Day ${info.number}: ${info.name}\n-# ${DAY_NAMES[day]} · KT ${shortDate(date)}`),
        divider(),
        text(match),
        text("-# First time is Kingdom Time, second is your own time"),
      ]),
    ],
  };
}

/** /dev ad-images: save up to 6 infographics; the file name says the day ("AD-Monday.png"). */
export function handleAdImagesUpload(interaction: any) {
  const attachments: any[] = Object.values(interaction.data?.resolved?.attachments ?? {});
  if (!attachments.length) return reply("Attach the pictures, named AD-Monday … AD-Saturday.");

  // Downloading and saving can take longer than Discord's 3 seconds: answer "thinking…" now.
  after(async () => {
    const lines: string[] = [];
    for (const a of attachments) {
      const day = dayFromFilename(String(a.filename ?? ""));
      if (!day) { lines.push(`❓ ${a.filename}: no day in the name. Rename it like AD-Monday.`); continue; }
      try {
        const res = await fetch(a.url);
        if (!res.ok) throw new Error(`couldn't download it (${res.status})`);
        const bytes = Buffer.from(await res.arrayBuffer());
        await saveAdImage(day, a.filename, a.content_type ?? res.headers.get("content-type") ?? "", bytes);
        lines.push(`✅ ${DAY_NAMES[day]}: ${a.filename} (${Math.round(bytes.length / 1024)} KB)`);
      } catch (err) {
        lines.push(`⚠️ ${a.filename}: ${(err as Error).message}`);
      }
    }
    const missing = (await Promise.all(DAYS.map(async (d) => ((await adImageInfo(d)) ? null : DAY_NAMES[d])))).filter(Boolean);
    lines.push(missing.length ? `-# Still without a picture: ${missing.join(", ")}` : "-# All 6 days have a picture.");
    await fetch(`https://discord.com/api/v10/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: `🖼️ **AD pictures**\n${lines.join("\n")}` }),
    });
  });

  return Response.json({ type: 5, data: { flags: 64 } }); // 5 = "thinking…", private
}

const dailyChannels = () => db.collection("dailyPosts");

/** /ad-daily (leadership): post here every reset; stop:true turns it off. */
export async function handleAdDaily(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can set up the daily post.");
  if (!process.env.DISCORD_BOT_TOKEN) return reply("⚠️ Add DISCORD_BOT_TOKEN to Vercel first: the bot needs it to post.");

  const guildId: string = interaction.guild_id ?? "dm";
  const channelId: string = interaction.channel_id ?? interaction.channel?.id;
  const stop = (interaction.data.options ?? []).find((o: any) => o.name === "stop")?.value === true;

  if (stop) {
    await dailyChannels().doc(guildId).delete();
    return reply("🛑 Daily AD posts are off for this server.");
  }

  await dailyChannels().doc(guildId).set({ channelId, by: whoIs(interaction), createdAt: FieldValue.serverTimestamp() });
  const preview = await adDailyCard(ktDate());
  const msg = "✅ Every reset (00:00 KT, Mon–Sat) the day's Alliance Duel picture and Survival Battle best match will be posted in this channel. " +
    "It can arrive up to ~15 minutes after reset. One channel per server: running this elsewhere moves it.";
  return preview
    ? replyV2({ components: [text(`${msg}\n-# Preview of today's post:`), ...preview.components] }, true)
    : reply(`${msg}\nNo AD today (Sunday), so no preview.`);
}

/** Called by the schedule at reset: posts today's card in every set-up channel, once per day. */
export async function postAdDaily(nowMs = Date.now()): Promise<{ posted: number; skipped: number }> {
  const token = process.env.DISCORD_BOT_TOKEN;
  const date = ktDate(0, nowMs);
  const card = await adDailyCard(date);
  if (!token || !card) return { posted: 0, skipped: 0 };

  let posted = 0;
  let skipped = 0;
  for (const doc of (await dailyChannels().get()).docs) {
    const { channelId, lastPosted } = doc.data() as { channelId: string; lastPosted?: string };
    if (lastPosted === date) { skipped++; continue; } // a repeated run: already posted today
    const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ components: card.components, flags: 1 << 15 }),
    });
    if (res.ok) {
      posted++;
      await doc.ref.update({ lastPosted: date });
    } else {
      console.error("ad-daily", channelId, res.status, await res.text());
    }
  }
  return { posted, skipped };
}

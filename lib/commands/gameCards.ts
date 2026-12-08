/**
 * Game calendar cards (data in lib/games.ts):
 *   /sb        Survival Battle schedule for one day, ◀ ▶ to move between days (private)
 *   /ad-guide  every AD day with its matching SB slots and any-time tasks (private)
 *   /ad-daily  (leadership) posts the day's Dragon Goddess message, pictures (EN + FR) and SB best match
 *              here at each reset, every day (Sunday = Day 0 prep)
 *   /ad-opponent  (leadership) adds the week's KvK (Sunday) / Alliance Duel (Monday) opponent to the post
 *   /dev ad-images  (developer) uploads the 14 pictures once; they're reused every week
 * Times show in KT and in each viewer's own time zone (Discord <t:…> stamps).
 * Button ids: sb:<YYYY-MM-DD> (flip the card) · sb:open:<YYYY-MM-DD> (open a new private card)
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../firebase";
import { reply, isLeader, whoIs, row, text, divider, container, escapeMd, replyV2, updateV2, type V2 } from "../discord";
import { DAYS, DAY_NAMES, shortDate } from "../time";
import { AD_DAYS, SB_THEMES, ktDate, weekdayOf, adDayOf, sbSlots, hoursFor, hh, type SbTheme } from "../games";
import { adImageInfo, keyFromFilename, saveAdImage, imageKey, ALL_KEYS, type ImageKey } from "../adImages";
import { DAILY_TEXT, POST_DAYS, postDayOf, kvkLine, duelLine, type PostDay } from "../dailyText";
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

// ---- Daily AD post ------------------------------------------------------------------

const opponentsDoc = () => db.collection("settings").doc("opponents");
type Opponents = { kvk?: { date: string; value: string }; duel?: { date: string; value: string } };

/**
 * The post at reset for one KT date, every day of the week (Sunday = Day 0 prep):
 * the Dragon Goddess's message (+ the week's opponent on Sunday / Monday once set),
 * the day's pictures in English and French, then the Survival Battle best match (Mon–Sat).
 */
export async function adDailyCard(date: string): Promise<V2> {
  const postDay = postDayOf(weekdayOf(date));
  const day = adDayOf(date);
  const [en, fr, opponents] = await Promise.all([
    adImageInfo(imageKey(postDay, "en")),
    adImageInfo(imageKey(postDay, "fr")),
    opponentsDoc().get().then((d) => (d.data() ?? {}) as Opponents),
  ]);

  let message = DAILY_TEXT[postDay];
  if (opponents.duel?.date === date) message = `${duelLine(opponents.duel.value)}\n\n${message}`;
  if (opponents.kvk?.date === date) message = `${message}\n\n${kvkLine(opponents.kvk.value)}`;

  const base = siteUrl();
  const pictures = [en && { key: imageKey(postDay, "en"), info: en }, fr && { key: imageKey(postDay, "fr"), info: fr }]
    .filter((p): p is { key: ImageKey; info: NonNullable<typeof en> } => !!p)
    .map((p) => ({ media: { url: `${base}/api/ad-image/${p.key}?v=${p.info.version}` }, description: p.key.endsWith("-fr") ? "Français" : "English" }));

  const components: object[] = [text(message.slice(0, 3500))];
  if (pictures.length) components.push({ type: 12, items: pictures }); // 12 = media gallery

  if (day) {
    const info = AD_DAYS[day];
    const slots = sbSlots(date);
    const line = (s: (typeof slots)[number]) => `\`${hh(s.hour)} KT\` <t:${s.start}:t> · ${theme(s.theme)}`;
    const windows = slots.filter((s) => info.sbMatch.includes(s.theme)).map(line);
    const extra = info.sbExtra ? slots.filter((s) => info.sbExtra!.themes.includes(s.theme)).map(line) : [];
    const match = windows.length
      ? `**Survival Battle best match**\n${windows.join("\n")}` +
        (extra.length ? `\n-# Extra, ${info.sbExtra!.note}:\n${extra.join("\n")}` : "") +
        (info.note ? `\n-# ${info.note}` : "")
      : `**Survival Battle**\n${info.note ?? "No Survival Battle match today."}`;
    components.push(container(CARD_COLOR, [text(match), text("-# First time is Kingdom Time, second is your own time")]));
  }
  return { components };
}

/** Replies "thinking…" privately now, runs the work, then replaces the reply with its result. */
function deferPrivate(interaction: any, work: () => Promise<string>) {
  after(async () => {
    let content: string;
    try { content = await work(); } catch (err) { console.error(err); content = `⚠️ ${(err as Error).message}`; }
    await fetch(`https://discord.com/api/v10/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: content.slice(0, 1990) }),
    });
  });
  return Response.json({ type: 5, data: { flags: 64 } }); // 5 = "thinking…", private
}

const KEY_LABEL = (k: ImageKey) => `${WEEKDAY[POST_DAYS.indexOf(k.replace("-fr", "") as PostDay)]} ${k.endsWith("-fr") ? "(French)" : "(English)"}`;

/** /dev ad-images: save up to 10 pictures; the file name says the day and language ("ad-mon.png", "ad-mon-fr.png"). */
export function handleAdImagesUpload(interaction: any) {
  const attachments: any[] = Object.values(interaction.data?.resolved?.attachments ?? {});
  if (!attachments.length) return reply("Attach the pictures, named like ad-mon.png and ad-mon-fr.png.");

  return deferPrivate(interaction, async () => {
    const lines: string[] = [];
    for (const a of attachments) {
      const key = keyFromFilename(String(a.filename ?? ""));
      if (!key) { lines.push(`❓ ${a.filename}: no day in the name. Rename it like ad-mon.png or ad-mon-fr.png.`); continue; }
      try {
        const res = await fetch(a.url);
        if (!res.ok) throw new Error(`couldn't download it (${res.status})`);
        const bytes = Buffer.from(await res.arrayBuffer());
        await saveAdImage(key, a.filename, a.content_type ?? res.headers.get("content-type") ?? "", bytes);
        lines.push(`✅ ${KEY_LABEL(key)}: ${a.filename} (${Math.round(bytes.length / 1024)} KB)`);
      } catch (err) {
        lines.push(`⚠️ ${a.filename}: ${(err as Error).message}`);
      }
    }
    const missing = (await Promise.all(ALL_KEYS.map(async (k) => ((await adImageInfo(k)) ? null : KEY_LABEL(k))))).filter(Boolean);
    lines.push(missing.length ? `-# Still without a picture: ${missing.join(", ")}` : "-# All 14 pictures are in.");
    return `🖼️ **AD pictures**\n${lines.join("\n")}`;
  });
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
  const msg = "✅ Every reset (00:00 KT, every day) the day's Alliance Duel message and pictures will be posted in this channel. " +
    "It can arrive up to ~15 minutes after reset. One channel per server: running this elsewhere moves it.";
  return replyV2({ components: [text(`${msg}\n-# Preview of today's post:`), ...preview.components] }, true);
}

/** Called by the schedule at reset: posts today's card in every set-up channel, once per day. */
export async function postAdDaily(nowMs = Date.now()): Promise<{ posted: number; skipped: number }> {
  const token = process.env.DISCORD_BOT_TOKEN;
  const date = ktDate(0, nowMs);
  if (!token) return { posted: 0, skipped: 0 };
  const card = await adDailyCard(date);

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
      const message = await res.json();
      // Remember the message so /ad-opponent can add the opponent to it later.
      await doc.ref.update({ lastPosted: date, lastMessageId: message.id });
    } else {
      console.error("ad-daily", channelId, res.status, await res.text());
    }
  }
  return { posted, skipped };
}

/**
 * /ad-opponent (leadership): kvk = the KvK server (revealed Sunday), duel = the Alliance Duel
 * opponent (revealed Monday). Saved for that day's post, and that day's post is edited to show it.
 */
export function handleAdOpponent(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can set the opponents.");
  const options = interaction.data.options ?? [];
  const kvk = String(options.find((o: any) => o.name === "kvk")?.value ?? "").trim().slice(0, 40);
  const duel = String(options.find((o: any) => o.name === "duel")?.value ?? "").trim().slice(0, 60);
  if (!kvk && !duel) return reply("Fill in **kvk** (the server number) and/or **duel** (the opponent's name).");

  return deferPrivate(interaction, async () => {
    const today = ktDate();
    const weekday = weekdayOf(today);
    const sunday = ktDate(-weekday);                         // this week's Sunday post (today if Sunday)
    const monday = ktDate(weekday === 0 ? -6 : 1 - weekday); // this week's Monday post
    const update: Opponents = {};
    if (kvk) update.kvk = { date: sunday, value: kvk };
    if (duel) update.duel = { date: monday, value: duel };
    await opponentsDoc().set(update, { merge: true });

    // Edit the posts already out for those days.
    const token = process.env.DISCORD_BOT_TOKEN;
    let edited = 0;
    if (token) {
      for (const doc of (await dailyChannels().get()).docs) {
        const { channelId, lastPosted, lastMessageId } = doc.data() as { channelId: string; lastPosted?: string; lastMessageId?: string };
        if (!lastMessageId || !lastPosted || ![update.kvk?.date, update.duel?.date].includes(lastPosted)) continue;
        const card = await adDailyCard(lastPosted);
        const res = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages/${lastMessageId}`, {
          method: "PATCH",
          headers: { Authorization: `Bot ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ components: card.components, flags: 1 << 15 }),
        });
        if (res.ok) edited++;
        else console.error("ad-opponent", channelId, res.status, await res.text());
      }
    }

    const lines = [
      kvk && `⚔️ KvK opponent: **Server #${kvk.replace(/^#/, "")}** (Sunday ${shortDate(sunday)} post)`,
      duel && `⚔️ Alliance Duel opponent: **${escapeMd(duel)}** (Monday ${shortDate(monday)} post)`,
      edited ? `✏️ Updated ${edited} post${edited > 1 ? "s" : ""} already in the channel.` : "-# Its post isn't out yet, so it will be included when it goes out.",
    ].filter(Boolean);
    return lines.join("\n");
  });
}

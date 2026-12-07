/**
 * Leaderboards:
 *   /leaderboards         → the leaderboard picture (20 per page, ◀ ▶, link to the web page)
 *   /leaderboards-live    → a picture the bot keeps updated after every save (lib/liveboard.ts)
 *   /leaderboards-card (top 30) · /leaderboards-group · /leaderboards-all · /leaderboards-archive
 *                         → full leaderboard cards inside Discord (Components V2)
 * Numbering is by position (1, 2, 3…); ties are listed alphabetically under one header.
 * Ranking uses the weekly total (AD + Cheese + Elixir) unless points:"AD only" is picked.
 * Button id: lb:<kind>:<mode>:<week>:<page>
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, row, escapeMd, replyV2, updateV2, text, divider, container, isLeader, whoIs, type V2 } from "../discord";
import { weekStandings, type Standing, type Mode } from "../standings";
import { gradeOf, GRADE_EMOJI } from "../scoring";
import { DAYS, currentWeek, weekId, mondayOf, weekLabel, weekNumber, shiftWeeks } from "../time";
import { weekChoices } from "../choices";
import { after } from "next/server";
import { boardMessage, boardWeek, saveLiveBoard, setLiveBoardPage } from "../liveboard";

type Kind = "top" | "group" | "all";

const KIND_BY_COMMAND: Record<string, Kind> = {
  "leaderboards-card": "top",
  "leaderboards-group": "group",
  "leaderboards-all": "all",
};
const TITLES: Record<Kind, string> = { top: "Top 30", group: "By points", all: "Everyone" };
const HEADINGS: Record<Mode, string> = { total: "Weekly Ranking", ad: "Alliance Duel only" };
const PER_PAGE = 10;
const CARD_COLOR = 0x5865f2; // placeholder: swap for the alliance color

const plural = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

/** Mon→Sat as colored squares; ⬛ = not logged. */
function squares(r: Standing): string {
  return DAYS.map((d) => {
    const cell = r.cells[d];
    return cell ? GRADE_EMOJI[gradeOf(cell.tier).grade] : "⬛";
  }).join("");
}

/** Event badges after the name: 🧀 per cheese run joined, 🧪 elixir joined, 🚫 elixir no-show. */
function badges(r: Standing): string {
  const cheese = "🧀".repeat(Object.keys(r.cheeseMarks).length);
  const elixir = r.elixirState === "joined" ? "🧪" : r.elixirState === "no-show" ? "🚫" : "";
  const all = [cheese, elixir].filter(Boolean).join(" ");
  return all ? `  ${all}` : "";
}

/**
 * One page of a numbered list (top / all).
 * Players are grouped under a "90 pts · 17 players" header per tie, divided by lines.
 */
function listPage(all: Standing[], start: number, count: number, mode: Mode): object[] {
  const rows = all.slice(start, start + count);
  const parts: object[] = [];

  for (let i = 0; i < rows.length; ) {
    const points = rows[i].points;
    let end = i;
    while (end < rows.length && rows[end].points === points) end++;

    const groupSize = all.filter((r) => r.points === points).length;
    const continued = start + i > 0 && all[start + i - 1].points === points;
    const lines = rows.slice(i, end).map((r, k) =>
      `\`${String(start + i + k + 1).padStart(2, " ")}.\` ${squares(r)}  ${escapeMd(r.member.name)}${mode === "total" ? badges(r) : ""}`);

    if (parts.length) parts.push(divider());
    parts.push(text(`**${points} pts** · ${plural(groupSize)}${continued ? " · continued" : ""}\n${lines.join("\n")}`));
    i = end;
  }
  return parts;
}

/** Grouped view: one block of names per points value. */
function groupBlocks(all: Standing[]): string[] {
  const blocks: string[] = [];
  for (let i = 0; i < all.length; ) {
    const points = all[i].points;
    let end = i;
    while (end < all.length && all[end].points === points) end++;
    const names = all.slice(i, end).map((r) => escapeMd(r.member.name));
    blocks.push(`**${points} pts** · ${plural(names.length)}\n${names.join(" · ")}`);
    i = end;
  }
  return blocks;
}

/** Packs blocks into pages (a group never splits; stays within Discord's limits). */
function paginateBlocks(blocks: string[], maxChars = 1200, maxBlocks = 8): string[][] {
  const pages: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const block of blocks) {
    if (current.length && (size + block.length > maxChars || current.length >= maxBlocks)) {
      pages.push(current);
      current = [];
      size = 0;
    }
    current.push(block);
    size += block.length;
  }
  if (current.length) pages.push(current);
  return pages;
}

function pageButton(label: string, customId: string, disabled: boolean) {
  return { type: 2, style: 2, label, custom_id: customId, disabled };
}

/** Builds one page of a leaderboard card. */
export async function buildLeaderboard(kind: Kind, mode: Mode, week: string, page: number): Promise<V2> {
  const monday = mondayOf(week);
  const all = await weekStandings(week, week === weekId(currentWeek().monday), mode);

  let pages: object[][] = [];
  let note = "";

  if (kind === "group") {
    pages = paginateBlocks(groupBlocks(all)).map((blocks) =>
      blocks.flatMap((b, i) => (i ? [divider(), text(b)] : [text(b)])));
  } else {
    const shown = kind === "top" ? Math.min(30, all.length) : all.length;
    for (let start = 0; start < shown; start += PER_PAGE) {
      pages.push(listPage(all, start, Math.min(PER_PAGE, shown - start), mode));
    }
    // A tie that continues past #30: say so instead of silently cutting it.
    if (kind === "top" && all.length > 30 && all[30].points === all[29].points) {
      const extra = all.slice(30).filter((r) => r.points === all[29].points).length;
      note = `*+${extra} more tied at ${all[29].points} pts. See /leaderboards-group*`;
    }
  }
  if (pages.length === 0) pages = [[text("Nothing logged yet.")]];

  const p = Math.min(Math.max(page, 0), pages.length - 1);
  const isLast = p === pages.length - 1;
  const footer = [
    isLast ? note : "",
    `-# Page ${p + 1}/${pages.length} · ${plural(all.length)} · 🟩 A  🟨 B  🟧 C  🟥 X  ⬛ not logged` +
      (mode === "total" ? "  ·  🧀 cheese run  🧪 elixir  🚫 no-show" : ""),
  ].filter(Boolean).join("\n");

  return {
    components: [container(CARD_COLOR, [
      text(`## 🏆 ${HEADINGS[mode]} · ${TITLES[kind]}\n**${weekLabel(monday)}**`),
      divider(2),
      ...pages[p],
      divider(2),
      text(footer),
      ...(pages.length > 1
        ? [row(
            pageButton("◀ Prev", `lb:${kind}:${mode}:${week}:${p - 1}`, p === 0),
            pageButton("Next ▶", `lb:${kind}:${mode}:${week}:${p + 1}`, isLast),
          )]
        : []),
    ])],
  };
}

/** /leaderboards-card, -group, -all (this/last week) and -archive (any week). */
export async function handleLeaderboard(interaction: any) {
  const options = interaction.data.options ?? [];
  const get = (name: string) => options.find((o: any) => o.name === name)?.value;
  const now = currentWeek().monday;
  const mode: Mode = get("points") === "ad" ? "ad" : "total";

  let kind: Kind;
  let monday: number;

  if (interaction.data.name === "leaderboards-archive") {
    kind = (get("view") ?? "top") as Kind;
    const id = String(get("week") ?? "");
    monday = /^\d{4}-\d{2}-\d{2}$/.test(id) ? mondayOf(id) : NaN;
    if (!(weekNumber(monday) >= 1 && monday <= now)) return reply("❓ Pick a week from the list.");
  } else {
    kind = KIND_BY_COMMAND[interaction.data.name];
    monday = get("week") === "last" ? shiftWeeks(now, -1) : now;
    if (weekNumber(monday) < 1) return reply("No tracked data for that week.");
  }

  return replyV2(await buildLeaderboard(kind, mode, weekId(monday), 0));
}

/**
 * /leaderboards: the leaderboard picture. This week's board is posted for everyone;
 * a past week picked in "week" is shown only to whoever asked.
 */
export async function handleLeaderboardImage(interaction: any) {
  const options = interaction.data.options ?? [];
  const get = (name: string) => options.find((o: any) => o.name === name)?.value;
  const mode: Mode = get("points") === "ad" ? "ad" : "total";

  const picked = String(get("week") ?? "");
  const current = await boardWeek();
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(picked) && weekNumber(mondayOf(picked)) >= 1 && mondayOf(picked) <= currentWeek().monday;
  if (picked && !valid) return reply("❓ Pick a week from the list.");
  const past = valid && picked !== current;

  try {
    const msg = await boardMessage({ live: false, mode, week: past ? picked : current, page: 0 });
    after(msg.warm); // draw pages 2+ while people look at page 1
    return replyV2(msg, past);
  } catch (err) {
    console.error("leaderboards", err);
    return reply("⚠️ The leaderboard picture isn't set up yet (APP_URL is missing). Use /leaderboards-card for now.");
  }
}

/** /leaderboards-live (leadership): posts a board here that updates itself after every save. */
export async function handleLeaderboardLive(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can set up the live board.");
  if (!process.env.DISCORD_BOT_TOKEN) return reply("⚠️ Add DISCORD_BOT_TOKEN to Vercel first: the bot needs it to update the board.");

  const options = interaction.data.options ?? [];
  const mode: Mode = options.find((o: any) => o.name === "points")?.value === "ad" ? "ad" : "total";
  const msg = await boardMessage({ live: true, mode, week: null, page: 0 });
  after(msg.warm);

  // After replying, look up the message Discord created and remember it.
  after(async () => {
    const res = await fetch(`https://discord.com/api/v10/webhooks/${interaction.application_id}/${interaction.token}/messages/@original`);
    if (!res.ok) return console.error("leaderboards-live: couldn't read the posted board", res.status, await res.text());
    const posted = await res.json();
    await saveLiveBoard({ channelId: posted.channel_id, messageId: posted.id, mode, page: 0 }, whoIs(interaction));
  });

  return replyV2(msg);
}

/** ◀ ▶ on a leaderboard picture: flips the page for everyone looking at that message. */
export async function handleBoardButton(interaction: any) {
  const [, kind, mode, week, page] = String(interaction.data.custom_id).split(":");
  const live = kind === "live";
  const p = Number(page) || 0;
  const msg = await boardMessage({ live, mode: mode === "ad" ? "ad" : "total", week: week === "current" ? null : week, page: p });
  if (live) after(() => setLiveBoardPage(interaction.message.id, p));
  after(msg.warm);
  return updateV2(msg);
}

/** ◀ / ▶ clicks: redraw the same card at another page. */
export async function handleLeaderboardButton(interaction: any) {
  const parts = String(interaction.data.custom_id).split(":");
  // Cards made before events existed have no mode: lb:<kind>:<week>:<page>
  const [, kind, mode, week, page] = parts.length === 5 ? parts : [parts[0], parts[1], "total", parts[2], parts[3]];
  return updateV2(await buildLeaderboard(kind as Kind, mode as Mode, week, Number(page)));
}

/** Week suggestions for /leaderboards and /leaderboards-archive. */
export function handleLeaderboardAutocomplete(interaction: any) {
  const focused = interaction.data.options?.find((o: any) => o.focused);
  const choices = focused?.name === "week" ? weekChoices(String(focused.value ?? "")) : [];
  return Response.json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}

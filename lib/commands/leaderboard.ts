/**
 * /leaderboards (top 30), /leaderboards-group (by points), /leaderboards-all (everyone)
 * Paged cards. Button id: lb:<kind>:<week>:<page>
 */
import { reply, row, replyCard, updateCard, escapeMd, type Card } from "../discord";
import { weekStandings, type Standing } from "../standings";
import { gradeOf, GRADE_EMOJI } from "../scoring";
import { DAYS, currentWeek, weekId, mondayOf, weekLabel, weekNumber, shiftWeeks } from "../time";

type Kind = "top" | "group" | "all";

const KIND_BY_COMMAND: Record<string, Kind> = {
  "leaderboards": "top",
  "leaderboards-group": "group",
  "leaderboards-all": "all",
};

const TITLES: Record<Kind, string> = { top: "Top 30", group: "By points", all: "Everyone" };
const PER_PAGE = 10;
const CARD_COLOR = 0x5865f2; // placeholder: swap for the alliance color

/** Mon→Sat as colored squares; ⬛ = not logged. */
function squares(r: Standing): string {
  return DAYS.map((d) => {
    const cell = r.cells[d];
    return cell ? GRADE_EMOJI[gradeOf(cell.tier).grade] : "⬛";
  }).join("");
}

/** "`18.` 🟩🟩🟩🟩🟩🟨 **85** · Afarbaxa638" */
const line = (r: Standing) =>
  `\`${String(r.rank).padStart(2, " ")}.\` ${squares(r)} **${r.points}** · ${escapeMd(r.member.name)}`;

/** Splits a list into pages of `size`. */
function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}

/** One text block per points value; a group never splits across pages. */
function groupPages(rows: Standing[]): string[] {
  const blocks: string[] = [];
  for (let i = 0; i < rows.length; ) {
    const points = rows[i].points;
    let end = i;
    while (end < rows.length && rows[end].points === points) end++;
    const names = rows.slice(i, end).map((r) => escapeMd(r.member.name));
    blocks.push(`**${points} pts** · ${names.length} player${names.length === 1 ? "" : "s"}\n${names.join(" · ")}`);
    i = end;
  }

  const pages: string[] = [];
  let current = "";
  for (const block of blocks) {
    if (current && current.length + block.length > 1500) { pages.push(current); current = ""; }
    current += (current ? "\n\n" : "") + block;
  }
  if (current) pages.push(current);
  return pages;
}

function pageButton(label: string, customId: string, disabled: boolean) {
  return { type: 2, style: 2, label, custom_id: customId, disabled };
}

/** Builds one page of a leaderboard card. */
export async function buildLeaderboard(kind: Kind, week: string, page: number): Promise<Card> {
  const monday = mondayOf(week);
  const isCurrent = week === weekId(currentWeek().monday);
  const rows = await weekStandings(week, isCurrent);

  let pages: string[];
  let note = "";
  if (kind === "group") {
    pages = groupPages(rows);
  } else {
    const shown = kind === "top" ? rows.slice(0, 30) : rows;
    pages = chunk(shown, PER_PAGE).map((part) => part.map(line).join("\n"));

    // A tie that continues past #30: say so instead of silently cutting it.
    if (kind === "top" && rows.length > 30 && rows[30].points === rows[29].points) {
      const extra = rows.slice(30).filter((r) => r.points === rows[29].points).length;
      note = `\n\n*+${extra} more tied at ${rows[29].points} pts. See /leaderboards-group*`;
    }
  }
  if (pages.length === 0) pages = ["Nothing logged yet."];

  const p = Math.min(Math.max(page, 0), pages.length - 1);
  const isLast = p === pages.length - 1;

  return {
    embeds: [{
      title: `🏆 Alliance Duel · ${TITLES[kind]}`,
      description: `**${weekLabel(monday)}**\n\n${pages[p]}${isLast ? note : ""}`,
      color: CARD_COLOR,
      footer: { text: `Page ${p + 1}/${pages.length} · ${rows.length} players · 🟩A 🟨B 🟧C 🟥X ⬛ not logged` },
    }],
    components: pages.length > 1
      ? [row(
          pageButton("◀ Prev", `lb:${kind}:${week}:${p - 1}`, p === 0),
          pageButton("Next ▶", `lb:${kind}:${week}:${p + 1}`, isLast),
        )]
      : [],
  };
}

/** The three slash commands. Option "week": "this" (default) or "last". */
export async function handleLeaderboard(interaction: any) {
  const kind = KIND_BY_COMMAND[interaction.data.name];
  const which = interaction.data.options?.find((o: any) => o.name === "week")?.value ?? "this";

  const now = currentWeek().monday;
  const monday = which === "last" ? shiftWeeks(now, -1) : now;
  if (weekNumber(monday) < 1) return reply("No tracked data for that week.");

  return replyCard(await buildLeaderboard(kind, weekId(monday), 0));
}

/** ◀ / ▶ clicks: redraw the same card at another page. */
export async function handleLeaderboardButton(interaction: any) {
  const [, kind, week, page] = String(interaction.data.custom_id).split(":");
  return updateCard(await buildLeaderboard(kind as Kind, week, Number(page)));
}

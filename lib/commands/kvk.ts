/**
 * /kvk record  (leadership) opens a form like Elixir's:
 *   Names   many names at once (one per line, or commas)
 *   Action  Took part (+20) · Top 100 (+30 in all) · Remove
 *   Week    this week (default) or last week
 * /kvk list    who has KvK points in a week.
 * Top 100 usually comes from screenshots on /scan; the form is for participation and fixes.
 * Form id: kvk:record
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, isLeader, escapeMd } from "../discord";
import { listMembers, type Member } from "../roster";
import { currentWeek, mondayOf, shiftWeeks, weekId, weekLabel, weekNumber } from "../time";
import { getWeekData, setKvkMany } from "../events";
import { POINTS, kvkPoints } from "../points";
import { formValues, matchNames } from "./elixirForm";

const ACTIONS = [
  { label: "Took part", value: "joined", description: `+${POINTS.kvkJoined} points` },
  { label: "Top 100", value: "top100", description: `+${POINTS.kvkJoined + POINTS.kvkTop100} points in all (took part + top 100)` },
  { label: "Remove", value: "remove", description: "Clear their KvK points for that week" },
];

function weekOptions() {
  const now = currentWeek().monday;
  const last = shiftWeeks(now, -1);
  return [now, ...(weekNumber(last) >= 1 ? [last] : [])].map((m, i) => ({
    label: `${i === 0 ? "This week" : "Last week"} · ${weekLabel(m)}`.slice(0, 100),
    value: weekId(m),
    default: i === 0,
  }));
}

const list = (ms: Member[]) => ms.map((m) => escapeMd(m.name)).join(", ");

export async function handleKvk(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can record KvK.");
  const sub = interaction.data.options?.[0];

  if (sub?.name === "list") {
    const which = sub.options?.find((o: any) => o.name === "week")?.value;
    const now = currentWeek().monday;
    const monday = which === "last" ? shiftWeeks(now, -1) : now;
    if (weekNumber(monday) < 1) return reply("No tracked data for that week.");
    const week = weekId(monday);
    const [data, members] = await Promise.all([getWeekData(week), listMembers(true)]);
    const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
    const marks = Object.entries(data.kvk).filter(([, k]) => kvkPoints(k) > 0);
    const top = marks.filter(([, k]) => k.top100).map(([id]) => escapeMd(name(id))).sort();
    const joined = marks.filter(([, k]) => !k.top100).map(([id]) => escapeMd(name(id))).sort();
    const lines = [
      `⚔️ **KvK** · ${weekLabel(monday)}`,
      `💯 Top 100 (${top.length}, +${POINTS.kvkJoined + POINTS.kvkTop100}): ${top.join(", ") || "none yet"}`,
      `⚔️ Took part (${joined.length}, +${POINTS.kvkJoined}): ${joined.join(", ") || "none yet"}`,
    ];
    return reply(lines.join("\n").slice(0, 1990));
  }

  // /kvk record: the pop-up form
  const label = (text: string, description: string, component: object) => ({ type: 18, label: text, description, component });
  return Response.json({
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: "kvk:record",
      title: "KvK points",
      components: [
        label("Names", "In-game names or nicknames. One per line, or separated by commas.", {
          type: 4, custom_id: "names", style: 2, required: true, max_length: 4000,
          placeholder: "Badclap\nsmoldy\nven",
        }),
        label("What happened", "Applies to every name above.", {
          type: 3, custom_id: "action", required: true, min_values: 1, max_values: 1, options: ACTIONS,
        }),
        label("Week", "Which week's KvK.", {
          type: 3, custom_id: "week", required: true, min_values: 1, max_values: 1, options: weekOptions(),
        }),
      ],
    },
  });
}

/** The submitted KvK form. */
export async function handleKvkForm(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can record KvK.");
  const v = formValues(interaction);
  if (!weekOptions().some((o) => o.value === v.week)) return reply("❓ That week can't be changed here.");
  const action = v.action as "joined" | "top100" | "remove";
  if (!["joined", "top100", "remove"].includes(action)) return reply("❓ Pick Took part, Top 100 or Remove.");

  const { found, unclear } = matchNames(v.names ?? "", await listMembers());
  const data = await getWeekData(v.week);
  const lines: string[] = [];

  if (action === "remove") {
    const had = found.filter((m) => data.kvk[m.id]);
    const notThere = found.filter((m) => !data.kvk[m.id]);
    await setKvkMany(v.week, had.map((m) => m.id), "remove");
    if (had.length) lines.push(`🗑️ Removed (${had.length}): ${list(had)}`);
    if (notThere.length) lines.push(`ℹ️ Had no KvK points: ${list(notThere)}`);
  } else {
    // "Took part" never takes away a top 100 that's already saved.
    const keep = action === "joined" ? found.filter((m) => data.kvk[m.id]?.top100) : [];
    const save = found.filter((m) => !keep.includes(m));
    await setKvkMany(v.week, save.map((m) => m.id), action);
    if (save.length) lines.push(`${action === "top100" ? "💯 Top 100" : "⚔️ Took part"} (${save.length}): ${list(save)}`);
    if (keep.length) lines.push(`ℹ️ Already top 100, kept: ${list(keep)}`);
  }

  if (unclear.length) lines.push(`⚠️ Couldn't match: ${unclear.join(", ")}. Nothing was saved for these.`);
  if (!lines.length) lines.push("Nothing to save.");
  return reply(`⚔️ **KvK** · ${weekLabel(mondayOf(v.week))}\n${lines.join("\n")}`.slice(0, 1990));
}

/**
 * /elixir register and /elixir results open a Discord pop-up form:
 *   Names   one text box: type or paste many names (one per line, or commas)
 *   Action  register: Main / Sub / Remove · results: Joined / No-show / Excused
 *   Week    this week or last week
 * One submit applies the action to every name. Names are matched to the roster
 * (in-game name or nickname); anything unclear is listed back, never guessed.
 *
 * Week defaults: results go to THIS week from Friday (KT), when Elixir is played
 * (7 PM PHT = Friday morning KT, or 9 AM PHT Saturday = Friday night KT), and to LAST
 * week Mon–Thu, for late results; registrations default to THIS week.
 * Form id: elixir:register | elixir:results
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, isLeader, escapeMd } from "../discord";
import { listMembers, type Member } from "../roster";
import { normalize } from "../names";
import { rankCandidates } from "../match";
import { currentWeek, dayEndUnix, dayStatus, isDayOver, mondayOf, shiftWeeks, weekId, weekLabel, weekNumber } from "../time";
import { getWeekData, registerElixirMany, setElixirResultMany, unregisterElixirMany } from "../events";
import { POINTS, type ElixirRole } from "../points";

type Kind = "register" | "results";

const ACTIONS: Record<Kind, { label: string; value: string; description: string }[]> = {
  register: [
    { label: "Main", value: "main", description: "Main / Starter (no-show costs points)" },
    { label: "Sub", value: "sub", description: "Substitute (never penalized)" },
    { label: "Remove registration", value: "remove", description: "Take these names off this week's list" },
  ],
  results: [
    { label: "Joined", value: "joined", description: `+${POINTS.elixirJoined} points` },
    { label: "No-show", value: "no-show", description: `Mains: ${POINTS.elixirNoShow} points` },
    { label: "Excused", value: "excused", description: "Mains only: no penalty" },
  ],
};

/** This week and last week, with the default picked for this form. */
function weekOptions(kind: Kind) {
  const now = currentWeek();
  const thisWeek = weekId(now.monday);
  const last = shiftWeeks(now.monday, -1);
  const beforeFriday = now.todayIndex < 4; // Mon–Thu KT: this week's Elixir hasn't happened yet
  const defaultWeek = kind === "results" && beforeFriday && weekNumber(last) >= 1 ? weekId(last) : thisWeek;

  const weeks = [thisWeek, ...(weekNumber(last) >= 1 ? [weekId(last)] : [])];
  return weeks.map((w) => ({
    label: `${w === thisWeek ? "This week" : "Last week"} · ${weekLabel(mondayOf(w))}`.slice(0, 100),
    value: w,
    default: w === defaultWeek,
  }));
}

/** The pop-up form (Discord "modal" with labelled fields). */
export function openElixirForm(interaction: any, kind: Kind) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can record Elixir Scramble.");

  const label = (text: string, description: string, component: object) => ({ type: 18, label: text, description, component });
  return Response.json({
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: `elixir:${kind}`,
      title: kind === "register" ? "Elixir Scramble · Register" : "Elixir Scramble · Results",
      components: [
        label("Names", "In-game names or nicknames. One per line, or separated by commas.", {
          type: 4, custom_id: "names", style: 2, required: true, max_length: 4000, // 4 = text box, 2 = paragraph
          placeholder: "Badclap\nsmoldy\nven",
        }),
        label(kind === "register" ? "Register them as" : "What happened", "Applies to every name above.", {
          type: 3, custom_id: "action", required: true, min_values: 1, max_values: 1, // 3 = dropdown
          options: ACTIONS[kind],
        }),
        label("Week", kind === "results" ? "From Friday (KT) this is this week's Elixir; Mon–Thu, last week's." : "Which week's Elixir.", {
          type: 3, custom_id: "week", required: true, min_values: 1, max_values: 1,
          options: weekOptions(kind),
        }),
      ],
    },
  });
}

/** Reads a submitted form's fields by id (handles both new and older form layouts). */
export function formValues(interaction: any): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (node: any) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (typeof node.custom_id === "string") {
      if (typeof node.value === "string") out[node.custom_id] = node.value;
      else if (Array.isArray(node.values)) out[node.custom_id] = String(node.values[0] ?? "");
    }
    walk(node.component);
    walk(node.components);
  };
  walk(interaction.data?.components);
  return out;
}

/** Splits the names box and matches each to an active member. */
export function matchNames(text: string, members: Member[]) {
  const typed = [...new Set(text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean))];
  const found = new Map<string, Member>();
  const unclear: string[] = [];

  for (const t of typed) {
    const key = normalize(t);
    const exact = members.find((m) => m.key === key || m.nicknames.includes(key));
    if (exact) { found.set(exact.id, exact); continue; }

    const [best, second] = rankCandidates(t, members, 2);
    if (best && best.score >= 90 && (!second || second.score < best.score)) {
      found.set(best.member.id, best.member);
    } else {
      const hint = best && best.score >= 60 ? ` (did you mean **${escapeMd(best.member.name)}**?)` : "";
      unclear.push(`"${escapeMd(t)}"${hint}`);
    }
  }
  return { found: [...found.values()], unclear };
}

const list = (ms: Member[]) => ms.map((m) => escapeMd(m.name)).join(", ");

/** The submitted form: apply the action to every matched name and report back. */
export async function handleElixirForm(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can record Elixir Scramble.");

  const kind: Kind = String(interaction.data.custom_id).endsWith("results") ? "results" : "register";
  const v = formValues(interaction);
  const week = v.week;
  if (!weekOptions(kind).some((o) => o.value === week)) return reply("❓ That week can't be changed here.");

  const members = await listMembers(); // active members only
  const { found, unclear } = matchNames(v.names ?? "", members);
  const data = await getWeekData(week);
  const head = `🧪 **Elixir Scramble** · ${weekLabel(mondayOf(week))}`;
  const lines: string[] = [];

  if (kind === "register") {
    const action = v.action;
    if (action === "remove") {
      const registered = found.filter((m) => data.elixir[m.id]);
      const notThere = found.filter((m) => !data.elixir[m.id]);
      await unregisterElixirMany(week, registered.map((m) => m.id));
      if (registered.length) lines.push(`🗑️ Removed (${registered.length}): ${list(registered)}`);
      if (notThere.length) lines.push(`ℹ️ Weren't registered: ${list(notThere)}`);
    } else if (action === "main" || action === "sub") {
      const role = action as ElixirRole;
      await registerElixirMany(week, found.map((m) => m.id), role);
      const switched = found.filter((m) => data.elixir[m.id] && data.elixir[m.id].role !== role);
      if (found.length) lines.push(`✅ ${role === "main" ? "Main" : "Sub"} (${found.length}): ${list(found)}`);
      if (switched.length) lines.push(`↔️ Switched role: ${list(switched)}`);
    } else {
      return reply("❓ Pick Main, Sub or Remove.");
    }
  } else {
    const result = v.action as "joined" | "no-show" | "excused";
    if (!["joined", "no-show", "excused"].includes(result)) return reply("❓ Pick Joined, No-show or Excused.");
    if (week === weekId(currentWeek().monday) && dayStatus("fri") === "future") {
      return reply("⏳ This week's Elixir Scramble is on Friday (KT). Pick last week, or record results from Friday.");
    }

    const notRegistered = found.filter((m) => !data.elixir[m.id]);
    const subsExcused = result === "excused" ? found.filter((m) => data.elixir[m.id]?.role === "sub") : [];
    const saved = found.filter((m) => data.elixir[m.id] && !subsExcused.includes(m));
    await setElixirResultMany(week, saved.map((m) => m.id), result);

    const icon = result === "joined" ? "🧪" : result === "no-show" ? "🚫" : "🙏";
    // A Sub who didn't show is never penalized: say "absent (0)", not "No-show".
    const subsAbsent = result === "no-show" ? saved.filter((m) => data.elixir[m.id]?.role === "sub") : [];
    const shown = saved.filter((m) => !subsAbsent.includes(m));
    if (shown.length) lines.push(`${icon} ${result === "joined" ? "Joined" : result === "no-show" ? `No-show, ${POINTS.elixirNoShow}` : "Excused"} (${shown.length}): ${list(shown)}`);
    if (subsAbsent.length) lines.push(`ℹ️ Subs, so absent (0) instead of a no-show: ${list(subsAbsent)}`);
    // Mains' −5 only counts once Friday is over in KT: say so, with the time in everyone's own clock.
    if (result === "no-show" && shown.length && !isDayOver(week, "fri")) {
      const end = dayEndUnix(week, "fri");
      lines.push(`⏳ The ${POINTS.elixirNoShow} is on hold until Friday ends in KT: <t:${end}:f> (<t:${end}:R>). Until then they show ⏳ on the list and boards.`);
    }
    if (notRegistered.length) lines.push(`❓ Not registered, so not saved: ${list(notRegistered)}. Register them first.`);
    if (subsExcused.length) lines.push(`ℹ️ Subs are never penalized, nothing to excuse: ${list(subsExcused)}`);
  }

  if (unclear.length) lines.push(`⚠️ Couldn't match: ${unclear.join(", ")}. Nothing was saved for these.`);
  if (!lines.length) lines.push("Nothing to save.");

  return reply(`${head}\n${lines.join("\n")}`.slice(0, 1990));
}

/**
 * /ad log: record one member's AD result for one day.
 * Button ids:
 *   ad:replace:<week>:<memberId>:<day>:<value>
 *   ad:pick:<week>:<memberId>:<day>:<value>:<typed name>
 *   ad:cancel
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, update, isLeader, whoIs, button, row, replyMsg, updateMsg, type Msg } from "../discord";
import { resolveMember, listMembers, addNickname, type Member } from "../roster";
import { rankCandidates } from "../match";
import { tierOf, gradeOf, GRADE_EMOJI, GRADE_MIN_TIER, POINTS_GRADE, type Grade } from "../scoring";
import { currentWeek, weekId, mondayOf, weekNumber, dayLabel, dayStatus, parseDay, DAY_NAMES, type Day } from "../time";
import { getEntry, saveEntry, type EntryValue } from "../entries";
import { memberChoices, dayChoices, type Choice } from "../choices";

// ---- Values: score OR grade OR points ------------------------------------

function parseValue(score: unknown, grade: unknown, points: unknown): EntryValue | string {
  const given = [score, grade, points].filter((v) => v !== undefined);
  if (given.length !== 1) return "Fill in exactly one of score, grade or points.";
  if (score !== undefined) return { score: Number(score), tier: tierOf(Number(score)), source: "score" };
  if (grade !== undefined) return { score: null, tier: GRADE_MIN_TIER[grade as Grade], source: "grade" };
  const g = POINTS_GRADE[Number(points)];
  return { score: null, tier: GRADE_MIN_TIER[g], source: "points" };
}

/** Packs a value into a button id: "s11763050" (score), "gB" (grade), "pB" (points). */
function encodeValue(v: EntryValue): string {
  if (v.source === "score") return `s${v.score}`;
  return `${v.source === "grade" ? "g" : "p"}${gradeOf(v.tier).grade}`;
}

function decodeValue(code: string): EntryValue | null {
  const kind = code[0];
  const rest = code.slice(1);
  if (kind === "s" && /^\d+$/.test(rest)) {
    return { score: Number(rest), tier: tierOf(Number(rest)), source: "score" };
  }
  if ((kind === "g" || kind === "p") && rest in GRADE_MIN_TIER) {
    return { score: null, tier: GRADE_MIN_TIER[rest as Grade], source: kind === "g" ? "grade" : "points" };
  }
  return null;
}

/** "11,763,050 → 🟩 A · 15 pts"  or  "🟨 B · 10 pts (grade only)" */
function describe(v: { score: number | null; tier: number; source: string }): string {
  const { grade, points } = gradeOf(v.tier);
  const result = `${GRADE_EMOJI[grade]} ${grade} · ${points} pts`;
  return v.score === null ? `${result} (${v.source} only)` : `${v.score.toLocaleString("en-US")} → ${result}`;
}

// ---- Saving --------------------------------------------------------------

/** Saves an entry, or asks before overwriting one (unless force = true). */
async function commitLog(
  week: string, member: Member, day: Day, value: EntryValue, who: string, force: boolean,
): Promise<Msg> {
  const monday = mondayOf(week);
  const head = `📅 Logging ${dayLabel(monday, day)} · Week ${weekNumber(monday)}`;

  if (!force) {
    const old = await getEntry(week, member.id, day);
    if (old) {
      return {
        content: `${head}\n⚠️ **${member.name}** already has ${describe(old)}.\nReplace with ${describe(value)}?`,
        components: [row(
          button("Replace", `ad:replace:${week}:${member.id}:${day}:${encodeValue(value)}`, 4),
          button("Cancel", "ad:cancel", 2),
        )],
      };
    }
  }

  await saveEntry(week, member.id, day, value, who);

  const inProgress = week === weekId(currentWeek().monday) && dayStatus(day) === "today";
  const note = inProgress ? `\n⏳ ${DAY_NAMES[day]} isn't over yet. Log again after reset if the score changes.` : "";
  return { content: `${head}\n✅ **${member.name}**: ${describe(value)}${note}` };
}

// ---- /ad log -------------------------------------------------------------

export async function handleAd(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can log scores.");

  const sub = interaction.data.options[0];
  if (sub.name !== "log") return reply("Unknown /ad command.");
  const opt = (name: string) => sub.options?.find((o: any) => o.name === name)?.value;

  // Day: must exist and must have started (no logging ahead).
  const day = parseDay(String(opt("day")));
  if (!day) return reply("❓ Pick a day from the list (Monday to Saturday).");
  const week = currentWeek();
  if (dayStatus(day, week) === "future") {
    return reply(`⛔ ${dayLabel(week.monday, day)} hasn't started yet. Only days that have started can be logged.`);
  }

  // Value: exactly one of score / grade / points.
  const value = parseValue(opt("score"), opt("grade"), opt("points"));
  if (typeof value === "string") return reply(`⚠️ ${value}`);

  const weekKey = weekId(week.monday);
  const typed = String(opt("member"));
  const member = await resolveMember(typed);

  // Unknown name: offer close matches; picking one also saves the nickname.
  if (!member) {
    const similar = rankCandidates(typed, await listMembers(), 3).filter((c) => c.score >= 60);
    const head = `📅 Logging ${dayLabel(week.monday, day)} · Week ${weekNumber(week.monday)}`;
    if (!similar.length) {
      return reply(`${head}\n❓ No member matches "${typed}". Pick from the suggestions while typing, or add them with /roster-manage.`);
    }
    return replyMsg({
      content: `${head}\n🤔 "${typed}" isn't a saved name. Did you mean:`,
      components: [row(
        ...similar.map((c) =>
          button(c.member.name, `ad:pick:${weekKey}:${c.member.id}:${day}:${encodeValue(value)}:${typed}`, 1)),
        button("Cancel", "ad:cancel", 2),
      )],
    });
  }

  if (!member.active) return reply(`🗄️ **${member.name}** is archived. Restore them before logging.`);

  return replyMsg(await commitLog(weekKey, member, day, value, whoIs(interaction), false));
}

// ---- Buttons ---------------------------------------------------------------

export async function handleAdButton(interaction: any) {
  if (!isLeader(interaction)) return update("🔒 Only leadership can do that.");

  const [, action, week, memberId, dayRaw, code, ...typedParts] = String(interaction.data.custom_id).split(":");
  if (action === "cancel") return update("Cancelled. Nothing was changed.");

  const member = await resolveMember(`id:${memberId}`);
  const day = parseDay(dayRaw ?? "");
  const value = decodeValue(code ?? "");
  if (!member || !day || !value) return update("❓ That button is out of date. Run /ad log again.");

  if (action === "replace") {
    return updateMsg(await commitLog(week, member, day, value, whoIs(interaction), true));
  }

  if (action === "pick") {
    const typed = typedParts.join(":");
    await addNickname(member.id, typed);
    const msg = await commitLog(week, member, day, value, whoIs(interaction), false);
    return updateMsg({ ...msg, content: `💾 "${typed}" saved as ${member.name}'s nickname.\n${msg.content}` });
  }

  return update("Unknown button.");
}

// ---- Autocomplete ------------------------------------------------------------

export async function handleAdAutocomplete(interaction: any) {
  const sub = interaction.data.options[0];
  const focused = sub.options?.find((o: any) => o.focused);

  let choices: Choice[] = [];
  if (focused && isLeader(interaction)) {
    if (focused.name === "member") choices = await memberChoices(String(focused.value ?? ""));
    if (focused.name === "day") choices = dayChoices(String(focused.value ?? ""));
  }

  return Response.json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}
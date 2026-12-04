/**
 * Event commands (leadership only, private replies):
 *   /cheese new | log | unlog | list
 *   /elixir register | result | unregister | list
 * Point values live in lib/points.ts. Every subcommand takes an optional
 * week: "this" (default) or "last", for Monday corrections.
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, isLeader, whoIs, escapeMd } from "../discord";
import { resolveMember, listMembers, type Member } from "../roster";
import { rankCandidates } from "../match";
import {
  currentWeek, weekId, mondayOf, weekLabel, weekNumber, shiftWeeks,
  dayStatus, isDayOver, shortDate,
} from "../time";
import {
  getWeekData, startCheeseRun, markCheese, unmarkCheese,
  registerElixir, setElixirResult, unregisterElixir, type WeekData,
} from "../events";
import { POINTS, elixirState, elixirPoints, type ElixirRole, type ElixirState } from "../points";
import { memberChoices, type Choice } from "../choices";

// ---- Shared helpers ------------------------------------------------------------

/** The subcommand's name and a getter for its options. */
function subcommand(interaction: any) {
  const sub = interaction.data.options[0];
  const opt = (name: string) => sub.options?.find((o: any) => o.name === name)?.value;
  return { name: sub.name as string, opt };
}

/** "this" (default) or "last" → week id; null if that week is before tracking started. */
function pickWeek(which: unknown): string | null {
  const now = currentWeek().monday;
  const monday = which === "last" ? shiftWeeks(now, -1) : now;
  return weekNumber(monday) >= 1 ? weekId(monday) : null;
}

const weekTag = (week: string) => weekLabel(mondayOf(week));
const bold = (m: Member) => `**${escapeMd(m.name)}**`;

/** Finds an active member from an option value, or returns a message explaining why not. */
async function memberOrError(value: unknown): Promise<Member | string> {
  const typed = String(value ?? "");
  const member = await resolveMember(typed);
  if (member) return member.active ? member : `🗄️ ${bold(member)} is archived. Restore them first.`;

  const similar = rankCandidates(typed, await listMembers(), 3).filter((c) => c.score >= 60);
  return similar.length
    ? `❓ "${typed}" isn't a saved name. Did you mean ${similar.map((c) => bold(c.member)).join(", ")}? Pick from the suggestions while typing.`
    : `❓ No member matches "${typed}". Pick from the suggestions while typing.`;
}

// ---- /cheese -----------------------------------------------------------------------

/** Run number from an option ("2"); defaults to the latest run. null if out of range. */
function parseRun(value: unknown, runs: number): number | null {
  const n = value === undefined ? runs : Number(value);
  return Number.isInteger(n) && n >= 1 && n <= runs ? n : null;
}

const runLabel = (data: WeekData, run: number) => {
  const date = data.cheeseRunDates[run];
  return `Cheese ${run}${date ? ` · KT ${shortDate(date)}` : ""}`;
};

export async function handleCheese(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can record Cheese Traps.");

  const { name, opt } = subcommand(interaction);
  const week = pickWeek(opt("week"));
  if (!week) return reply("No tracked data for that week.");
  const head = `🧀 ${weekTag(week)}`;

  if (name === "new") {
    const run = await startCheeseRun(week, whoIs(interaction));
    return reply(`${head}\n✅ Started **Cheese ${run}**. Log participants with /cheese log (it uses the latest run unless you pick another).`);
  }

  const data = await getWeekData(week);
  if (!data.cheeseRuns) return reply(`${head}\nNo Cheese Trap runs this week yet. Start one with /cheese new.`);

  const run = parseRun(opt("run"), data.cheeseRuns);
  if (!run) return reply(`❓ Pick a run from the list (Cheese 1 to ${data.cheeseRuns}).`);

  if (name === "list") {
    const members = await listMembers(true);
    const joined = members.filter((m) => data.cheese[m.id]?.[run]);
    const lines = joined.map((m) => `${data.cheese[m.id][run].max ? "⭐" : "▫️"} ${escapeMd(m.name)}`);
    const maxCount = joined.filter((m) => data.cheese[m.id][run].max).length;
    return reply(
      `${head}\n**${runLabel(data, run)}** · ${joined.length} joined · ${maxCount} max rewards ⭐\n` +
      (lines.length ? lines.join("\n") : "Nobody logged yet."),
    );
  }

  const member = await memberOrError(opt("member"));
  if (typeof member === "string") return reply(member);
  const existing = data.cheese[member.id]?.[run];

  if (name === "log") {
    const max = opt("max") === true;
    await markCheese(week, member.id, run, max);
    const points = POINTS.cheeseJoined + (max ? POINTS.cheeseMaxRewards : 0);
    return reply(
      `${head}\n${existing ? "✏️ Updated" : "✅ Logged"} ${bold(member)} in **${runLabel(data, run)}**: ` +
      `joined${max ? " + max rewards ⭐" : ""} → **${points} pts**`,
    );
  }

  if (name === "unlog") {
    if (!existing) return reply(`ℹ️ ${bold(member)} isn't logged in Cheese ${run}.`);
    await unmarkCheese(week, member.id, run);
    return reply(`${head}\n🗑️ Removed ${bold(member)} from **${runLabel(data, run)}**.`);
  }

  return reply("Unknown /cheese command.");
}

/** Run suggestions, newest first: "Cheese 3 · KT Dec 4 · latest". */
function runChoices(data: WeekData, typed: string): Choice[] {
  const query = typed.trim().toLowerCase().replace(/^cheese\s*/, "");
  const choices: Choice[] = [];
  for (let run = data.cheeseRuns; run >= 1; run--) {
    const label = `${runLabel(data, run)}${run === data.cheeseRuns ? " · latest" : ""}`;
    if (!query || String(run).startsWith(query) || label.toLowerCase().includes(query)) {
      choices.push({ name: label, value: String(run) });
    }
  }
  return choices.slice(0, 25);
}

// ---- /elixir -----------------------------------------------------------------------

const STATE_ICON: Record<ElixirState, string> = {
  joined: "🧪", "no-show": "🚫", excused: "🙏", pending: "⏳", absent: "▫️", none: "",
};

const roleName = (role: ElixirRole) => (role === "main" ? "Main" : "Sub");

export async function handleElixir(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can record Elixir Scramble.");

  const { name, opt } = subcommand(interaction);
  const week = pickWeek(opt("week"));
  if (!week) return reply("No tracked data for that week.");
  const head = `🧪 ${weekTag(week)}`;

  const data = await getWeekData(week);
  const settled = isDayOver(week, "fri");

  if (name === "list") {
    const members = await listMembers(true);
    const registered = members.filter((m) => data.elixir[m.id]);
    if (!registered.length) return reply(`${head}\nNobody registered for Elixir Scramble yet.`);

    const section = (role: ElixirRole) => {
      const list = registered.filter((m) => data.elixir[m.id].role === role);
      const lines = list.map((m) => {
        const state = elixirState(data.elixir[m.id], settled);
        return `${STATE_ICON[state]} ${escapeMd(m.name)} · ${state} · ${elixirPoints(state)} pts`;
      });
      return `**${roleName(role)}s (${list.length})**\n${lines.join("\n") || "None"}`;
    };

    return reply(
      `${head}\n${section("main")}\n\n${section("sub")}\n` +
      `-# 🧪 joined (+${POINTS.elixirJoined}) · 🚫 no-show (${POINTS.elixirNoShow}) · 🙏 excused · ⏳ waiting for Friday KT to end`,
    );
  }

  const member = await memberOrError(opt("member"));
  if (typeof member === "string") return reply(member);
  const reg = data.elixir[member.id];

  if (name === "register") {
    const role = opt("role") as ElixirRole;
    await registerElixir(week, member.id, role);
    const change = reg && reg.role !== role ? ` (was ${roleName(reg.role)})` : "";
    return reply(`${head}\n✅ ${bold(member)} registered as **${roleName(role)}**${change}.`);
  }

  if (name === "unregister") {
    if (!reg) return reply(`ℹ️ ${bold(member)} isn't registered this week.`);
    await unregisterElixir(week, member.id);
    return reply(`${head}\n🗑️ ${bold(member)} is no longer registered.`);
  }

  if (name === "result") {
    if (!reg) return reply(`❓ ${bold(member)} isn't registered. Use /elixir register first.`);

    const isCurrent = week === weekId(currentWeek().monday);
    if (isCurrent && dayStatus("fri") === "future") {
      return reply("⏳ Elixir Scramble is on Friday (KT). Results can be recorded from Friday.");
    }

    const result = opt("result") as "joined" | "no-show" | "excused";
    if (result === "excused" && reg.role === "sub") {
      return reply(`ℹ️ ${bold(member)} is a Sub. Subs aren't penalized, so there's nothing to excuse.`);
    }

    await setElixirResult(week, member.id, result);
    const state = elixirState(
      { ...reg, joined: result === "joined", excused: result === "excused" },
      true, // a recorded result is final, even before Friday ends
    );
    return reply(`${head}\n✅ ${bold(member)} (${roleName(reg.role)}): ${STATE_ICON[state]} **${state}** → **${elixirPoints(state)} pts**`);
  }

  return reply("Unknown /elixir command.");
}

// ---- Autocomplete (both commands) ---------------------------------------------------

export async function handleEventAutocomplete(interaction: any) {
  const sub = interaction.data.options?.[0];
  const focused = sub?.options?.find((o: any) => o.focused);

  let choices: Choice[] = [];
  if (focused && isLeader(interaction)) {
    if (focused.name === "member") {
      choices = await memberChoices(String(focused.value ?? ""));
    }
    if (focused.name === "run") {
      const week = pickWeek(sub.options?.find((o: any) => o.name === "week")?.value);
      if (week) choices = runChoices(await getWeekData(week), String(focused.value ?? ""));
    }
  }

  return Response.json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}

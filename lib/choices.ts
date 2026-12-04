/**
 * Autocomplete suggestion lists shared by commands.
 */
import { listMembers } from "./roster";
import { rankCandidates } from "./match";
import { DAYS, DAY_NAMES, currentWeek, dayLabel, dayDate, dayStatus, weekId, weekLabel, weekNumber, shiftWeeks } from "./time";

export type Choice = { name: string; value: string };

/** Roster suggestions for a "member" box. Value = "id:<docId>" (exact pick). */
export async function memberChoices(typed: string): Promise<Choice[]> {
  const members = await listMembers();
  const picks = typed
    ? rankCandidates(typed, members, 25).map((c) => c.member)
    : members.slice(0, 25);
  return picks.map((m) => ({
    name: (m.nicknames.length ? `${m.name} (${m.nicknames.join(", ")})` : m.name).slice(0, 100),
    value: `id:${m.id}`,
  }));
}

/**
 * Day suggestions in KT, filtered by what was typed.
 * Order: the day that just ended, the day in progress, then older days.
 * Days that haven't started are never offered.
 * Matches the day name ("mon", "monday") or the date ("nov 30", "30").
 */
export function dayChoices(typed = ""): Choice[] {
  const week = currentWeek();
  const query = typed.trim().toLowerCase();

  const ended = DAYS.filter((d) => dayStatus(d, week) === "ended").reverse(); // most recent first
  const today = DAYS.filter((d) => dayStatus(d, week) === "today");
  const ordered = [...ended.slice(0, 1), ...today, ...ended.slice(1)];

  return ordered
    .filter((d) =>
      !query ||
      DAY_NAMES[d].toLowerCase().startsWith(query) ||
      dayDate(week.monday, d).toLowerCase().includes(query))
    .map((d) => {
      const tag =
        dayStatus(d, week) === "today" ? " · in progress" :
        d === ended[0] ? " · just ended" : "";
      return { name: `${dayLabel(week.monday, d)}${tag}`, value: d };
    });
}
/**
 * Every tracked week, newest first (max 25), filtered by what was typed:
 * "1" or "week 1" → Week 1; "nov" → weeks with Nov in their dates. No database reads.
 */
export function weekChoices(typed = ""): Choice[] {
  const now = currentWeek().monday;
  const query = typed.trim().toLowerCase().replace(/^week\s*/, "");
  const choices: Choice[] = [];

  for (let n = 0; weekNumber(shiftWeeks(now, -n)) >= 1 && choices.length < 25; n++) {
    const monday = shiftWeeks(now, -n);
    const tag = n === 0 ? " · this week" : n === 1 ? " · last week" : "";
    const label = `${weekLabel(monday)}${tag}`;
    if (!query || String(weekNumber(monday)).startsWith(query) || label.toLowerCase().includes(query)) {
      choices.push({ name: label, value: weekId(monday) });
    }
  }
  return choices;
}

/**
 * Autocomplete suggestion lists shared by commands.
 */
import { listMembers } from "./roster";
import { rankCandidates } from "./match";
import { DAYS, currentWeek, dayLabel, dayStatus } from "./time";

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
 * Day suggestions in KT: the day that just ended first, then the day in progress,
 * then older days. Days that haven't started are not offered.
 */
export function dayChoices(): Choice[] {
  const week = currentWeek();
  const ended = DAYS.filter((d) => dayStatus(d, week) === "ended").reverse(); // most recent first
  const today = DAYS.filter((d) => dayStatus(d, week) === "today");
  const ordered = [...ended.slice(0, 1), ...today, ...ended.slice(1)];

  return ordered.map((d) => {
    const tag =
      dayStatus(d, week) === "today" ? " · in progress" :
      d === ended[0] ? " · just ended" : "";
    return { name: `${dayLabel(week.monday, d)}${tag}`, value: d };
  });
}
/**
 * Which weeks the upload page may write to: this week and last week
 * (last week for Monday catch-up), never before tracking started.
 */
import { currentWeek, weekId, weekLabel, weekNumber, shiftWeeks } from "../time";

export function scanWeeks(): { id: string; label: string }[] {
  const now = currentWeek().monday;
  return [now, shiftWeeks(now, -1)]
    .filter((monday) => weekNumber(monday) >= 1)
    .map((monday) => ({ id: weekId(monday), label: weekLabel(monday) }));
}

export const isScanWeek = (week: unknown) => scanWeeks().some((w) => w.id === week);

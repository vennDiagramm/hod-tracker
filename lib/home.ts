/**
 * Data for the home page (/): today's Alliance Duel, the Survival Battle schedule,
 * and this week's top 5. Plain JSON for the page; times are unix seconds so the
 * browser can show them in the visitor's own time zone.
 * Server only.
 */
import { AD_DAYS, SB_THEMES, ktDate, adDayOf, sbSlots, type SbTheme } from "./games";
import { adImageInfo } from "./adImages";
import { getBoard } from "./board";
import { boardWeek } from "./liveboard";
import { DAY_NAMES, shortDate } from "./time";

export type HomeSlot = { hour: number; name: string; emoji: string; start: number; match: boolean };

export type HomeData = {
  date: string;                // KT date, "2026-12-07"
  dateLabel: string;           // "Monday · KT Dec 7"
  ad: null | {
    number: number; name: string; emoji: string;
    windows: HomeSlot[]; extra: HomeSlot[]; extraNote: string | null; note: string | null;
    picture: string | null;    // address of the day's infographic
  };
  slots: HomeSlot[];           // today's 6 SB slots
  tomorrowFirst: HomeSlot;     // so "next" works during the last slot
  board: { label: string; week: string; top: { position: number; name: string; points: number }[]; total: number };
};

const slot = (s: { hour: number; theme: SbTheme; start: number }, match: boolean): HomeSlot =>
  ({ hour: s.hour, name: SB_THEMES[s.theme].name, emoji: SB_THEMES[s.theme].emoji, start: s.start, match });

export async function getHome(): Promise<HomeData> {
  const date = ktDate();
  const day = adDayOf(date);
  const info = day ? AD_DAYS[day] : null;
  const slots = sbSlots(date);
  const [picture, board] = await Promise.all([
    day ? adImageInfo(day) : Promise.resolve(null),
    boardWeek().then((week) => getBoard(week, "total")),
  ]);

  const weekday = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return {
    date,
    dateLabel: `${day ? DAY_NAMES[day] : weekday} · KT ${shortDate(date)}`,
    ad: info && day ? {
      number: info.number, name: info.name, emoji: info.emoji,
      windows: slots.filter((s) => info.sbMatch.includes(s.theme)).map((s) => slot(s, true)),
      extra: info.sbExtra ? slots.filter((s) => info.sbExtra!.themes.includes(s.theme)).map((s) => slot(s, false)) : [],
      extraNote: info.sbExtra?.note ?? null,
      note: info.note ?? null,
      picture: picture ? `/api/ad-image/${day}?v=${picture.version}` : null,
    } : null,
    slots: slots.map((s) => slot(s, !!info && info.sbMatch.includes(s.theme))),
    tomorrowFirst: slot(sbSlots(ktDate(1))[0], false),
    board: {
      label: board.label,
      week: board.week,
      total: board.rows.length,
      top: board.rows.slice(0, 5).map((r) => ({ position: r.position, name: r.name, points: r.points })),
    },
  };
}

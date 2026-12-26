/**
 * /help: the commands this person can use, privately.
 *   Members see the everyone-commands; leaders also see leadership commands;
 *   the developer sees everything, including /dev.
 * Keep this list in step with scripts/register.ts when commands change.
 */
import { replyV2, text, divider, container, isLeader, isDev } from "../discord";
import { siteUrl } from "../scan/token";

const CARD_COLOR = 0x5865f2;

const EVERYONE = [
  "`/leaderboards` This week's ranking, only you see it. Pick a past week in the **week** box, or **Dragon Points** in the points box for everyone's balance.",
  "`/leaderboards-card` Top 30 as a text card.",
  "`/sb` Survival Battle schedule in Kingdom Time and your own time. ◀ ▶ for other days; ⭐ marks slots that also count for AD.",
  "`/ad-guide` All 6 Alliance Duel days: matching Survival Battle slots and what counts any time that day.",
  "`/caravan request` Ask for a caravan seat with Dragon Points (VIP 400 · Driver 1,000 · Epic Pass 1,400): pick the time (16:00 KT Mon/Wed/Fri/Sun or 21:00 KT Tue/Thu/Sat), then the date. `/caravan status` shows your place in line; `/caravan cancel` takes it back.",
  "`/remind elixir` · `add` · `list` · `remove` · `test` Private DMs 30, 15, 5 and 2 minutes before Elixir (pick your group) or your own repeating reminder, like Cheese at +22 KT.",
  "`/grade` How points work: AD grades, Cheese Trap, Elixir Scramble, KvK, Dragon Points.",
  "`/help` This list.",
];

const LEADERS = [
  "`/scan` Upload AD, Cheese Trap and KvK top 100 screenshots, check names, save.",
  "`/kvk record` · `list` Pop-up form: Took part (+20) or Top 100 (+30) for many names at once.",
  "`/caravan-admin queue` · `review` · `instant` · `schedule` · `move` The caravan line (whoever can pay first). Review: Approve · Decline · Someone else pays. Instant: for players who come straight to you; sold now if they can pay, else it joins the line. Schedule: who has each run's Driver and VIP seat. Move: change a ticket's day.",
  "`/bonus give` · `undo` · `list` Bonus Dragon Points with a reason (e.g. +10 most votes).",
  "`/roster-manage` Roster page: add, remove, restore members, edit nicknames.",
  "`/members` The roster A–Z.",
  "`/elixir register` · `results` · `list` Pop-up forms for many names at once, and the week's list.",
  "`/cheese log` · `unlog` · `list` Fix a Cheese Trap run by hand.",
  "`/ad log` Fix one member's AD day by hand.",
  "`/leaderboards-live` Post a board here that updates itself after every save. Post one with points **Dragon Points** for the balance board.",
  "`/ad-daily` Post the day's AD message, pictures and Survival Battle match here at every reset. `stop:True` turns it off.",
  "`/ad-opponent` Add this week's opponents to the post: `kvk` (Sunday) and `duel` (Monday).",
];

const DEV = [
  "`/dev add` Add a member by typing.",
  "`/dev nickname` Give a member a nickname by typing.",
  "`/dev ad-images` Upload AD pictures named like ad-mon.png and ad-mon-fr.png (up to 10 at once).",
  "`/dev price` Change a price (starts at VIP 400 · Driver 1,000 · Epic Pass 1,400).",
  "`/dev buy` · `unbuy` A member buys a seat (refused if short), or take back their latest purchase.",
  "`/dev balance` A member's earned, spent and balance.",
  "`/dev caravan-days` How far ahead caravan days can be booked: 7 or 14.",
];

export function handleHelp(interaction: any) {
  const dev = isDev(interaction);
  const leader = isLeader(interaction); // developers count as leaders too
  const list = (lines: string[]) => lines.map((l) => `• ${l}`).join("\n");

  let site = "";
  try {
    site = `🌐 Website: ${siteUrl()}`;
  } catch { /* no site address set */ }

  const sections: object[] = [text(`**For everyone**\n${list(EVERYONE)}`)];
  if (leader) sections.push(divider(), text(`**🔒 Leadership**\n${list(LEADERS)}`));
  if (dev) sections.push(divider(), text(`**🛠️ Developer**\n${list(DEV)}`));
  if (site) sections.push(divider(), text(site)); // right under the last section, no line in between

  const who = dev ? "developer" : leader ? "leadership" : "member";
  return replyV2({
    components: [container(CARD_COLOR, [
      text("## 📋 HoD Tracker commands"),
      divider(),
      ...sections,
      divider(),
      text(`-# Showing the commands for ${who}. Only you can see this.`),
    ])],
  }, true);
}

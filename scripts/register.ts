/**
 * Registers HoD Tracker's slash commands in the test server.
 * Run whenever a command is added or changed:
 *   npx tsx --env-file=.env.local scripts/register.ts
 */

const weekOption = {
  type: 3, name: "week", description: "Which AD week (default: this week)",
  choices: [{ name: "This week", value: "this" }, { name: "Last week", value: "last" }],
};

const pointsOption = {
  type: 3, name: "points", description: "What to rank by (default: total)",
  choices: [
    { name: "Total: AD + Cheese + Elixir", value: "total" },
    { name: "AD: in-game points, week total", value: "score" },
    { name: "Dragon Points: balance since Week 1", value: "dp" },
  ],
};

const leaderboardCardCommand = {
  name: "leaderboards-card", description: "Weekly top 30 as a text card, 10 per page", options: [weekOption], // always the weekly total
};

const leaderboardImageCommand = {
  name: "leaderboards",
  description: "See the leaderboard (only you see it)",
  options: [
    pointsOption,
    { type: 3, name: "week", description: "Pick a past week (default: this week)", required: false, autocomplete: true },
  ],
};

const leaderboardLiveCommand = {
  name: "leaderboards-live",
  description: "Post a leaderboard here that updates itself after every save (leadership)",
  options: [pointsOption],
};


// ---- Events: Cheese Trap + Elixir Scramble ----------------------------------------

const eventWeekOption = {
  type: 3, name: "week", description: "This week (default) or last week",
  choices: [{ name: "This week", value: "this" }, { name: "Last week", value: "last" }],
};
const memberOption = { type: 3, name: "member", description: "Full IGN or nickname", required: true, autocomplete: true };
const runOption = { type: 3, name: "run", description: "Which run (default: latest)", autocomplete: true };

const cheeseCommand = {
  name: "cheese",
  description: "Cheese Trap fixes (runs normally come from /scan)",
  options: [
    {
      type: 1, name: "log", description: "Log a member who joined a run",
      options: [
        memberOption,
        { type: 5, name: "max", description: "Reached max rewards? (default: no)" }, // 5 = BOOLEAN
        runOption, eventWeekOption,
      ],
    },
    { type: 1, name: "unlog", description: "Remove a member from a run", options: [memberOption, runOption, eventWeekOption] },
    { type: 1, name: "list", description: "Who joined a run", options: [runOption, eventWeekOption] },
  ],
};

const elixirCommand = {
  name: "elixir",
  description: "Elixir Scramble (Fridays, KT)",
  options: [
    { type: 1, name: "register", description: "Form: register many members as Main or Sub (or remove them)" },
    { type: 1, name: "results", description: "Form: record Joined / No-show / Excused for many members" },
    { type: 1, name: "list", description: "Registered members and results", options: [eventWeekOption] },
  ],
};

const memberPick = { type: 3, name: "member", description: "Start typing a name", required: true, autocomplete: true };
const itemOption = {
  type: 3, name: "item", description: "Which seat", required: true,
  choices: [
    { name: "Caravan VIP (400)", value: "vip" },
    { name: "Caravan Driver (1,000)", value: "driver" },
    { name: "Epic Pass: driver + picks own VIP (1,400)", value: "epic" },
  ],
};

const kvkCommand = {
  name: "kvk",
  description: "KvK points: +20 took part, +10 more for top 100 (leadership)",
  options: [
    { type: 1, name: "record", description: "Form: mark many members as Took part / Top 100 (or remove)" },
    { type: 1, name: "list", description: "Who has KvK points", options: [eventWeekOption] },
  ],
};

const bonusCommand = {
  name: "bonus",
  description: "Bonus Dragon Points with a reason (leadership)",
  options: [
    {
      type: 1, name: "give", description: "Give a member bonus points this week (e.g. +10 most votes)",
      options: [
        memberPick,
        { type: 4, name: "points", description: "e.g. 10 (or -5 for a deduction)", required: true, min_value: -50, max_value: 50 },
        { type: 3, name: "reason", description: "e.g. most votes, good behaviour", max_length: 80 },
        eventWeekOption,
      ],
    },
    { type: 1, name: "undo", description: "Remove a member's latest bonus", options: [memberPick, eventWeekOption] },
    { type: 1, name: "list", description: "Bonuses given", options: [eventWeekOption] },
  ],
};

const remindCommand = {
  name: "remind",
  description: "Private reminders from the bot, 30/15/5/2 minutes before",
  options: [
    {
      type: 1, name: "elixir", description: "Elixir Scramble reminders for your group",
      options: [{
        type: 3, name: "group", description: "Your Elixir group", required: true,
        choices: [
          { name: "+18 KT every week", value: "18" },
          { name: "+9 / +23 KT taking turns each week", value: "turns" },
          { name: "Off", value: "off" },
        ],
      }],
    },
    {
      type: 1, name: "add", description: "Your own repeating reminder, e.g. Cheese at +22 KT",
      options: [
        { type: 3, name: "what", description: "e.g. Cheese", required: true, max_length: 40 },
        { type: 3, name: "at", description: "KT time, like +22 or 22:30", required: true, max_length: 6 },
        { type: 4, name: "every", description: "Every how many days (default 1)", min_value: 1, max_value: 14 },
        { type: 3, name: "start", description: "First one (default: today KT)", choices: [{ name: "Today (KT)", value: "today" }, { name: "Tomorrow (KT)", value: "tomorrow" }] },
      ],
    },
    { type: 1, name: "list", description: "Your reminders and when the next ones are" },
    { type: 1, name: "remove", description: "Delete one of your own reminders", options: [{ type: 4, name: "number", description: "Number from /remind list", required: true, min_value: 1 }] },
    { type: 1, name: "test", description: "Get a test DM, to check the bot can reach you" },
  ],
};

const ticketOption = { type: 4, name: "ticket", description: "Pick from the list (or type the ticket number)", required: true, autocomplete: true, min_value: 1 };
const caravanCommand = {
  name: "caravan",
  description: "Caravan shop: spend Dragon Points on VIP, Driver or Epic Pass",
  options: [
    { type: 1, name: "request", description: "Form: ask for a seat (for you, or a member not on Discord)" },
    { type: 1, name: "status", description: "Your requests and your place in line" },
    { type: 1, name: "cancel", description: "Cancel a request you made", options: [ticketOption] },
  ],
};
const caravanAdminCommand = {
  name: "caravan-admin",
  description: "Caravan shop queue: review, approve, decline (leadership)",
  default_member_permissions: "0", // hidden: allow the leader role in Server Settings → Integrations
  options: [
    { type: 1, name: "queue", description: "Everyone waiting, in order, with a review dropdown" },
    { type: 1, name: "review", description: "One request: Approve · Decline · Someone else pays", options: [ticketOption] },
    { type: 1, name: "instant", description: "Form for a player who asks you directly: sold now, or queued if short" },
    { type: 1, name: "schedule", description: "Each caravan run: who has the Driver and VIP seat" },
    { type: 1, name: "move", description: "Change the day of a ticket (even an approved one)", options: [ticketOption] },
  ],
};

const commands = [
  { name: "help", description: "The commands you can use" },
  { name: "grade", description: "How points work: AD grades, Cheese Trap, Elixir Scramble" },
  { name: "sb", description: "Survival Battle schedule, in KT and your own time" },
  { name: "ad-guide", description: "Alliance Duel days: matching Survival Battle slots and any-time tasks" },
  {
    name: "ad-daily",
    description: "Post the day's Alliance Duel message and pictures here at every reset (leadership)",
    options: [{ type: 5, name: "stop", description: "Turn the daily post off" }], // 5 = BOOLEAN
  },
  {
    name: "ad-opponent",
    description: "Add this week's opponents to the daily post (leadership)",
    options: [
      { type: 3, name: "kvk", description: "KvK opponent server number (shown in Sunday's post)", max_length: 40 },
      { type: 3, name: "duel", description: "Alliance Duel opponent name (shown in Monday's post)", max_length: 60 },
    ],
  },
  { name: "roster-manage", description: "Add, remove or restore members and edit nicknames (leadership)" },
  { name: "members", description: "The roster, A to Z (leadership)" },
  {
    name: "dev",
    description: "Developer tools",
    default_member_permissions: "8", // only server admins see it; the code also checks the developer list
    options: [
      {
        type: 1, name: "add", description: "Add a member by typing",
        options: [{ type: 3, name: "name", description: "Full in-game name", required: true }],
      },
      {
        type: 1, name: "nickname", description: "Give a member a nickname by typing",
        options: [
          { type: 3, name: "member", description: "Start typing a name", required: true, autocomplete: true },
          { type: 3, name: "nickname", description: "e.g. Smoldy", required: true },
        ],
      },
      {
        type: 1, name: "ad-images", description: "Upload AD pictures named like ad-mon.png / ad-mon-fr.png (up to 10 at once)",
        options: Array.from({ length: 10 }, (_, i) => ({
          type: 11, name: `picture${i + 1}`, description: i === 0 ? "e.g. ad-mon.png" : "Another picture", required: i === 0, // 11 = ATTACHMENT
        })),
      },
      {
        type: 1, name: "price", description: "Set a caravan seat's price in Dragon Points",
        options: [itemOption, { type: 4, name: "cost", description: "Price in DP", required: true, min_value: 1 }],
      },
      { type: 1, name: "buy", description: "A member buys a seat (refused if they can't afford it)", options: [memberPick, itemOption] },
      { type: 1, name: "unbuy", description: "Take back a member's latest purchase", options: [memberPick] },
      { type: 1, name: "balance", description: "A member's Dragon Points: earned, spent, balance", options: [memberPick] },
      {
        type: 1, name: "caravan-days", description: "How far ahead people can book a caravan day",
        options: [{ type: 4, name: "days", description: "7 or 14", required: true, choices: [{ name: "7 days", value: 7 }, { name: "14 days", value: 14 }] }],
      },
    ],
  },
  {
    name: "ad",
    description: "Alliance Duel scores",
    options: [
      {
        type: 1,
        name: "log",
        description: "Log a member's AD result for one day",
        options: [
          { type: 3, name: "member", description: "Full IGN or nickname", required: true, autocomplete: true },
          { type: 3, name: "day", description: "AD day (Kingdom Time)", required: true, autocomplete: true },
          { type: 4, name: "score", description: "Raw score, e.g. 11763050", min_value: 0 },
          {
            type: 3, name: "grade", description: "Grade only (if no score)",
            choices: [
              { name: "A", value: "A" }, { name: "B", value: "B" },
              { name: "C", value: "C" }, { name: "X", value: "X" },
            ],
          },
          {
            type: 4, name: "points", description: "Points only (if no score)",
            choices: [
              { name: "15", value: 15 }, { name: "10", value: 10 },
              { name: "5", value: 5 }, { name: "0", value: 0 },
            ],
          },
        ],
      },
    ],
  },

  leaderboardImageCommand,
  leaderboardLiveCommand,
  leaderboardCardCommand,
  cheeseCommand,
  elixirCommand,
  kvkCommand,
  bonusCommand,
  remindCommand,
  caravanCommand,
  caravanAdminCommand,
  { name: "scan", description: "Upload AD, Cheese Trap and KvK top 100 screenshots (leadership)" },
];

/*
 * Registers HoD Tracker's slash commands in the test server.
 * Run whenever a command is added or changed:
 *   npx tsx --env-file=.env.local scripts/register.ts
 */
async function main() {
  const { DISCORD_APP_ID, DISCORD_BOT_TOKEN } = process.env;
  // Comma-separated list of servers; falls back to the old single-server variable.
  const guildIds = (process.env.DISCORD_GUILD_IDS ?? process.env.DISCORD_GUILD_ID ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);

  for (const guildId of guildIds) {
    const url = `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/guilds/${guildId}/commands`;
    const res = await fetch(url, {
      method: "PUT",
      headers: { Authorization: `Bot ${DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(commands),
    });
    const data = await res.json();
    console.log(guildId, res.status, res.ok ? `${data.length} commands` : JSON.stringify(data));
  }
}

main();
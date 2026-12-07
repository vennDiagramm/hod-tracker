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
    { name: "AD only", value: "ad" },
  ],
};

const leaderboardCommands = [
  ["leaderboards-card", "Weekly top 30 as a card, 10 per page"],
  ["leaderboards-group", "Weekly results grouped by points"],
  ["leaderboards-all", "Weekly results for everyone, 10 per page"],
].map(([name, description]) => ({ name, description, options: [weekOption, pointsOption] }));

const leaderboardImageCommand = {
  name: "leaderboards",
  description: "The leaderboard picture (pick a past week to see it privately)",
  options: [
    pointsOption,
    { type: 3, name: "week", description: "A past week (only you will see it)", required: false, autocomplete: true },
  ],
};

const leaderboardLiveCommand = {
  name: "leaderboards-live",
  description: "Post a leaderboard here that updates itself after every save (leadership)",
  options: [pointsOption],
};

const archiveCommand = {
  name: "leaderboards-archive",
  description: "Weekly results for any past week",
  options: [
    { type: 3, name: "week", description: "Start typing a week number", required: true, autocomplete: true },
    {
      type: 3, name: "view", description: "Layout (default: Top 30)",
      choices: [
        { name: "Top 30", value: "top" },
        { name: "By points", value: "group" },
        { name: "Everyone", value: "all" },
      ],
    },
    pointsOption,
  ],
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
  description: "Cheese Trap participation",
  options: [
    { type: 1, name: "new", description: "Start the next Cheese Trap run", options: [eventWeekOption] },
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
    {
      type: 1, name: "register", description: "Register a member as Main or Sub",
      options: [
        memberOption,
        {
          type: 3, name: "role", description: "Main/Starter or Sub", required: true,
          choices: [{ name: "Main", value: "main" }, { name: "Sub", value: "sub" }],
        },
        eventWeekOption,
      ],
    },
    {
      type: 1, name: "result", description: "Record whether a registered member joined",
      options: [
        memberOption,
        {
          type: 3, name: "result", description: "What happened", required: true,
          choices: [
            { name: "Joined", value: "joined" },
            { name: "No-show", value: "no-show" },
            { name: "Excused (Main, no penalty)", value: "excused" },
          ],
        },
        eventWeekOption,
      ],
    },
    { type: 1, name: "unregister", description: "Remove a member's registration", options: [memberOption, eventWeekOption] },
    { type: 1, name: "list", description: "Registered members and results", options: [eventWeekOption] },
  ],
};

const commands = [
  {
    name: "grade",
    description: "Check the grade for an AD score",
    options: [
      {
        type: 4, // 4 = INTEGER
        name: "score",
        description: "Daily AD score",
        required: true,
        min_value: 0,
      },
    ],
  },

    {
    name: "roster",
    description: "Manage the alliance roster",
    options: [
      {
        type: 1, // 1 = SUB_COMMAND
        name: "add",
        description: "Add a member",
        options: [
          { type: 3, name: "name", description: "Full in-game name", required: true }, // 3 = STRING
        ],
      },
      { type: 1, name: "list", description: "Show active members" },
      { type: 1, name: "manage", description: "Open the roster page: add, remove or restore members" },

            {
        type: 1,
        name: "nickname",
        description: "Give a member a nickname for quick lookup",
        options: [
          { type: 3, name: "member", description: "Start typing a name", required: true, autocomplete: true },
          { type: 3, name: "nickname", description: "e.g. Smoldy", required: true },
        ],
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
  ...leaderboardCommands,
  archiveCommand,
  cheeseCommand,
  elixirCommand,
  { name: "scan", description: "Upload AD and Cheese Trap screenshots (leadership)" },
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
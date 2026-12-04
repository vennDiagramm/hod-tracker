/**
 * Registers HoD Tracker's slash commands in the test server.
 * Run whenever a command is added or changed:
 *   npx tsx --env-file=.env.local scripts/register.ts
 */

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
];

/*
 * Registers HoD Tracker's slash commands in the test server.
 * Run whenever a command is added or changed:
 *   npx tsx --env-file=.env.local scripts/register.ts
 */
async function main() {
  const { DISCORD_APP_ID, DISCORD_GUILD_ID, DISCORD_BOT_TOKEN } = process.env;

  // Guild commands appear instantly in one server, which is perfect for testing.
  const url = `https://discord.com/api/v10/applications/${DISCORD_APP_ID}/guilds/${DISCORD_GUILD_ID}/commands`;

  // PUT replaces the full command list with this one.
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bot ${DISCORD_BOT_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
  });

  console.log(res.status, JSON.stringify(await res.json(), null, 2));
}

main();
import { listMembers } from "../lib/roster";
import { rankCandidates } from "../lib/match";

const queries = ["champi", "Smoldy", "dar", "ven", "mira", "sal", "doc",
                 "erebus", "badclapp", "illusion", "cep", "Majax", "cal"];

async function main() {
  const members = await listMembers();
  for (const q of queries) {
    const found = rankCandidates(q, members);
    const text = found.length
      ? found.map((c) => `${c.member.name} (${c.score})`).join(", ")
      : "(no match)";
    console.log(`${q.padEnd(9)} → ${text}`);
  }
}

main();
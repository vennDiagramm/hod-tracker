/**
 * One-time roster import from data/roster.txt.
 * Safe to re-run: names already on the roster are skipped.
 *   npx tsx --env-file=.env.local scripts/seed-roster.ts
 */
import { readFileSync } from "node:fs";
import { addMember } from "../lib/roster";

async function main() {
  const names = readFileSync("data/roster.txt", "utf8")
    .split(/\r?\n/)                                  // works with Windows line endings
    .map((line) => line.replace(/^\s*\d+\.\s*/, "")) // strip "12. " numbering
    .map((line) => line.trim())
    .filter(Boolean);                                // skip blank lines

  let added = 0;
  for (const name of names) {
    const result = await addMember(name, "seed");
    if (result.ok) added++;
    else console.log(`skipped: ${name} (already on roster as ${result.existing.name})`);
  }
  console.log(`Done: ${added} added, ${names.length - added} skipped, ${names.length} total.`);
}

main();
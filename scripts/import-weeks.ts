/**
 * One-time import of the alliance's Week 1 and Week 2 tallies (pasted from Excel).
 * Files (gitignored): data/week1.txt, data/week2.txt, data/setup.json
 *   npx tsx --env-file=.env.local scripts/import-weeks.ts
 * Safe to re-run: the same entries are simply overwritten.
 */
import { readFileSync } from "node:fs";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../lib/firebase";
import { addMember, addNickname, findMember, setActive } from "../lib/roster";
import { weekDoc, entryDoc, rebuildSummary } from "../lib/entries";
import { tierOf, gradeOf } from "../lib/scoring";
import { DAYS, type Day } from "../lib/time";

const WEEKS = [
  { file: "data/week1.txt", week: "2026-11-23" },
  { file: "data/week2.txt", week: "2026-11-30" },
];

type Row = { name: string; scores: number[]; results: number };

/**
 * Reads text pasted from the Excel sheet. The paste is messy (row numbers mixed in,
 * a name split across lines), so it's read as a stream of words:
 * a word with letters = a player name; the numbers after it = their scores,
 * then Results, then the next row's number.
 * (Tomorrow's proper CSV import replaces this.)
 */
function parsePaste(text: string): Row[] {
  const tokens = text.split(/\s+/).filter(Boolean).slice(8); // skip the 8 header words
  const isNumber = (t: string) => /^\d+$/.test(t);
  const rows: Row[] = [];
  let i = 0;

  while (i < tokens.length) {
    if (isNumber(tokens[i])) { i++; continue; } // a row number
    const name = tokens[i++];
    const nums: number[] = [];
    while (i < tokens.length && isNumber(tokens[i])) nums.push(Number(tokens[i++]));
    if (i < tokens.length) nums.pop(); // the last number before the next name is that row's number
    rows.push({ name, scores: nums.slice(0, -1), results: nums[nums.length - 1] });
  }
  return rows;
}

async function setup() {
  const config = JSON.parse(readFileSync("data/setup.json", "utf8")) as {
    nicknames: Record<string, string>;
    archived: string[];
  };

  for (const [name, nickname] of Object.entries(config.nicknames)) {
    const member = await findMember(name);
    if (!member) { console.log(`setup: "${name}" not found`); continue; }
    const result = await addNickname(member.id, nickname);
    console.log(`setup: nickname "${nickname}" → ${member.name}: ${result.ok ? "added" : result.reason}`);
  }

  for (const name of config.archived) {
    if (!(await findMember(name))) await addMember(name, "import");
    const member = await findMember(name);
    if (member) {
      await setActive(member.id, false);
      console.log(`setup: ${member.name} archived`);
    }
  }
}

async function importWeek(file: string, week: string) {
  const rows = parsePaste(readFileSync(file, "utf8"));
  const writes: { memberId: string; day: Day; score: number }[] = [];
  let unknown = 0;
  let mismatches = 0;

  for (const row of rows) {
    const member = await findMember(row.name);
    if (!member) { console.log(`  unknown member "${row.name}", skipped`); unknown++; continue; }

    // Answer-key check: our points total must equal the sheet's Results.
    const total = row.scores.reduce((sum, s) => sum + gradeOf(tierOf(s)).points, 0);
    if (total !== row.results) {
      console.log(`  ${row.name}: our total ${total} ≠ sheet ${row.results}`);
      mismatches++;
    }

    row.scores.forEach((score, i) => writes.push({ memberId: member.id, day: DAYS[i], score }));
  }

  // A Firestore batch holds up to 500 writes, so send them in chunks.
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    batch.set(weekDoc(week), { updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    for (const w of writes.slice(i, i + 400)) {
      const tier = tierOf(w.score);
      const { grade, points } = gradeOf(tier);
      batch.set(entryDoc(week, w.memberId, w.day), {
        memberId: w.memberId, day: w.day, score: w.score, tier, grade, points,
        source: "score", loggedBy: "import", loggedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }

  console.log(`${week}: ${rows.length} rows, ${writes.length} entries, ${unknown} unknown, ${mismatches} mismatches`);
  console.log(`${week}: summary rebuilt from ${await rebuildSummary(week)} entries`);
}

async function main() {
  await setup();
  for (const { file, week } of WEEKS) await importWeek(file, week);
}

main();
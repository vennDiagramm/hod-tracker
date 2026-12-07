/**
 * One-time import of Week 2's Cheese Trap and Elixir Scramble sheets (pasted from Excel).
 * Files (gitignored): data/cheese.txt, data/elixir.txt
 *   npx tsx --env-file=.env.local scripts/import-events.ts
 * Replaces Week 2's cheese runs and elixir registrations with the sheets' contents
 * (so any test runs/registrations in Week 2 are cleared). Safe to re-run.
 */
import { readFileSync } from "node:fs";
import { FieldValue } from "firebase-admin/firestore";
import { weekDoc } from "../lib/entries";
import { getWeekData } from "../lib/events";
import { findMember } from "../lib/roster";
import { POINTS, type CheeseMarks, type ElixirReg } from "../lib/points";

const WEEK = "2026-11-30"; // Week 2 · Nov 30 – Dec 5
const RUNS = 2;            // the cheese sheet has Participated/Bonus/Results × 2

/**
 * Reads a sheet pasted from Excel. The paste has a row of column letters, row numbers
 * on their own lines, invisible zero-width spaces, and a name that got split onto its
 * own line (KSIxTrackStar023). Returns one array of cells per player row.
 */
function readRows(file: string): string[][] {
  const lines = readFileSync(file, "utf8").split(/\r?\n/).slice(1); // drop "A B C …"
  const rows: string[][] = [];
  let pendingName: string | null = null;

  for (const line of lines) {
    if (/^\s*\d+\s*$/.test(line)) continue;                 // a row number
    if (!line.includes("\t")) {                              // a name split onto its own line
      if (line.trim()) pendingName = line.trim();
      continue;
    }
    const cells = line.split("\t").map((c) => c.replace(/​/g, "").trim());
    const row = pendingName ? [pendingName, ...cells.slice(1)] : cells.slice(1);
    pendingName = null;
    if (!row[0] || row[0] === "Player") continue;            // empty row or header
    rows.push(row);
  }
  return rows;
}

async function main() {
  let unknown = 0;
  let mismatches = 0;

  // ---- Cheese: Player | Participated N | Bonus: max rewards N | Results N  (× RUNS)
  const cheese: Record<string, CheeseMarks> = {};
  const cheeseRows = readRows("data/cheese.txt");
  for (const row of cheeseRows) {
    const member = await findMember(row[0]);
    if (!member) { console.log(`  cheese: unknown member "${row[0]}", skipped`); unknown++; continue; }

    const marks: CheeseMarks = {};
    for (let run = 1; run <= RUNS; run++) {
      const [joined, max, result] = row.slice(1 + (run - 1) * 3, 1 + run * 3).map((c) => c.toLowerCase());
      if (joined === "yes") marks[run] = { max: max === "yes" };

      // Answer-key check against the sheet's Results column.
      const ours = joined === "yes" ? POINTS.cheeseJoined + (max === "yes" ? POINTS.cheeseMaxRewards : 0) : 0;
      if (String(ours) !== result) {
        console.log(`  ${row[0]} Cheese ${run}: our ${ours} ≠ sheet ${result}`);
        mismatches++;
      }
    }
    if (Object.keys(marks).length) cheese[member.id] = marks;
  }

  // ---- Elixir: Player | Registered (main/sub/blank) | Participated | No-Show | Results
  const elixir: Record<string, ElixirReg> = {};
  const elixirRows = readRows("data/elixir.txt");
  for (const row of elixirRows) {
    const role = (row[1] ?? "").toLowerCase();
    if (role !== "main" && role !== "sub") continue;          // not registered
    const member = await findMember(row[0]);
    if (!member) { console.log(`  elixir: unknown member "${row[0]}", skipped`); unknown++; continue; }
    elixir[member.id] = {
      role,
      joined: (row[2] ?? "").toLowerCase() === "yes",
      excused: false,
    };
  }

  // One write: replace this week's cheese + elixir fields entirely.
  await weekDoc(WEEK).set(
    { cheeseRuns: RUNS, cheeseRunDates: {}, cheese, elixir, updatedAt: FieldValue.serverTimestamp() },
    { mergeFields: ["cheeseRuns", "cheeseRunDates", "cheese", "elixir", "updatedAt"] },
  );

  // Read it back and summarize.
  const data = await getWeekData(WEEK);
  for (let run = 1; run <= data.cheeseRuns; run++) {
    const marks = Object.values(data.cheese).map((m) => m[run]).filter(Boolean);
    console.log(`Cheese ${run}: ${marks.length} joined, ${marks.filter((m) => m.max).length} max rewards`);
  }
  const regs = Object.values(data.elixir);
  console.log(`Elixir: ${regs.filter((r) => r.role === "main").length} main, ${regs.filter((r) => r.role === "sub").length} sub, ${regs.filter((r) => r.joined).length} joined so far`);
  console.log(`Rows: ${cheeseRows.length} cheese, ${elixirRows.length} elixir · ${unknown} unknown · ${mismatches} mismatches`);
}

main();
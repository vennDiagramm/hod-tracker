/**
 * Final import of Week 2 (Nov 30 – Dec 5) from the leaders' Excel sheets:
 * all 6 AD days, the 3 Cheese runs and Elixir with no-shows and excused.
 * Replaces the partial Week 2 imports from Dec 4 and Dec 7.
 *
 * Files (gitignored): data/ad.txt, data/cheese.txt, data/elixir.txt
 *   npx tsx --env-file=.env.local scripts/import-final.ts --dry   ← checks only, writes nothing
 *   npx tsx --env-file=.env.local scripts/import-final.ts         ← writes
 * Safe to re-run.
 */
import { readFileSync } from "node:fs";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "../lib/firebase";
import { weekDoc, entryDoc, rebuildSummary } from "../lib/entries";
import { findMember } from "../lib/roster";
import { tierOf, gradeOf } from "../lib/scoring";
import { POINTS, type CheeseMarks, type ElixirReg } from "../lib/points";
import { DAYS } from "../lib/time";

const WEEK = "2026-11-30";
const CHEESE_RUNS = 3;
const DRY = process.argv.includes("--dry");

/** Leader's call: these count as joined even though the sheet marks them absent. */
const ELIXIR_JOINED_ANYWAY = ["Stravo"];

/**
 * Reads a sheet pasted from Excel: a row of column letters, row numbers on their own lines,
 * zero-width spaces, and a name split onto its own line. Returns one array of cells per player.
 */
function readRows(file: string): string[][] {
  const lines = readFileSync(file, "utf8").split(/\r?\n/).slice(1);
  const rows: string[][] = [];
  let pendingName: string | null = null;
  for (const line of lines) {
    if (/^\s*\d+\s*$/.test(line)) continue;
    if (!line.includes("\t")) { if (line.trim()) pendingName = line.trim(); continue; }
    const cells = line.split("\t").map((c) => c.replace(/​/g, "").trim());
    const row = pendingName ? [pendingName, ...cells.slice(1)] : cells.slice(1);
    pendingName = null;
    if (!row[0] || row[0] === "Player") continue;
    rows.push(row);
  }
  return rows;
}

const unknown: string[] = [];
async function member(name: string, sheet: string) {
  const m = await findMember(name);
  if (!m) unknown.push(`${sheet}: ${name}`);
  return m;
}

async function main() {
  // ---- AD: Player | Mon … Sat | Results
  const writes: { memberId: string; day: (typeof DAYS)[number]; score: number }[] = [];
  const adAdjust: Record<string, number> = {};
  for (const row of readRows("data/ad.txt")) {
    const m = await member(row[0], "AD");
    if (!m) continue;
    const scores = row.slice(1, 7).map(Number);
    const ours = scores.reduce((sum, s) => sum + gradeOf(tierOf(s)).points, 0);
    const sheet = Number(row[7]);
    if (ours !== sheet) {
      adAdjust[m.id] = sheet - ours;
      console.log(`AD  ${m.name}: days add up to ${ours}, sheet says ${sheet} → adjust ${sheet - ours > 0 ? "+" : ""}${sheet - ours}`);
    }
    scores.forEach((score, i) => writes.push({ memberId: m.id, day: DAYS[i], score }));
  }

  // ---- Cheese: Player | Participated | Bonus: max rewards | Results  (× 3)
  const cheese: Record<string, CheeseMarks> = {};
  let cheeseMismatch = 0;
  for (const row of readRows("data/cheese.txt")) {
    const m = await member(row[0], "Cheese");
    if (!m) continue;
    const marks: CheeseMarks = {};
    for (let run = 1; run <= CHEESE_RUNS; run++) {
      const [joined, max, result] = row.slice(1 + (run - 1) * 3, 1 + run * 3).map((c) => c.toLowerCase());
      if (joined === "yes") marks[run] = { max: max === "yes" };
      const ours = joined === "yes" ? POINTS.cheeseJoined + (max === "yes" ? POINTS.cheeseMaxRewards : 0) : 0;
      if (String(ours) !== result) { console.log(`Cheese ${m.name} run ${run}: ours ${ours}, sheet ${result}`); cheeseMismatch++; }
    }
    if (Object.keys(marks).length) cheese[m.id] = marks;
  }

  // ---- Elixir: Player | Registered (main/sub) | Participated (x) | No-Show (x/absent/excused) | Results
  const elixir: Record<string, ElixirReg> = {};
  for (const row of readRows("data/elixir.txt")) {
    const role = (row[1] ?? "").toLowerCase();
    if (role !== "main" && role !== "sub") continue;
    const m = await member(row[0], "Elixir");
    if (!m) continue;
    const joined = (row[2] ?? "").toLowerCase() === "x" || ELIXIR_JOINED_ANYWAY.includes(row[0]);
    const excused = (row[3] ?? "").toLowerCase() === "excused";
    elixir[m.id] = { role, joined, excused };
  }

  const regs = Object.values(elixir);
  console.log(`\nAD: ${writes.length / 6} players · ${Object.keys(adAdjust).length} adjusted`);
  console.log(`Cheese: ${Object.keys(cheese).length} players · ${cheeseMismatch} mismatches`);
  console.log(`Elixir: ${regs.length} registered · ${regs.filter((r) => r.joined).length} joined · ` +
    `${regs.filter((r) => !r.joined && r.role === "main" && !r.excused).length} no-shows · ${regs.filter((r) => r.excused).length} excused`);
  console.log(unknown.length ? `Unknown names (skipped):\n  ${unknown.join("\n  ")}` : "All names found.");

  if (DRY) { console.log("\n--dry: nothing written."); return; }

  // AD entries, in batches (a batch holds up to 500 writes).
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const w of writes.slice(i, i + 400)) {
      const tier = tierOf(w.score);
      const { grade, points } = gradeOf(tier);
      batch.set(entryDoc(WEEK, w.memberId, w.day), {
        memberId: w.memberId, day: w.day, score: w.score, tier, grade, points,
        source: "score", loggedBy: "import", loggedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }
  console.log(`\nSummary rebuilt from ${await rebuildSummary(WEEK)} AD entries`);

  // Cheese, Elixir and AD adjustments: replaced entirely.
  await weekDoc(WEEK).set(
    { cheeseRuns: CHEESE_RUNS, cheese, elixir, adAdjust, updatedAt: FieldValue.serverTimestamp() },
    { mergeFields: ["cheeseRuns", "cheese", "elixir", "adAdjust", "updatedAt"] },
  );
  console.log("Week 2 saved.");
}

main();

import { rebuildSummary } from "../lib/entries";

async function main() {
  for (const week of ["2026-11-23", "2026-11-30"]) {
    console.log(`${week}: ${await rebuildSummary(week)} entries → summary`);
  }
}
main();

import { weekStandings } from "../lib/standings";

async function main() {
  for (const [week, current] of [["2026-11-23", false], ["2026-11-30", true]] as const) {
    const rows = await weekStandings(week, current);
    const groups = new Map<number, number>();
    rows.forEach((r) => groups.set(r.points, (groups.get(r.points) ?? 0) + 1));
    console.log(`\n${week}: ${rows.length} players`);
    console.log("  top groups:", [...groups].slice(0, 3).map(([p, n]) => `${p} pts × ${n}`).join(", "));
    const firstAfterTop = rows.find((r) => r.points < rows[0].points)!;
    console.log(`  first below the top: rank ${firstAfterTop.rank}, ${firstAfterTop.points} pts`);
  }
}
main();

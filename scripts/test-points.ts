/**
 * Checks the event point rules (no database needed):
 *   npx tsx scripts/test-points.ts
 */
import { cheesePoints, elixirState, elixirPoints, weeklyTotal, type ElixirReg } from "../lib/points";
import { isDayOver, currentWeek } from "../lib/time";
import { escapeMd } from "../lib/discord";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "✅" : "❌"} ${label} → ${JSON.stringify(actual)}${ok ? "" : ` (expected ${JSON.stringify(expected)})`}`);
}

// Cheese: 5 per run joined, +5 more with max rewards.
check("cheese: nothing", cheesePoints({}), 0);
check("cheese: run 2 only, no max (missed run 1)", cheesePoints({ "2": { max: false } }), 5);
check("cheese: run 1 + max", cheesePoints({ "1": { max: true } }), 10);
check("cheese: two runs, both max (Afarbaxa638)", cheesePoints({ "1": { max: true }, "2": { max: true } }), 20);
check("cheese: max on run 1, joined run 2 (Caleb-style mix)", cheesePoints({ "1": { max: true }, "2": { max: false } }), 15);

// Elixir.
const main: ElixirReg = { role: "main", joined: false, excused: false };
const sub: ElixirReg = { role: "sub", joined: false, excused: false };
const pts = (r: ElixirReg | undefined, settled: boolean) => [elixirState(r, settled), elixirPoints(elixirState(r, settled))];

check("elixir: not registered", pts(undefined, true), ["none", 0]);
check("elixir: main joined", pts({ ...main, joined: true }, true), ["joined", 10]);
check("elixir: sub joined", pts({ ...sub, joined: true }, true), ["joined", 10]);
check("elixir: main no-show after Friday", pts(main, true), ["no-show", -5]);
check("elixir: main not joined, Friday not over yet", pts(main, false), ["pending", 0]);
check("elixir: main excused", pts({ ...main, excused: true }, true), ["excused", 0]);
check("elixir: sub didn't join", pts(sub, true), ["absent", 0]);

// Weekly total never goes below 0.
check("total: 90 AD + 20 cheese + 10 elixir", weeklyTotal(90, 20, 10), 120);
check("total: 0 AD + 0 cheese − 5 no-show → floor at 0", weeklyTotal(0, 0, -5), 0);
check("total: 45 AD − 5 no-show", weeklyTotal(45, 0, -5), 40);

// Friday settling (Week 2 = Nov 30 – Dec 5).
const at = (iso: string) => currentWeek(Date.parse(iso));
check("Fri Dec 4, 6 PM PHT: Week 2 Friday over?", isDayOver("2026-11-30", "fri", at("2026-12-04T10:00:00Z")), false);
check("Sat Dec 5, 11 AM PHT: Week 2 Friday over?", isDayOver("2026-11-30", "fri", at("2026-12-05T03:00:00Z")), true);
check("Any time: Week 1 Friday over?", isDayOver("2026-11-23", "fri", at("2026-12-04T10:00:00Z")), true);

// Names stay literal in Discord (no accidental spoilers/strikethrough).
check("escape I||usioN-King-842", escapeMd("I||usioN-King-842"), "I\\|\\|usioN-King-842");
check("escape Dr~FLASH~", escapeMd("Dr~FLASH~"), "Dr\\~FLASH\\~");

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);

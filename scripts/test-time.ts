import { currentWeek, weekLabel, weekId, dayLabel, dayStatus, parseDay, DAYS } from "../lib/time";

const week = currentWeek();
console.log(weekLabel(week.monday), `(stored as ${weekId(week.monday)})`);
for (const d of DAYS) console.log(`  ${dayLabel(week.monday, d)} → ${dayStatus(d, week)}`);

// Boundary check: 9:59 AM PHT Friday is still Thursday in KT.
const beforeReset = currentWeek(Date.parse("2026-12-04T01:59:00Z"));
console.log("9:59 AM PHT Fri → today is", DAYS[beforeReset.todayIndex]);

for (const input of ["wed", "Wed", "WEDNESDAY", "  wednesday ", "sun", "", "xyz"]) {
  console.log(`parseDay(${JSON.stringify(input)}) →`, parseDay(input));
}
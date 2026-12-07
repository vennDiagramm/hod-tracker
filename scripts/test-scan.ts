/**
 * Checks the screenshot pipeline without Gemini or Firebase:
 *   npx tsx scripts/test-scan.ts
 * The readings below are what the two sample screenshots (AD Saturday, Cheese Trap) contain.
 */
import { parseAmount } from "../lib/amount";
import { toReadings } from "../lib/scan/reader";
import { collectAd, collectCheese, finalAd, finalCheese, matchName, cheeseRunPoints, type RosterLite } from "../lib/scan/merge";
import { normalize } from "../lib/names";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? "✅" : "❌"} ${label} → ${JSON.stringify(actual)}${ok ? "" : ` (expected ${JSON.stringify(expected)})`}`);
}

// ---- Amounts ----
check("550M", parseAmount("550M"), 550_000_000);
check("550m+", parseAmount("550m+"), 550_000_000);
check("0.55B", parseAmount("0.55B"), 550_000_000);
check("550,000,000", parseAmount("550,000,000"), 550_000_000);
check("550 000 000", parseAmount("550 000 000"), 550_000_000);
check("40.6B", parseAmount("40.6B"), 40_600_000_000);
check("40,6B (comma decimal)", parseAmount("40,6B"), 40_600_000_000);
check("23,445,757,998", parseAmount("23,445,757,998"), 23_445_757_998);
check("14,894,975", parseAmount("14,894,975"), 14_894_975);
check("1.2k", parseAmount("1.2k"), 1200);
check("not a number", parseAmount("abc"), null);
check("empty", parseAmount(""), null);

// ---- Roster (a slice of the real one) ----
const names: [string, string[]][] = [
  ["Badclap", []], ["Binzie", []], ["SmoldersMD", ["smoldy"]], ["venゼ囗", ["ven"]],
  ["Dragon°Hunter", []], ["RAZEE", []], ["luluahu", []], ["leDoc70", []],
  ["Urotsukidoji", []], ["Darmok", []], ["I||usioN-King-842", ["illusion"]],
  ["Сержант1973", ["cep"]], ["Érebus", []], ["Dr~FLASH~", []], ["DraakWraak", []],
];
const roster: RosterLite[] = names.map(([name, nicks], i) => ({ id: `m${i}`, name, key: normalize(name), nicknames: nicks.map(normalize) }));
const idOf = (name: string) => roster.find((m) => m.name === name)!.id;

check("match exact", matchName("Badclap", roster).memberId, idOf("Badclap"));
check("match special chars", matchName("venゼ囗", roster).memberId, idOf("venゼ囗"));
check("match degree sign dropped", matchName("DragonHunter", roster).memberId, idOf("Dragon°Hunter"));
check("match cyrillic", matchName("Сержант1973", roster).memberId, idOf("Сержант1973"));
check("match accent missing", matchName("Erebus", roster).memberId, idOf("Érebus"));
check("misread name is never auto-saved", matchName("I|lusioN-K", roster).status !== "auto", true);
check("misread pipes → right suggestion first", matchName("I|lusioN-King-842", roster).candidates[0]?.name, "I||usioN-King-842");
check("stranger → unknown", matchName("Zzyzx", roster).status, "unknown");

// ---- AD: two overlapping screenshots of Saturday + the pinned "you" row ----
const adJson = JSON.stringify({
  screens: [
    { image: 1, screen: "ad_daily", day: "sat", rows: [
      { name: "Badclap", value: "14,894,975" }, { name: "Binzie", value: "12,848,281" },
      { name: "SmoldersMD", value: "11,511,457" }, { name: "venゼ囗", value: "10,317,676" },
      { name: "Dragon°Hunter", value: "10,131,190" }, { name: "RAZEE", value: "10,061,752" },
      { name: "luluahu", value: "10,032,921" }, { name: "SmoldersMD", value: "11,511,457" },
    ] },
    { image: 2, screen: "ad_daily", day: "sat", rows: [
      { name: "luluahu", value: "10,032,921" }, { name: "leDoc70", value: "2,300,000" },
      { name: "Darmok", value: "400,000" },
    ] },
    { image: 3, screen: "ad_weekly", day: "none", rows: [{ name: "Badclap", value: "99,000,000" }] },
    { image: 4, screen: "ad_daily", day: "none", rows: [{ name: "Badclap", value: "1" }] },
    { image: 9, screen: "ad_daily", day: "mon", rows: [] }, // out of range: dropped
  ],
});
const adReadings = toReadings(adJson, 4);
check("readings kept", adReadings.length, 4);
const ad = collectAd(adReadings.map((r) => ({ id: `a${r.image}`, reading: r, dayOverride: null })));
check("AD rows after merging overlaps", ad.rows.length, 9);
check("weekly tab skipped", ad.skipped.map((s) => s.id), ["a2"]);
check("no day → unsorted", ad.unsorted, ["a3"]);

const adMatches = Object.fromEntries(ad.rows.map((r) => [r.key, matchName(r.name, roster)]));
const adFinal = finalAd(ad.rows, adMatches, {});
check("AD entries saved", adFinal.length, 9);
check("Badclap Saturday", adFinal.find((e) => e.memberId === idOf("Badclap")), { memberId: idOf("Badclap"), day: "sat", score: 14_894_975 });
check("ignore pick drops a row", finalAd(ad.rows, adMatches, { [normalize("Darmok")]: "ignore" }).length, 8);

// ---- Cheese: the sample screenshot ----
const cheeseReadings = toReadings(JSON.stringify({
  screens: [{ image: 1, screen: "cheese", day: "none", rows: [
    { name: "Urotsukidoji", value: "40.6B" }, { name: "Badclap", value: "40.2B" },
    { name: "SmoldersMD", value: "23.4B" }, { name: "Darmok", value: "19.7B" },
    { name: "SmoldersMD", value: "23,445,757,998" },
  ] }],
}), 1);
const ch = collectCheese(cheeseReadings.map((r) => ({ id: "c1", reading: r })));
check("cheese rows (pinned row merged)", ch.rows.length, 4);
const chMatches = Object.fromEntries(ch.rows.map((r) => [r.key, matchName(r.name, roster)]));
const chFinal = finalCheese(ch.rows, chMatches, {});
check("SmoldersMD keeps exact damage", chFinal.find((e) => e.memberId === idOf("SmoldersMD"))?.damage, 23_445_757_998);
const max = parseAmount("20B");
check("40.6B vs max 20B → 10", cheeseRunPoints(40_600_000_000, max), 10);
check("19.7B vs max 20B → 5", cheeseRunPoints(19_700_000_000, max), 5);
check("no max yet → 5", cheeseRunPoints(40_600_000_000, null), 5);

console.log(failed ? `\n${failed} failed` : "\nAll passed");
process.exit(failed ? 1 : 0);

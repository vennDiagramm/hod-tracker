/**
 * Cheese Trap runs and Elixir Scramble registrations.
 * Stored on the week doc next to the AD summary grid, so a leaderboard is still one read:
 *
 *   cheeseRuns:     3                                  how many runs this week
 *   cheeseRunDates: { "1": "2026-12-01", ... }         KT date each run was started
 *   cheeseRunLevel: { "1": "12", ... }                 Cheese Trap level of each run (from /scan)
 *   cheeseRunMax:   { "1": 550000000, ... }            max-reward damage of each run (null = not known yet)
 *   cheese:         { <memberId>: { "1": { max, damage? } } }   present = joined that run
 *   elixir:         { <memberId>: { role, joined, excused } }
 */
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { weekDoc, type WeekCells } from "./entries";
import { ktToday } from "./time";
import type { Bonus, CheeseMarks, ElixirReg, ElixirRole, KvkMark } from "./points";

export type WeekData = {
  cells: WeekCells;
  cheeseRuns: number;
  cheeseRunDates: Record<string, string>;
  cheeseRunLevel: Record<string, string>;
  cheeseRunMax: Record<string, number | null>;
  cheese: Record<string, CheeseMarks>;
  elixir: Record<string, ElixirReg>;
  adAdjust: Record<string, number>; // memberId → points added to AD (to match a leader's sheet)
  kvk: Record<string, KvkMark>;
  bonus: Record<string, Record<string, Bonus>>; // memberId → bonus id → bonus
  updatedAt: number | null; // ms; last time anything was saved for this week
};

/** Everything about a week in one read. */
export async function getWeekData(week: string): Promise<WeekData> {
  const d = (await weekDoc(week).get()).data() ?? {};

  // Fill in defaults so older/partial records read safely.
  const elixir: Record<string, ElixirReg> = {};
  for (const [id, v] of Object.entries((d.elixir ?? {}) as Record<string, Partial<ElixirReg>>)) {
    elixir[id] = { role: v.role === "sub" ? "sub" : "main", joined: !!v.joined, excused: !!v.excused };
  }

  return {
    cells: d.cells ?? {},
    cheeseRuns: d.cheeseRuns ?? 0,
    cheeseRunDates: d.cheeseRunDates ?? {},
    cheeseRunLevel: d.cheeseRunLevel ?? {},
    cheeseRunMax: d.cheeseRunMax ?? {},
    cheese: d.cheese ?? {},
    elixir,
    adAdjust: d.adAdjust ?? {},
    kvk: Object.fromEntries(Object.entries((d.kvk ?? {}) as Record<string, Partial<KvkMark>>)
      .map(([id, k]) => [id, { joined: !!k.joined, top100: !!k.top100, ...(typeof k.rank === "number" ? { rank: k.rank } : {}) }])),
    bonus: Object.fromEntries(Object.entries((d.bonus ?? {}) as Record<string, Record<string, { points?: unknown; reason?: unknown; by?: unknown; at?: unknown }>>)
      .map(([id, list]) => [id, Object.fromEntries(Object.entries(list ?? {}).map(([bid, b]) => [bid, {
        points: Number(b.points) || 0,
        reason: String(b.reason ?? ""),
        by: String(b.by ?? ""),
        at: typeof b.at === "number" ? b.at : 0,
      }]))])),
    updatedAt: typeof d.updatedAt?.toMillis === "function" ? d.updatedAt.toMillis() : null,
  };
}

// ---- Cheese Trap ------------------------------------------------------------

/**
 * Starts the next run of the week (Cheese 1, 2, 3…) and returns its number.
 * A transaction, so two leaders starting a run at once still get different numbers.
 */
export async function startCheeseRun(week: string, startedBy: string): Promise<number> {
  return db.runTransaction(async (tx) => {
    const ref = weekDoc(week);
    const snap = await tx.get(ref);
    const run = ((snap.data()?.cheeseRuns as number | undefined) ?? 0) + 1;
    tx.set(ref, {
      cheeseRuns: run,
      cheeseRunDates: { [run]: ktToday() },
      cheeseRunBy: { [run]: startedBy },
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return run;
  });
}

/** Marks a member as joined in a run (overwrites the max-rewards flag if already marked). */
export async function markCheese(week: string, memberId: string, run: number, max: boolean) {
  await weekDoc(week).set({
    cheese: { [memberId]: { [run]: { max } } },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

/** Removes a member from a run. */
export async function unmarkCheese(week: string, memberId: string, run: number) {
  await weekDoc(week).update(
    new FieldPath("cheese", memberId, String(run)), FieldValue.delete(),
    "updatedAt", FieldValue.serverTimestamp(),
  );
}

// ---- Elixir Scramble ------------------------------------------------------------

/** Registers (or changes the role of) a member. Their result, if any, is kept. */
export async function registerElixir(week: string, memberId: string, role: ElixirRole) {
  await weekDoc(week).set({
    elixir: { [memberId]: { role } },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

/** Records what happened for a registered member. */
export async function setElixirResult(week: string, memberId: string, result: "joined" | "no-show" | "excused") {
  await weekDoc(week).set({
    elixir: { [memberId]: { joined: result === "joined", excused: result === "excused" } },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

/** Registers several members with the same role in one write (the /elixir form). */
export async function registerElixirMany(week: string, memberIds: string[], role: ElixirRole) {
  if (!memberIds.length) return;
  await weekDoc(week).set({
    elixir: Object.fromEntries(memberIds.map((id) => [id, { role }])),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

/** Records the same result for several registered members in one write. */
export async function setElixirResultMany(week: string, memberIds: string[], result: "joined" | "no-show" | "excused") {
  if (!memberIds.length) return;
  const value = { joined: result === "joined", excused: result === "excused" };
  await weekDoc(week).set({
    elixir: Object.fromEntries(memberIds.map((id) => [id, value])),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

/** Removes several registrations in one write. */
export async function unregisterElixirMany(week: string, memberIds: string[]) {
  if (!memberIds.length) return;
  const [first, ...rest] = memberIds;
  await weekDoc(week).update(
    new FieldPath("elixir", first), FieldValue.delete(),
    ...rest.flatMap((id) => [new FieldPath("elixir", id), FieldValue.delete()]),
    "updatedAt", FieldValue.serverTimestamp(),
  );
}

/** Removes a member's registration for the week. */
export async function unregisterElixir(week: string, memberId: string) {
  await weekDoc(week).update(
    new FieldPath("elixir", memberId), FieldValue.delete(),
    "updatedAt", FieldValue.serverTimestamp(),
  );
}

// ---- KvK --------------------------------------------------------------------------

/**
 * Marks several members for one week's KvK in one write.
 *   joined → took part (+20) · top100 → reached the top 100 (+30 in all) · remove → clears both
 */
export async function setKvkMany(week: string, memberIds: string[], action: "joined" | "top100" | "remove") {
  if (!memberIds.length) return;
  if (action === "remove") {
    const [first, ...rest] = memberIds;
    await weekDoc(week).update(
      new FieldPath("kvk", first), FieldValue.delete(),
      ...rest.flatMap((id) => [new FieldPath("kvk", id), FieldValue.delete()]),
      "updatedAt", FieldValue.serverTimestamp(),
    );
    return;
  }
  const value = action === "top100" ? { joined: true, top100: true } : { joined: true };
  await weekDoc(week).set({
    kvk: Object.fromEntries(memberIds.map((id) => [id, value])),
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
}

// ---- Bonuses --------------------------------------------------------------------------

/** Gives a member a bonus this week. Returns the bonus id (for undo). */
export async function addBonus(week: string, memberId: string, points: number, reason: string, by: string): Promise<string> {
  const id = `b${Date.now().toString(36)}`;
  await weekDoc(week).set({
    bonus: { [memberId]: { [id]: { points, reason, by, at: Date.now() } } },
    updatedAt: FieldValue.serverTimestamp(),
  }, { merge: true });
  return id;
}

/** Removes one bonus. */
export async function removeBonus(week: string, memberId: string, bonusId: string) {
  await weekDoc(week).update(
    new FieldPath("bonus", memberId, bonusId), FieldValue.delete(),
    "updatedAt", FieldValue.serverTimestamp(),
  );
}

/**
 * Dragon Points: like a bank account for each member.
 *   earned  = every week's total since Week 1 (AD + Cheese + Elixir + KvK + bonuses)
 *   spent   = seats bought in the caravan shop (VIP seat, driver seat)
 *   balance = earned − spent
 * Prices are set by the developer with /dev price, never in the code.
 * Server only.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { listMembers } from "./roster";
import { rankBalances, type Balance } from "./points";
import { weekStandings } from "./standings";
import { getWeekData } from "./events";
import { currentWeek, shiftWeeks, weekId, weekNumber } from "./time";

export const ITEMS = {
  vip: "VIP seat",
  driver: "Driver seat",
} as const;
export type Item = keyof typeof ITEMS;
export const isItem = (v: unknown): v is Item => typeof v === "string" && v in ITEMS;

export type { Balance };
export type Purchase = { id: string; memberId: string; item: Item; cost: number; by: string; at: number };


const shopDoc = () => db.collection("settings").doc("shop");
const purchases = () => db.collection("purchases");

// ---- Prices -------------------------------------------------------------------------

/** Current prices; an item without a price can't be bought yet. */
export async function getPrices(): Promise<Partial<Record<Item, number>>> {
  return ((await shopDoc().get()).data()?.prices as Partial<Record<Item, number>>) ?? {};
}

export async function setPrice(item: Item, cost: number, by: string) {
  await shopDoc().set({ prices: { [item]: cost }, updatedBy: by, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

// ---- Purchases ----------------------------------------------------------------------

export async function listPurchases(): Promise<Purchase[]> {
  const snap = await purchases().get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Purchase, "id">) }))
    .sort((a, b) => a.at - b.at);
}

/**
 * Buys a seat for a member at the saved price, only if they can afford it.
 * Returns what happened so the command can say so.
 */
export async function buy(memberId: string, item: Item, by: string):
  Promise<{ ok: true; cost: number; before: number; after: number } | { ok: false; reason: "no-price" } | { ok: false; reason: "short"; cost: number; balance: number }> {
  const [prices, balances] = await Promise.all([getPrices(), getBalances()]);
  const cost = prices[item];
  if (typeof cost !== "number") return { ok: false, reason: "no-price" };

  const before = balances.find((b) => b.member.id === memberId)?.balance ?? 0;
  if (before < cost) return { ok: false, reason: "short", cost, balance: before };

  await purchases().add({ memberId, item, cost, by, at: Date.now() });
  return { ok: true, cost, before, after: before - cost };
}

/** Takes back a member's most recent purchase (a mistake, or a refund). */
export async function undoLastPurchase(memberId: string): Promise<Purchase | null> {
  const mine = (await listPurchases()).filter((p) => p.memberId === memberId);
  const last = mine[mine.length - 1];
  if (!last) return null;
  await purchases().doc(last.id).delete();
  return last;
}

// ---- Balances -----------------------------------------------------------------------

/** Every week since Week 1, oldest first. */
export function trackedWeeks(): string[] {
  const out: string[] = [];
  for (let m = currentWeek().monday; weekNumber(m) >= 1; m = shiftWeeks(m, -1)) out.unshift(weekId(m));
  return out;
}

/** Everyone's balance (active members). */
export async function getBalances(): Promise<Balance[]> {
  const weeks = trackedWeeks();
  const [members, bought, ...perWeek] = await Promise.all([
    listMembers(),
    listPurchases(),
    ...weeks.map((w) => weekStandings(w, false, "total")),
  ]);

  const earned: Record<string, number> = {};
  for (const standings of perWeek) {
    for (const s of standings) earned[s.member.id] = (earned[s.member.id] ?? 0) + s.points;
  }
  const spent: Record<string, number> = {};
  for (const p of bought) spent[p.memberId] = (spent[p.memberId] ?? 0) + p.cost;

  return rankBalances(members, earned, spent);
}

/** When anything that affects balances last changed (ms): newest week save or purchase. */
export async function balancesUpdatedAt(): Promise<number | null> {
  const weeks = trackedWeeks().slice(-2); // older weeks rarely change
  const [bought, ...data] = await Promise.all([listPurchases(), ...weeks.map((w) => getWeekData(w))]);
  const times = [...data.map((d) => d.updatedAt ?? 0), ...bought.map((p) => p.at)];
  const newest = Math.max(0, ...times);
  return newest || null;
}

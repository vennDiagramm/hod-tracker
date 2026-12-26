/**
 * Caravan shop requests: a queue at the shop counter.
 *   A member fills the /caravan request form (for themselves, or for a member who isn't on Discord).
 *   Leaders see the queue, oldest first, and approve: only then do Dragon Points come off.
 * Epic Pass can name a partner (the VIP); then "split" = half each, "partner" = the partner pays all.
 * Nothing picked = the buyer pays all.
 * A leader can also pick one payer when approving (e.g. the note says the partner pays).
 * Server only.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { getBalances, getPrices, ITEMS, type Item } from "./dragonPoints";

export type RequestStatus = "pending" | "approved" | "declined" | "cancelled";
export type Payer = { memberId: string; cost: number };
export type Pays = "buyer" | "split" | "partner";

export type ShopRequest = {
  id: string;
  n: number;              // request number shown to everyone: #12
  by: string;             // Discord user id of whoever filled the form
  byName: string;         // their Discord name
  buyerId: string;        // roster member the request is for
  partnerId?: string;     // Epic Pass only: the VIP they pick
  pays: Pays;             // who pays: buyer (default), split (half each), partner (all)
  split?: boolean;        // older requests: true = half each
  item: Item;
  cost: number;           // price when requested
  note: string;
  day?: string;           // caravan day picked (KT date); none = any day
  time?: number;          // 16 or 21 (KT), picked in the form; with no day = any day at that time
  status: RequestStatus;
  at: number;
  decidedBy?: string;
  decidedAt?: number;
  reason?: string;        // why it was declined
  payers?: Payer[];       // who paid, once approved
};

const requests = () => db.collection("shopRequests");
const counter = () => db.collection("settings").doc("shopCounter");
const purchases = () => db.collection("purchases");

/** Who pays what: buyer pays all, half each (the buyer covers an odd point), or the partner pays all. */
export function payersFor(r: Pick<ShopRequest, "buyerId" | "partnerId" | "cost"> & { pays?: Pays; split?: boolean }, payerOverride?: string): Payer[] {
  if (payerOverride) return [{ memberId: payerOverride, cost: r.cost }];
  const pays: Pays = r.pays ?? (r.split ? "split" : "buyer");
  if (pays === "partner" && r.partnerId) return [{ memberId: r.partnerId, cost: r.cost }];
  if (pays === "split" && r.partnerId) {
    const half = Math.floor(r.cost / 2);
    return [{ memberId: r.buyerId, cost: r.cost - half }, { memberId: r.partnerId, cost: half }];
  }
  return [{ memberId: r.buyerId, cost: r.cost }];
}

export async function createRequest(input: Omit<ShopRequest, "id" | "n" | "status" | "at" | "cost">): Promise<ShopRequest> {
  const cost = (await getPrices())[input.item] ?? 0;
  const ref = requests().doc();
  const at = Date.now();
  const n = await db.runTransaction(async (tx) => {
    const next = (((await tx.get(counter())).data()?.last as number) ?? 0) + 1;
    tx.set(counter(), { last: next });
    const data: Omit<ShopRequest, "id"> = { ...input, n: next, cost, status: "pending", at };
    if (!input.partnerId) delete (data as Partial<ShopRequest>).partnerId;
    tx.set(ref, data);
    return next;
  });
  return { ...input, id: ref.id, n, cost, status: "pending", at };
}

export async function listRequests(): Promise<ShopRequest[]> {
  const snap = await requests().get();
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ShopRequest, "id">) })).sort((a, b) => a.n - b.n);
}

export const pendingRequests = async () => (await listRequests()).filter((r) => r.status === "pending");

/** Can every payer cover their part right now? */
export const canAfford = (r: ShopRequest, balanceOf: (id: string) => number) =>
  payersFor(r).every((p) => balanceOf(p.memberId) >= p.cost);

/**
 * The line: requests that can be paid now come first (in ticket order),
 * then the ones still short (in ticket order). Someone short never blocks the line.
 */
export function orderLine(queue: ShopRequest[], balanceOf: (id: string) => number): ShopRequest[] {
  return [...queue.filter((r) => canAfford(r, balanceOf)), ...queue.filter((r) => !canAfford(r, balanceOf))];
}

/** The waiting line in order, with everyone's balance. */
export async function lineUp() {
  const [queue, balances] = await Promise.all([pendingRequests(), getBalances()]);
  const balanceOf = (id: string) => balances.find((b) => b.member.id === id)?.balance ?? 0;
  return { line: orderLine(queue, balanceOf), balanceOf };
}

export async function getRequest(n: number): Promise<ShopRequest | null> {
  const snap = await requests().where("n", "==", n).limit(1).get();
  const d = snap.docs[0];
  return d ? { id: d.id, ...(d.data() as Omit<ShopRequest, "id">) } : null;
}

export type ApproveResult =
  | { ok: true; request: ShopRequest; payers: (Payer & { before: number; after: number })[] }
  | { ok: false; reason: "missing" | "not-pending" }
  | { ok: false; reason: "short"; short: (Payer & { balance: number })[] };

/** Approves a request: checks every payer can afford their part, then takes the points. */
export async function approveRequest(n: number, by: string, payerOverride?: string): Promise<ApproveResult> {
  const r = await getRequest(n);
  if (!r) return { ok: false, reason: "missing" };
  if (r.status !== "pending") return { ok: false, reason: "not-pending" };

  const payers = payersFor(r, payerOverride);
  const balances = await getBalances();
  const balanceOf = (id: string) => balances.find((b) => b.member.id === id)?.balance ?? 0;
  const short = payers.map((p) => ({ ...p, balance: balanceOf(p.memberId) })).filter((p) => p.balance < p.cost);
  if (short.length) return { ok: false, reason: "short", short };

  const at = Date.now();
  const batch = db.batch();
  for (const p of payers) {
    batch.set(purchases().doc(), { memberId: p.memberId, item: r.item, cost: p.cost, by, at, request: r.n });
  }
  batch.update(requests().doc(r.id), { status: "approved", decidedBy: by, decidedAt: at, payers });
  await batch.commit();

  return {
    ok: true,
    request: { ...r, status: "approved", payers },
    payers: payers.map((p) => ({ ...p, before: balanceOf(p.memberId), after: balanceOf(p.memberId) - p.cost })),
  };
}

/** Declines (leaders) or cancels (the requester) a pending request. */
export async function closeRequest(n: number, status: "declined" | "cancelled", by: string, reason = "") {
  const r = await getRequest(n);
  if (!r || r.status !== "pending") return null;
  await requests().doc(r.id).update({ status, decidedBy: by, decidedAt: Date.now(), ...(reason ? { reason } : {}) });
  return { ...r, status };
}

export const itemName = (item: Item) => ITEMS[item];

// ---- Drafts: a form waiting for "Did you mean …?" --------------------------------------

export type Draft = Omit<ShopRequest, "id" | "n" | "status" | "at" | "cost"> & { instant?: boolean };
const drafts = () => db.collection("shopDrafts");

export async function saveDraft(d: Draft): Promise<string> {
  const ref = await drafts().add({ ...d, at: Date.now() });
  return ref.id;
}

/** Reads a draft without using it up (the day picker comes after "Did you mean …?"). */
export async function getDraft(id: string): Promise<(Draft & { at: number }) | null> {
  const snap = await drafts().doc(id).get();
  return snap.exists ? (snap.data() as Draft & { at: number }) : null;
}

/** Takes a draft out (it's used once: saved or cancelled). */
export async function takeDraft(id: string): Promise<(Draft & { at: number }) | null> {
  const ref = drafts().doc(id);
  const snap = await ref.get();
  if (!snap.exists) return null;
  await ref.delete();
  return snap.data() as Draft & { at: number };
}

// ---- Days ----------------------------------------------------------------------------

/** Approved requests: the ones holding caravan seats. */
export const approvedRequests = async () => (await listRequests()).filter((r) => r.status === "approved");

/** Sets (or clears, with null) a request's caravan day. */
export async function setRequestDay(n: number, day: string | null): Promise<ShopRequest | null> {
  const r = await getRequest(n);
  if (!r) return null;
  await requests().doc(r.id).update({ day: day ?? FieldValue.delete() });
  return { ...r, ...(day ? { day } : { day: undefined }) };
}

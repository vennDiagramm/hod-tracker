/**
 * Roster storage. Members are never deleted, only archived (active: false).
 * Reads go through a short in-memory cache to stay well inside the free quota.
 */
import { FieldValue } from "firebase-admin/firestore";
import { db } from "./firebase";
import { normalize } from "./names";

export type Member = {
  id: string;
  name: string;        // full IGN as typed
  key: string;         // normalized name, used for matching
  nicknames: string[]; // normalized nicknames
  active: boolean;
};

const members = db.collection("members");

// ---- Cache ------------------------------------------------------------
let cache: { at: number; list: Member[] } | null = null;
const CACHE_MS = 60_000;

/** Forget the cached roster (call after any change). */
function invalidateCache() {
  cache = null;
}

/** All members alphabetically; archived hidden unless asked for. */
export async function listMembers(includeArchived = false): Promise<Member[]> {
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    const snap = await members.orderBy("key").get();
    cache = {
      at: Date.now(),
      list: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Member, "id">) })),
    };
  }
  return cache.list.filter((m) => includeArchived || m.active);
}

// ---- Lookups ----------------------------------------------------------

/** Exact match on name OR nickname (case, symbols and accents ignored). */
export async function findMember(input: string): Promise<Member | null> {
  const key = normalize(input);
  const all = await listMembers(true);
  return all.find((m) => m.key === key || m.nicknames.includes(key)) ?? null;
}

/**
 * Resolves an option value. Autocomplete choices arrive as "id:<docId>";
 * anything else is treated as typed text.
 */
export async function resolveMember(value: string): Promise<Member | null> {
  if (value.startsWith("id:")) {
    const all = await listMembers(true);
    return all.find((m) => m.id === value.slice(3)) ?? null;
  }
  return findMember(value);
}

// ---- Changes ----------------------------------------------------------

/** Adds a member unless the name is already taken. */
export async function addMember(name: string, addedBy: string) {
  const existing = await findMember(name);
  if (existing) return { ok: false as const, existing };

  const ref = await members.add({
    name: name.trim(),
    key: normalize(name),
    nicknames: [],
    active: true,
    addedBy,
    addedAt: FieldValue.serverTimestamp(),
  });
  invalidateCache();
  return { ok: true as const, id: ref.id };
}

/** Gives a member a nickname. One nickname can only point to one person. */
export async function addNickname(memberId: string, nickname: string) {
  const key = normalize(nickname);
  if (!key) return { ok: false as const, reason: "empty" as const };

  const owner = await findMember(nickname);
  if (owner) {
    return owner.id === memberId
      ? { ok: false as const, reason: "already" as const }
      : { ok: false as const, reason: "taken" as const, owner };
  }

  await members.doc(memberId).update({ nicknames: FieldValue.arrayUnion(key) });
  invalidateCache();
  return { ok: true as const, key };
}

/** Archive (false) or restore (true) a member. History is always kept. */
/** Removes one nickname (as stored, e.g. "smoldy") from a member. */
export async function removeNickname(memberId: string, nickname: string) {
  await members.doc(memberId).update({ nicknames: FieldValue.arrayRemove(normalize(nickname)) });
  invalidateCache();
}

export async function setActive(memberId: string, active: boolean) {
  await members.doc(memberId).update({ active });
  invalidateCache();
}
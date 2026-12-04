/**
 * Roster storage. Members are never deleted, only archived (active: false).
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

/** Finds a member whose name OR nickname matches (case and symbols ignored). */
export async function findMember(input: string): Promise<Member | null> {
  const key = normalize(input);
  const byName = await members.where("key", "==", key).limit(1).get();
  const snap = byName.empty
    ? await members.where("nicknames", "array-contains", key).limit(1).get()
    : byName;
  if (snap.empty) return null;
  const doc = snap.docs[0];
  return { id: doc.id, ...(doc.data() as Omit<Member, "id">) };
}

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
  return { ok: true as const, id: ref.id };
}

/** Lists members alphabetically; archived ones are hidden unless asked for. */
export async function listMembers(includeArchived = false): Promise<Member[]> {
  const snap = await members.orderBy("key").get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as Omit<Member, "id">) }))
    .filter((m) => includeArchived || m.active);
}
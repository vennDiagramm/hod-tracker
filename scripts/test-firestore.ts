import { db } from "../lib/firebase";

async function main() {
  const ref = db.collection("_test").doc("hello");
  await ref.set({ message: "Hello from HoD Tracker", at: new Date() });
  const snap = await ref.get();
  console.log(snap.data());
}

main();
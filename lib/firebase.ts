/**
 * Server-side Firestore connection (Admin SDK = staff badge).
 * Admin access bypasses security rules, so only import this in server code.
 */
import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore, initializeFirestore, type Firestore } from "firebase-admin/firestore";

// Reuse the existing app if one is already running (hot reload creates duplicates otherwise).
const app =
  getApps()[0] ??
  initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      // Env files store line breaks as "\n" text; turn them back into real line breaks.
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    }),
  });

// preferRest: talk to Firestore over plain HTTPS instead of gRPC. A fresh server is
// ready much sooner (gRPC loads a lot on its first request), which makes the bot's
// first reply after a quiet spell noticeably faster. Reads and writes work the same.
function connect(): Firestore {
  try {
    return initializeFirestore(app, { preferRest: true });
  } catch {
    return getFirestore(app); // already set up (hot reload in development)
  }
}

// Export the Firestore database connection for use in server code.
export const db = connect();
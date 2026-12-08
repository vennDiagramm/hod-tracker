/**
 * Screenshot reader: turns game screenshots into rows of { name, value }.
 *
 * The rest of the app only uses `readScreenshots()` and the types below, so the
 * AI service behind it can be swapped (Gemini today; GLM or Claude later) by
 * adding another reader and choosing it with SCAN_READER.
 *
 * Server only: uses API keys from the environment.
 */
import { DAYS, type Day } from "../time";

export type ScanKind = "ad" | "cheese" | "kvk";

/** What one screenshot showed. */
export type ScreenReading = {
  image: number;                 // 0-based position in the batch that was sent
  screen: "ad_daily" | "ad_weekly" | "cheese" | "kvk" | "other";
  day: Day | null;               // AD: the selected day tab; null if not visible
  rows: { name: string; value: string }[]; // value exactly as shown: "14,894,975", "40.6B"
};

export type Image = { mime: string; base64: string };

export async function readScreenshots(kind: ScanKind, images: Image[]): Promise<ScreenReading[]> {
  const reader = (process.env.SCAN_READER ?? "gemini").toLowerCase();
  if (reader === "gemini") return readWithGemini(kind, images);
  throw new Error(`Unknown SCAN_READER "${reader}". Supported: gemini.`);
}

// ---- Instructions for the AI (shared by every reader) --------------------------------

const COMMON_RULES = `
For every image, list every player row you can fully read, top to bottom.
- name: the player's in-game name EXACTLY as shown, keeping every symbol, accent and non-Latin character (for example "venゼ囗", "I||usioN-King-842", "Сержант1973", "Dragon°Hunter", "Dr~FLASH~"). Do not include the alliance tag line such as "[HoD]House-of-Dragons".
- value: the player's number exactly as shown, including commas and any K/M/B suffix (for example "14,894,975" or "40.6B").
- SKIP the highlighted bar pinned at the very bottom of the list that repeats the viewer's own rank (usually green). It duplicates a row that appears elsewhere.
- SKIP rows that are cut off at the top or bottom edge so that the name or the number is not fully visible.
- Do not guess. If a name is unreadable, leave that row out.
- Return one entry per image, using the image number given before it (starting at 1).`;

const AD_RULES = `
These are screenshots of the "Rank" screen for the Alliance Duel event in a mobile game.
- screen: "ad_daily" if the "Daily" tab is selected, "ad_weekly" if the "Weekly" tab is selected, "other" if it is not this ranking screen.
- day: which day tab (Mon, Tue, Wed, Thu, Fri, Sat) is selected/highlighted. Use lowercase three letters: mon, tue, wed, thu, fri, sat. Use "none" if no day tab is visible.
- value: the number in the "Point" column.`;

const CHEESE_RULES = `
These are screenshots of the "Reward Details" screen for the Cheese Trap event in a mobile game. Each player row shows a rank, a name and a damage amount (such as "40.6B" or "23,445,757,998").
- screen: "cheese" if it is this reward/damage list, otherwise "other".
- day: always "none".
- value: the player's damage amount. Ignore the small number badge in the corner of a row; it is not the damage.
- The large reward summary at the top (phase, progress bar, items) is not a player row.`;

const KVK_RULES = `
These are screenshots of a KvK (server versus server) personal ranking list in a mobile game. Each player row shows a rank, a name (sometimes with an alliance tag in brackets such as "[HoD]") and a points amount.
- screen: "kvk" if it is a player ranking list, otherwise "other".
- day: always "none".
- name: the player's name WITHOUT the alliance tag in brackets.
- value: the player's points amount.`;

const RULES: Record<ScanKind, string> = { ad: AD_RULES, cheese: CHEESE_RULES, kvk: KVK_RULES };

// ---- Gemini ------------------------------------------------------------------------

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    screens: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          image: { type: "INTEGER" },
          screen: { type: "STRING", enum: ["ad_daily", "ad_weekly", "cheese", "kvk", "other"] },
          day: { type: "STRING", enum: [...DAYS, "none"] },
          rows: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: { name: { type: "STRING" }, value: { type: "STRING" } },
              required: ["name", "value"],
            },
          },
        },
        required: ["image", "screen", "day", "rows"],
      },
    },
  },
  required: ["screens"],
};

async function callGemini(model: string, key: string, parts: object[]) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: RESPONSE_SCHEMA,
      },
    }),
  });
}

async function readWithGemini(kind: ScanKind, images: Image[]): Promise<ScreenReading[]> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is not set.");

  // Model names change over time; set GEMINI_MODEL to the exact id shown in Google AI Studio.
  const models = [
    process.env.GEMINI_MODEL ?? "gemini-flash-latest",
    process.env.GEMINI_FALLBACK_MODEL ?? "gemini-flash-lite-latest",
  ];

  const parts: object[] = [{ text: RULES[kind] + COMMON_RULES }];
  images.forEach((img, i) => {
    parts.push({ text: `Image ${i + 1}:` });
    parts.push({ inline_data: { mime_type: img.mime, data: img.base64 } });
  });

  let lastError = "";
  for (const model of models) {
    const res = await callGemini(model, key, parts);
    if (res.ok) {
      const data = await res.json();
      const textOut: string = data?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? "").join("") ?? "";
      return toReadings(textOut, images.length);
    }
    lastError = `${model}: ${res.status} ${(await res.text()).slice(0, 300)}`;
    // Only fall back when the first model is busy or out of free quota.
    if (![429, 500, 503].includes(res.status)) break;
  }
  throw new Error(`Gemini could not read the screenshots (${lastError}).`);
}

/** Validates the AI's JSON so the rest of the app can trust its shape. */
export function toReadings(json: string, imageCount: number): ScreenReading[] {
  let parsed: any;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("The reader returned something that isn't JSON.");
  }
  const screens: any[] = Array.isArray(parsed?.screens) ? parsed.screens : [];
  const out: ScreenReading[] = [];
  for (const s of screens) {
    const image = Number(s?.image) - 1;
    if (!Number.isInteger(image) || image < 0 || image >= imageCount) continue;
    const day = (DAYS as readonly string[]).includes(s?.day) ? (s.day as Day) : null;
    const screen = ["ad_daily", "ad_weekly", "cheese", "kvk", "other"].includes(s?.screen) ? s.screen : "other";
    const rows = (Array.isArray(s?.rows) ? s.rows : [])
      .map((r: any) => ({ name: String(r?.name ?? "").trim(), value: String(r?.value ?? "").trim() }))
      .filter((r: { name: string; value: string }) => r.name && r.value);
    out.push({ image, screen, day, rows });
  }
  return out;
}

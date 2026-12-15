/**
 * Draws the leaderboard as a wide PNG for Discord: two columns of 10
 * (1–10 left, 11–20 right) so the text stays big when Discord shrinks it.
 * One picture = one page of up to 20 members.
 * Server only.
 */
import { ImageResponse } from "next/og";
import type { Board, BoardRow } from "./board";
import { DAYS } from "./time";
import { boardFonts } from "./boardFonts";
import { shortAmount } from "./amount";
import type { Mode } from "./standings";

export const PER_PAGE = 20;
const PER_COLUMN = 10;

const WIDTH = 1600;
const PAD = 48;
const GAP = 56;                    // space between the two columns
const ROW = 62;
const COL_WIDTH = (WIDTH - PAD * 2 - GAP) / 2;
const SQUARE = 22;
const SQUARE_GAP = 6;

const COLORS = {
  bg: "#18181b",
  line: "#2e2e33",
  text: "#f4f4f5",
  muted: "#a1a1aa",
  accent: "#5865f2", // same as the Discord cards; swap for the alliance color
  empty: "#3f3f46",
  A: "#10b981",
  B: "#facc15",
  C: "#f97316",
  X: "#ef4444",
};
const MEDAL = ["#f5b301", "#c0c4cc", "#d9864a"];
const DAY_LETTER = ["M", "T", "W", "T", "F", "S"];

const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");

// Pictures already drawn by this server, by their exact address (which includes the
// scores' fingerprint). Flipping back to a page on the same server is instant.
const drawn = new Map<string, ArrayBuffer>();

/** Like boardImage, but reuses a picture this server already drew for the same key. */
export async function boardImageCached(key: string, board: Board, page: number, places = false): Promise<Response> {
  let png = drawn.get(key);
  if (!png) {
    png = await (await boardImage(board, page, places)).arrayBuffer();
    if (drawn.size > 60) drawn.clear();
    drawn.set(key, png);
  }
  return new Response(png, {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" },
  });
}

export const pageCount = (board: Board) => Math.max(1, Math.ceil(board.rows.length / PER_PAGE));

/** places: also put 1 / 2 / 3 (each day's top AD scores) on the squares outside the AD view (live board). */
function Column({ rows, view, places }: { rows: BoardRow[]; view: Mode; places: boolean }) {
  const scoreView = view === "score";
  const dpView = view === "dp"; // Dragon Points: earned and spent instead of day squares
  const valueWidth = scoreView ? 120 : dpView ? 100 : 80;
  const middle = SQUARE * 6 + SQUARE_GAP * 5; // width of the six day squares
  return (
    <div style={{ width: COL_WIDTH, flexShrink: 0, display: "flex", flexDirection: "column" }}>
      {/* Column headers */}
      <div style={{ display: "flex", alignItems: "center", paddingBottom: 10, borderBottom: `2px solid ${COLORS.line}`, fontSize: 18, color: COLORS.muted, letterSpacing: 1 }}>
        <div style={{ width: 64, display: "flex" }}>#</div>
        <div style={{ flex: 1, display: "flex" }}>PLAYER</div>
        {dpView ? (
          <div style={{ width: middle, display: "flex", marginRight: 28 }}>
            <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>EARNED</div>
            <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>SPENT</div>
          </div>
        ) : (
          <div style={{ display: "flex", gap: SQUARE_GAP, marginRight: 28 }}>
            {DAY_LETTER.map((l, i) => <div key={i} style={{ width: SQUARE, display: "flex", justifyContent: "center" }}>{l}</div>)}
          </div>
        )}
        <div style={{ width: valueWidth, display: "flex", justifyContent: "flex-end" }}>{scoreView ? "SCORE" : dpView ? "DP" : "PTS"}</div>
      </div>

      {rows.map((r) => {
        const medal = r.position <= 3 ? MEDAL[r.position - 1] : null;
        return (
          <div key={r.position} style={{ display: "flex", alignItems: "center", height: ROW, borderBottom: `1px solid ${COLORS.line}` }}>
            <div style={{ width: 64, display: "flex" }}>
              {medal ? (
                <div style={{ width: 40, height: 40, borderRadius: 20, background: medal, color: "#18181b", fontSize: 22, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{r.position}</div>
              ) : (
                <div style={{ width: 40, display: "flex", justifyContent: "center", fontSize: 24, color: COLORS.muted, fontWeight: 700 }}>{r.position}</div>
              )}
            </div>
            <div style={{ flex: 1, display: "flex", fontSize: 34, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", paddingRight: 16 }}>{r.name}</div>
            {dpView ? (
              <div style={{ width: middle, display: "flex", marginRight: 28, fontSize: 24, color: COLORS.muted }}>
                <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>{r.earned}</div>
                <div style={{ flex: 1, display: "flex", justifyContent: "flex-end" }}>{r.spent ? `−${r.spent}` : "–"}</div>
              </div>
            ) : (
            <div style={{ display: "flex", gap: SQUARE_GAP, marginRight: 28 }}>
              {DAYS.map((d) => {
                const g = r.days[d]?.grade;
                // Score view: 1 / 2 / 3 = place among that day's AD scores; "?" = logged without a score (counts as 0).
                const mark = scoreView || places
                  ? r.dayRanks[d] ? String(r.dayRanks[d]) : scoreView && r.noScoreDays.includes(d) ? "?" : ""
                  : "";
                return (
                  <div key={d} style={{ width: SQUARE, height: SQUARE, borderRadius: 5, background: g ? COLORS[g] : COLORS.empty, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 19, fontWeight: 700, color: "#18181b" }}>
                    {mark}
                  </div>
                );
              })}
            </div>
            )}
            <div style={{ width: valueWidth, display: "flex", justifyContent: "flex-end", fontSize: scoreView ? 32 : 36, fontWeight: 700 }}>{scoreView ? shortAmount(r.score) : r.points}</div>
          </div>
        );
      })}
    </div>
  );
}

export async function boardImage(board: Board, page: number, places = false): Promise<ImageResponse> {
  const pages = pageCount(board);
  const p = Math.min(Math.max(page, 0), pages - 1);
  const rows = board.rows.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE);
  const left = rows.slice(0, PER_COLUMN);
  const right = rows.slice(PER_COLUMN);

  const title = board.view === "ad" ? "Alliance Duel ranking" : board.view === "score" ? "Alliance Duel score" : board.view === "dp" ? "Dragon Points" : "Weekly ranking";
  const subtitle = `${board.label}  ·  ${
    board.view === "ad" ? "AD grade points"
    : board.view === "score" ? "in-game points, week total"
    : board.view === "dp" ? "balance = earned − seats bought"
    : "AD + Cheese + Elixir + KvK + bonus"}`;
  const footer = `${board.rows.length} members  ·  page ${p + 1} of ${pages}  ·  ties listed alphabetically`;

  const height = 6 + 40 + 64 + 40 + 36 + 34 + Math.max(left.length, 1) * ROW + 56;
  // Same font request for every page (all printable ASCII + every name this week),
  // so after the first picture the fonts come from memory instead of Google.
  const fonts = await boardFonts(ASCII + "·–" + board.rows.map((r) => r.name).join(""));
  const families = [...new Set(fonts.map((f) => f.name))].join(", ");

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: COLORS.bg, color: COLORS.text, fontFamily: families || undefined }}>
        <div style={{ height: 6, background: COLORS.accent, display: "flex" }} />
        <div style={{ display: "flex", flexDirection: "column", padding: `40px ${PAD}px 0` }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 24 }}>
            <div style={{ fontSize: 56, fontWeight: 700, display: "flex" }}>{title}</div>
            <div style={{ fontSize: 28, color: COLORS.muted, display: "flex" }}>{subtitle}</div>
          </div>

          {rows.length === 0 ? (
            <div style={{ display: "flex", height: ROW, marginTop: 36, alignItems: "center", fontSize: 30, color: COLORS.muted }}>Nothing logged yet.</div>
          ) : (
            <div style={{ display: "flex", marginTop: 36 }}>
              <Column rows={left} view={board.view} places={places} />
              <div style={{ width: GAP, display: "flex" }} />
              {right.length > 0 ? <Column rows={right} view={board.view} places={places} /> : <div style={{ width: COL_WIDTH, display: "flex" }} />}
            </div>
          )}

          {/* Footer: legend + counts */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 28, fontSize: 22, color: COLORS.muted }}>
            {board.view === "dp" ? (
              <div style={{ display: "flex" }}>Earned = every week&apos;s total since Week 1  ·  spent = caravan VIP, driver or Epic Pass</div>
            ) : (
            <div style={{ display: "flex", gap: 22, alignItems: "center" }}>
              {(["A", "B", "C", "X"] as const).map((g) => (
                <div key={g} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ width: 20, height: 20, borderRadius: 4, background: COLORS[g], display: "flex" }} />{g}
                </div>
              ))}
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ width: 20, height: 20, borderRadius: 4, background: COLORS.empty, display: "flex" }} />not logged
              </div>
              {board.view === "score" && <div style={{ display: "flex" }}>1 2 3 = top scores that day  ·  ? = no score (0)</div>}
              {board.view !== "score" && places && <div style={{ display: "flex" }}>1 2 3 = top AD scores that day</div>}
            </div>
            )}
            <div style={{ display: "flex" }}>{footer}</div>
          </div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height,
      fonts,
      // The URL carries a version of the scores, so a picture never changes once made:
      // Vercel's CDN (s-maxage) and Discord keep it, and the next request is instant.
      headers: { "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable" },
    },
  );
}

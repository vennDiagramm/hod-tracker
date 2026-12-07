/**
 * Draws the leaderboard as a PNG (like a printed scoreboard) for Discord.
 * One picture = one page of up to 20 members.
 * Server only.
 */
import { ImageResponse } from "next/og";
import type { Board } from "./board";
import { DAYS, DAY_NAMES } from "./time";
import { boardFonts } from "./boardFonts";

export const PER_PAGE = 20;

const WIDTH = 1000;
const ROW = 50;
const COLORS = {
  bg: "#18181b",
  card: "#1f1f23",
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

export const pageCount = (board: Board) => Math.max(1, Math.ceil(board.rows.length / PER_PAGE));

export async function boardImage(board: Board, page: number): Promise<ImageResponse> {
  const pages = pageCount(board);
  const p = Math.min(Math.max(page, 0), pages - 1);
  const rows = board.rows.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE);
  const title = board.view === "ad" ? "Alliance Duel ranking" : "Weekly ranking";
  const subtitle = `${board.label}  ·  ${board.view === "ad" ? "AD only" : "AD + Cheese + Elixir"}`;
  const footer = `${board.rows.length} members  ·  page ${p + 1} of ${pages}  ·  ties listed alphabetically`;

  const height = 40 + 130 + 44 + Math.max(rows.length, 1) * ROW + 64;
  const allText = [title, subtitle, footer, "#PLAYERPOINTSABCXnot logged0123456789 ", ...DAYS.map((d) => DAY_NAMES[d].slice(0, 3).toUpperCase()), ...rows.map((r) => r.name)].join("");
  const fonts = await boardFonts(allText);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: COLORS.bg, color: COLORS.text, fontFamily: fonts.map((f) => f.name).filter((n, i, a) => a.indexOf(n) === i).join(", ") || undefined }}>
        <div style={{ height: 6, background: COLORS.accent, display: "flex" }} />
        <div style={{ display: "flex", flexDirection: "column", padding: "34px 40px 0" }}>
          <div style={{ fontSize: 44, fontWeight: 700, display: "flex" }}>{title}</div>
          <div style={{ fontSize: 22, color: COLORS.muted, marginTop: 6, display: "flex" }}>{subtitle}</div>

          {/* Column headers */}
          <div style={{ display: "flex", alignItems: "center", marginTop: 28, paddingBottom: 10, borderBottom: `1px solid ${COLORS.line}`, fontSize: 15, color: COLORS.muted, letterSpacing: 1 }}>
            <div style={{ width: 60, display: "flex" }}>#</div>
            <div style={{ flex: 1, display: "flex" }}>PLAYER</div>
            <div style={{ display: "flex", gap: 8, marginRight: 40 }}>
              {DAYS.map((d) => <div key={d} style={{ width: 42, display: "flex", justifyContent: "center" }}>{DAY_NAMES[d].slice(0, 3).toUpperCase()}</div>)}
            </div>
            <div style={{ width: 90, display: "flex", justifyContent: "flex-end" }}>POINTS</div>
          </div>

          {rows.length === 0 && <div style={{ display: "flex", height: ROW, alignItems: "center", fontSize: 24, color: COLORS.muted }}>Nothing logged yet.</div>}

          {rows.map((r) => {
            const medal = r.position <= 3 ? MEDAL[r.position - 1] : null;
            return (
              <div key={r.position} style={{ display: "flex", alignItems: "center", height: ROW, borderBottom: `1px solid ${COLORS.line}` }}>
                <div style={{ width: 60, display: "flex" }}>
                  {medal ? (
                    <div style={{ width: 32, height: 32, borderRadius: 16, background: medal, color: "#18181b", fontSize: 18, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{r.position}</div>
                  ) : (
                    <div style={{ width: 32, display: "flex", justifyContent: "center", fontSize: 20, color: COLORS.muted, fontWeight: 700 }}>{r.position}</div>
                  )}
                </div>
                <div style={{ flex: 1, display: "flex", fontSize: 26, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis", paddingRight: 16 }}>{r.name}</div>
                <div style={{ display: "flex", gap: 8, marginRight: 40 }}>
                  {DAYS.map((d) => {
                    const g = r.days[d]?.grade;
                    return (
                      <div key={d} style={{ width: 42, display: "flex", justifyContent: "center" }}>
                        <div style={{ width: 24, height: 24, borderRadius: 5, background: g ? COLORS[g] : COLORS.empty, display: "flex" }} />
                      </div>
                    );
                  })}
                </div>
                <div style={{ width: 90, display: "flex", justifyContent: "flex-end", fontSize: 28, fontWeight: 700 }}>{r.points}</div>
              </div>
            );
          })}

          {/* Footer: legend + counts */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 26, fontSize: 16, color: COLORS.muted }}>
            <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
              {(["A", "B", "C", "X"] as const).map((g) => (
                <div key={g} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ width: 16, height: 16, borderRadius: 4, background: COLORS[g], display: "flex" }} />{g}
                </div>
              ))}
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ width: 16, height: 16, borderRadius: 4, background: COLORS.empty, display: "flex" }} />not logged
              </div>
            </div>
            <div style={{ display: "flex" }}>{footer}</div>
          </div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height,
      fonts,
      // The URL carries a version, so a picture never changes once made.
      headers: { "Cache-Control": "public, max-age=31536000, immutable" },
    },
  );
}

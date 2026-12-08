/**
 * GET /api/board/image?week=YYYY-MM-DD&view=score&page=0&v=<version>
 * The leaderboard picture Discord shows. Public, like the web page.
 */
import { getBoard } from "@/lib/board";
import { boardImageCached } from "@/lib/boardImage";

export const maxDuration = 30;

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  try {
    const board = await getBoard(q.get("week"), q.get("view"));
    const page = Number(q.get("page")) || 0;
    return await boardImageCached(`${board.week}|${board.view}|${page}|${q.get("v")}`, board, page);
  } catch (err) {
    console.error("board/image", err);
    return new Response("Could not draw the leaderboard.", { status: 500 });
  }
}

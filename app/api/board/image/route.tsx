/**
 * GET /api/board/image?week=YYYY-MM-DD&view=ad&page=0&v=<version>
 * The leaderboard picture Discord shows. Public, like the web page.
 */
import { getBoard } from "@/lib/board";
import { boardImage } from "@/lib/boardImage";

export const maxDuration = 30;

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  try {
    const board = await getBoard(q.get("week"), q.get("view"));
    return await boardImage(board, Number(q.get("page")) || 0);
  } catch (err) {
    console.error("board/image", err);
    return new Response("Could not draw the leaderboard.", { status: 500 });
  }
}

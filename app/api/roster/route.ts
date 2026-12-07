/**
 * The roster page's API (link from /roster-manage).
 *   GET  /api/roster?t=<token>                       → { leader, expiresAt, roster, archived }
 *   POST /api/roster { t, action, name?, memberId? } → { message, roster, archived }
 *     add      a new member; a name that belongs to a former member restores them instead
 *     remove   archives a member: history stays, this week's points still count,
 *              and they drop off the leaderboard from next week
 *     restore  brings a former member back with their old record
 *     nickname-add / nickname-remove   { memberId, nickname }
 */
import { readToken } from "@/lib/scan/token";
import { addMember, addNickname, removeNickname, findMember, listMembers, setActive } from "@/lib/roster";
import { refreshLiveBoards } from "@/lib/liveboard";
import { after } from "next/server";

const EXPIRED = "This link has expired. Run /roster-manage in Discord for a new one.";

async function rosterLists() {
  const all = await listMembers(true);
  const lite = (m: (typeof all)[number]) => ({ id: m.id, name: m.name, key: m.key, nicknames: m.nicknames });
  return { roster: all.filter((m) => m.active).map(lite), archived: all.filter((m) => !m.active).map(lite) };
}

export async function GET(req: Request) {
  const token = readToken(new URL(req.url).searchParams.get("t"), "roster");
  if (!token) return Response.json({ error: EXPIRED }, { status: 401 });
  return Response.json({ leader: token.name, expiresAt: token.exp, ...(await rosterLists()) });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const token = readToken(body?.t, "roster");
  if (!token) return Response.json({ error: EXPIRED }, { status: 401 });

  try {
    const action = body?.action;
    let message = "";

    if (action === "add") {
      const name = String(body?.name ?? "").trim().slice(0, 40);
      if (!name) return Response.json({ error: "Type the full in-game name." }, { status: 400 });
      const existing = await findMember(name);
      if (existing?.active) {
        return Response.json({ error: `${existing.name} is already on the roster.` }, { status: 409 });
      }
      if (existing) {
        await setActive(existing.id, true);
        message = `${existing.name} is back (old history restored).`;
      } else {
        await addMember(name, `${token.name} (roster page)`);
        message = `${name} added.`;
      }
    } else if (action === "remove" || action === "restore") {
      const id = String(body?.memberId ?? "");
      const member = (await listMembers(true)).find((m) => m.id === id);
      if (!member) return Response.json({ error: "Member not found." }, { status: 404 });
      await setActive(member.id, action === "restore");
      message = action === "remove"
        ? `${member.name} removed. Their points this week still count; they drop off next week.`
        : `${member.name} is back.`;
    } else if (action === "nickname-add" || action === "nickname-remove") {
      const id = String(body?.memberId ?? "");
      const nickname = String(body?.nickname ?? "").trim().slice(0, 40);
      const member = (await listMembers(true)).find((m) => m.id === id);
      if (!member) return Response.json({ error: "Member not found." }, { status: 404 });
      if (!nickname) return Response.json({ error: "Type a nickname." }, { status: 400 });

      if (action === "nickname-remove") {
        await removeNickname(member.id, nickname);
        message = `Removed "${nickname}" from ${member.name}.`;
      } else {
        const result = await addNickname(member.id, nickname);
        if (!result.ok) {
          const why = result.reason === "taken" ? `"${nickname}" already belongs to ${result.owner.name}.`
            : result.reason === "already" ? `${member.name} already goes by "${nickname}".`
            : "That nickname has no letters or numbers.";
          return Response.json({ error: why }, { status: 409 });
        }
        message = `${member.name} can now be found as "${result.key}".`;
      }
    } else {
      return Response.json({ error: "Unknown action." }, { status: 400 });
    }

    after(refreshLiveBoards);
    return Response.json({ message, ...(await rosterLists()) });
  } catch (err) {
    console.error("roster", err);
    return Response.json({ error: "Couldn't change the roster. Try again." }, { status: 500 });
  }
}

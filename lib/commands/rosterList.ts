/**
 * /members (leadership, private): the roster as a compact card.
 * Names sorted A–Z (capitals and accents ignored), grouped under letter headers
 * with a count, about 25 names per page, ◀ ▶ to flip.
 * Button id: rosterlist:<page>
 */
import { listMembers, type Member } from "../roster";
import { normalize } from "../names";
import { reply, isLeader, row, text, divider, container, escapeMd, replyV2, updateV2, type V2 } from "../discord";

const PER_PAGE = 25;
const CARD_COLOR = 0x5865f2;

/** "A"–"Z", "#" for names starting with a digit, "Other" for other alphabets. */
function letterOf(m: Member): string {
  const first = normalize(m.name).charAt(0).toUpperCase(); // 𝔍𝔰𝔥𝔱𝔞𝔯 → I, Érebus → E
  if (/[A-Z]/.test(first)) return first;
  if (/[0-9]/.test(first)) return "#";
  return "Other";
}

type Group = { letter: string; members: Member[] };

function groups(members: Member[]): Group[] {
  const sorted = [...members].sort((a, b) => normalize(a.name).localeCompare(normalize(b.name)));
  const map = new Map<string, Member[]>();
  for (const m of sorted) {
    const l = letterOf(m);
    if (!map.has(l)) map.set(l, []);
    map.get(l)!.push(m);
  }
  const order = (l: string) => (l === "#" ? -1 : l === "Other" ? 99 : l.charCodeAt(0));
  return [...map].map(([letter, members]) => ({ letter, members })).sort((a, b) => order(a.letter) - order(b.letter));
}

/** Whole letters per page, about PER_PAGE names each (a letter is never split). */
function pages(all: Group[]): Group[][] {
  const out: Group[][] = [];
  let page: Group[] = [];
  let count = 0;
  for (const g of all) {
    if (count > 0 && count + g.members.length > PER_PAGE) {
      out.push(page);
      page = [];
      count = 0;
    }
    page.push(g);
    count += g.members.length;
  }
  if (page.length) out.push(page);
  return out;
}

const entry = (m: Member) =>
  escapeMd(m.name) + (m.nicknames.length ? ` *(${m.nicknames.map(escapeMd).join(", ")})*` : "");

async function buildRosterList(page: number): Promise<V2 | null> {
  const members = await listMembers();
  if (members.length === 0) return null;
  const all = pages(groups(members));
  const p = Math.min(Math.max(page, 0), all.length - 1);
  const shown = all[p];
  const range = shown.length > 1 ? `${shown[0].letter}–${shown[shown.length - 1].letter}` : shown[0].letter;

  return {
    components: [container(CARD_COLOR, [
      text(`## 👥 Roster · ${members.length} members`),
      divider(),
      ...shown.map((g) => text(`**${g.letter}** · ${g.members.length}\n${g.members.map(entry).join("  ·  ")}`)),
      divider(),
      text(`-# Page ${p + 1}/${all.length} · ${range} · nicknames in *(italics)* · edit with /roster-manage`),
      ...(all.length > 1
        ? [row(
            { type: 2, style: 2, label: "◀ Prev", custom_id: `rosterlist:${p - 1}`, disabled: p === 0 },
            { type: 2, style: 2, label: "Next ▶", custom_id: `rosterlist:${p + 1}`, disabled: p === all.length - 1 },
          )]
        : []),
    ])],
  };
}

export async function handleRosterList(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can see the roster list.");
  const card = await buildRosterList(0);
  if (!card) return reply("The roster is empty. Add people with /roster-manage.");
  return replyV2(card, true); // only the leader who asked sees it
}

export async function handleRosterListButton(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can do that.");
  const page = Number(String(interaction.data.custom_id).split(":")[1]) || 0;
  const card = await buildRosterList(page);
  return card ? updateV2(card) : reply("The roster is empty.");
}

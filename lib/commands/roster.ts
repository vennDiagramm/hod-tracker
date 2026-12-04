/**
 * /roster add <name>  and  /roster list
 */
import { reply, isLeader, whoIs } from "../discord";
import { addMember, listMembers } from "../roster";

export async function handleRoster(interaction: any) {
  if (!isLeader(interaction)) {
    return reply("🔒 Only leadership can manage the roster.");
  }

  const sub = interaction.data.options[0]; // which subcommand: add / list
  const opt = (name: string) =>
    sub.options?.find((o: any) => o.name === name)?.value;

  switch (sub.name) {
    case "add": {
      const name = String(opt("name")).trim();
      const result = await addMember(name, whoIs(interaction));
      if (!result.ok) {
        const archived = result.existing.active ? "" : " (archived)";
        return reply(`⚠️ **${result.existing.name}** is already on the roster${archived}.`);
      }
      return reply(`✅ Added **${name}** to the roster.`);
    }

    case "list": {
      const list = await listMembers();
      if (list.length === 0) return reply("The roster is empty. Add someone with `/roster add`.");
      const lines = list.map((m, i) => {
        const nicks = m.nicknames.length ? ` *(${m.nicknames.join(", ")})*` : "";
        return `${i + 1}. ${m.name}${nicks}`;
      });
      return reply(`**Roster (${list.length})**\n${lines.join("\n")}`);
    }
  }

  return reply("Unknown roster command.");
}
/**
 * /roster add | list | nickname  (+ autocomplete for member names)
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, isLeader, whoIs } from "../discord";
import { addMember, listMembers, resolveMember, addNickname } from "../roster";
import { rankCandidates } from "../match";

export async function handleRoster(interaction: any) {
  if (!isLeader(interaction)) {
    return reply("🔒 Only leadership can manage the roster.");
  }

  const sub = interaction.data.options[0];
  const opt = (name: string) => sub.options?.find((o: any) => o.name === name)?.value;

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

    case "nickname": {
      const member = await resolveMember(String(opt("member")));
      if (!member) return reply("❓ I couldn't find that member. Pick one from the suggestions as you type.");

      const nickname = String(opt("nickname")).trim();
      const result = await addNickname(member.id, nickname);
      if (!result.ok) {
        if (result.reason === "taken") return reply(`⚠️ "${nickname}" already belongs to **${result.owner.name}**.`);
        if (result.reason === "already") return reply(`ℹ️ **${member.name}** already answers to "${nickname}".`);
        return reply("⚠️ A nickname needs at least one letter or number.");
      }
      return reply(`✅ **${member.name}** can now be found as **${nickname}**.`);
    }
  }

  return reply("Unknown roster command.");
}

/** Suggests roster members while a leader types in a "member" box. */
export async function handleRosterAutocomplete(interaction: any) {
  const sub = interaction.data.options[0];
  const focused = sub.options?.find((o: any) => o.focused);

  let choices: { name: string; value: string }[] = [];
  if (focused && isLeader(interaction)) {
    const members = await listMembers();
    const typed = String(focused.value ?? "");
    const picks = typed
      ? rankCandidates(typed, members, 25).map((c) => c.member)
      : members.slice(0, 25); // nothing typed yet: first 25 alphabetically

    choices = picks.map((m) => ({
      name: (m.nicknames.length ? `${m.name} (${m.nicknames.join(", ")})` : m.name).slice(0, 100),
      value: `id:${m.id}`, // exact pick, no guessing needed
    }));
  }

  return Response.json({
    type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT,
    data: { choices },
  });
}
/**
 * Small helpers shared by all commands.
 */
import { InteractionResponseType } from "discord-interactions";

/** Sends a reply. Ephemeral = only the person who used the command sees it. */
export function reply(content: string, ephemeral = true) {
  return Response.json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content, flags: ephemeral ? 64 : 0 },
  });
}

/** Leadership = has the leader role OR is on the developer list. */
export function isLeader(interaction: any): boolean {
  const roles: string[] = interaction.member?.roles ?? [];
  const userId: string | undefined = interaction.member?.user?.id;
  const devIds = (process.env.DISCORD_DEV_USER_IDS ?? "")
    .split(",").map((s) => s.trim()).filter(Boolean);

  return (
    roles.includes(process.env.DISCORD_LEADER_ROLE_ID ?? "") ||
    (!!userId && devIds.includes(userId))
  );
}

/** The name to record in "loggedBy" / "addedBy". */
export function whoIs(interaction: any): string {
  const m = interaction.member;
  return m?.nick ?? m?.user?.global_name ?? m?.user?.username ?? "unknown";
}
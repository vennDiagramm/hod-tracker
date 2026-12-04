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

/** Leadership = has any leader role (one per server) OR is on the developer list. */
export function isLeader(interaction: any): boolean {
  const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  const roles: string[] = interaction.member?.roles ?? [];
  const userId: string | undefined = interaction.member?.user?.id;
  const leaderRoles = list(process.env.DISCORD_LEADER_ROLE_IDS ?? process.env.DISCORD_LEADER_ROLE_ID);
  const devIds = list(process.env.DISCORD_DEV_USER_IDS);

  return roles.some((r) => leaderRoles.includes(r)) || (!!userId && devIds.includes(userId));
}

/** The name to record in "loggedBy" / "addedBy". */
export function whoIs(interaction: any): string {
  const m = interaction.member;
  return m?.nick ?? m?.user?.global_name ?? m?.user?.username ?? "unknown";
}

/** A clickable button. Styles: 1 = blue, 2 = grey, 3 = green, 4 = red. */
export function button(label: string, customId: string, style: 1 | 2 | 3 | 4 = 2) {
  // Discord limits: label 80 chars, custom_id 100 chars (IGNs are short enough).
  return { type: 2, style, label: label.slice(0, 80), custom_id: customId };
}

/** A private reply with one row of up to 5 buttons. */
export function replyWithButtons(content: string, buttons: object[]) {
  return Response.json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content, flags: 64, components: [{ type: 1, components: buttons.slice(0, 5) }] },
  });
}

/** Edits the message a button was on, and removes its buttons. */
export function update(content: string) {
  return Response.json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { content, components: [] },
  });
}

/** A message body: text + optional button rows. */
export type Msg = { content: string; components?: object[] };

/** One row of up to 5 buttons. */
export function row(...buttons: object[]) {
  return { type: 1, components: buttons.slice(0, 5) };
}

/** Private reply with a full message body. */
export function replyMsg(msg: Msg) {
  return Response.json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content: msg.content, components: msg.components ?? [], flags: 64 },
  });
}

/** Edit the message a button was on (buttons replaced by msg.components, or removed). */
export function updateMsg(msg: Msg) {
  return Response.json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { content: msg.content, components: msg.components ?? [] },
  });
}
/** Escapes Discord markdown so names like "I||usioN" or "Dr~FLASH~" show as typed. */
export const escapeMd = (s: string) => s.replace(/[\*_~|`>]/g, "\$&");

/** A message made of embeds (cards) + optional buttons. */
export type Card = { embeds: object[]; components?: object[] };

/** Sends a card. Public by default; ephemeral = only the user sees it. */
export function replyCard(card: Card, ephemeral = false) {
  return Response.json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { embeds: card.embeds, components: card.components ?? [], flags: ephemeral ? 64 : 0 },
  });
}

/** Redraws the card a button was on. */
export function updateCard(card: Card) {
  return Response.json({
    type: InteractionResponseType.UPDATE_MESSAGE,
    data: { embeds: card.embeds, components: card.components ?? [] },
  });
}

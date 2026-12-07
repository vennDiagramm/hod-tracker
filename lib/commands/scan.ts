/**
 * /scan (leadership only): replies privately with a link to the upload page,
 * where any number of AD and Cheese Trap screenshots can be read at once.
 */
import { reply, isLeader, whoIs, replyMsg, row } from "../discord";
import { makeToken, siteUrl, LINK_MINUTES } from "../scan/token";

export function handleScan(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Only leadership can upload screenshots.");

  const uid: string = interaction.member?.user?.id ?? interaction.user?.id ?? "";
  let url: string;
  try {
    url = `${siteUrl()}/scan?t=${makeToken(uid, whoIs(interaction))}`;
  } catch (err) {
    console.error("scan link", err);
    return reply("⚠️ The upload page isn't set up yet (SCAN_SECRET or APP_URL is missing).");
  }

  return replyMsg({
    content:
      `📸 **Upload screenshots**\n` +
      `Drop in Alliance Duel and Cheese Trap screenshots, check the names, then save.\n` +
      `-# This link is only for you and stops working in ${LINK_MINUTES} minutes. Don't share it.`,
    components: [row({ type: 2, style: 5, label: "Open upload page", url })], // style 5 = link button
  });
}

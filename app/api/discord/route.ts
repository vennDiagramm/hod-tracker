// libs for Discord interactions
import { verifyKey, InteractionType, InteractionResponseType } from "discord-interactions";
import { handleRosterManage, handleDev, handleRosterAutocomplete, handleRosterButton } from "@/lib/commands/roster";
import { handleRosterList } from "@/lib/commands/rosterList";
import { handleGrade } from "@/lib/commands/grade";
import { handleHelp } from "@/lib/commands/help";
import { handleElixirForm } from "@/lib/commands/elixirForm";
import { handleSb, handleSbButton, handleAdGuide, handleAdDaily, handleAdOpponent } from "@/lib/commands/gameCards";
import { handleAd, handleAdAutocomplete, handleAdButton } from "@/lib/commands/ad";
import { handleLeaderboard, handleLeaderboardImage, handleLeaderboardLive, handleBoardButton, handleLeaderboardButton, handleLeaderboardAutocomplete } from "@/lib/commands/leaderboard";
import { refreshLiveBoards } from "@/lib/liveboard";
import { after } from "next/server";
import { handleCheese, handleElixir, handleEventAutocomplete } from "@/lib/commands/events";
import { handleScan } from "@/lib/commands/scan";
import { handleRosterListButton } from "@/lib/commands/rosterList";
import { handleKvk, handleKvkForm } from "@/lib/commands/kvk";
import { handleBonus } from "@/lib/commands/bonus";
import { handleRemind } from "@/lib/commands/remind";
import {
  handleCaravan, handleCaravanAdmin, handleCaravanAutocomplete, handleCaravanComponent, handleCaravanModal,
  handleShopDay, handleShopDraftButton, handleShopForm,
} from "@/lib/commands/shopForm";

// Run this function in Singapore, next to the Firestore database.
export const preferredRegion = "sin1";

/**
 * Handles every request Discord sends: verifies the signature,
 * then routes by interaction type (command / autocomplete / button) and name.
 */
export async function POST(req: Request) {
  // 1. Prove the request really came from Discord.
  const signature = req.headers.get("x-signature-ed25519") ?? "";
  const timestamp = req.headers.get("x-signature-timestamp") ?? "";
  const body = await req.text(); // must be the raw text, not parsed JSON

  const valid = await verifyKey(body, signature, timestamp, process.env.DISCORD_PUBLIC_KEY!);
  if (!valid) return new Response("Bad signature", { status: 401 });

  const interaction = JSON.parse(body);
  const type = interaction.type;
  const name: string | undefined = interaction.data?.name;
  const customId: string = interaction.data?.custom_id ?? "";

  // 2. Discord's "are you there?" check.
  if (type === InteractionType.PING) {
    return Response.json({ type: InteractionResponseType.PONG });
  }

  // 3. Autocomplete: suggestions while someone types.
  if (type === InteractionType.APPLICATION_COMMAND_AUTOCOMPLETE) {
    if (name === "dev" || name === "bonus") return handleRosterAutocomplete(interaction);
    if (name === "caravan" || name === "caravan-admin") return handleCaravanAutocomplete(interaction);
    if (name === "ad") return handleAdAutocomplete(interaction);
    if (name === "leaderboards") return handleLeaderboardAutocomplete(interaction);
    if (name === "cheese" || name === "elixir") return handleEventAutocomplete(interaction);
  }

  // Anything that can change scores or the roster: redraw the live boards once the reply is sent.
  const changes =
    (type === InteractionType.APPLICATION_COMMAND && ["ad", "cheese", "dev", "bonus"].includes(name ?? "")) ||
    (type === InteractionType.MESSAGE_COMPONENT && /^(ad|roster):|^cv:(ok|okpay):|^shopday:/.test(customId)) ||
    (type === InteractionType.MODAL_SUBMIT && /^(elixir|kvk):|^cvpayer:|^shop:sell$/.test(customId));
  if (changes) after(refreshLiveBoards);

  // 4. Slash commands.
  if (type === InteractionType.APPLICATION_COMMAND) {
    if (name === "grade") return handleGrade();
    if (name === "help") return handleHelp(interaction);
    if (name === "sb") return handleSb();
    if (name === "ad-guide") return handleAdGuide();
    if (name === "ad-daily") return handleAdDaily(interaction);
    if (name === "ad-opponent") return handleAdOpponent(interaction);
    if (name === "roster-manage") return handleRosterManage(interaction);
    if (name === "members") return handleRosterList(interaction);
    if (name === "dev") return handleDev(interaction);
    if (name === "ad") return handleAd(interaction);
    if (name === "leaderboards") return handleLeaderboardImage(interaction);
    if (name === "leaderboards-live") return handleLeaderboardLive(interaction);
    if (name?.startsWith("leaderboards")) return handleLeaderboard(interaction);
    if (name === "cheese") return handleCheese(interaction);
    if (name === "elixir") return handleElixir(interaction);
    if (name === "scan") return handleScan(interaction);
    if (name === "kvk") return handleKvk(interaction);
    if (name === "bonus") return handleBonus(interaction);
    if (name === "remind") return handleRemind(interaction);
    if (name === "caravan") return handleCaravan(interaction);
    if (name === "caravan-admin") return handleCaravanAdmin(interaction);
  }

  // 5. Button clicks: the custom_id prefix says which feature owns the button.
  if (type === InteractionType.MESSAGE_COMPONENT) {
    if (customId.startsWith("rosterlist:")) return handleRosterListButton(interaction);
    if (customId.startsWith("roster:")) return handleRosterButton(interaction);
    if (customId.startsWith("ad:")) return handleAdButton(interaction);
    if (customId.startsWith("lb:")) return handleLeaderboardButton(interaction);
    if (customId.startsWith("bd:")) return handleBoardButton(interaction);
    if (customId.startsWith("sb:")) return handleSbButton(interaction);
    if (customId.startsWith("shopdraft:")) return handleShopDraftButton(interaction);
    if (customId.startsWith("shopday:")) return handleShopDay(interaction);
    if (customId.startsWith("cv:")) return handleCaravanComponent(interaction);
  }

  // 6. Submitted pop-up forms.
  if (type === InteractionType.MODAL_SUBMIT) {
    if (customId.startsWith("elixir:")) return handleElixirForm(interaction);
    if (customId.startsWith("kvk:")) return handleKvkForm(interaction);
    if (customId.startsWith("shop:")) return handleShopForm(interaction);
    if (customId.startsWith("cvdecline:") || customId.startsWith("cvpayer:")) return handleCaravanModal(interaction);
  }

  // 7. Anything else.
  return new Response("Unknown interaction", { status: 400 });
}


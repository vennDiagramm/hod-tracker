// libs for Discord interactions
import { verifyKey, InteractionType, InteractionResponseType } from "discord-interactions";
import { tierOf, gradeOf, GRADE_EMOJI } from "@/lib/scoring";
import { handleRoster, handleRosterAutocomplete, handleRosterButton } from "@/lib/commands/roster";
import { handleAd, handleAdAutocomplete, handleAdButton } from "@/lib/commands/ad";
import { handleLeaderboard, handleLeaderboardImage, handleLeaderboardLive, handleBoardButton, handleLeaderboardButton, handleLeaderboardAutocomplete } from "@/lib/commands/leaderboard";
import { refreshLiveBoards } from "@/lib/liveboard";
import { after } from "next/server";
import { handleCheese, handleElixir, handleEventAutocomplete } from "@/lib/commands/events";
import { handleScan } from "@/lib/commands/scan";
import { handleRosterListButton } from "@/lib/commands/rosterList";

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
    if (name === "roster") return handleRosterAutocomplete(interaction);
    if (name === "ad") return handleAdAutocomplete(interaction);
    if (name === "leaderboards-archive" || name === "leaderboards") return handleLeaderboardAutocomplete(interaction);
    if (name === "cheese" || name === "elixir") return handleEventAutocomplete(interaction);
  }

  // Anything that can change scores or the roster: redraw the live boards once the reply is sent.
  const changes =
    (type === InteractionType.APPLICATION_COMMAND && ["ad", "cheese", "elixir", "roster"].includes(name ?? "")) ||
    (type === InteractionType.MESSAGE_COMPONENT && /^(ad|roster):/.test(customId));
  if (changes) after(refreshLiveBoards);

  // 4. Slash commands.
  if (type === InteractionType.APPLICATION_COMMAND) {
    if (name === "grade") return handleGrade(interaction);
    if (name === "roster") return handleRoster(interaction);
    if (name === "ad") return handleAd(interaction);
    if (name === "leaderboards") return handleLeaderboardImage(interaction);
    if (name === "leaderboards-live") return handleLeaderboardLive(interaction);
    if (name?.startsWith("leaderboards")) return handleLeaderboard(interaction);
    if (name === "cheese") return handleCheese(interaction);
    if (name === "elixir") return handleElixir(interaction);
    if (name === "scan") return handleScan(interaction);
  }

  // 5. Button clicks: the custom_id prefix says which feature owns the button.
  if (type === InteractionType.MESSAGE_COMPONENT) {
    if (customId.startsWith("rosterlist:")) return handleRosterListButton(interaction);
    if (customId.startsWith("roster:")) return handleRosterButton(interaction);
    if (customId.startsWith("ad:")) return handleAdButton(interaction);
    if (customId.startsWith("lb:")) return handleLeaderboardButton(interaction);
    if (customId.startsWith("bd:")) return handleBoardButton(interaction);
  }

  // 6. Anything else.
  return new Response("Unknown interaction", { status: 400 });
}

/** /grade: show tier, grade and points for a score. */
function handleGrade(interaction: any) {
  const score: number = interaction.data.options[0].value;
  const tier = tierOf(score);
  const { grade, points } = gradeOf(tier);
  const tierText = tier === 0 ? "below T1" : `T${tier}`;
  return Response.json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { content: `${GRADE_EMOJI[grade]} **${grade}** · ${tierText} · ${points} pts` },
  });
}
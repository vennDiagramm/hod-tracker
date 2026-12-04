// libs for Discord interactions
import { verifyKey, InteractionType, InteractionResponseType } from "discord-interactions";
import { tierOf, gradeOf, GRADE_EMOJI } from "@/lib/scoring";
import { handleRoster, handleRosterAutocomplete, handleRosterButton } from "@/lib/commands/roster";

 /** 
  * Handles POST requests to the Discord API endpoint. 
  * Verifies the request signature and processes interaction commands.
  * */
export async function POST(req: Request) {

  // 1. Prove the request really came from Discord.
  const signature = req.headers.get("x-signature-ed25519") ?? "";
  const timestamp = req.headers.get("x-signature-timestamp") ?? "";
  const body = await req.text(); // must be the raw text, not parsed JSON

  // Verify the request signature using Discord's public key.
  const valid = await verifyKey(body, signature, timestamp, process.env.DISCORD_PUBLIC_KEY!);
  if (!valid) return new Response("Bad signature", { status: 401 });

  // Parse the request body as JSON.
  const interaction = JSON.parse(body);

  // 2. Discord's "are you there?" check.
  if (interaction.type === InteractionType.PING) {
    return Response.json({ type: InteractionResponseType.PONG });
  }

  // Autocomplete: Discord asking for suggestions while someone types.
  if (interaction.type === InteractionType.APPLICATION_COMMAND_AUTOCOMPLETE && interaction.data.name === "roster") {
    return handleRosterAutocomplete(interaction);
  }

  // Button clicks: custom_id tells us which feature the button belongs to.
  if (interaction.type === InteractionType.MESSAGE_COMPONENT && interaction.data.custom_id.startsWith("roster:")) {
    return handleRosterButton(interaction);
  }

  // 3. The /grade command.
  if (interaction.type === InteractionType.APPLICATION_COMMAND && interaction.data.name === "grade") {
    const score: number = interaction.data.options[0].value;
    const tier = tierOf(score);
    const { grade, points } = gradeOf(tier);
    const tierText = tier === 0 ? "below T1" : `T${tier}`;

    // returns a JSON response to Discord with the grade information.
    return Response.json({
      type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
      data: { content: `${GRADE_EMOJI[grade]} **${grade}** · ${tierText} · ${points} pts` },
    });
  }

  // 4. The /roster commands.
  if (interaction.type === InteractionType.APPLICATION_COMMAND && interaction.data.name === "roster") {
    return handleRoster(interaction);
  }

  // 5. If the command is not recognized, return an error response.
  return new Response("Unknown command", { status: 400 });
}
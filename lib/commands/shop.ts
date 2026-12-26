/**
 * Caravan seat shop (developer only, under /dev):
 *   /dev price  item cost      change a price in Dragon Points (starts at the guide's: 400 / 1,000 / 1,400)
 *   /dev buy    member item    take the price from their balance (refused if they can't afford it)
 *   /dev unbuy  member         take back their latest purchase (a mistake or a refund)
 *   /dev balance member        their earned, spent and balance
 */
import { reply, escapeMd, whoIs } from "../discord";
import { resolveMember } from "../roster";
import { ITEMS, buy, getBalances, getPrices, isItem, listPurchases, setPrice, trackedWeeks, undoLastPurchase } from "../dragonPoints";
import { weekStandings } from "../standings";
import { setBookingDays } from "../caravanDays";
import { weekNumber, mondayOf } from "../time";

export async function handleShop(interaction: any) {
  const sub = interaction.data.options?.[0];
  const opt = (name: string) => sub?.options?.find((o: any) => o.name === name)?.value;

  if (sub?.name === "caravan-days") {
    const days = Number(opt("days")) === 14 ? 14 : 7;
    await setBookingDays(days);
    return reply(`📅 Caravan days can now be booked **${days} days** ahead.`);
  }

  if (sub?.name === "price") {
    const item = opt("item");
    const cost = Number(opt("cost"));
    if (!isItem(item)) return reply("❓ Pick Caravan VIP, Caravan Driver or Epic Pass.");
    if (!Number.isInteger(cost) || cost < 1) return reply("❓ The price must be a whole number above 0.");
    const before = (await getPrices())[item];
    await setPrice(item, cost, whoIs(interaction));
    return reply(`🏷️ **${ITEMS[item]}** now costs **${cost} DP**${typeof before === "number" ? ` (was ${before})` : ""}.`);
  }

  const member = await resolveMember(String(opt("member") ?? ""));
  if (!member) return reply("❓ I couldn't find that member. Pick one from the suggestions as you type.");
  const who = `**${escapeMd(member.name)}**`;

  if (sub?.name === "buy") {
    const item = opt("item");
    if (!isItem(item)) return reply("❓ Pick Caravan VIP, Caravan Driver or Epic Pass.");
    const result = await buy(member.id, item, whoIs(interaction));
    if (!result.ok && result.reason === "no-price") {
      return reply(`🏷️ **${ITEMS[item]}** has no price yet. Set it first: /dev price.`);
    }
    if (!result.ok) {
      return reply(`🚫 ${who} can't afford a **${ITEMS[item]}**: it costs ${result.cost} DP, they have ${result.balance} (short by ${result.cost - result.balance}).`);
    }
    return reply(`🛒 ${who} bought a **${ITEMS[item]}** for ${result.cost} DP · balance ${result.before} → **${result.after}**`);
  }

  if (sub?.name === "unbuy") {
    const undone = await undoLastPurchase(member.id);
    if (!undone) return reply(`ℹ️ ${who} hasn't bought anything.`);
    return reply(`↩️ Took back ${who}'s **${ITEMS[undone.item]}** (${undone.cost} DP returned).`);
  }

  if (sub?.name === "balance") {
    const b = (await getBalances()).find((x) => x.member.id === member.id);
    if (!b) return reply(`ℹ️ ${who} isn't an active member.`);
    // Week by week, so the math can be checked: W1 90 · W2 130 · W3 160 · spent 0 = 380
    const weeks = trackedWeeks();
    const perWeek = await Promise.all(weeks.map(async (w) =>
      (await weekStandings(w, false, "total")).find((s) => s.member.id === member.id)?.points ?? 0));
    const parts = weeks.map((w, i) => `W${weekNumber(mondayOf(w))} ${perWeek[i]}`).join(" · ");
    const bought = (await listPurchases()).filter((p) => p.memberId === member.id)
      .map((p) => `${ITEMS[p.item]} −${p.cost}`);
    return reply(
      `🐉 ${who} · #${b.rank} · **${b.balance} DP**\n` +
      `${parts} = earned ${b.earned}\n` +
      `spent ${b.spent}${bought.length ? ` (${bought.join(", ")})` : ""}`,
    );
  }

  return reply("Unknown shop command.");
}

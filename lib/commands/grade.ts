/**
 * /grade: a private info card on how points work (AD grades and tiers, Cheese, Elixir).
 * Numbers come from lib/scoring.ts and lib/points.ts, so the card never goes out of date.
 */
import { replyV2, text, divider, container } from "../discord";
import { TIERS, GRADE_EMOJI, GRADE_MIN_TIER, gradeOf } from "../scoring";
import { POINTS } from "../points";
import { shortAmount, formatAmount } from "../amount";

const CARD_COLOR = 0x5865f2;

export function handleGrade() {
  const grades = (["A", "B", "C"] as const).map((g) => {
    const tier = GRADE_MIN_TIER[g];
    return `${GRADE_EMOJI[g]} **${g}** · T${tier}+ · ${formatAmount(TIERS[tier - 1])}+ → **${gradeOf(tier).points} pts**`;
  });
  grades.push(`${GRADE_EMOJI.X} **X** · below T${GRADE_MIN_TIER.C} · under ${formatAmount(TIERS[GRADE_MIN_TIER.C - 1])} → **0 pts**`);
  const tiers = TIERS.map((t, i) => `T${i + 1} ${shortAmount(t)}`).join(" · ");
  const maxAd = gradeOf(GRADE_MIN_TIER.A).points * 6;

  return replyV2({
    components: [container(CARD_COLOR, [
      text("## 📊 How points work"),
      divider(),
      text(`**⚔️ Alliance Duel** · each day, Mon–Sat (KT)\n${grades.join("\n")}\n-# Tiers: ${tiers}\n-# Best week: ${maxAd} pts (A every day)`),
      divider(),
      text(
        `**🧀 Cheese Trap** · each run\n` +
        `Joined → **+${POINTS.cheeseJoined}**\n` +
        `Joined and reached max rewards → **+${POINTS.cheeseJoined + POINTS.cheeseMaxRewards}**`,
      ),
      divider(),
      text(
        `**🧪 Elixir Scramble** · Fridays (KT)\n` +
        `Joined, as Main or Sub → **+${POINTS.elixirJoined}**\n` +
        `Didn't show, excused or not joined → **0** (no penalty)`,
      ),
      divider(),
      text(
        `**🛡️ KvK**\n` +
        `Took part → **+${POINTS.kvkJoined}**\n` +
        `Reached the top 100 → **+${POINTS.kvkTop100}** more (**+${POINTS.kvkJoined + POINTS.kvkTop100}** in all)`,
      ),
      divider(),
      text(
        `**Weekly total** = Alliance Duel + Cheese Trap + Elixir Scramble + KvK + leaders' bonuses (never below 0)\n` +
        `**🐉 Dragon Points** = every weekly total since Week 1, minus what you spend:\n` +
        `Caravan VIP **400** · Caravan Driver **1,000** · Epic Pass (driver + pick your VIP) **1,400**\n` +
        `-# See them with /leaderboards (pick Dragon Points in the points box)`,
      ),
    ])],
  }, true);
}

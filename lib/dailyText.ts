/**
 * The Dragon Goddess's daily Alliance Duel message, posted at every reset with that
 * day's pictures. The same every week; only the opponents change, and those are
 * added with /ad-opponent (KvK on Sunday, Alliance Duel on Monday).
 * Edit the text here when the alliance changes it.
 */
export type PostDay = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

export const POST_DAYS: PostDay[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Weekday of a KT date (0 = Sunday) → its key. */
export const postDayOf = (weekday: number): PostDay => POST_DAYS[weekday];

export const DAILY_TEXT: Record<PostDay, string> = {
  sun: "🐉 SUNDAY | AD DAY 0: PREPARATION DAY! 🌱\n\nHello my little dragons! A new AD week is coming, and smart dragons know that preparation is half the battle!\n\n🌾 GATHERING DAY\nSend your troops to gather resources on the map. Wood, food and other resources — everything counts!\n\n⏰ IMPORTANT: Make sure your gathering marches RETURN RIGHT AFTER RESET. Timing is everything!\n\n🔥 Remember: today is about preparing, not spending. Save your resources for the right day and let's start this AD week strong!\n\nA clever dragon saves today to burn brighter tomorrow! 🐉💜\n\nXoxo,\nYour Dragon Goddess 🐉✨",
  mon: "🐉 MONDAY | AD DAY 1: RAVEN DAY! 🐦‍⬛\n\nHello, my little dragons! Today is all about our Raven rewards!\n\n🐦‍⬛ TODAY'S PRIORITIES:\n• Raven Fruit\n• Raven Essence\n• Falcon Quests\n• Stamina\n• Open Epigraph Chests\n\n⚡ Use your stamina wisely and complete those Falcon Quests!\n\n🌾 GATHERING: Send troops to resource tiles, but make sure ALL marches return BEFORE RESET!\n\n🧪 Antitoxin is your LAST RESORT. Save it whenever possible!\n\nRemember: every resource has its day. Plan smart, save wisely and let's make this Monday count!\n\nXoxo,\nYour Dragon Goddess 🐉✨",
  tue: "🐉 TUESDAY | AD DAY 2: BUILDING DAY! 🏰🔥\n\nHello my little dragons! Time to build, upgrade and make our kingdoms stronger!\n\n🏗️ TODAY'S PRIORITIES:\n• Building Might\n• Building Speedups\n• Recruit Survivors\n\n🔥 EXTRA POINTS:\n• Send UR Covert Operations.\n• Dispatch UR Caravans.\n\n💡 Save your building speedups and resources for today! This is YOUR day to grow your kingdom and boost your AD score.\n\nRemember: smart dragons know WHEN to spend their resources!\n\nLet's build stronger kingdoms and an even stronger HoD!\n\nXoxo,\nYour Dragon Goddess 🐉✨",
  wed: "🐉 WEDNESDAY | AD DAY 3: RESEARCH DAY! 🔬🔥\n\nHello my little dragons! Today we're turning knowledge into power!\n\n🧪 TODAY'S PRIORITIES:\n• Research Might\n• Research Speedups\n• Study Scrolls\n• Raven Chests\n• Falcon Quests\n\n📚 Save your research speedups and resources for today! Every upgrade brings us closer to a stronger kingdom.\n\n🔥 Open those Raven Chests, complete your Falcon Quests and make every point count!\n\n💡 Remember: smart dragons plan ahead. Don't burn your resources before their scoring day!\n\nKnowledge is power, but dragons with good technology are even harder to defeat!\n\nXoxo,\nYour Dragon Goddess 🐉✨",
  thu: "🐉 THURSDAY | AD DAY 4: HERO DAY! 👑🔥\n\nHello, my little dragons! Today is all about making our heroes stronger!\n\n👑 TODAY'S PRIORITIES:\n• Recruit Heroes\n• UR Shards\n• SSR Shards\n• SR Shards\n• Skill Medals\n\n🧩 Save your shards and medals for today! Every upgrade brings us closer to a stronger team.\n\n🧪 Antitoxin is also an option, but keep it as your LAST RESORT!\n\n💡 Remember: don't waste valuable resources before their scoring day. Plan ahead and make every point count!\n\nLet's build legendary heroes and show everyone the power of HoD!\n\nXoxo,\nYour Dragon Goddess 🐉✨",
  fri: "🐉 FRIDAY | AD DAY 5: TROOP TRAINING DAY! ⚔️🔥\n\nHello, my little dragons! Time to grow our armies and prepare for battle!\n\n🛡️ TODAY'S PRIORITIES:\n• Train Soldiers\n• Training Speedups\n• Falcon Quests\n\n⚡ Use your saved training speedups and keep those training queues busy!\n\n🔥 EXTRA POINTS:\nBuilding and Research Might can help if you still need points, but save those speedups for their own scoring days whenever possible!\n\n💡 Remember: a strong army doesn't happen overnight. Plan ahead, train smart and make every point count!\n\nLet's fill those barracks and get HoD ready for battle!\n\nXoxo,\nYour Dragon Goddess 🐉✨",
  sat: "🐉 SATURDAY | AD DAY 6: RAID THE ENEMY! ⚔️🔥\n\nHello, my little dragons! Time to finish this AD week with a bang!\n\n🔥 TODAY'S PRIORITIES:\n• Healing Speedups\n• Send UR Covert Operations.\n• Dispatch UR Caravans.\n• Defeat enemy troops!\n\n⚔️ EXTRA POINTS:\nResearch, Building, Training and Universal Speedups. Save them for their own scoring days whenever possible!\n\n🐉 NEW ALLIANCE DUEL OPPONENT: Check the current opponent before raiding in INCURSION tab!\n\n💡 Scout before attacking, check hospital capacity and coordinate with your allies. Smart attacks mean better points and fewer losses!\n\n🔥 Every caravan counts, every operation matters and every soldier is valuable!\n\nLet's collect those points and show them the power of HoD!\n\nXoxo,\nYour Dragon Goddess 🐉✨",
};

/** Sunday: the week's KvK opponent, added under the message. */
export const kvkLine = (server: string) =>
  `⚔️ NEW KVK OPPONENT: SERVER #${server.replace(/^#/, "")}\nOur priority is to plunder their UR Caravans and steal their Covert Operations!`;

/** Monday: the week's Alliance Duel opponent, added above the message. */
export const duelLine = (name: string) => `⚔️ NEW ALLIANCE DUEL OPPONENT: ${name}`;

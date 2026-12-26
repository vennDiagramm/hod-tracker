/**
 * The caravan shop: spend Dragon Points on Caravan VIP, Driver or Epic Pass.
 *   /caravan request         (everyone) pop-up form → a ticket and a private receipt
 *   /caravan status          (everyone) your requests and your place in line
 *   /caravan cancel ticket   (everyone) only requests you made yourself
 *   /caravan-admin queue     (leadership) everyone waiting, with a "Review a request…" dropdown
 *   /caravan-admin review    (leadership) a card: Approve · Decline (reason) · Someone else pays
 *   /caravan-admin instant   (leadership) the same form: sold now if they can pay, else added to the line
 *   /caravan-admin schedule  (leadership) each run with who has the Driver and VIP seat
 *   /caravan-admin move      (leadership) change the day of any ticket, even an approved one
 * After the form comes a day dropdown (Any day, or a run with its seats). A taken seat can't be
 * picked: the bot offers the next free run, the same run next week, or cancel.
 * The line: whoever can pay right now first (ticket order), then those still short (ticket order).
 * Tickets never change (so "approve #2" always means the same request);
 * the place in line is what moves up when someone ahead is done.
 * Ids: shop:request (form) · shopdraft:<yes|no>:<id> · cv:<pick|ok|no|payer|okpay>:<ticket>[:<payer>]
 *      cvdecline:<ticket> · cvpayer:<ticket> (small forms from the review card)
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, isLeader, escapeMd, whoIs, replyWithButtons, button, update } from "../discord";
import { listMembers, type Member } from "../roster";
import { getBalances, getPrices, ITEMS, isItem, type Item } from "../dragonPoints";
import {
  addDays, dayLabel, getBookingDays, isPast, nextFreeDay, runHour, seatHolders, seatText, takenFor, upcomingDays,
} from "../caravanDays";

/** "Wed Dec 30 · 16:00 KT", "any day · 16:00 KT" or "any day". */
const whenText = (r: { day?: string; time?: number }) =>
  r.day ? dayLabel(r.day) : r.time ? `any day · ${r.time}:00 KT` : "any day";
import { sendDm } from "../reminders";
import {
  approveRequest, canAfford, closeRequest, createRequest, getRequest, lineUp, listRequests, payersFor,
  approvedRequests, getDraft, saveDraft, setRequestDay, takeDraft, type Draft, type Pays, type ShopRequest,
} from "../shopRequests";
import { rankCandidates } from "../match";
import { formValues, matchNames } from "./elixirForm";

const userOf = (interaction: any) => interaction.member?.user ?? interaction.user;
const dp = (n: number) => `${n.toLocaleString("en-US")} DP`;
const ago = (ms: number) => `<t:${Math.floor(ms / 1000)}:R>`;

/**
 * One name typed in a form box →
 *   member   a clear match
 *   suggest  a close guess, to ask "Did you mean …?"
 *   problem  nothing close, or more than one name
 */
function matchOne(text: string, members: Member[]): { member?: Member; suggest?: Member; problem?: string } {
  const { found, unclear } = matchNames(text, members);
  if (found.length === 1 && !unclear.length) return { member: found[0] };
  if (found.length > 1) return { problem: `"${escapeMd(text)}" looks like more than one name. Type just one.` };
  const [best] = rankCandidates(text, members, 1);
  if (best && best.score >= 60) return { suggest: best.member };
  return { problem: `I couldn't find "${escapeMd(text)}" on the roster. Check the spelling and try again.` };
}

function describe(r: ShopRequest, name: (id: string) => string): string {
  const who = r.partnerId ? `${escapeMd(name(r.buyerId))} + ${escapeMd(name(r.partnerId))} (VIP)` : escapeMd(name(r.buyerId));
  const pay = payersFor(r).map((p) => `${escapeMd(name(p.memberId))} ${dp(p.cost)}`).join(" · ");
  const when = ` · 📅 ${whenText(r)}${r.day && r.status === "pending" && isPast(r.day) ? " ⏰ day passed" : ""}`;
  return `${ITEMS[r.item]} · ${who}${when}\n-# ticket #${r.n} · pays: ${pay}${r.note ? ` · 📝 ${escapeMd(r.note)}` : ""} · by ${escapeMd(r.byName)} ${ago(r.at)}`;
}

// ---- The form ---------------------------------------------------------------------

/** The form: "request" (members, goes in the line) or "sell" (leaders, points come off right away). */
async function openForm(mode: "request" | "sell" = "request") {
  const prices = await getPrices();
  const label = (text: string, description: string, component: object) => ({ type: 18, label: text, description, component });
  return Response.json({
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: `shop:${mode}`,
      title: mode === "sell" ? "Caravan: instant (leaders)" : "Caravan shop",
      components: [
        label("Name", "Your in-game name, or the member you're buying for.", {
          type: 4, custom_id: "name", style: 1, required: true, max_length: 40, placeholder: "e.g. venゼ囗",
        }),
        label("Package", "What do you want?", {
          type: 3, custom_id: "item", required: true, min_values: 1, max_values: 1,
          options: (Object.keys(ITEMS) as Item[]).map((i) => ({ label: `${ITEMS[i]} · ${dp(prices[i] ?? 0)}`.slice(0, 100), value: i })),
        }),
        label("Partner (Epic Pass only)", "The VIP you pick. Leave empty for VIP or Driver.", {
          type: 4, custom_id: "partner", style: 1, required: false, max_length: 40,
        }),
        label("Who pays? (Epic Pass only)", "Leave empty: the buyer pays everything.", {
          type: 3, custom_id: "pays", required: false, min_values: 0, max_values: 1,
          options: [
            { label: "We split (half each)", value: "split" },
            { label: "Partner pays everything", value: "partner" },
          ],
        }),
        label("Time", "Pick one, then the date comes next. Leave empty: any time.", {
          type: 3, custom_id: "time", required: false, min_values: 0, max_values: 1,
          options: [
            { label: "16:00 KT", value: "16", description: "Mon · Wed · Fri · Sun" },
            { label: "21:00 KT", value: "21", description: "Tue · Thu · Sat" },
          ],
        }),
      ],
    },
  });
}

/** The submitted form: check it, then save it, or first ask "Did you mean …?". */
export async function handleShopForm(interaction: any) {
  const instant = String(interaction.data.custom_id) === "shop:sell";
  if (instant && !isLeader(interaction)) return reply("🔒 Leadership only.");
  const v = formValues(interaction);
  const item = v.item;
  if (!isItem(item)) return reply("❓ Pick a package.");
  const partnerText = (v.partner ?? "").trim();
  const pays: Pays = v.pays === "split" || v.pays === "partner" ? v.pays : "buyer";

  if (item !== "epic" && partnerText) {
    return reply("❌ A partner only goes with the **Epic Pass**. Pick Epic Pass, or leave the partner box empty. Nothing was saved.");
  }
  if (item !== "epic" && pays !== "buyer") {
    return reply("❌ \"Who pays\" only goes with the **Epic Pass**. Nothing was saved.");
  }
  if (pays !== "buyer" && !partnerText) {
    return reply("❌ \"We split\" and \"Partner pays\" need a partner (the VIP). Nothing was saved.");
  }

  const members = await listMembers();
  const buyer = matchOne(v.name ?? "", members);
  if (buyer.problem) return reply(`❌ ${buyer.problem} Nothing was saved.`);
  const partner = partnerText ? matchOne(partnerText, members) : null;
  if (partner?.problem) return reply(`❌ Partner: ${partner.problem} Nothing was saved.`);

  const buyerM = (buyer.member ?? buyer.suggest)!;
  const partnerM = partner ? (partner.member ?? partner.suggest)! : undefined;
  if (partnerM && partnerM.id === buyerM.id) return reply("❌ The partner has to be someone else. Nothing was saved.");

  const user = userOf(interaction);
  const draft: Draft = {
    by: user.id,
    byName: user.global_name ?? user.username ?? "?",
    buyerId: buyerM.id,
    ...(partnerM ? { partnerId: partnerM.id } : {}),
    pays,
    item,
    note: "",
    ...(v.time === "16" || v.time === "21" ? { time: Number(v.time) } : {}),
    ...(instant ? { instant: true } : {}),
  };

  const id = await saveDraft(draft);

  // A name was only a close guess: ask before going on.
  if (buyer.suggest || partner?.suggest) {
    const asks = [
      ...(buyer.suggest ? [`**${escapeMd(buyer.suggest.name)}** for "${escapeMd(v.name ?? "")}"`] : []),
      ...(partner?.suggest ? [`**${escapeMd(partner.suggest.name)}** for "${escapeMd(partnerText)}" (partner)`] : []),
    ];
    return replyWithButtons(`❓ Did you mean ${asks.join(" and ")}?`, [
      button("Yes, that's right", `shopdraft:yes:${id}`, 3),
      button("No", `shopdraft:no:${id}`, 4),
    ]);
  }

  // Next: which day (a form holds only 5 boxes, so the day is asked right after it).
  return Response.json({
    type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE,
    data: { ...(await dayPicker(id, draft.item, draft.time)), flags: 64 },
  });
}

/** "📅 Which date?": Any day + the bookable runs (at the picked time), each showing its seats. */
async function dayPicker(draftId: string, item: Item, time?: number, note = ""): Promise<{ content: string; components: object[] }> {
  const [count, approved] = await Promise.all([getBookingDays(), approvedRequests()]);
  const days = upcomingDays(count).filter((d) => !time || runHour(d) === time);
  const at = time ? `${time}:00 KT runs` : "runs are 16:00 KT (Mon/Wed/Fri/Sun) and 21:00 KT (Tue/Thu/Sat)";
  return {
    content: `${note ? `${note}\n` : ""}📅 **Which date?** ${ITEMS[item]} · ${at}. Nothing is saved until you pick.`,
    components: [
      {
        type: 1,
        components: [{
          type: 3, custom_id: `shopday:${draftId}`, placeholder: "Pick a day…",
          options: [
            { label: time ? `Any day at ${time}:00 KT` : "Any day", value: "any", description: "No preference: leaders pick" },
            ...days.map((d) => ({
              label: `${dayLabel(d)}${takenFor(item, d, approved).length ? " · ⚠️ taken" : ""}`.slice(0, 100),
              value: d,
              description: seatText(d, approved),
            })),
          ].slice(0, 25),
        }],
      },
      { type: 1, components: [button("Cancel", `shopday:${draftId}:cancel`, 4)] },
    ],
  };
}

/** The day dropdown, and the buttons under "that seat is taken". */
export async function handleShopDay(interaction: any) {
  const [, id, fromButton] = String(interaction.data.custom_id).split(":");
  const value: string = interaction.data.values?.[0] ?? fromButton;
  const user = userOf(interaction);
  const draft = await getDraft(id);
  if (!draft) return update("ℹ️ That was already answered.");
  if (draft.by !== user.id) return update("🔒 Only whoever filled the form can answer.");
  if (draft.instant && !isLeader(interaction)) return update("🔒 Leadership only.");

  if (value === "cancel") {
    await takeDraft(id);
    return update("↩️ Cancelled. Nothing was saved.");
  }
  if (value === "pick") return updateWith(await dayPicker(id, draft.item, draft.time));

  const day = value === "any" ? undefined : value;
  if (day) {
    const approved = await approvedRequests();
    const taken = takenFor(draft.item, day, approved);
    if (taken.length) {
      // The seat is booked: offer the next free run, the same run next week, or cancel.
      const seats = taken.map((t) => (t === "vip" ? "VIP" : "Driver")).join(" and ");
      const free = nextFreeDay(draft.item, day, approved, Date.now(), undefined, draft.time); // stays at their time
      const week = addDays(day, 7);
      const weekFree = !takenFor(draft.item, week, approved).length;
      return updateWith({
        content: `⚠️ The ${seats} seat on **${dayLabel(day)}** is already taken. Pick another run:`,
        components: [{
          type: 1,
          components: [
            ...(free ? [button(dayLabel(free), `shopday:${id}:${free}`, 3)] : []),
            ...(weekFree && week !== free ? [button(`${dayLabel(week)} (next week)`, `shopday:${id}:${week}`, 1)] : []),
            button("Other day…", `shopday:${id}:pick`, 2),
            button("Cancel", `shopday:${id}:cancel`, 4),
          ],
        }],
      });
    }
  }

  const used = await takeDraft(id);
  if (!used) return update("ℹ️ That was already answered.");
  const { at: _at, ...rest } = used;
  void _at;
  const withDay: Draft = { ...rest, ...(day ? { day } : {}) };
  const members = await listMembers();
  return update(await (withDay.instant ? sellNow(withDay, members) : finishRequest(withDay, members)));
}


/** The Yes / No buttons under "Did you mean …?". */
export async function handleShopDraftButton(interaction: any) {
  const [, answer, id] = String(interaction.data.custom_id).split(":");
  const user = userOf(interaction);
  const draft = await getDraft(id);
  if (!draft) return update("ℹ️ That was already answered.");
  if (draft.by !== user.id) return update("🔒 Only whoever filled the form can answer.");
  if (answer !== "yes") {
    await takeDraft(id);
    return update("↩️ Nothing was saved. Run /caravan request again and check the spelling.");
  }
  if (draft.instant && !isLeader(interaction)) return update("🔒 Leadership only.");
  return updateWith(await dayPicker(id, draft.item, draft.time));
}

/** Saves the request and writes the receipt. */
async function finishRequest(draft: Draft, members: Member[]): Promise<string> {
  const { instant: _i, ...request } = draft;
  void _i;
  const r = await createRequest(request);
  const { line: queue, balanceOf } = await lineUp();
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const lines = [
    `🧾 **Receipt** · you're **${ordinal(placeOf(queue, r.n))} in line** · ticket #${r.n}`,
    `**${ITEMS[r.item]}** · ${dp(r.cost)} · 📅 ${whenText(r)}`,
    `For: **${escapeMd(name(r.buyerId))}**${r.partnerId ? ` · VIP: **${escapeMd(name(r.partnerId))}**` : ""}`,
    ...payersFor(r).map((p) => {
      const bal = balanceOf(p.memberId);
      const ok = bal >= p.cost;
      return `${ok ? "✅" : "⚠️"} ${escapeMd(name(p.memberId))} pays ${dp(p.cost)} · has ${dp(bal)}${ok ? ` → ${dp(bal - p.cost)} after` : ` (short by ${dp(p.cost - bal)})`}`;
    }),
    ...(r.note ? [`📝 ${escapeMd(r.note)}`] : []),
    `Whoever can pay is served first, in ticket order. Nothing is taken until a leader approves. /caravan status shows your place.`,
    `-# Changed your mind? /caravan cancel ticket: ${r.n}`,
  ];
  return lines.join("\n");
}

// ---- Commands ---------------------------------------------------------------------

/**
 * Leaders' instant form: a player asked a leader directly.
 *   Everyone can pay → sold right away (a ticket approved on the spot, so it shows in history).
 *   Someone is short  → it joins the line as a normal request, and the receipt says so.
 */
async function sellNow(draft: Draft, members: Member[]): Promise<string> {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const { instant: _i, ...request } = draft;
  void _i;
  const cost = (await getPrices())[request.item] ?? 0;
  const balances = await getBalances();
  const balanceOf = (id: string) => balances.find((b) => b.member.id === id)?.balance ?? 0;
  const short = payersFor({ ...request, cost }).filter((p) => balanceOf(p.memberId) < p.cost);
  if (short.length) {
    const r = await createRequest(request);
    const { line } = await lineUp();
    return [
      `🧾 **Added to the line** · **${ordinal(placeOf(line, r.n))} in line** · ticket #${r.n}`,
      `**${ITEMS[r.item]}** · ${dp(r.cost)} · 📅 ${whenText(r)}`,
      `For: **${escapeMd(name(r.buyerId))}**${r.partnerId ? ` · VIP: **${escapeMd(name(r.partnerId))}**` : ""}`,
      ...short.map((p) => `⚠️ ${escapeMd(name(p.memberId))} can't afford it yet: needs ${dp(p.cost)}, has ${dp(balanceOf(p.memberId))} (short by ${dp(p.cost - balanceOf(p.memberId))})`),
      ...(r.note ? [`📝 ${escapeMd(r.note)}`] : []),
      `Nothing was taken. It moves up by itself once they have enough; approve it from /caravan-admin queue.`,
    ].join("\n");
  }
  const r = await createRequest(request);
  const res = await approveRequest(r.n, request.byName, undefined);
  if (!res.ok) return "❓ Something changed while selling. Check /caravan-admin queue.";
  const paid = res.payers.map((p) => `${escapeMd(name(p.memberId))} ${dp(p.before)} → **${dp(p.after)}**`).join(" · ");
  return [
    `🧾 **Sold** · ticket #${r.n}`,
    `**${ITEMS[r.item]}** · ${dp(r.cost)} · 📅 ${whenText(r)}`,
    `For: **${escapeMd(name(r.buyerId))}**${r.partnerId ? ` · VIP: **${escapeMd(name(r.partnerId))}**` : ""}`,
    paid,
    ...(r.note ? [`📝 ${escapeMd(r.note)}`] : []),
  ].join("\n");
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const ICON = { pending: "⏳", approved: "✅", declined: "❌", cancelled: "↩️" } as const;

/** Place in line (1 = next) for a waiting request, from the queue. */
const placeOf = (queue: ShopRequest[], n: number) => queue.findIndex((q) => q.n === n) + 1;

// ---- /caravan (everyone) ------------------------------------------------------------

export async function handleCaravan(interaction: any) {
  const sub = interaction.data.options?.[0];
  const opt = (n: string) => sub?.options?.find((o: any) => o.name === n)?.value;
  const user = userOf(interaction);

  if (sub?.name === "request") return openForm();

  const [members, all, { line: queue }] = await Promise.all([listMembers(true), listRequests(), lineUp()]);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";

  if (sub?.name === "status") {
    const mine = all.filter((r) => r.by === user.id).slice(-10).reverse();
    if (!mine.length) return reply("No requests yet. Make one with /caravan request.");
    return reply(`🧾 **Your caravan requests**\n${mine.map((r) => {
      const where = r.status === "pending" ? `**${ordinal(placeOf(queue, r.n))} in line**` : r.status;
      return `${ICON[r.status]} ${where} · ${describe(r, name)}${r.reason ? `\n-# reason: ${escapeMd(r.reason)}` : ""}`;
    }).join("\n")}`.slice(0, 1990));
  }

  if (sub?.name === "cancel") {
    const r = await getRequest(Number(opt("ticket")));
    if (!r || r.status !== "pending") return reply("❓ No waiting request with that ticket.");
    if (r.by !== user.id) return reply("🔒 You can only cancel requests you made yourself.");
    await closeRequest(r.n, "cancelled", whoIs(interaction));
    return reply(`↩️ Cancelled ticket #${r.n} · ${ITEMS[r.item]} for ${escapeMd(name(r.buyerId))}.`);
  }

  return reply("Unknown caravan command.");
}

// ---- /caravan-admin (leadership) ----------------------------------------------------

/** The review card: details, balances and the Approve / Decline / Other payer buttons. */
async function reviewCard(n: number, note = ""): Promise<{ content: string; components: object[] }> {
  const [r, members, { line: queue, balanceOf }, approved] = await Promise.all([getRequest(n), listMembers(true), lineUp(), approvedRequests()]);
  if (!r) return { content: "❓ No request with that ticket.", components: [] };
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  if (r.status !== "pending") return { content: `${ICON[r.status]} Ticket #${r.n} was already ${r.status}.`, components: [] };

  const pays = payersFor(r).map((p) => {
    const bal = balanceOf(p.memberId);
    return `${bal >= p.cost ? "🟢" : "🔴"} ${escapeMd(name(p.memberId))} pays ${dp(p.cost)} · has ${dp(bal)}${bal >= p.cost ? ` → ${dp(bal - p.cost)}` : ` (short by ${dp(p.cost - bal)})`}`;
  });
  const content = [
    ...(note ? [note, ""] : []),
    `🛒 **${ordinal(placeOf(queue, r.n))} in line** · ticket #${r.n}`,
    `**${ITEMS[r.item]}** · ${dp(r.cost)}`,
    `📅 ${whenText(r)}${r.day && isPast(r.day) ? " · ⏰ day passed: change the day or decline" : ""}`,
    ...(r.day && takenFor(r.item, r.day, approved, r.n).length ? ["⚠️ That seat is already booked that day: change the day before approving."] : []),
    `For: **${escapeMd(name(r.buyerId))}**${r.partnerId ? ` · VIP: **${escapeMd(name(r.partnerId))}**` : ""}`,
    ...pays,
    ...(r.note ? [`📝 ${escapeMd(r.note)}`] : []),
    `-# asked by ${escapeMd(r.byName)} ${ago(r.at)}`,
  ].join("\n");
  return {
    content,
    components: [{
      type: 1,
      components: [
        button("Approve", `cv:ok:${r.n}`, 3),
        button("Decline", `cv:no:${r.n}`, 4),
        button("Someone else pays", `cv:payer:${r.n}`, 2),
        button("Change day", `cv:day:${r.n}`, 1),
      ],
    }],
  };
}

/** Leaders' day picker for one ticket (waiting or already approved). */
async function leaderDayPicker(n: number, note = ""): Promise<{ content: string; components: object[] }> {
  const [r, count, approved, members] = await Promise.all([getRequest(n), getBookingDays(), approvedRequests(), listMembers(true)]);
  if (!r) return { content: "❓ No request with that ticket.", components: [] };
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const days = upcomingDays(Math.max(count, 14));
  return {
    content: `${note ? `${note}\n` : ""}📅 **Change day** · ticket #${r.n} · ${ITEMS[r.item]} for **${escapeMd(name(r.buyerId))}** · now: ${whenText(r)}`,
    components: [
      { type: 1, components: [{
        type: 3, custom_id: `cv:setday:${r.n}`, placeholder: "Pick the new day…",
        options: [
          { label: "Any day", value: "any" },
          ...days.map((d) => ({
            label: `${dayLabel(d)}${takenFor(r.item, d, approved, r.n).length ? " · ⚠️ taken" : ""}`.slice(0, 100),
            value: d,
            description: seatText(d, approved.filter((a) => a.n !== r.n)),
          })),
        ].slice(0, 25),
      }] },
      ...(r.status === "pending" ? [{ type: 1, components: [button("Back", `cv:pick:${r.n}`, 2)] }] : []),
    ],
  };
}

/** The schedule: every bookable run with who has the Driver and VIP seat. */
async function scheduleMessage(): Promise<{ content: string; components: object[] }> {
  const [count, approved, members, { line }] = await Promise.all([getBookingDays(), approvedRequests(), listMembers(true), lineUp()]);
  const name = (id: string) => escapeMd(members.find((m) => m.id === id)?.name ?? "?");
  const lines = upcomingDays(count).map((d) => {
    const h = seatHolders(d, approved);
    const driver = h.driver ? `**${name(h.driver.buyerId)}**` : "free";
    const vip = !h.vip ? "free"
      : h.vip.item === "epic" ? (h.vip.partnerId ? `**${name(h.vip.partnerId)}**` : `${name(h.vip.buyerId)}'s pick`)
      : `**${name(h.vip.buyerId)}**`;
    const waiting = line.filter((r) => r.day === d)
      .map((r) => `${name(r.buyerId)} (${r.item === "epic" ? "Epic" : r.item === "vip" ? "VIP" : "Driver"})`);
    return `**${dayLabel(d)}** · 🚗 ${driver} · 👑 ${vip}${waiting.length ? `\n-# ⏳ waiting: ${waiting.join(", ")}` : ""}`;
  });
  const anyDay = line.filter((r) => !r.day).length;
  return {
    content: `🗓️ **Caravan schedule** (next ${count} days)\n${lines.join("\n")}${anyDay ? `\n-# ${anyDay} waiting request(s) for any day: /caravan-admin queue` : ""}`.slice(0, 1990),
    components: [],
  };
}

/** The queue, with a dropdown to open any request's review card. */
async function queueMessage(): Promise<{ content: string; components: object[] }> {
  const [{ line: queue, balanceOf }, members] = await Promise.all([lineUp(), listMembers(true)]);
  if (!queue.length) return { content: "🛒 Nobody is waiting.", components: [] };
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const lines = queue.map((r, i) => {
    const can = canAfford(r, balanceOf);
    return `**${ordinal(i + 1)}** ${can ? "🟢" : "🔴"} ${describe(r, name)}`;
  });
  return {
    content: `🛒 **Caravan queue** (🟢 can pay now, first · 🔴 short, wait behind)\n${lines.join("\n")}`.slice(0, 1990),
    components: [{
      type: 1,
      components: [{
        type: 3, custom_id: "cv:pick", placeholder: "Review a request…",
        options: queue.slice(0, 25).map((r, i) => ({
          label: `${ordinal(i + 1)} · ${ITEMS[r.item]} · ${name(r.buyerId)}`.slice(0, 100),
          value: String(r.n),
          description: `ticket #${r.n}`,
        })),
      }],
    }],
  };
}

export async function handleCaravanAdmin(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Leadership only.");
  const sub = interaction.data.options?.[0];
  const opt = (n: string) => sub?.options?.find((o: any) => o.name === n)?.value;
  if (sub?.name === "instant") return openForm("sell");
  const msg =
    sub?.name === "review" ? await reviewCard(Number(opt("ticket")))
    : sub?.name === "move" ? await leaderDayPicker(Number(opt("ticket")))
    : sub?.name === "schedule" ? await scheduleMessage()
    : await queueMessage();
  return Response.json({ type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE, data: { ...msg, flags: 64 } });
}

const updateWith = (msg: { content: string; components: object[] }) =>
  Response.json({ type: InteractionResponseType.UPDATE_MESSAGE, data: msg });

/** Approves and tells the requester; the card turns into the result. */
async function doApprove(interaction: any, n: number, payer?: string) {
  const [members, current, approved] = await Promise.all([listMembers(true), getRequest(n), approvedRequests()]);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  if (current?.day && takenFor(current.item, current.day, approved, n).length) {
    return updateWith(await leaderDayPicker(n, `⚠️ Not approved: that seat on **${dayLabel(current.day)}** was booked meanwhile. Pick another day, then approve.`));
  }
  const res = await approveRequest(n, whoIs(interaction), payer);
  if (!res.ok && res.reason === "short") {
    const why = res.short.map((p) => `${escapeMd(name(p.memberId))} needs ${dp(p.cost)}, has ${dp(p.balance)}`).join(" · ");
    return updateWith(await reviewCard(n, `🚫 Not approved: ${why}. Nothing was taken.`));
  }
  if (!res.ok) return updateWith(await reviewCard(n));
  const r = res.request;
  const paid = res.payers.map((p) => `${escapeMd(name(p.memberId))} ${dp(p.before)} → **${dp(p.after)}**`).join(" · ");
  try {
    await sendDm(r.by, `✅ Your caravan request (ticket #${r.n}, ${ITEMS[r.item]} for ${name(r.buyerId)}, ${whenText(r)}) was approved.\n${paid}`);
  } catch { /* DMs off: the leader still sees the result */ }
  return updateWith({ content: `✅ Approved ticket #${r.n} · ${ITEMS[r.item]} for **${escapeMd(name(r.buyerId))}** · 📅 ${whenText(r)}\n${paid}`, components: [] });
}

/** Buttons, the queue dropdown and the two small forms (decline reason, other payer). */
export async function handleCaravanComponent(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Leadership only.");
  const [, action, nText, extra] = String(interaction.data.custom_id).split(":");

  if (action === "day") return updateWith(await leaderDayPicker(Number(nText)));
  if (action === "setday") {
    const n = Number(nText);
    const value = String(interaction.data.values?.[0] ?? "any");
    const r = await getRequest(n);
    if (!r) return update("❓ No request with that ticket.");
    if (value !== "any" && takenFor(r.item, value, await approvedRequests(), n).length) {
      return updateWith(await leaderDayPicker(n, `⚠️ That seat on **${dayLabel(value)}** is taken. Pick another day.`));
    }
    await setRequestDay(n, value === "any" ? null : value);
    const label = value === "any" ? "any day" : dayLabel(value);
    if (r.status === "pending") return updateWith(await reviewCard(n, `📅 Moved to **${label}**.`));
    return update(`📅 Ticket #${n} (${ITEMS[r.item]}) is now on **${label}**.`);
  }

  const n = Number(interaction.data.values?.[0] ?? nText); // dropdown pick, or the ticket in the button id

  if (action === "pick") return updateWith(await reviewCard(n));
  if (action === "ok") return doApprove(interaction, n);
  if (action === "okpay") return doApprove(interaction, n, extra);

  const label = (text: string, description: string, component: object) => ({ type: 18, label: text, description, component });
  if (action === "no") {
    return Response.json({ type: InteractionResponseType.MODAL, data: {
      custom_id: `cvdecline:${n}`, title: `Decline ticket #${n}`,
      components: [label("Reason (optional)", "They get it by DM.", { type: 4, custom_id: "reason", style: 2, required: false, max_length: 120 })],
    } });
  }
  if (action === "payer") {
    return Response.json({ type: InteractionResponseType.MODAL, data: {
      custom_id: `cvpayer:${n}`, title: `Who pays ticket #${n}?`,
      components: [label("Payer", "This member pays the whole price.", { type: 4, custom_id: "payer", style: 1, required: true, max_length: 40 })],
    } });
  }
  return reply("Unknown button.");
}

/** The decline-reason and other-payer forms, submitted from the review card. */
export async function handleCaravanModal(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Leadership only.");
  const [kind, nText] = String(interaction.data.custom_id).split(":");
  const n = Number(nText);
  const v = formValues(interaction);

  if (kind === "cvdecline") {
    const reason = (v.reason ?? "").trim().slice(0, 120);
    const r = await closeRequest(n, "declined", whoIs(interaction), reason);
    if (!r) return updateWith(await reviewCard(n));
    const members = await listMembers(true);
    const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
    try {
      await sendDm(r.by, `❌ Your caravan request (ticket #${r.n}, ${ITEMS[r.item]} for ${name(r.buyerId)}, ${whenText(r)}) was declined.${reason ? `\nReason: ${reason}` : ""}`);
    } catch { /* DMs off */ }
    return updateWith({ content: `❌ Declined ticket #${r.n} · ${ITEMS[r.item]} for **${escapeMd(name(r.buyerId))}**${reason ? ` · ${escapeMd(reason)}` : ""}`, components: [] });
  }

  // cvpayer: find the payer, or ask "Did you mean …?"
  const m = matchOne(v.payer ?? "", await listMembers());
  if (m.member) return doApprove(interaction, n, m.member.id);
  if (m.suggest) {
    return updateWith({
      content: `❓ Did you mean **${escapeMd(m.suggest.name)}** for "${escapeMd(v.payer ?? "")}"? They'd pay the whole ticket #${n}.`,
      components: [{ type: 1, components: [
        button("Yes, approve", `cv:okpay:${n}:${m.suggest.id}`, 3),
        button("No, back", `cv:pick:${n}`, 2),
      ] }],
    });
  }
  return updateWith(await reviewCard(n, `❌ ${m.problem}`));
}

/** Suggestions for "ticket": your own waiting requests (cancel), or all of them (leaders' review). */
export async function handleCaravanAutocomplete(interaction: any) {
  const sub = interaction.data.options?.[0];
  const focused = sub?.options?.find((o: any) => o.focused);
  const user = userOf(interaction);
  const admin = interaction.data.name === "caravan-admin";
  if (admin && !isLeader(interaction)) {
    return Response.json({ type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT, data: { choices: [] } });
  }
  const [{ line: queue }, members] = await Promise.all([lineUp(), listMembers(true)]);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const typed = String(focused?.value ?? "");
  const matches = (r: ShopRequest) =>
    !typed || String(r.n).startsWith(typed.replace("#", "")) || name(r.buyerId).toLowerCase().includes(typed.toLowerCase());

  // move: approved bookings still to come (or with no day), newest first, then the waiting ones
  if (sub?.name === "move") {
    const booked = (await approvedRequests()).filter((r) => !r.day || !isPast(r.day)).reverse();
    const choices = [...booked, ...queue].filter(matches).slice(0, 25).map((r) => ({
      name: `${r.status === "approved" ? "✅" : "⏳"} ${ITEMS[r.item]} · ${name(r.buyerId)} · ${whenText(r)} · ticket #${r.n}`.slice(0, 100),
      value: r.n,
    }));
    return Response.json({ type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT, data: { choices } });
  }

  const choices = queue
    .map((r, i) => ({ r, place: i + 1 }))
    .filter(({ r }) => admin || r.by === user.id)
    .filter(({ r }) => matches(r))
    .slice(0, 25)
    .map(({ r, place }) => ({ name: `${ordinal(place)} in line · ${ITEMS[r.item]} · ${name(r.buyerId)} · ticket #${r.n}`.slice(0, 100), value: r.n }));
  return Response.json({ type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT, data: { choices } });
}

/**
 * The caravan shop: spend Dragon Points on Caravan VIP, Driver or Epic Pass.
 *   /caravan request         (everyone) pop-up form → a ticket and a private receipt
 *   /caravan status          (everyone) your requests and your place in line
 *   /caravan cancel ticket   (everyone) only requests you made yourself
 *   /caravan-admin queue     (leadership) everyone waiting, with a "Review a request…" dropdown
 *   /caravan-admin review    (leadership) a card: Approve · Decline (reason) · Someone else pays
 *   /caravan-admin instant   (leadership) the same form: sold now if they can pay, else added to the line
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
import { sendDm } from "../reminders";
import {
  approveRequest, canAfford, closeRequest, createRequest, getRequest, lineUp, listRequests, payersFor,
  saveDraft, takeDraft, type Draft, type Pays, type ShopRequest,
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
  return `${ITEMS[r.item]} · ${who}\n-# ticket #${r.n} · pays: ${pay}${r.note ? ` · 📝 ${escapeMd(r.note)}` : ""} · by ${escapeMd(r.byName)} ${ago(r.at)}`;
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
        label("Note for leaders", "Optional, e.g. \"my partner pays\".", {
          type: 4, custom_id: "note", style: 2, required: false, max_length: 200,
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
    note: (v.note ?? "").trim(),
    ...(instant ? { instant: true } : {}),
  };

  // A name was only a close guess: ask before saving anything.
  if (buyer.suggest || partner?.suggest) {
    const asks = [
      ...(buyer.suggest ? [`**${escapeMd(buyer.suggest.name)}** for "${escapeMd(v.name ?? "")}"`] : []),
      ...(partner?.suggest ? [`**${escapeMd(partner.suggest.name)}** for "${escapeMd(partnerText)}" (partner)`] : []),
    ];
    const id = await saveDraft(draft);
    return replyWithButtons(`❓ Did you mean ${asks.join(" and ")}?`, [
      button("Yes, that's right", `shopdraft:yes:${id}`, 3),
      button("No", `shopdraft:no:${id}`, 4),
    ]);
  }

  return reply(await (draft.instant ? sellNow(draft, members) : finishRequest(draft, members)));
}

/** The Yes / No buttons under "Did you mean …?". */
export async function handleShopDraftButton(interaction: any) {
  const [, answer, id] = String(interaction.data.custom_id).split(":");
  const user = userOf(interaction);
  const draft = await takeDraft(id);
  if (!draft) return update("ℹ️ That was already answered.");
  if (draft.by !== user.id) return update("🔒 Only whoever filled the form can answer.");
  if (answer !== "yes") return update("↩️ Nothing was saved. Run /caravan request again and check the spelling.");
  const { at: _at, ...rest } = draft;
  void _at;
  if (rest.instant && !isLeader(interaction)) return update("🔒 Leadership only.");
  return update(await (rest.instant ? sellNow(rest, await listMembers()) : finishRequest(rest, await listMembers())));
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
    `**${ITEMS[r.item]}** · ${dp(r.cost)}`,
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
      `**${ITEMS[r.item]}** · ${dp(r.cost)}`,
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
    `**${ITEMS[r.item]}** · ${dp(r.cost)}`,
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
  const [r, members, { line: queue, balanceOf }] = await Promise.all([getRequest(n), listMembers(true), lineUp()]);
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
      ],
    }],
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
  const msg = sub?.name === "review" ? await reviewCard(Number(opt("ticket"))) : await queueMessage();
  return Response.json({ type: InteractionResponseType.CHANNEL_MESSAGE_WITH_SOURCE, data: { ...msg, flags: 64 } });
}

const updateWith = (msg: { content: string; components: object[] }) =>
  Response.json({ type: InteractionResponseType.UPDATE_MESSAGE, data: msg });

/** Approves and tells the requester; the card turns into the result. */
async function doApprove(interaction: any, n: number, payer?: string) {
  const members = await listMembers(true);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const res = await approveRequest(n, whoIs(interaction), payer);
  if (!res.ok && res.reason === "short") {
    const why = res.short.map((p) => `${escapeMd(name(p.memberId))} needs ${dp(p.cost)}, has ${dp(p.balance)}`).join(" · ");
    return updateWith(await reviewCard(n, `🚫 Not approved: ${why}. Nothing was taken.`));
  }
  if (!res.ok) return updateWith(await reviewCard(n));
  const r = res.request;
  const paid = res.payers.map((p) => `${escapeMd(name(p.memberId))} ${dp(p.before)} → **${dp(p.after)}**`).join(" · ");
  try {
    await sendDm(r.by, `✅ Your caravan request (ticket #${r.n}, ${ITEMS[r.item]} for ${name(r.buyerId)}) was approved.\n${paid}`);
  } catch { /* DMs off: the leader still sees the result */ }
  return updateWith({ content: `✅ Approved ticket #${r.n} · ${ITEMS[r.item]} for **${escapeMd(name(r.buyerId))}**\n${paid}`, components: [] });
}

/** Buttons, the queue dropdown and the two small forms (decline reason, other payer). */
export async function handleCaravanComponent(interaction: any) {
  if (!isLeader(interaction)) return reply("🔒 Leadership only.");
  const [, action, nText, extra] = String(interaction.data.custom_id).split(":");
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
      await sendDm(r.by, `❌ Your caravan request (ticket #${r.n}, ${ITEMS[r.item]} for ${name(r.buyerId)}) was declined.${reason ? `\nReason: ${reason}` : ""}`);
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
  const choices = queue
    .map((r, i) => ({ r, place: i + 1 }))
    .filter(({ r }) => admin || r.by === user.id)
    .filter(({ r }) => !typed || String(r.n).startsWith(typed.replace("#", "")) || name(r.buyerId).toLowerCase().includes(typed.toLowerCase()))
    .slice(0, 25)
    .map(({ r, place }) => ({ name: `${ordinal(place)} in line · ${ITEMS[r.item]} · ${name(r.buyerId)} · ticket #${r.n}`.slice(0, 100), value: r.n }));
  return Response.json({ type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT, data: { choices } });
}

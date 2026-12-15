/**
 * /shop: the caravan shop counter.
 *   request   (everyone)   pop-up form → a numbered request and a private receipt
 *   mine      (everyone)   your requests and where they stand
 *   cancel    (requester or leadership)
 *   queue     (leadership) everyone waiting, oldest first, with balances and notes
 *   approve   (leadership) points come off: buyer pays all, half each if split, or a payer you pick
 *   decline   (leadership) with a reason; the requester gets a DM
 * Form id: shop:request · "Did you mean …?" buttons: shopdraft:<yes|no>:<draft id>
 */
import { InteractionResponseType } from "discord-interactions";
import { reply, isLeader, escapeMd, whoIs, replyWithButtons, button, update } from "../discord";
import { listMembers, resolveMember, type Member } from "../roster";
import { getBalances, getPrices, ITEMS, isItem, type Item } from "../dragonPoints";
import { sendDm } from "../reminders";
import {
  approveRequest, closeRequest, createRequest, getRequest, listRequests, payersFor, pendingRequests,
  saveDraft, takeDraft, type Draft, type Pays, type ShopRequest,
} from "../shopRequests";
import { rankCandidates } from "../match";
import { formValues, matchNames } from "./elixirForm";
import { handleRosterAutocomplete } from "./roster";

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
  return `**#${r.n}** · ${ITEMS[r.item]} · ${who}\n-# pays: ${pay}${r.note ? ` · 📝 ${escapeMd(r.note)}` : ""} · by ${escapeMd(r.byName)} ${ago(r.at)}`;
}

// ---- The form ---------------------------------------------------------------------

async function openForm() {
  const prices = await getPrices();
  const label = (text: string, description: string, component: object) => ({ type: 18, label: text, description, component });
  return Response.json({
    type: InteractionResponseType.MODAL,
    data: {
      custom_id: "shop:request",
      title: "Caravan shop",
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

  return reply(await finishRequest(draft, members));
}

/** The Yes / No buttons under "Did you mean …?". */
export async function handleShopDraftButton(interaction: any) {
  const [, answer, id] = String(interaction.data.custom_id).split(":");
  const user = userOf(interaction);
  const draft = await takeDraft(id);
  if (!draft) return update("ℹ️ That was already answered.");
  if (draft.by !== user.id) return update("🔒 Only whoever filled the form can answer.");
  if (answer !== "yes") return update("↩️ Nothing was saved. Run /shop request again and check the spelling.");
  const { at: _at, ...rest } = draft;
  void _at;
  return update(await finishRequest(rest, await listMembers()));
}

/** Saves the request and writes the receipt. */
async function finishRequest(draft: Draft, members: Member[]): Promise<string> {
  const r = await createRequest(draft);
  const [balances, queue] = await Promise.all([getBalances(), pendingRequests()]);
  const balanceOf = (id: string) => balances.find((b) => b.member.id === id)?.balance ?? 0;
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const lines = [
    `🧾 **Receipt · request #${r.n}**`,
    `**${ITEMS[r.item]}** · ${dp(r.cost)}`,
    `For: **${escapeMd(name(r.buyerId))}**${r.partnerId ? ` · VIP: **${escapeMd(name(r.partnerId))}**` : ""}`,
    ...payersFor(r).map((p) => {
      const bal = balanceOf(p.memberId);
      const ok = bal >= p.cost;
      return `${ok ? "✅" : "⚠️"} ${escapeMd(name(p.memberId))} pays ${dp(p.cost)} · has ${dp(bal)}${ok ? ` → ${dp(bal - p.cost)} after` : ` (short by ${dp(p.cost - bal)})`}`;
    }),
    ...(r.note ? [`📝 ${escapeMd(r.note)}`] : []),
    `Place in line: **${queue.findIndex((q) => q.n === r.n) + 1}** of ${queue.length}. Leaders approve in order; nothing is taken until then.`,
    `-# Changed your mind? /shop cancel number: ${r.n}`,
  ];
  return lines.join("\n");
}

// ---- Commands ---------------------------------------------------------------------

export async function handleShopCommand(interaction: any) {
  const sub = interaction.data.options?.[0];
  const opt = (n: string) => sub?.options?.find((o: any) => o.name === n)?.value;
  const user = userOf(interaction);
  const leader = isLeader(interaction);

  if (sub?.name === "request") return openForm();

  const members = await listMembers(true);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";

  if (sub?.name === "mine") {
    const mine = (await listRequests()).filter((r) => r.by === user.id).slice(-10);
    if (!mine.length) return reply("No requests yet. Make one with /shop request.");
    const icon = { pending: "⏳", approved: "✅", declined: "❌", cancelled: "↩️" } as const;
    return reply(`🧾 **Your requests**\n${mine.map((r) =>
      `${icon[r.status]} ${describe(r, name)}${r.reason ? `\n-# reason: ${escapeMd(r.reason)}` : ""}`).join("\n")}`.slice(0, 1990));
  }

  if (sub?.name === "cancel") {
    const r = await getRequest(Number(opt("number")));
    if (!r || r.status !== "pending") return reply("❓ No waiting request with that number.");
    if (r.by !== user.id && !leader) return reply("🔒 Only whoever made the request (or leadership) can cancel it.");
    await closeRequest(r.n, "cancelled", whoIs(interaction));
    return reply(`↩️ Request **#${r.n}** (${ITEMS[r.item]} for ${escapeMd(name(r.buyerId))}) cancelled.`);
  }

  if (!leader) return reply("🔒 Only leadership can see the queue and approve.");

  if (sub?.name === "queue") {
    const [queue, balances] = await Promise.all([pendingRequests(), getBalances()]);
    if (!queue.length) return reply("🛒 Nobody is waiting.");
    const balanceOf = (id: string) => balances.find((b) => b.member.id === id)?.balance ?? 0;
    const lines = queue.map((r, i) => {
      const can = payersFor(r).every((p) => balanceOf(p.memberId) >= p.cost);
      const bal = payersFor(r).map((p) => `${escapeMd(name(p.memberId))} has ${dp(balanceOf(p.memberId))}`).join(", ");
      return `${i + 1}. ${can ? "🟢" : "🔴"} ${describe(r, name)}\n-# ${bal}`;
    });
    return reply(`🛒 **Caravan shop queue** (oldest first · 🟢 can afford · 🔴 short)\n${lines.join("\n")}\n-# /shop approve number · /shop decline number`.slice(0, 1990));
  }

  if (sub?.name === "approve") {
    let payer: string | undefined;
    if (opt("payer")) {
      const m = await resolveMember(String(opt("payer")));
      if (!m) return reply("❓ I couldn't find that payer. Pick one from the suggestions.");
      payer = m.id;
    }
    const res = await approveRequest(Number(opt("number")), whoIs(interaction), payer);
    if (!res.ok && res.reason === "missing") return reply("❓ No request with that number.");
    if (!res.ok && res.reason === "not-pending") return reply("ℹ️ That request was already handled.");
    if (!res.ok && res.reason === "short") {
      return reply(`🚫 Not enough Dragon Points:\n${res.short.map((p) =>
        `• ${escapeMd(name(p.memberId))} needs ${dp(p.cost)}, has ${dp(p.balance)} (short by ${dp(p.cost - p.balance)})`).join("\n")}\nNothing was taken. You can pick a different payer, or decline.`);
    }
    if (!res.ok) return reply("❓ Something went wrong.");
    const r = res.request;
    const paid = res.payers.map((p) => `${escapeMd(name(p.memberId))} ${dp(p.before)} → **${dp(p.after)}**`).join(" · ");
    try {
      await sendDm(r.by, `✅ Your caravan request **#${r.n}** (${ITEMS[r.item]} for ${name(r.buyerId)}) was approved.\n${paid}`);
    } catch { /* they may have DMs off: the leader's reply still says it */ }
    return reply(`✅ **#${r.n}** approved · ${ITEMS[r.item]} for **${escapeMd(name(r.buyerId))}**${r.partnerId ? ` + **${escapeMd(name(r.partnerId))}**` : ""}\n${paid}`);
  }

  if (sub?.name === "decline") {
    const reason = String(opt("reason") ?? "").trim().slice(0, 120);
    const r = await closeRequest(Number(opt("number")), "declined", whoIs(interaction), reason);
    if (!r) return reply("❓ No waiting request with that number.");
    try {
      await sendDm(r.by, `❌ Your caravan request **#${r.n}** (${ITEMS[r.item]} for ${name(r.buyerId)}) was declined.${reason ? `\nReason: ${reason}` : ""}`);
    } catch { /* DMs off */ }
    return reply(`❌ **#${r.n}** declined${reason ? ` · ${escapeMd(reason)}` : ""}.`);
  }

  return reply("Unknown shop command.");
}

/** Suggestions: waiting requests for "number", roster names for "payer". */
export async function handleShopAutocomplete(interaction: any) {
  const sub = interaction.data.options?.[0];
  const focused = sub?.options?.find((o: any) => o.focused);
  if (focused?.name === "payer") return handleRosterAutocomplete(interaction);

  const user = userOf(interaction);
  const leader = isLeader(interaction);
  const [queue, members] = await Promise.all([pendingRequests(), listMembers(true)]);
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "?";
  const typed = String(focused?.value ?? "");
  const choices = queue
    .filter((r) => leader || r.by === user.id)
    .filter((r) => !typed || String(r.n).startsWith(typed.replace("#", "")) || name(r.buyerId).toLowerCase().includes(typed.toLowerCase()))
    .slice(0, 25)
    .map((r) => ({ name: `#${r.n} · ${ITEMS[r.item]} · ${name(r.buyerId)}`.slice(0, 100), value: r.n }));
  return Response.json({ type: InteractionResponseType.APPLICATION_COMMAND_AUTOCOMPLETE_RESULT, data: { choices } });
}

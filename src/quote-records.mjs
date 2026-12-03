import { calculatePrice, currencyScale, formatMoney, isCurrency, numeric, quoteAmount, readEstimate } from "./quote-model.mjs";

export const MAX_COSTS = 8;
export const costLabels = {
  once: ["یک‌باره", "One-time"],
  monthly: ["ماهانه", "Monthly"],
  usage: ["بر اساس مصرف", "Usage-based"],
  client: ["مشتری", "Client"],
  advisor: ["مشاور", "Consultant"],
};

export const outcomes = {
  pending: ["در انتظار", "Pending"],
  accepted: ["پذیرفته‌شده", "Accepted"],
  declined: ["ردشده", "Declined"],
  no_response: ["بی‌پاسخ", "No response"],
};

export const emptyCost = currency => ({ title: "", amount: "", currency, frequency: "once", payer: "client" });

export function readCosts(costs) {
  if (!Array.isArray(costs) || costs.length > MAX_COSTS) return null;
  const rows = [];
  for (const cost of costs) {
    const { title, amount, frequency, payer, currency } = cost;
    if (!title.trim() && !amount.trim()) continue;
    if (!title.trim() || title.trim().length > 100 || !["once", "monthly", "usage"].includes(frequency) ||
        !["client", "advisor"].includes(payer) || !isCurrency(currency)) return null;
    const value = amount.trim() ? quoteAmount(amount, { scale: currencyScale(currency) }) : null;
    if (amount.trim() && value === null) return null;
    rows.push({ title: title.trim(), amount: value, currency, frequency, payer });
  }
  return rows;
}

export function costText(costs) {
  return costs.map(({ title, amount, frequency, payer, currency }) =>
    `${title} — ${amount === null ? "مبلغ وابسته به مصرف یا توافق" : formatMoney(amount, currency)}؛ ${costLabels[frequency][0]}؛ پرداخت توسط ${costLabels[payer][0]}`);
}

export function quoteSnapshot(draft, recipient = "") {
  const price = calculatePrice(draft.rows, draft.currency, draft.rate);
  const amount = quoteAmount(draft.amount, price);
  const costs = readCosts(draft.costs);
  const message = draft.message.trim();
  const subject = draft.subject.trim();
  if (draft.stale || !amount || !costs || !subject || !message || [...message].length > 5000) return null;
  return {
    subject, recipient: recipient.trim(), message, amount, currency: draft.currency,
    exchange_rate: draft.currency === "USD" ? 1 : numeric(draft.rate),
    rate_source: draft.currency === "USD" ? "usd" : draft.rateSource ?? (draft.rateDate ? "frankfurter" : "manual"),
    rate_date: draft.rateDate,
    rate_observed_at: draft.rateObservedAt ?? null,
    min_hours: price.minHours, max_hours: price.maxHours,
    rows: readEstimate(draft.rows),
    costs,
    terms: Object.fromEntries(["timeline", "revisions", "validUntil", "assumptions", "exclusions"]
      .map(key => [key, draft[key]])),
  };
}

export function compareEffort(actual, min, max, changed) {
  if (actual === null) return "";
  if (changed) return "changed";
  if (actual < min) return "below";
  return actual > max ? "above" : "within";
}

export function createQuoteVersionStore(client) {
  const table = () => client.from("mym_quote_versions");
  const columns = "id,channel,created_at,payload,status,actual_hours,scope_changed,revision";
  async function data(query) {
    const { data, error } = await query.abortSignal(AbortSignal.timeout(8000));
    if (error) throw error;
    return data;
  }
  return {
    list: request => data((request ? table().select(columns).eq("request_id", request)
      : table().select(columns).is("request_id", null)).order("created_at", { ascending: false })
      .order("id", { ascending: false }).limit(50)),
    record: ({ id, request, channel, payload }) => data(client.rpc("mym_record_quote_version", {
      p_id: id, p_request: request, p_channel: channel, p_payload: payload,
    })),
    async update(id, revision, values) {
      const changed = await data(table().update(values).eq("id", id).eq("revision", revision)
        .select(columns).maybeSingle());
      if (!changed) throw Error("version_conflict");
      return changed;
    },
  };
}

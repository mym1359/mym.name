import { MAX_LINES } from "./quote-model.mjs";

export const termFields = ["timeline", "revisions", "validUntil", "assumptions", "exclusions"];
export const draftFields = [
  "subject", "brief", "country", "service", "currency", "rate", "budget",
  "relationship", "amount", "message", ...termFields,
];

const uuidFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function draftContent(draft) {
  const content = Object.fromEntries(draftFields
    .filter((name) => typeof draft?.[name] === "string")
    .map((name) => [name, draft[name]]));
  if (Array.isArray(draft?.rows) && draft.rows.length >= 1 && draft.rows.length <= MAX_LINES &&
      draft.rows.every((row) => typeof row?.title === "string" && ["min", "max"].every((name) =>
        typeof row[name] === "string" || typeof row[name] === "number"))) {
    content.rows = draft.rows.map(({ title, min, max }) => ({ title, min, max }));
  }
  content.rateDate = /^\d{4}-\d{2}-\d{2}$/.test(draft?.rateDate) ? draft.rateDate : null;
  content.replyId = uuidFormat.test(draft?.replyId?.id) && typeof draft.replyId.text === "string"
    ? { id: draft.replyId.id, text: draft.replyId.text } : null;
  content.sent = draft?.sent === true;
  content.stale = draft?.stale === true;
  return content;
}

export function restoreQuoteDraft(row) {
  return {
    ...draftContent(row.payload),
    saved: { id: row.id, revision: row.revision },
  };
}

export function createQuoteDraftStore(client) {
  const table = () => client.from("mym_quote_drafts");
  const columns = "id, revision, payload";
  async function data(query) {
    const { data, error } = await query.abortSignal(AbortSignal.timeout(8000));
    if (error) {
      if (error.code === "23505") throw Error("draft_conflict");
      throw error;
    }
    return data;
  }
  return {
    loadRequest: (requestId) => data(table().select(columns).eq("request_id", requestId).maybeSingle()),
    loadManual: (id) => data(table().select(columns).is("request_id", null).eq("id", id).maybeSingle()),
    listManual: () => data(table().select("id, subject, updated_at").is("request_id", null)
      .order("updated_at", { ascending: false }).order("id").limit(100)),
    async save(draft) {
      const payload = draftContent(draft);
      const row = draft.saved
        ? await data(table().update({ payload }).eq("id", draft.saved.id)
          .eq("revision", draft.saved.revision).select("id, revision").maybeSingle())
        : await data(table().insert({ id: crypto.randomUUID(), request_id: draft.target?.id ?? null, payload })
          .select("id, revision").single());
      if (!row) throw Error("draft_conflict");
      return { id: row.id, revision: row.revision };
    },
  };
}

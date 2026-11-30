import {
  BASE_RATE, MAX_BRIEF, MAX_LINES, calculatePrice, countryOptions, currencyOptions,
  defaultCurrency, estimateTemplate, formatMoney, numeric, persianQuote, quoteAmount, readEstimate,
  serviceOptions,
} from "./quote-model.mjs";
import { quoteCopy } from "./quote-copy.mjs";

import { draftFields, restoreQuoteDraft, termFields } from "./quote-drafts.mjs";

export function quoteOptions(entries, escape, selected = "") {
  return entries.map(([value, label]) =>
    `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(label)}</option>`,
  ).join("");
}

export function createQuoteWorkspace({ lang, escape, request, reply, draftStore }) {
  const t = quoteCopy[lang];
  const locale = lang === "fa" ? "fa-IR" : "en-US";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const countries = quoteOptions([["", t.choose], ...countryOptions(lang)], escape);
  const projectTypes = quoteOptions(serviceOptions(lang), escape);
  const currencyChoices = quoteOptions(currencyOptions(lang), escape);
  const relations = quoteOptions(t.relationshipOptions, escape);
  const drafts = new Map();
  const dialog = document.createElement("dialog");
  dialog.className = "quote-dialog";
  dialog.setAttribute("aria-labelledby", "quote-heading");
  dialog.innerHTML = `
    <div class="quote-head">
      <h2 id="quote-heading">${t.heading}</h2>
      <div class="form-actions">
        <button class="btn outline" type="button" data-quote="reset">${t.reset}</button>
        <button class="btn outline" type="button" data-quote="close">${t.close}</button>
      </div>
    </div>
    <form class="stack quote-form">
      <label class="quote-draft-picker" hidden>${t.savedDrafts}<select name="savedDraft"></select></label>
      <div class="quote-fields">
        <label>${t.subject}<input name="subject" dir="auto" maxlength="160" autofocus></label>
        <label>${t.service}<select name="service">${projectTypes}</select></label>
        <label>${t.country}<select name="country">${countries}</select></label>
      </div>
      <label>${t.brief}<textarea name="brief" dir="auto" maxlength="${MAX_BRIEF}"></textarea></label>
      <div class="form-actions">
        <button class="btn outline" type="button" data-quote="estimate">${t.estimate}</button>
        <button class="btn outline" type="button" data-quote="template">${t.template}</button>
      </div>
      <p class="mini" id="quote-ai-hint">${t.estimateHint}</p>
      <fieldset class="quote-breakdown">
        <legend>${t.breakdown}</legend>
        <div class="quote-lines"></div>
        <button class="link-button" type="button" data-quote="add">${t.add}</button>
      </fieldset>
      <div class="quote-fields">
        <label>${t.currency}<select name="currency">${currencyChoices}</select></label>
        <label>${t.rate}<input name="rate" inputmode="decimal" dir="ltr" maxlength="24"></label>
        <div class="quote-rate">
          <button class="btn outline" type="button" data-quote="rate">${t.fetchRate}</button>
          <span class="mini" id="quote-rate-source" role="status"></span>
        </div>
        <label>${t.budget}<input name="budget" dir="auto" maxlength="140"></label>
        <label>${t.relationship}<select name="relationship">${relations}</select></label>
      </div>
      <div class="quote-results" aria-live="polite"></div>
      <details class="quote-terms">
        <summary>${t.terms}</summary>
        <div class="quote-fields">
          <label>${t.timeline}<input name="timeline" maxlength="160" dir="auto"></label>
          <label>${t.revisions}<input name="revisions" inputmode="numeric" maxlength="2" dir="ltr"></label>
          <label>${t.validUntil}<input name="validUntil" type="date" max="9999-12-31" dir="ltr"></label>
        </div>
        <div class="quote-fields">
          <label>${t.assumptions}<textarea name="assumptions" maxlength="500" rows="3" dir="auto"></textarea></label>
          <label>${t.exclusions}<textarea name="exclusions" maxlength="500" rows="3" dir="auto"></textarea></label>
        </div>
      </details>
      <div class="form-actions quote-final">
        <label>${t.amount}<input name="amount" inputmode="decimal" dir="ltr" maxlength="24"></label>
        <button class="btn outline" type="button" data-quote="midpoint">${t.midpoint}</button>
        <button class="btn primary" type="button" data-quote="draft">${t.draft}</button>
      </div>
      <p class="status-line" id="quote-note" role="status"></p>
      <section class="stack quote-message" hidden>
        <label>${t.message}<textarea name="message" lang="fa" dir="rtl" maxlength="5000"></textarea></label>
        <p class="mini quote-stale" hidden>${t.stale}</p>
        <div class="form-actions">
          <button class="btn outline" type="button" data-quote="copy">${t.copy}</button>
          <button class="btn primary" type="button" data-quote="review">${t.send}</button>
          <span class="mini quote-locked" hidden>${t.locked}</span>
        </div>
      </section>
      <section class="notice quote-confirm" hidden>
        <p>${t.review}</p>
        <div class="form-actions">
          <button class="btn primary" type="button" data-quote="send">${t.confirm}</button>
          <button class="btn outline" type="button" data-quote="cancel">${t.cancel}</button>
        </div>
      </section>
      <div class="form-actions quote-draft-actions" hidden>
        <button class="btn outline" type="button" data-quote="save">${t.saveDraft}</button>
        <button class="link-button" type="button" data-quote="reload">${t.reloadDraft}</button>
        <p class="mini">${t.session}</p>
      </div>
    </form>`;
  document.body.append(dialog);
  const query = (selector) => dialog.querySelector(selector);
  const field = (name) => query(`[name="${name}"]`);
  const action = (name) => query(`[data-quote="${name}"]`);
  const note = (message) => { query("#quote-note").textContent = message; };
  const lines = query(".quote-lines");
  const messageBox = query(".quote-message");
  const confirmation = query(".quote-confirm");
  let active;
  let openRevision = 0;
  let estimateRevision = 0;
  let rateRevision = 0;
  let sending = false;
  let storing = false;

  const money = (amount, currency) => formatMoney(amount, currency, locale);
  const price = () => calculatePrice(active.rows, active.currency, active.rate);
  const editable = () => Boolean(active.message && !active.stale);
  function panelState() {
    messageBox.hidden = !active.message;
    query(".quote-stale").hidden = !active.stale;
    action("copy").disabled = !editable();
    action("review").hidden = !active.target?.id || active.target.closed || active.sent;
    action("review").disabled = !editable() || sending;
    query(".quote-locked").hidden = !active.target?.closed;
    action("send").disabled = !editable() || sending;
    action("close").disabled = sending;
    action("reset").hidden = Boolean(active.target?.id);
    action("reload").hidden = !active.target?.id && !active.saved;
    query(".quote-draft-actions").hidden = !draftStore;
    query(".quote-draft-picker").hidden = !draftStore || Boolean(active.target?.id);
  }
  function refresh() {
    const result = price();
    query(".quote-results").innerHTML = result ? `
      <dl>
        <div><dt>${t.estimateSummary}</dt><dd><bdi>${number.format(result.minHours)} – ${number.format(result.maxHours)}</bdi></dd></div>
        <div><dt>${t.usd}</dt><dd><bdi>${money(result.usdMin, "USD")} – ${money(result.usdMax, "USD")}</bdi></dd></div>
        <div><dt>${t.local}</dt><dd><bdi>${money(result.min, active.currency)} – ${money(result.max, active.currency)}</bdi></dd></div>
      </dl>` : `<p>${t.priceHint}</p>`;
    query(".quote-results").insertAdjacentHTML("beforeend", `<p class="mini">${t.base} <bdi>${money(BASE_RATE, "USD")}</bdi></p>`);
    action("midpoint").disabled = !result;
    action("draft").disabled = !result;
    panelState();
  }
  function renderRows() {
    lines.innerHTML = active.rows.map((row, i) => `
      <div class="quote-line" data-line="${i}">
        <label>${t.line}<input data-part="title" value="${escape(row.title)}" maxlength="140" dir="auto"></label>
        <label>${t.min}<input data-part="min" value="${escape(row.min)}" inputmode="decimal" dir="ltr" maxlength="12"></label>
        <label>${t.max}<input data-part="max" value="${escape(row.max)}" inputmode="decimal" dir="ltr" maxlength="12"></label>
        <button class="link-button" type="button" data-quote="remove" ${active.rows.length === 1 ? "disabled" : ""}>${t.remove}</button>
      </div>`).join("");
    action("add").disabled = active.rows.length >= MAX_LINES;
  }
  function invalidate() {
    active.unsaved = true;
    active.stale = Boolean(active.message);
    confirmation.hidden = true;
    note("");
    refresh();
  }
  function replaceRows(rows) {
    active.rows = rows;
    renderRows();
    invalidate();
  }
  function showRate(label = "") {
    const manualOnly = ["IRR", "TOMAN"].includes(active.currency);
    field("rate").readOnly = active.currency === "USD";
    action("rate").disabled = field("rate").readOnly || manualOnly;
    query("#quote-rate-source").textContent = label || (
      active.currency === "USD" ? t.automaticRate :
      active.rateDate ? `${t.rateSource} · ${active.rateDate}` : t.manualRate
    );
  }
  async function loadRate() {
    const draft = active;
    const revision = ++rateRevision;
    const currency = draft.currency;
    showRate();
    if (["USD", "IRR", "TOMAN"].includes(currency) || draft.demo) return;
    showRate(t.rateLoading);
    action("rate").disabled = true;
    try {
      const result = await request({ action: "rate", currency });
      if (active !== draft || revision !== rateRevision) return;
      draft.rate = String(result.rate);
      draft.rateDate = result.date;
      field("rate").value = draft.rate;
      invalidate();
      showRate();
    } catch {
      if (active === draft && revision === rateRevision) showRate(t.rateUnavailable);
    }
  }
  function selectCurrency(currency) {
    if (currency === active.currency) return;
    active.currency = currency;
    active.rate = currency === "USD" ? "1" : "";
    active.rateDate = null;
    active.amount = "";
    field("currency").value = currency;
    field("rate").value = active.rate;
    field("amount").value = "";
    invalidate();
    void loadRate();
  }
  function setValidityMinimum() {
    field("validUntil").min = new Intl.DateTimeFormat("en-CA", {
      year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
  }
  function populate(draft) {
    active = draft;
    ++estimateRevision;
    ++rateRevision;
    for (const name of draftFields) field(name).value = draft[name];
    field("savedDraft").value = draft.saved?.id ?? "";
    query(".quote-terms").open = termFields.some((name) => Boolean(draft[name]));
    setValidityMinimum();
    renderRows();
    showRate();
    action("estimate").disabled = draft.demo;
    query("#quote-ai-hint").textContent = draft.demo ? t.aiPreview : t.estimateHint;
    confirmation.hidden = true;
    note("");
    refresh();
    if (!draft.rate) void loadRate();
  }
  function makeDraft({ target, demo, country, service, subject, brief }) {
    const currency = defaultCurrency(country);
    return {
      target, demo, country, service, subject, brief, currency,
      rows: estimateTemplate(service, "fa"),
      rate: currency === "USD" ? "1" : "",
      amount: "", rateDate: null, budget: "", relationship: "", message: "",
      stale: false, sent: false, replyId: null, saved: null, unsaved: false,
      timeline: "", revisions: "", validUntil: "", assumptions: "", exclusions: "",
    };
  }
  async function listSaved() {
    const list = await draftStore.listManual();
    if (active.target?.id || !dialog.open) return;
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "short" });
    const options = list.map(({ id, subject, updated_at }) => [
      id, `${subject?.trim() || t.emptyTitle} · ${date.format(new Date(updated_at))}`,
    ]);
    const selected = active.saved?.id ?? "";
    if (selected && !options.some(([id]) => id === selected))
      options.unshift([selected, active.subject.trim() || t.emptyTitle]);
    field("savedDraft").innerHTML = quoteOptions([["", t.choose], ...options], escape, selected);
  }
  async function open({ target = null, demo = false, country = "", service = "custom", subject = "", brief = "" }) {
    const revision = ++openRevision;
    const key = target?.id ?? "manual";
    let draft = drafts.get(key);
    let loadFailed = false;
    if (!draft) {
      draft = makeDraft({ target, demo, country, service, subject, brief });
      if (target?.id && draftStore) {
        try {
          const row = await draftStore.loadRequest(target.id);
          if (row) Object.assign(draft, restoreQuoteDraft(row));
        } catch {
          loadFailed = true;
        }
      }
      if (revision !== openRevision) return;
      drafts.set(key, draft);
    }
    draft.target = target;
    populate(draft);
    if (!dialog.open) dialog.showModal();
    if (loadFailed) note(t.draftLoadFailed);
    if (draftStore && !target?.id) {
      await listSaved().catch(() => note(t.draftLoadFailed));
    }
  }
  async function manageDraft(operation) {
    storing = true;
    ++estimateRevision;
    ++rateRevision;
    showRate();
    query(".quote-form").inert = true;
    action("close").disabled = true;
    action("reset").disabled = true;
    try {
      await operation();
    } finally {
      query(".quote-form").inert = false;
      action("close").disabled = false;
      action("reset").disabled = false;
      storing = false;
      action("estimate").disabled = active.demo;
    }
  }
  async function saveDraft() {
    await manageDraft(async () => {
      try {
        active.saved = await draftStore.save(active);
        active.unsaved = false;
        note(t.saved);
        if (!active.target?.id) await listSaved().catch(() => {});
      } catch (error) {
        note(error.message === "draft_conflict" ? t.draftConflict : t.draftSaveFailed);
      }
    });
  }
  async function loadSaved(id) {
    const draft = active;
    if (draft.unsaved && !window.confirm(t.replaceDraft)) {
      field("savedDraft").value = draft.saved?.id ?? "";
      return;
    }
    await manageDraft(async () => {
      try {
        const target = draft.target;
        const row = target?.id
          ? await draftStore.loadRequest(target.id)
          : await draftStore.loadManual(id);
        if (!row) { note(t.draftLoadFailed); return; }
        const loaded = {
          ...makeDraft({ target, demo: draft.demo, country: "", service: "custom", subject: "", brief: "" }),
          ...restoreQuoteDraft(row),
        };
        drafts.set(target?.id ?? "manual", loaded);
        populate(loaded);
      } catch {
        note(t.draftLoadFailed);
      } finally {
        field("savedDraft").value = active.saved?.id ?? "";
      }
    });
  }

  dialog.addEventListener("submit", (event) => event.preventDefault());
  dialog.addEventListener("cancel", (event) => { if (sending || storing) event.preventDefault(); });
  dialog.addEventListener("input", (event) => {
    const input = event.target;
    const row = input.closest("[data-line]");
    if (row && input.dataset.part) {
      ++estimateRevision;
      active.rows[Number(row.dataset.line)][input.dataset.part] = input.value;
      invalidate();
      return;
    }
    if (["country", "currency", "service"].includes(input.name)) return;
    if (!Object.hasOwn(active, input.name)) return;
    if (input.name === "rate") {
      ++rateRevision;
      active.rateDate = null;
      showRate();
    }
    if (input.name === "brief") {
      ++estimateRevision;
    }
    if (input.name === "message") {
      if (active.message.trim() !== input.value.trim()) active.sent = false;
      confirmation.hidden = true;
      active.message = input.value;
      active.unsaved = true;
      panelState();
      return;
    }
    active[input.name] = input.value;
    active.unsaved = true;
    if (!["budget", "relationship"].includes(input.name)) invalidate();
  });
  dialog.addEventListener("change", (event) => {
    const { name, value } = event.target;
    if (name === "savedDraft") {
      if (value && value !== active.saved?.id) void loadSaved(value);
    } else if (name === "country") {
      active.unsaved = true;
      active.country = value;
      selectCurrency(defaultCurrency(value));
    } else if (name === "currency") {
      selectCurrency(value);
    } else if (name === "service") {
      active.unsaved = true;
      active.service = value;
      ++estimateRevision;
    }
  });

  async function estimate() {
    if (!active.brief.trim()) { note(t.needBrief); return; }
    const draft = active;
    const revision = ++estimateRevision;
    action("estimate").disabled = true;
    note("");
    try {
      const response = await request({
        action: "estimate", service: draft.service, brief: draft.brief.trim(), lang: "fa",
      });
      if (draft !== active || revision !== estimateRevision || !dialog.open) return;
      const rows = readEstimate(response.items);
      if (!rows) throw Error("Invalid estimate");
      replaceRows(rows);
      note(t.estimated);
    } catch {
      if (draft === active && revision === estimateRevision) note(t.aiFailed);
    } finally {
      if (draft === active) action("estimate").disabled = draft.demo;
    }
  }
  function makeMessage() {
    const amount = quoteAmount(active.amount, price());
    if (!amount || !active.subject.trim()) { note(t.invalidAmount); return; }
    setValidityMinimum();
    const revisions = numeric(active.revisions);
    const badRevisions = active.revisions.trim() &&
      (!Number.isInteger(revisions) || revisions < 0 || revisions > 99);
    if (badRevisions || !field("validUntil").checkValidity()) {
      query(".quote-terms").open = true;
      note(t.invalidTerms);
      return;
    }
    const terms = Object.fromEntries(termFields.map((name) => [name, active[name]]));
    const message = persianQuote({
      subject: active.subject, rows: readEstimate(active.rows), amount, currency: active.currency, terms,
    });
    if (message !== active.message) active.sent = false;
    active.message = message;
    active.unsaved = true;
    active.stale = false;
    field("message").value = message;
    confirmation.hidden = true;
    panelState();
    note("");
    field("message").focus();
  }
  async function send() {
    const draft = active;
    const text = draft.message.trim();
    if (!editable() || !text || draft.sent || draft.target?.closed || !draft.target?.id ||
        confirmation.hidden || sending) return;
    draft.replyId = draft.replyId?.text === text
      ? draft.replyId
      : { text, id: crypto.randomUUID() };
    sending = true;
    field("message").readOnly = true;
    panelState();
    try {
      if (draft.saved) draft.saved = await draftStore.save(draft);
      await reply(draft.target.id, draft.replyId.id, text);
      draft.sent = true;
      draft.unsaved = true;
      if (draft.saved) {
        try {
          draft.saved = await draftStore.save(draft);
          draft.unsaved = false;
        } catch {
          // The saved reply ID still makes retrying the confirmed text idempotent.
        }
      }
      confirmation.hidden = true;
      note(t.sent);
    } catch {
      note(t.sendFailed);
    } finally {
      sending = false;
      field("message").readOnly = false;
      panelState();
    }
  }
  dialog.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-quote]");
    if (!button || sending || storing) return;
    const op = button.dataset.quote;
    if (op === "close") dialog.close();
    if (op === "reset" && window.confirm(t.resetConfirm)) {
      const demo = active.demo;
      drafts.delete("manual");
      dialog.close();
      await open({ demo });
    }
    if (op === "save" && draftStore) await saveDraft();
    if (op === "reload" && draftStore) await loadSaved(active.saved?.id);
    if (op === "template") {
      ++estimateRevision;
      replaceRows(estimateTemplate(active.service, "fa"));
    }
    if (op === "add" && active.rows.length < MAX_LINES) {
      ++estimateRevision;
      replaceRows([...active.rows, { title: "", min: "", max: "" }]);
      lines.lastElementChild.querySelector("input").focus();
    }
    if (op === "remove" && active.rows.length > 1) {
      ++estimateRevision;
      const index = Number(button.closest("[data-line]").dataset.line);
      replaceRows(active.rows.filter((_, i) => i !== index));
    }
    if (op === "rate") await loadRate();
    if (op === "estimate") await estimate();
    if (op === "midpoint") {
      const result = price();
      if (result) {
        const { midpoint, scale } = result;
        active.amount = midpoint.toFixed(Math.log10(scale));
        field("amount").value = active.amount;
        invalidate();
      }
    }
    if (op === "draft") makeMessage();
    if (op === "copy" && editable()) {
      try {
        await navigator.clipboard.writeText(active.message.trim());
        note(t.copied);
      } catch {
        field("message").focus();
        field("message").select();
        note(t.copyFailed);
      }
    }
    if (op === "review" && editable() && active.message.trim()) {
      confirmation.hidden = false;
      action("send").focus();
    }
    if (op === "cancel") {
      confirmation.hidden = true;
      action("review").focus();
    }
    if (op === "send") await send();
  });

  return { open };
}

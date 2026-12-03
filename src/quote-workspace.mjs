import {
  BASE_RATE, MAX_BRIEF, MAX_LINES, calculatePrice, countryOptions, currencyOptions,
  defaultCurrency, formatMoney, numeric, persianQuote, quoteAmount, readEstimate,
  serviceOptions,
} from "./quote-model.mjs";
import { analyzeBrief, scopeItem, scopeTemplates, scopeWorkItems } from "./narhdesk-scope.mjs";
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
  const projectTypes = serviceOptions(lang);
  const persianServices = new Map(serviceOptions("fa"));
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
        <label>${t.country}<select name="country">${countries}</select></label>
      </div>
      <label>${t.brief}<textarea name="brief" dir="auto" maxlength="${MAX_BRIEF}"></textarea></label>
      <div class="form-actions">
        <button class="btn outline" type="button" data-quote="estimate">${t.estimate}</button>
        <button class="btn outline" type="button" data-quote="scope-start">${t.template}</button>
      </div>
      <p class="mini">${t.estimateHint}</p>
      <fieldset class="quote-breakdown quote-scope" hidden>
        <legend>${t.suggestedScope}</legend>
        <div class="quote-scope-items"></div>
        <p class="mini" id="quote-scope-note" role="status"></p>
        <div class="form-actions">
          <button class="btn outline" type="button" data-quote="scope-add">${t.addService}</button>
          <button class="btn primary" type="button" data-quote="scope-apply">${t.applyScope}</button>
          <button class="link-button" type="button" data-quote="scope-cancel">${t.discardScope}</button>
        </div>
      </fieldset>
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
      <div class="quote-position" hidden>
        <label>${t.position}<input name="position" type="range" min="0" max="100" value="50"></label>
        <div class="quote-position-labels"><span>${t.rangeLow}</span><span>${t.rangeHigh}</span></div>
      </div>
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
      <p class="mini" id="quote-amount-hint" role="status"></p>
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
  let suggested = null;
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
    query(".quote-position").hidden = !result || result.max === result.min;
    const amount = quoteAmount(active.amount, result);
    if (result && result.max > result.min) {
      const position = amount === null ? 50 : 100 * (amount - result.min) / (result.max - result.min);
      field("position").value = String(Math.max(0, Math.min(100, position)));
    }
    query("#quote-amount-hint").textContent = amount !== null && (amount < result.min || amount > result.max)
      ? t.outsideRange : "";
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
    ++rateRevision;
    for (const name of draftFields) {
      if (field(name)) field(name).value = draft[name];
    }
    suggested = null;
    renderScope();
    field("savedDraft").value = draft.saved?.id ?? "";
    query(".quote-terms").open = termFields.some((name) => Boolean(draft[name]));
    setValidityMinimum();
    renderRows();
    showRate();

    confirmation.hidden = true;
    note("");
    refresh();
    if (!draft.rate) void loadRate();
  }
  function makeDraft({ target, demo, country, service, subject, brief }) {
    const currency = defaultCurrency(country);
    return {
      target, demo, country, service, subject, brief, currency,
      rows: [{ title: "", min: "", max: "" }],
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
      active.rows[Number(row.dataset.line)][input.dataset.part] = input.value;
      invalidate();
      return;
    }
    if (input.name === "position") {
      const percentage = Number(input.value);
      choosePosition(percentage);
      return;
    }
    if (input.dataset.scope && input.closest("[data-scope-index]")) {
      if (!["service", "complexity", "extra"].includes(input.dataset.scope)) updateScope(input);
      return;
    }
    if (["country", "currency"].includes(input.name)) return;
    if (!Object.hasOwn(active, input.name)) return;
    if (input.name === "rate") {
      ++rateRevision;
      active.rateDate = null;
      showRate();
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
    const input = event.target;
    if (input.dataset.scope) {
      if (["service", "complexity", "extra"].includes(input.dataset.scope)) updateScope(input);
      return;
    }
    const { name, value } = input;
    if (name === "savedDraft") {
      if (value && value !== active.saved?.id) void loadSaved(value);
    } else if (name === "country") {
      active.unsaved = true;
      active.country = value;
      selectCurrency(defaultCurrency(value));
    } else if (name === "currency") {
      selectCurrency(value);
    }
  });

  function renderScope() {
    query(".quote-scope").hidden = !suggested;
    if (!suggested) return;
    query(".quote-scope-items").innerHTML = suggested.map((item, index) => {
      const template = scopeTemplates[item.service];
      const labels = lang === "fa" ? 0 : 1;
      return `
        <section class="quote-scope-item" data-scope-index="${index}">
          <div class="quote-fields">
            <label>${t.service}<select data-scope="service">${quoteOptions(projectTypes, escape, item.service)}</select></label>
            ${template ? `
              <label>${t.quantity} · ${template.unit[labels]}<input data-scope="quantity" value="${escape(item.quantity)}" inputmode="numeric" dir="ltr" maxlength="3"></label>
              <label>${t.complexity}<select data-scope="complexity">${quoteOptions(t.complexityOptions, escape, item.complexity)}</select></label>
            ` : `
              <label>${t.line}<input data-scope="title" value="${escape(item.title)}" dir="auto" maxlength="140"></label>
              <label>${t.min}<input data-scope="min" value="${escape(item.min)}" inputmode="decimal" dir="ltr" maxlength="12"></label>
              <label>${t.max}<input data-scope="max" value="${escape(item.max)}" inputmode="decimal" dir="ltr" maxlength="12"></label>
            `}
          </div>
          ${template ? `<div class="quote-extras" role="group" aria-label="${t.extras}">
            ${template.extras.map((extra, i) => `<label><input type="checkbox" data-scope="extra" value="${i}" ${item.extras.includes(i) ? "checked" : ""}>${extra[labels]}</label>`).join("")}
          </div>` : ""}
          <button class="link-button" type="button" data-quote="scope-remove" ${suggested.length === 1 ? "disabled" : ""}>${t.remove}</button>
        </section>`;
    }).join("");
    action("scope-add").disabled = suggested.length >= MAX_LINES;
    scopeReadiness();
  }
  function scopeReadiness() {
    const ready = Boolean(scopeWorkItems(suggested, id => persianServices.get(id)));
    action("scope-apply").disabled = !ready;
    query("#quote-scope-note").textContent = ready ? t.scopeReady : t.scopeIncomplete;
  }
  function updateScope(input) {
    if (!suggested) return;
    const index = Number(input.closest("[data-scope-index]").dataset.scopeIndex);
    const item = suggested[index];
    const name = input.dataset.scope;
    if (name === "service") {
      suggested[index] = scopeItem(input.value, true);
      renderScope();
      query(`[data-scope-index="${index}"] [data-scope="service"]`).focus();
      return;
    }
    if (name === "extra") {
      const extra = Number(input.value);
      item.extras = input.checked ? [...item.extras, extra] : item.extras.filter(value => value !== extra);
    } else {
      item[name] = input.value;
    }
    scopeReadiness();
  }
  function openScope(analyze) {
    if (analyze && !active.brief.trim()) { note(t.needBrief); return; }
    const service = active.service === "custom" && !active.target ? "website" : active.service;
    const detected = analyze ? analyzeBrief(active.brief, active.service) : [];
    suggested = detected.length ? detected : [scopeItem(analyze ? "custom" : service, !analyze)];
    renderScope();
    query('[data-scope="service"]').focus();
    note("");
  }
  function choosePosition(percentage) {
    const result = price();
    if (!result) return;
    const { min, max, scale } = result;
    const minor = Math.round(min * scale) + Math.round(Math.round((max - min) * scale) * percentage / 100);
    active.amount = (minor / scale).toFixed(Math.log10(scale));
    field("amount").value = active.amount;
    invalidate();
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
    if (op === "scope-start" || op === "estimate") openScope(op === "estimate");
    if (op === "scope-add" && suggested?.length < MAX_LINES) {
      suggested.push(scopeItem("custom"));
      renderScope();
      query(".quote-scope-item:last-child select").focus();
    }
    if (op === "scope-remove" && suggested?.length > 1) {
      suggested.splice(Number(button.closest("[data-scope-index]").dataset.scopeIndex), 1);
      renderScope();
      action("scope-add").focus();
    }
    if (op === "scope-cancel") {
      suggested = null;
      renderScope();
      action("scope-start").focus();
    }
    if (op === "scope-apply" && suggested) {
      const rows = scopeWorkItems(suggested, id => persianServices.get(id));
      if (rows && (!active.rows.some(row => row.title.trim() || String(row.min).trim() || String(row.max).trim()) || window.confirm(t.replaceScope))) {
        suggested = null;
        renderScope();
        replaceRows(rows);
        note(t.estimated);
        lines.querySelector("input").focus();
      }
    }
    if (op === "add" && active.rows.length < MAX_LINES) {
      replaceRows([...active.rows, { title: "", min: "", max: "" }]);
      lines.lastElementChild.querySelector("input").focus();
    }
    if (op === "remove" && active.rows.length > 1) {
      const index = Number(button.closest("[data-line]").dataset.line);
      replaceRows(active.rows.filter((_, i) => i !== index));
    }
    if (op === "rate") await loadRate();
    if (op === "midpoint") choosePosition(50);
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

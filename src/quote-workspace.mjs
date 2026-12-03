import {
  BASE_RATE, MAX_BRIEF, MAX_LINES, calculatePrice, countryOptions, currencyOptions,
  defaultCurrency, estimateTotals, formatMoney, numeric, persianQuote, quoteAmount, readEstimate,
  serviceOptions,
} from "./quote-model.mjs";
import { analyzeBrief, scopeItem, scopeTemplates, scopeWorkItems } from "./narhdesk-scope.mjs";
import { MAX_COSTS, compareEffort, costLabels, costText, emptyCost, outcomes, quoteSnapshot, readCosts } from "./quote-records.mjs";
import { quoteCopy } from "./quote-copy.mjs";

import { draftFields, restoreQuoteDraft, termFields } from "./quote-drafts.mjs";

export function quoteOptions(entries, escape, selected = "") {
  return entries.map(([value, label]) =>
    `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(label)}</option>`,
  ).join("");
}

export function createQuoteWorkspace({ lang, escape, request, reply, draftStore, versionStore, onSent }) {
  const t = quoteCopy[lang];
  const localeIndex = lang === "fa" ? 0 : 1;
  const locale = lang === "fa" ? "fa-IR" : "en-US";
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const countries = quoteOptions([["", t.choose], ...countryOptions(lang)], escape);
  const projectTypes = serviceOptions(lang);
  const persianServices = new Map(serviceOptions("fa"));
  const currencies = currencyOptions(lang);
  const currencyChoices = quoteOptions(currencies, escape);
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
      <details class="quote-terms quote-costs">
        <summary>${t.costs}</summary>
        <div class="quote-cost-lines"></div>
        <button class="link-button" type="button" data-quote="cost-add">${t.addCost}</button>
      </details>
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
        ${versionStore ? `<div class="form-actions quote-offsite">
          <label>${t.recipient}<input name="recipient" maxlength="160" dir="auto"></label>
          <button class="btn outline" type="button" data-quote="offsite">${t.recordOffsite}</button>
        </div>` : ""}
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
      ${versionStore ? `<details class="quote-terms quote-history">
        <summary>${t.history}</summary>
        <button class="link-button" type="button" data-quote="history-reload">${t.historyReload}</button>
        <p class="mini" id="quote-history-status" role="status"></p>
        <div class="quote-history-items"></div>
      </details>` : ""}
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
  let history = [];
  let historyRevision = 0;
  let sending = false;
  let storing = false;

  const money = (amount, currency) => formatMoney(amount, currency, locale);
  const price = () => calculatePrice(active.rows, active.currency, active.rate);
  const editable = () => Boolean(active.message && !active.stale);
  function panelState() {
    messageBox.hidden = !active.message;
    query(".quote-stale").hidden = !active.stale;
    action("copy").disabled = !editable();
    if (versionStore) action("offsite").disabled = !editable() || sending;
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
    const totals = result ?? estimateTotals(active.rows);
    query(".quote-results").innerHTML = totals ? `
      <dl>
        <div><dt>${t.estimateSummary}</dt><dd><bdi>${number.format(totals.minHours)} – ${number.format(totals.maxHours)}</bdi></dd></div>
        <div><dt>${t.usd}</dt><dd><bdi>${money(totals.usdMin, "USD")} – ${money(totals.usdMax, "USD")}</bdi></dd></div>
        <div><dt>${t.local}</dt><dd>${result ? `<bdi>${money(result.min, active.currency)} – ${money(result.max, active.currency)}</bdi>` : t.rateNeeded}</dd></div>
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
  const observedTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" });
  function rateDescription(source, date, timestamp) {
    if (source === "usd") return t.automaticRate;
    if (!date) return t.manualRate;
    const label = source === "nerkhara" ? t.iranRateSource : t.rateSource;
    return `${label} · ${timestamp && Number.isFinite(Date.parse(timestamp))
      ? observedTime.format(new Date(timestamp)) + " (Asia/Tehran)" : date}`;
  }
  function showRate(label = "") {
    field("rate").readOnly = active.currency === "USD";
    action("rate").disabled = field("rate").readOnly || active.demo;
    query("#quote-rate-source").textContent = label || rateDescription(
      active.currency === "USD" ? "usd" : active.rateSource, active.rateDate, active.rateObservedAt,
    );
  }
  async function loadRate() {
    const draft = active;
    const revision = ++rateRevision;
    const currency = draft.currency;
    showRate();
    if (currency === "USD" || draft.demo) return;
    showRate(t.rateLoading);
    action("rate").disabled = true;
    try {
      const result = await request({ action: "rate", currency });
      if (active !== draft || revision !== rateRevision) return;
      draft.rate = String(result.rate);
      draft.rateDate = result.date;
      draft.rateSource = result.source === "nerkhara" ? "nerkhara" : "frankfurter";
      draft.rateObservedAt = result.observedAt ?? null;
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
    active.rateSource = null;
    active.rateObservedAt = null;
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
    renderCosts();
    query(".quote-costs").open = draft.costs.length > 0;
    if (versionStore) {
      history = [];
      ++historyRevision;
      query(".quote-history-items").replaceChildren();
      query(".quote-history").open = false;
    }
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
      amount: "", rateDate: null, rateSource: null, rateObservedAt: null, budget: "", relationship: "", message: "",
      stale: false, sent: false, replyId: null, saved: null, unsaved: false,
      costs: [], recipient: "", offsiteId: null,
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
    const costRow = input.closest("[data-cost-index]");
    if (costRow && input.dataset.cost) {
      active.costs[Number(costRow.dataset.costIndex)][input.dataset.cost] = input.value;
      invalidate();
      return;
    }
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
      if (!["service", "complexity", "extra", "confirmed"].includes(input.dataset.scope)) updateScope(input);
      return;
    }
    if (["country", "currency"].includes(input.name)) return;
    if (!Object.hasOwn(active, input.name)) return;
    if (input.name === "rate") {
      ++rateRevision;
      active.rateDate = null;
      active.rateSource = null;
      active.rateObservedAt = null;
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
    if (!["budget", "relationship", "recipient"].includes(input.name)) invalidate();
  });
  dialog.addEventListener("change", (event) => {
    const input = event.target;
    if (input.tagName === "SELECT" && input.dataset.cost) {
      active.costs[Number(input.closest("[data-cost-index]").dataset.costIndex)][input.dataset.cost] = input.value;
      invalidate();
      return;
    }
    if (input.dataset.scope) {
      if (["service", "complexity", "extra", "confirmed"].includes(input.dataset.scope)) updateScope(input);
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
              <label>${t.quantity} · ${template.unit[labels]}<input data-scope="quantity" value="${escape(item.quantity)}" inputmode="${item.service === "video" ? "decimal" : "numeric"}" dir="ltr" maxlength="9"></label>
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
          ${item.evidence ? `<p class="mini">${t.scopeEvidence} <bdi>${escape(item.evidence)}</bdi></p>` : ""}
          ${item.service === "video" ? `<p class="mini">${t.videoQuantityHint}</p>` : ""}
          ${item.review.includes("conditional-service") ? `<label class="quote-checkbox"><input type="checkbox" data-scope="confirmed" ${item.confirmed ? "checked" : ""}>${t.conditionalService}</label>` : ""}
          ${template && item.excluded.length ? `<p class="mini">${t.excludedFeatures} · ${item.excluded.map(option => template.extras[option][labels]).join("، ")}</p>` : ""}
          ${template && item.review.some(Number.isInteger) ? `<p class="mini">${t.reviewOptional} · ${item.review.filter(Number.isInteger).map(option => template.extras[option][labels]).join("، ")}</p>` : ""}
          <button class="link-button" type="button" data-quote="scope-question" ${item.quantity && !item.review.length && template ? "hidden" : ""}>${t.copyQuestion}</button>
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
    for (const [index, item] of suggested.entries()) {
      const question = query(`[data-scope-index="${index}"] [data-quote="scope-question"]`);
      question.hidden = Boolean(item.quantity && !item.review.length && scopeTemplates[item.service]);
    }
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
      item[name] = name === "confirmed" ? input.checked : input.value;
    }
    scopeReadiness();
  }
  function openScope(analyze) {
    if (analyze && !active.brief.trim()) { note(t.needBrief); return; }
    const service = active.service === "custom" && !active.target ? "website" : active.service;
    const detected = analyze ? analyzeBrief(active.brief, active.service) : [];
    const prior = !analyze ? active.rows.filter(row => row.title.trim()).map(row => ({
      ...scopeItem(row.scope?.service ?? "custom"), ...row.scope,
      title: row.title, min: String(row.min), max: String(row.max), original: row,
    })) : [];
    suggested = detected.length ? detected : prior.length ? prior : [scopeItem(analyze ? "custom" : service, !analyze)];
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
    const costs = readCosts(active.costs);
    if (!costs) { query(".quote-costs").open = true; note(t.invalidCosts); return; }
    const terms = Object.fromEntries(termFields.map((name) => [name, active[name]]));
    const message = persianQuote({
      subject: active.subject, rows: readEstimate(active.rows), amount, currency: active.currency, terms,
      costLines: costText(costs),
    });
    if ([...message].length > 5000) { note(t.messageTooLong); return; }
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
  const labels = entries => Object.entries(entries).map(([key, values]) => [key, values[localeIndex]]);
  function renderCosts() {
    query(".quote-cost-lines").innerHTML = active.costs.map((cost, index) => `
      <div class="quote-fields quote-cost-line" data-cost-index="${index}">
        <label>${t.costName}<input data-cost="title" maxlength="100" dir="auto" value="${escape(cost.title)}"></label>
        <label>${t.costAmount}<input data-cost="amount" inputmode="decimal" dir="ltr" maxlength="24" value="${escape(cost.amount)}"></label>
        <label>${t.costCurrency}<select data-cost="currency">${quoteOptions(currencies, escape, cost.currency)}</select></label>
        <label>${t.costFrequency}<select data-cost="frequency">${quoteOptions(labels(costLabels).slice(0, 3), escape, cost.frequency)}</select></label>
        <label>${t.costPayer}<select data-cost="payer">${quoteOptions(labels(costLabels).slice(3), escape, cost.payer)}</select></label>
        <button class="link-button" type="button" data-quote="cost-remove">${t.remove}</button>
      </div>`).join("");
    action("cost-add").disabled = active.costs.length >= MAX_COSTS;
  }
  function renderHistory() {
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
    query(".quote-history-items").innerHTML = history.map(version => {
      const { payload, id } = version;
      const actual = version.actual_hours == null ? null : Number(version.actual_hours);
      const comparison = compareEffort(actual, payload.min_hours, payload.max_hours, version.scope_changed);
      return `<article class="quote-history-item" data-version-id="${escape(id)}">
        <div><strong dir="auto">${escape(payload.subject)}</strong>
          · <bdi>${money(payload.amount, payload.currency)}</bdi>
          · ${version.channel === "portal" ? t.portalChannel : t.offsiteChannel}
          · <time>${date.format(new Date(version.created_at))}</time></div>
        ${payload.recipient ? `<p class="mini" dir="auto">${escape(payload.recipient)}</p>` : ""}
        <div class="quote-fields">
          <label>${t.outcome}<select data-outcome>${quoteOptions(labels(outcomes), escape, version.status)}</select></label>
          <label>${t.actualHours}<input data-actual inputmode="decimal" dir="ltr" value="${actual ?? ""}" maxlength="12"></label>
          <label class="quote-checkbox"><input data-scope-changed type="checkbox" ${version.scope_changed ? "checked" : ""}>${t.scopeChanged}</label>
        </div>
        <p class="mini">${t.estimateSummary} <bdi>${number.format(payload.min_hours)} – ${number.format(payload.max_hours)}</bdi>
          ${comparison ? `· ${t.effortResults[comparison]}` : ""}</p>
        <details><summary>${t.message}</summary><p class="quote-history-message" dir="auto">${escape(payload.message)}</p>
          <p class="mini">${t.rate} <bdi>${number.format(payload.exchange_rate)}</bdi> ${escape(payload.currency)}
            · ${escape(rateDescription(payload.rate_source, payload.rate_date, payload.rate_observed_at))}</p></details>
        <button class="btn outline" type="button" data-quote="history-save">${t.saveOutcome}</button>
      </article>`;
    }).join("");
  }
  function historyStatus(message) {
    query("#quote-history-status").textContent = message;
  }
  async function loadHistory() {
    const draft = active;
    const revision = ++historyRevision;
    historyStatus(t.historyLoading);
    try {
      const versions = await versionStore.list(draft.target?.id ?? null);
      if (active !== draft || revision !== historyRevision) return;
      history = versions;
      renderHistory();
      historyStatus(history.length ? "" : t.historyEmpty);
    } catch {
      if (active === draft && revision === historyRevision) historyStatus(t.historyFailed);
    }
  }
  async function saveOutcome(button) {
    const card = button.closest("[data-version-id]");
    const version = history.find(item => item.id === card.dataset.versionId);
    const actualInput = card.querySelector("[data-actual]").value.trim();
    const actual = actualInput ? numeric(actualInput) : null;
    if (actual !== null && (!Number.isFinite(actual) || actual < 0 || actual > 120000 ||
        Math.abs(actual * 100 - Math.round(actual * 100)) > 1e-7)) {
      historyStatus(t.actualInvalid);
      return;
    }
    await manageDraft(async () => {
      try {
        const saved = await versionStore.update(version.id, version.revision, {
          status: card.querySelector("[data-outcome]").value,
          actual_hours: actual === null ? null : Number(actual.toFixed(2)),
          scope_changed: card.querySelector("[data-scope-changed]").checked,
        });
        history = history.map(item => item.id === saved.id ? saved : item);
        renderHistory();
        historyStatus(t.outcomeSaved);
      } catch {
        historyStatus(t.outcomeFailed);
      }
    });
  }
  async function deliverySignature(snapshot) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(snapshot)));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }
  async function recordOffsite() {
    if (!editable()) return;
    const draft = active;
    const snapshot = quoteSnapshot(draft, draft.recipient);
    if (!snapshot) { note(t.invalidAmount); return; }
    if (!window.confirm(t.offsiteConfirm)) return;
    await manageDraft(async () => {
      try {
        const signature = await deliverySignature(snapshot);
        if (draft.offsiteId?.signature !== signature) draft.offsiteId = { id: crypto.randomUUID(), signature };
        if (draft.saved) draft.saved = await draftStore.save(draft);
        await versionStore.record({
          id: draft.offsiteId.id, request: draft.target?.id ?? null, channel: "offsite", payload: snapshot,
        });
        note(t.offsiteRecorded);
        query(".quote-history").open = true;
        await loadHistory();
      } catch {
        note(t.offsiteFailed);
      }
    });
  }
  if (versionStore) query(".quote-history").addEventListener("toggle", () => {
    if (query(".quote-history").open && !storing) void loadHistory();
  });

  async function send() {
    const draft = active;
    const text = draft.message.trim();
    if (!editable() || !text || draft.sent || draft.target?.closed || !draft.target?.id ||
        confirmation.hidden || sending) return;
    const snapshot = versionStore ? quoteSnapshot(draft) : null;
    if (versionStore && !snapshot) { note(t.invalidAmount); return; }
    sending = true;
    query(".quote-form").inert = true;
    panelState();
    try {
      const signature = snapshot ? await deliverySignature(snapshot) : undefined;
      if (draft.replyId?.text !== text || (draft.replyId.signature && draft.replyId.signature !== signature)) {
        draft.replyId = { text, id: crypto.randomUUID() };
      }
      draft.replyId.signature = signature;
      if (draft.saved) draft.saved = await draftStore.save(draft);
      if (versionStore) {
        await versionStore.record({ id: draft.replyId.id, request: draft.target.id, channel: "portal", payload: snapshot });
        onSent?.();
      } else {
        await reply(draft.target.id, draft.replyId.id, text);
      }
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
      if (versionStore && query(".quote-history").open) await loadHistory();
    } catch {
      note(t.sendFailed);
    } finally {
      sending = false;
      query(".quote-form").inert = false;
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
      const computed = scopeWorkItems(suggested, id => persianServices.get(id));
      const rows = computed?.map((row, index) => {
        const original = suggested[index].original;
        return row.scope && JSON.stringify(row.scope) === JSON.stringify(original?.scope) ? original : row;
      });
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
    if (op === "scope-question" && suggested) {
      const item = suggested[Number(button.closest("[data-scope-index]").dataset.scopeIndex)];
      const question = item.review.length ? t.askConditional : item.service === "video" ? t.askVideo
        : item.service === "website" ? t.askWebsite : scopeTemplates[item.service] ? t.askQuantity : t.askCustom;
      const copy = `${persianServices.get(item.service)} · ${question}`;
      try {
        await navigator.clipboard.writeText(copy);
        query("#quote-scope-note").textContent = t.copied;
      } catch {
        query("#quote-scope-note").textContent = copy;
      }
    }
    if (op === "cost-add" && active.costs.length < MAX_COSTS) {
      active.costs.push(emptyCost(active.currency));
      renderCosts();
      query(".quote-cost-line:last-child input").focus();
      invalidate();
    }
    if (op === "cost-remove") {
      active.costs.splice(Number(button.closest("[data-cost-index]").dataset.costIndex), 1);
      renderCosts();
      action("cost-add").focus();
      invalidate();
    }
    if (versionStore && op === "offsite") await recordOffsite();
    if (versionStore && op === "history-reload") await loadHistory();
    if (versionStore && op === "history-save") await saveOutcome(button);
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

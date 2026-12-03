import { MAX_HOURS, MAX_LINES, isService, numeric } from "./quote-model.mjs";

export const scopeTemplates = {
  website: { match: /وب ?سایت|سایت|website|web site|landing page/i,
    unit: ["صفحه", "pages"], units: "صفحه(?: ای)?|pages?", quantity: 3, base: [7, 10], per: [3, 5],
    extras: [
      ["درگاه پرداخت", "Payment integration", /درگاه پرداخت|payment gateway/i, 5, 10],
      ["پنل مدیریت محتوا", "Content management", /پنل مدیریت|مدیریت محتوا|\bcms\b/i, 6, 12],
      ["نسخهٔ چندزبانه", "Multilingual site", /چند ?زبانه|چند زبان|multilingual/i, 4, 9],
    ] },
  chatbot: { match: /چت ?بات|chat ?bot/i,
    unit: ["سناریوی مکالمه", "conversation scenarios"], units: "سناریو(?:ی مکالمه)?|(?:conversation )?scenarios?", quantity: 3, base: [8, 14], per: [2, 4],
    extras: [
      ["پایگاه دانش و RAG", "Knowledge base and RAG", /پایگاه دانش|knowledge base|\brag\b/i, 8, 18],
      ["اتصال به پیام‌رسان", "Messaging integration", /پیام ?رسان|واتس ?اپ|تلگرام|whatsapp|telegram/i, 4, 10],
      ["انتقال به اپراتور", "Human handoff", /انتقال به اپراتور|human handoff/i, 4, 8],
    ] },
  multiagent: { match: /چند ?ایجنتی?|چند ?عاملی|multi[- ]?agent/i,
    unit: ["ایجنت", "agents"], units: "ایجنت|عامل|agents?", quantity: 3, base: [18, 30], per: [7, 14],
    extras: [
      ["هماهنگی و صف وظایف", "Coordination and queues", /صف وظایف|هماهنگی|orchestration|task queue/i, 8, 17],
      ["تأیید انسانی", "Human approval", /تا[یئ]ید انسانی|human approval/i, 4, 9],
      ["ارزیابی سرتاسری", "End-to-end evaluation", /ارزیابی سرتاسری|end.to.end evaluation/i, 8, 18],
    ] },
  agent: { match: /ایجنت|عامل هوش مصنوعی|(?:ai )?agents?/i,
    unit: ["قابلیت ایجنت", "agent capabilities"], units: "قابلیت(?: ایجنت)?|(?:agent )?(?:capabilities|features?)", quantity: 3, base: [12, 20], per: [4, 8],
    extras: [
      ["اتصال به ابزار خارجی", "Tool integration", /ابزار خارجی|tool integration/i, 5, 11],
      ["تأیید انسانی", "Human approval", /تا[یئ]ید انسانی|human approval/i, 4, 9],
      ["ثبت گزارش و ارزیابی", "Logging and evaluation", /ثبت گزارش|logging|ارزیابی/i, 6, 14],
    ] },
  video: { match: /ویدیو(?:ی|ها)?|ویدئو(?:ی|ها)?|videos?/i,
    unit: ["دقیقهٔ ویدیو", "video minutes"], units: "دقیقه(?: ای)?|minutes?", quantity: 1, base: [3, 6], per: [5, 11],
    extras: [
      ["سناریو و استوری‌بورد", "Script and storyboard", /استوری ?بورد|storyboard/i, 3, 7],
      ["گویندگی و زیرنویس", "Voiceover and subtitles", /گویندگی|زیرنویس|voice.?over|subtitles?/i, 2, 5],
      ["شخصیت ثابت در نماها", "Consistent character", /شخصیت ثابت|consistent character/i, 4, 10],
    ] },
  content: { match: /استراتژی محتوا|استراتژی تولید محتوا|content strategy/i,
    unit: ["کانال انتشار", "channels"], units: "کانال(?: انتشار)?|channels?", quantity: 2, base: [5, 9], per: [4, 8],
    extras: [
      ["تقویم محتوایی یک‌ماهه", "Monthly editorial calendar", /تقویم محتوا|content calendar/i, 4, 8],
      ["تحلیل رقبا", "Competitor analysis", /تحلیل رقبا|competitor analysis/i, 3, 6],
      ["نمونهٔ محتوا", "Content samples", /نمونه محتوا|content samples?/i, 3, 7],
    ] },
  automation: { match: /اتوماسیون|گردش ?کار|ورک ?فلو|workflows?|automation/i,
    unit: ["گردش‌کار", "workflows"], units: "گردش ?کار|ورک ?فلو|workflows?", quantity: 2, base: [5, 9], per: [4, 9],
    extras: [
      ["اتصال به CRM", "CRM integration", /\bcrm\b/i, 4, 9],
      ["مدیریت خطا و تلاش مجدد", "Retries and error handling", /مدیریت خطا|تلاش مجدد|retries|error handling/i, 4, 8],
      ["تأیید انسانی", "Human approval", /تا[یئ]ید انسانی|human approval/i, 3, 6],
    ] },
};

const persianNumber = new Intl.NumberFormat("fa-IR");
const factors = { simple: 0.75, standard: 1, advanced: 1.6 };
const persian = ["یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه", "ده", "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده", "بیست"];
const english = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const words = new Map([persian, english].flatMap(list => list.map((word, i) => [word, i + 1])));
words.set("یه", 1);
const countPattern = [...words.keys()].join("|");
const left = "(?<![\\p{L}\\p{N}.,])";
const right = "(?![\\p{L}\\p{N}])";
const excluded = /(?:^|\s)(?:بدون|no|without) +(?:(?:a|an) +)?$/u;
const declined = /^\s*(?:را\s+)?(?:نمی ?خوا(?:هم|هیم|هد|م|یم|د)|لازم نیست|نیاز نیست|نمی ?شود|not needed|not required)/u;
const uncertain = /(?:^|\s)(?:شاید|احتمالا|maybe|possibly) +$/u;
const conditional = /^\s*(?:را\s+)?(?:(?:بعدا|بعدتر)\s|(?:بررسی|اختیاری|در صورت نیاز|مورد بررسی)|(?:later|optional|if needed)\b)/u;
const sentenceEnd = /[؛;.!?؟\n]/u;
const normalize = text => text.toLowerCase().replace(/‌/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ۀ/g, "ه").replace(/[\u064b-\u0652]/gu, "").replace(/[۰-۹٠-٩]/g, digit => numeric(digit)).replace(/[^\S\r\n]+/gu, " ");

function quantities(text, units, service) {
  const count = `(\\d+(?:[٫.]\\d+)?|${countPattern}${service === "video" ? "|نیم|half" : ""})`;
  const match = new RegExp(`${left}${count}[ -]*(${units}${service === "video" ? "|ثانیه|seconds?" : ""})${right}`, "gu");
  const matches = [...text.matchAll(match)];
  const countRange = new RegExp(`(?:\\d+|${countPattern})(?: *[-–—] *| +(?:تا|to|or|یا) +)$`, "u");
  if (matches.some(({ index }) => countRange.test(text.slice(0, index)))) return "";
  const values = matches.map(([, value, unit]) => {
    const number = value === "نیم" || value === "half" ? 0.5 : words.get(value) ?? numeric(value);
    return /ثانیه|seconds?/u.test(unit) ? number / 60 : number;
  });
  if (!values.length && service === "website") {
    const labeled = /(?:تعداد )?صفحات(?: سایت)?\s*[:：]\s*(\d+)(?![\d.٫])/u.exec(text);
    if (labeled) values.push(Number(labeled[1]));
  }
  const counts = new Set(values);
  const [quantity] = counts;
  return counts.size === 1 && validQuantity(service, quantity) ? String(quantity) : "";
}

export const validQuantity = (service, value) => value > 0 && value <= 100 &&
  (service === "video" ? value >= 1 / 60 : Number.isInteger(value));

export function scopeItem(service, defaults = false) {
  if (!isService(service)) service = "custom";
  const template = scopeTemplates[service];
  return { service, quantity: defaults && template ? String(template.quantity) : "", complexity: "standard", extras: [], title: "", min: "", max: "", evidence: "", review: [], excluded: [] };
}

export function analyzeBrief(brief, hint = "") {
  const text = normalize(brief);
  const candidates = Object.entries(scopeTemplates).flatMap(([service, { match }]) =>
    [...text.matchAll(new RegExp(`${left}(?:${match.source})${right}`, "gui"))]
      .map(result => ({ service, start: result.index, end: result.index + result[0].length })));
  candidates.sort((first, second) => first.start - second.start || second.end - first.end);
  const matches = [];
  const countedAgent = new RegExp(`(?:\\d+|${countPattern})[ -]+$`, "u");
  for (const candidate of candidates) {
    const previous = matches.at(-1);
    if (previous?.end > candidate.start) continue;
    const prefix = text.slice(0, candidate.start);
    if (excluded.test(prefix) || declined.test(text.slice(candidate.end))) continue;
    if (candidate.service === "agent" && previous?.service === "multiagent" &&
        !/[؛;.!?؟\n]/u.test(text.slice(previous.end, candidate.start)) && countedAgent.test(prefix)) continue;
    matches.push(candidate);
  }
  const counts = new Map();
  for (const { service } of matches) counts.set(service, (counts.get(service) ?? 0) + 1);
  const portions = matches.map((match, index) => {
    const sameService = counts.get(match.service) > 1;
    const start = sameService ? match.start : matches[index - 1]?.end ?? 0;
    const end = matches[index + 1]?.start ?? text.length;
    const after = text.slice(match.start, end).split(sentenceEnd)[0];
    const before = text.slice(start, match.start).split(sentenceEnd).at(-1);
    return { ...match, after, before, sameService };
  });
  const items = [];
  for (const part of portions) {
    const { service, after, before, sameService } = part;
    if (!sameService && items.some(item => item.service === service)) continue;
    const item = scopeItem(service);
    item.evidence = after.trim().slice(0, 160);
    item.quantity = quantities(after, scopeTemplates[service].units, service) ||
      (!sameService ? quantities(before + after, scopeTemplates[service].units, service) : "");
    items.push(item);
    if (uncertain.test(text.slice(0, part.start)) || conditional.test(text.slice(part.end)) || /(?:بعدا|بعدتر)\s+(?:بررسی|تصمیم)|(?:در صورت نیاز|اختیاری)\s*$/u.test(after)) {
      item.review.push("conditional-service");
    }
  }
  if (!items.length && !candidates.length && isService(hint) && hint !== "custom") {
    const item = scopeItem(hint);
    item.quantity = quantities(text, scopeTemplates[hint].units, hint);
    items.push(item);
  }
  // Assign an option to the most recent service mention, or the next mention if it leads the sentence.
  for (const service of new Set(items.map(item => item.service))) {
    for (const [option, [, , pattern]] of scopeTemplates[service].extras.entries()) {
      for (const feature of text.matchAll(new RegExp(pattern.source, "gui"))) {
        const start = feature.index;
        const before = text.slice(0, start);
        const after = text.slice(start + feature[0].length);
        const previous = portions.filter(item => item.start <= start).at(-1);
        const next = portions.find(item => item.start > start);
        const nearest = previous && !sentenceEnd.test(text.slice(previous.start, start)) ? previous : next ?? previous;
        if (nearest && nearest.service !== service) continue;
        const serviceItems = items.filter(item => item.service === service);
        const itemIndex = portions.filter(item => item.service === service).indexOf(nearest);
        const target = serviceItems[itemIndex] ?? serviceItems[0];
        const group = excluded.test(before) || declined.test(after) ? target.excluded
          : uncertain.test(before) || conditional.test(after) ? target.review : target.extras;
        if (!group.includes(option)) group.push(option);
      }
    }
  }
  return items.slice(0, MAX_LINES);
}

export function scopeWorkItems(items, serviceLabel) {
  if (!items.length || items.length > MAX_LINES) return null;
  const rows = [];
  for (const item of items) {
    if (item.review?.includes("conditional-service") && !item.confirmed) return null;
    const template = scopeTemplates[item.service];
    if (!template) {
      const title = item.title.trim();
      const min = numeric(item.min);
      const max = numeric(item.max);
      if (!title || title.length > 140 || !Number.isFinite(min) || !Number.isFinite(max) ||
          min < 0 || max <= 0 || max < min || max > MAX_HOURS) return null;
      rows.push({ title, min, max });
      continue;
    }
    const quantity = numeric(item.quantity);
    const factor = factors[item.complexity];
    if (!validQuantity(item.service, quantity) || !factor) return null;
    const selected = [...new Set(item.extras)].sort((a, b) => a - b);
    const extras = selected.map(index => template.extras[index]).filter(Boolean);
    const hours = template.base.map((base, i) =>
      Math.ceil((base + quantity * template.per[i]) * factor) + extras.reduce((sum, item) => sum + item[i + 3], 0));
    const unit = item.service === "video" && quantity < 1
      ? `${persianNumber.format(Math.round(quantity * 60))} ثانیهٔ ویدیو`
      : `${persianNumber.format(quantity)} ${template.unit[0]}`;
    const title = `${serviceLabel(item.service)} · ${[unit, ...extras.map(extra => extra[0])].join("، ")}`;
    rows.push({
      title, min: hours[0], max: hours[1],
      scope: { service: item.service, quantity: item.quantity, complexity: item.complexity, extras: selected },
    });
  }
  return rows;
}

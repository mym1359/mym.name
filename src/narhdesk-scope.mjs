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
const normalize = text => text.toLowerCase().replace(/‌/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/ۀ/g, "ه").replace(/[۰-۹٠-٩]/g, digit => numeric(digit)).replace(/[^\S\r\n]+/gu, " ");

function quantities(text, units) {
  const match = new RegExp(`${left}(\\d+|${countPattern})[ -]*(?:${units})${right}`, "gu");
  const matches = [...text.matchAll(match)];
  const countRange = new RegExp(`(?:\\d+|${countPattern})(?: *[-–—] *| +(?:تا|to|or|یا) +)$`, "u");
  if (matches.some(({ index }) => countRange.test(text.slice(0, index)))) return "";
  const counts = new Set(matches.map(([, value]) => words.get(value) ?? Number(value)));
  const [count] = counts;
  return counts.size === 1 && count > 0 && count <= 100 ? String(count) : "";
}

export function scopeItem(service, defaults = false) {
  if (!isService(service)) service = "custom";
  const template = scopeTemplates[service];
  return { service, quantity: defaults && template ? String(template.quantity) : "", complexity: "standard", extras: [], title: "", min: "", max: "" };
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
    if (excluded.test(prefix)) continue;
    if (candidate.service === "agent" && previous?.service === "multiagent" &&
        !/[؛;.!?؟\n]/u.test(text.slice(previous.end, candidate.start)) && countedAgent.test(prefix)) continue;
    matches.push(candidate);
  }
  const types = [...new Set(matches.map(match => match.service))];
  if (types.length === 0 && isService(hint) && hint !== "custom") types.push(hint);
  return types.map(service => {
    const { units, extras } = scopeTemplates[service];
    const item = scopeItem(service);
    item.quantity = quantities(text, units);
    // Assign features to the nearest service in the same sentence.
    for (const [index, [, , pattern]] of extras.entries()) {
      const features = [...text.matchAll(new RegExp(pattern.source, "gui"))];
      const belongs = features.some(feature => {
        const index = feature.index;
        if (excluded.test(text.slice(0, index))) return false;
        const preceding = matches.filter(match => match.start <= index).at(-1);
        const following = matches.find(match => match.start > index);
        const nearest = preceding && !/[؛;.!?؟\n]/u.test(text.slice(preceding.end, index))
          ? preceding : following;
        return types.length === 1 || nearest?.service === service;
      });
      if (belongs) item.extras.push(index);
    }
    return item;
  });
}

export function scopeWorkItems(items, serviceLabel) {
  if (!items.length || items.length > MAX_LINES) return null;
  const rows = [];
  for (const item of items) {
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
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100 || !factor) return null;
    const extras = item.extras.map(index => template.extras[index]).filter(Boolean);
    const hours = template.base.map((base, i) =>
      Math.ceil((base + quantity * template.per[i]) * factor) + extras.reduce((sum, item) => sum + item[i + 3], 0));
    const unit = `${persianNumber.format(quantity)} ${template.unit[0]}`;
    const title = `${serviceLabel(item.service)} · ${[unit, ...extras.map(extra => extra[0])].join("، ")}`;
    rows.push({ title, min: hours[0], max: hours[1] });
  }
  return rows;
}

import countryCurrencies from "country-to-currency";

export const BASE_RATE = 30;
export const MAX_LINES = 12;
export const MAX_BRIEF = 5000;
export const MAX_HOURS = 10000;

export const services = {
  website: ["وب‌سایت", "Website", 18, 45],
  chatbot: ["چت‌بات", "Chatbot", 15, 38],
  agent: ["ایجنت", "AI agent", 22, 58],
  multiagent: ["سیستم چندایجنتی", "Multi-agent system", 38, 100],
  video: ["ویدیوی هوش مصنوعی", "AI video", 8, 25],
  content: ["استراتژی محتوا", "Content strategy", 8, 24],
  automation: ["اتوماسیون فرایند", "Workflow automation", 12, 35],
  custom: ["پروژه سفارشی", "Custom project", 10, 35],
};

export const serviceOptions = (lang) =>
  Object.entries(services).map(([id, labels]) => [id, labels[lang === "fa" ? 0 : 1]]);

export const isCountry = (code) =>
  typeof code === "string" && Object.hasOwn(countryCurrencies, code);
export const isService = (id) =>
  typeof id === "string" && Object.hasOwn(services, id);

export function countryOptions(lang) {
  const display = new Intl.DisplayNames([lang], { type: "region" });
  return Object.keys(countryCurrencies)
    .map((code) => [code, display.of(code)])
    .sort((a, b) => a[1].localeCompare(b[1], lang));
}

export const currencies = [...new Set([
  "USD", "TOMAN", "IRR", ...Object.values(countryCurrencies).filter((code) => code !== "XXX"),
])];

export const isCurrency = (code) => currencies.includes(code);
export const defaultCurrency = (country) => {
  if (country === "IR") return "TOMAN";
  const code = isCountry(country) ? countryCurrencies[country] : "";
  return isCurrency(code) ? code : "USD";
};

export function currencyOptions(lang) {
  const display = new Intl.DisplayNames([lang], { type: "currency" });
  return currencies.map((code) => [
    code, code === "TOMAN" ? (lang === "fa" ? "تومان" : "Iranian toman") : `${display.of(code)} (${code})`,
  ]);
}

export function estimateTemplate(service, lang) {
  const [fa, en, min, max] = services[isService(service) ? service : "custom"];
  const words = lang === "fa"
    ? ["بررسی نیاز و طراحی", "اجرا", "بازبینی، اصلاح و تحویل"]
    : ["Discovery and design", "Implementation", "Review, revisions and delivery"];
  const low = [Math.ceil(min * 0.2), Math.round(min * 0.6)];
  const high = [Math.ceil(max * 0.2), Math.round(max * 0.6)];
  return [
    { title: words[0], min: low[0], max: high[0] },
    { title: `${words[1]} · ${lang === "fa" ? fa : en}`, min: low[1], max: high[1] },
    { title: words[2], min: min - low[0] - low[1], max: max - high[0] - high[1] },
  ];
}

export function numeric(value) {
  const normalized = String(value ?? "").trim()
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$|^\.\d+$/.test(normalized)) return NaN;
  return Number(normalized.replaceAll(",", ""));
}

export function readEstimate(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > MAX_LINES) return null;
  const valid = rows.map((row) => ({
    title: typeof row?.title === "string" ? row.title.trim() : "",
    min: numeric(row?.min),
    max: numeric(row?.max),
  }));
  if (valid.some(({ title, min, max }) =>
    !title || title.length > 140 || !Number.isFinite(min) || !Number.isFinite(max) ||
    min < 0 || max < min || max > MAX_HOURS)) return null;
  return valid.some(({ max }) => max > 0) ? valid : null;
}

function currencyScale(currency) {
  if (currency === "TOMAN") return 1;
  const format = new Intl.NumberFormat("en", { style: "currency", currency });
  return 10 ** format.resolvedOptions().maximumFractionDigits;
}

export function calculatePrice(rows, currency, rate) {
  const estimate = readEstimate(rows);
  const conversion = currency === "USD" ? 1 : numeric(rate);
  if (!estimate || !isCurrency(currency) || !Number.isFinite(conversion) || conversion <= 0) return null;
  const minHours = estimate.reduce((sum, row) => sum + row.min, 0);
  const maxHours = estimate.reduce((sum, row) => sum + row.max, 0);
  const usdMin = minHours * BASE_RATE;
  const usdMax = maxHours * BASE_RATE;
  const scale = currencyScale(currency);
  const low = usdMin * conversion * scale;
  const high = usdMax * conversion * scale;
  if (high > Number.MAX_SAFE_INTEGER) return null;
  const floor = Math.floor(low + Math.min(1e-6, Math.abs(low) * Number.EPSILON * 4));
  const ceiling = Math.ceil(high - Math.min(1e-6, Math.abs(high) * Number.EPSILON * 4));
  return {
    minHours, maxHours, usdMin, usdMax, scale,
    min: floor / scale,
    max: ceiling / scale,
    midpoint: (floor + Math.round((ceiling - floor) / 2)) / scale,
  };
}

export function quoteAmount(value, price) {
  const amount = numeric(value);
  if (!price || !Number.isFinite(amount) || amount <= 0 || amount < price.min || amount > price.max) return null;
  const minor = amount * price.scale;
  return Math.abs(minor - Math.round(minor)) < 1e-6 ? amount : null;
}

export function formatMoney(amount, currency, locale = "fa-IR") {
  if (currency === "TOMAN")
    return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount)} ${locale.startsWith("fa") ? "تومان" : "toman"}`;
  const numericLocale = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" });
  return numericLocale.format(amount);
}

export function persianQuote({ subject, rows, amount, currency, terms = {} }) {
  const scope = rows.map(({ title }) => `• ${title}`).join("\n");
  const revisions = numeric(terms.revisions);
  const expiry = Date.parse(`${terms.validUntil}T00:00:00Z`);
  const entries = [
    ["زمان‌بندی تحویل", terms.timeline?.trim()],
    ["دورهای بازبینی", Number.isInteger(revisions) ? new Intl.NumberFormat("fa-IR").format(revisions) : ""],
    ["فرضیات و پیش‌نیازها", terms.assumptions?.trim()],
    ["خارج از محدوده", terms.exclusions?.trim()],
    ["اعتبار پیشنهاد تا", Number.isFinite(expiry) ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      dateStyle: "long", timeZone: "UTC",
    }).format(expiry) : ""],
  ].filter(([, value]) => value);
  const conditions = entries.map(([label, value]) => `• ${label} — ${value}`).join("\n");
  const termsBlock = conditions ? `\n\nشرایط پیشنهاد\n${conditions}` : "";
  return `سلام، وقت بخیر\n\nممنونم که جزئیات پروژهٔ «${subject.trim()}» را فرستادید. برای محدودهٔ زیر، مبلغ پیشنهادی من ${formatMoney(amount, currency)} است.\n\n${scope}${termsBlock}\n\nاگر این محدوده و مبلغ برایتان مناسب است، خوشحال می‌شوم دربارهٔ زمان‌بندی و قدم بعدی هماهنگ کنیم.\n\nبا احترام\nمحمد یداله مقدم`;
}

export function requestBrief(body, country, service) {
  const fields = [];
  if (isCountry(country)) fields.push(`Country / کشور: ${country}`);
  if (isService(service)) fields.push(`Project type / نوع پروژه: ${service}`);
  return fields.length ? `${fields.join("\n")}\n\n${body.trim()}` : body.trim();
}

export function readRequestBrief(body) {
  const parts = body.split("\n\n");
  const fields = parts[0].split("\n");
  let country = "", service = "";
  for (const field of fields) {
    if (field.startsWith("Country / کشور: ")) country = field.slice("Country / کشور: ".length);
    if (field.startsWith("Project type / نوع پروژه: ")) service = field.slice("Project type / نوع پروژه: ".length);
  }
  country = isCountry(country) ? country : "";
  service = isService(service) ? service : "";
  return { country, service, body: parts.length > 1 && (country || service) ? parts.slice(1).join("\n\n") : body };
}

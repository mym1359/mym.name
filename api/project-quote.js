import { isCurrency } from "../src/quote-model.mjs";

async function isAdmin(authorization) {
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const apiOrigin = process.env.SUPABASE_URL;
  if (!apiKey || !apiOrigin) throw Error("Admin authorization unavailable");
  const response = await fetch(new URL("/rest/v1/rpc/mym_is_admin", apiOrigin), {
    method: "POST",
    headers: {
      apikey: apiKey,
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw Error("Admin authorization unavailable");
  return (await response.json()) === true;
}

export function validQuoteInput(body) {
  return body?.action === "rate" && isCurrency(body.currency);
}

const iranMarketUrl = "https://nerkhara.com/api/v1/latest/usd.json";

async function getIranRate(currency) {
  const response = await fetch(iranMarketUrl, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw Error("Iran exchange rate unavailable");
  const { api, item } = await response.json();
  if (api !== "nerkhara/v1" || item?.id !== "usd" || item.unit !== "IRT" ||
      item.stale !== false || !Number.isFinite(item.price) || item.price <= 0 || item.price > 100000000 ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?$/.test(item.updated_utc)) return null;
  const timestamp = Date.parse(item.updated_utc.endsWith("Z") ? item.updated_utc : item.updated_utc + "Z");
  const age = Date.now() - timestamp;
  if (!Number.isFinite(age) || age < -300000 || age > 24 * 60 * 60 * 1000) return null;
  const observedAt = new Date(timestamp).toISOString();
  return {
    rate: item.price * (currency === "IRR" ? 10 : 1),
    date: observedAt.slice(0, 10),
    observedAt,
    source: "nerkhara",
  };
}

async function getRate(currency) {
  if (currency === "TOMAN" || currency === "IRR") return getIranRate(currency);
  if (currency === "USD") return { rate: 1, date: null };
  const response = await fetch(`https://api.frankfurter.dev/v2/rate/USD/${currency}`, {
    signal: AbortSignal.timeout(6000),
  });
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) throw Error("Exchange rate unavailable");
  const quote = await response.json();
  if (quote.base !== "USD" || quote.quote !== currency ||
    !Number.isFinite(quote.rate) || quote.rate <= 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(quote.date)) throw Error("Invalid exchange rate");
  return { rate: quote.rate, date: quote.date };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  const authorization = req.headers.authorization ?? "";
  if (typeof authorization !== "string" || !/^Bearer [A-Za-z0-9._-]{16,8192}$/.test(authorization)) {
    return res.status(401).end();
  }
  if (!req.headers["content-type"]?.startsWith("application/json")) return res.status(415).end();
  if (!validQuoteInput(req.body)) return res.status(400).end();
  try {
    if (!(await isAdmin(authorization))) return res.status(403).end();
    const rate = await getRate(req.body.currency);
    return rate ? res.status(200).json(rate) : res.status(422).end();
  } catch {
    return res.status(503).end();
  }
}

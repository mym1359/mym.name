import assert from "node:assert/strict";
import test from "node:test";
import { analyzeBrief, scopeItem, scopeTemplates, scopeWorkItems } from "../src/narhdesk-scope.mjs";
import { compareEffort, costText, quoteSnapshot, readCosts } from "../src/quote-records.mjs";
import handler from "../api/project-quote.js";
import {
  calculatePrice, defaultCurrency, estimateTotals, numeric, persianQuote, quoteAmount,
  readRequestBrief, requestBrief, services,
} from "../src/quote-model.mjs";

test("quote totals preserve the USD range and apply an editable client currency rate", () => {
  const rows = [{ title: "ساخت", min: "۲۰", max: "۳۵" }];
  const usd = calculatePrice(rows, "USD");
  assert.deepEqual([usd.min, usd.max, usd.midpoint], [600, 1050, 825]);
  const cad = calculatePrice(rows, "CAD", "۱٫۳۷۵");
  assert.deepEqual([cad.min, cad.max, cad.midpoint], [825, 1443.75, 1134.38]);
  assert.equal(quoteAmount("۱٬۲۰۰", cad), 1200);
  assert.equal(quoteAmount("۱٬۲۰۰٫۰۰۱", cad), null);
  assert.equal(quoteAmount("۸۲۴", cad), 824);
  assert.equal(quoteAmount("0", cad), null);
  assert.equal(calculatePrice(rows, "CAD", ""), null);
  assert.equal(calculatePrice([{ title: "X", min: "8", max: "4" }], "USD"), null);
  assert.equal(calculatePrice([{ title: "X", min: "0", max: "0" }], "USD"), null);
  assert.equal(numeric("1,2"), NaN);
  assert.equal(defaultCurrency("CA"), "CAD");
  assert.equal(defaultCurrency("IR"), "TOMAN");
  assert.equal(defaultCurrency(""), "USD");
  const toman = calculatePrice(rows, "TOMAN", "۸۰٬۰۰۰");
  assert.deepEqual([toman.min, toman.max], [48000000, 84000000]);
  const message = persianQuote({ subject: "پروژه نمونه", rows, currency: "TOMAN", amount: 50000000 });
  assert.match(message, /۵۰٬۰۰۰٬۰۰۰ تومان/);
  assert.match(message, /پروژه نمونه/);
  assert.doesNotMatch(message, /ساعت|USD/);
});

test("the Persian Quote Message includes only populated terms and localizes the validity date", () => {
  const quote = {
    subject: "وب‌سایت",
    rows: [{ title: "طراحی سایت", min: 20, max: 35 }],
    amount: 825,
    currency: "USD",
  };
  assert.doesNotMatch(persianQuote(quote), /شرایط پیشنهاد/);
  const validity = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date("2027-01-15T00:00:00Z"));
  const message = persianQuote({ ...quote, terms: {
    timeline: "دو هفته پس از دریافت محتوا",
    revisions: "۰",
    assumptions: "محتوا را مشتری ارائه می‌دهد",
    exclusions: "هزینه میزبانی",
    validUntil: "2027-01-15",
  } });
  assert.ok(message.includes("• زمان‌بندی تحویل — دو هفته پس از دریافت محتوا"));
  assert.ok(message.includes("• دورهای بازبینی — ۰"));
  assert.ok(message.includes("• فرضیات و پیش‌نیازها — محتوا را مشتری ارائه می‌دهد"));
  assert.ok(message.includes("• خارج از محدوده — هزینه میزبانی"));
  assert.ok(message.includes("• اعتبار پیشنهاد تا — " + validity));
  assert.ok(message.includes("طراحی سایت"));
});

test("all service templates form a valid range and consultation request metadata is optional", () => {
  assert.deepEqual(Object.keys(scopeTemplates).sort(), Object.keys(services).filter(id => id !== "custom").sort());
  for (const id of Object.keys(scopeTemplates)) {
    const row = scopeWorkItems([scopeItem(id, true)], service => services[service][0]);
    const estimated = calculatePrice(row, "USD");
    assert.ok(estimated.minHours > 0 && estimated.maxHours > estimated.minHours);
  }
  const custom = { ...scopeItem("custom"), title: "مشاوره", min: "۲", max: "۴" };
  assert.deepEqual(scopeWorkItems([custom], () => ""), [{ title: "مشاوره", min: 2, max: 4 }]);
  const original = "محتوای درخواست\n\nخط دوم";
  assert.equal(requestBrief(original, "", ""), original);
  assert.deepEqual(readRequestBrief(original), { body: original, country: "", service: "" });
  assert.deepEqual(readRequestBrief(requestBrief(original, "CA", "agent")), {
    body: original, country: "CA", service: "agent",
  });
});

test("the quote API authorizes FX access and rejects external brief analysis", async (t) => {
  const env = {
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_URL: "https://db.example",
  };
  const previous = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const token = "Bearer sample.jwt.for.admin";
  const calls = [];
  let admin = false;
  let iranStale = false;
  let iranUnit = "IRT";
  const iranTime = new Date().toISOString();
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(String(url));
    if (String(url).includes("/rpc/mym_is_admin")) {
      assert.equal(options.headers.Authorization, token);
      assert.equal(options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
      return Response.json(admin);
    }
    if (String(url) === "https://api.frankfurter.dev/v2/rate/USD/EUR") {
      return Response.json({ base: "USD", quote: "EUR", rate: 0.92, date: "2026-11-30" });
    }
    if (String(url) === "https://nerkhara.com/api/v1/latest/usd.json") {
      return Response.json({ api:"nerkhara/v1", item:{ id:"usd", unit:iranUnit, price:298275,
        stale:iranStale, updated_utc:iranTime.slice(0,19) } });
    }
    assert.fail("Unexpected external request: " + url);
  });
  async function run(body, authorization = token) {
    const res = {
      setHeader() {},
      status(status) { this.code = status; return this; },
      json(data) { this.body = data; },
      end() {},
    };
    await handler({ method: "POST", headers: { authorization, "content-type": "application/json" }, body }, res);
    return [res.code, res.body];
  }
  const rate = { action: "rate", currency: "EUR" };
  assert.equal((await run(rate, ""))[0], 401);
  assert.equal(calls.length, 0);
  assert.equal((await run(rate))[0], 403);
  assert.equal(calls.length, 1);

  admin = true;
  assert.deepEqual(await run(rate), [200, { rate: 0.92, date: "2026-11-30" }]);
  const iranQuote = currency => run({ action:"rate", currency });
  const [marketCode, marketRate] = await iranQuote("TOMAN");
  assert.equal(marketCode, 200);
  assert.deepEqual([marketRate.rate, marketRate.source, marketRate.date], [298275, "nerkhara", iranTime.slice(0,10)]);
  assert.equal((await iranQuote("IRR"))[1].rate, 2982750);
  iranStale = true;
  assert.equal((await iranQuote("TOMAN"))[0], 422);
  iranStale = false;
  iranUnit = "USD";
  assert.equal((await iranQuote("TOMAN"))[0], 422);
  const estimate = { action: "estimate", service: "website", lang: "fa", brief: "Site with a booking calendar" };
  const previousCalls = calls.length;
  assert.equal((await run(estimate))[0], 400);
  assert.equal(calls.length, previousCalls);
});

test("Narhdesk waits for missing scope and sums the confirmed service ranges", () => {
  const scope = analyzeBrief("سایت سه‌صفحه‌ای و چت‌بات می‌خواهم");
  assert.deepEqual(scope.map(({ service, quantity }) => [service, quantity]), [
    ["website", "3"], ["chatbot", ""],
  ]);
  assert.equal(scopeWorkItems(scope, id => services[id][0]), null);
  scope[1].quantity = "۲";
  const rows = scopeWorkItems(scope, id => services[id][0]);
  assert.deepEqual(rows.map(({ min, max }) => [min, max]), [[16, 25], [12, 22]]);
  const rated = calculatePrice(rows, "USD");
  assert.deepEqual([rated.min, rated.max], [840, 1410]);
  const message = persianQuote({ subject: "پروژه ترکیبی", rows, amount: 1200, currency: "USD" });
  assert.match(message, /وب‌سایت[\s\S]+چت‌بات/);
  assert.doesNotMatch(message, /۸۴۰|۱٬۴۱۰/);
});

test("Narhdesk highlights explicit quantities and leaves uncertain inputs for review", () => {
  const scope = analyzeBrief("A 3-page website without a payment gateway and a chatbot with ٢ scenarios");
  assert.deepEqual(scope.map(({ service, quantity, extras }) => [service, quantity, extras]), [
    ["website", "3", []], ["chatbot", "2", []],
  ]);
  assert.deepEqual(analyzeBrief("سیستم چندایجنتی با ۳ ایجنت").map(({ service, quantity }) => [service, quantity]),
    [["multiagent", "3"]]);
  assert.equal(analyzeBrief("یک سایت با ۳ تا ۵ صفحه")[0].quantity, "");
  assert.deepEqual(analyzeBrief("به توضیحات بیشتر نیاز داریم"), []);
});


test("Narhdesk handles negation, conditional options, grouped quantities and short video", () => {
  const label = id => services[id][0];
  assert.deepEqual(analyzeBrief("سایت ۳ صفحه می‌خواهم و درگاه پرداخت نمی‌خواهم")[0].extras, []);
  const [optional] = analyzeBrief("سایت ۳ صفحه؛ درگاه پرداخت بعداً بررسی شود");
  assert.deepEqual(optional.extras, []);
  assert.deepEqual(optional.review, [0]);
  assert.equal(analyzeBrief("تعداد صفحات سایت: ۵")[0].quantity, "5");
  assert.deepEqual(analyzeBrief("یک سایت ۳ صفحه و یک سایت ۵ صفحه برای دو برند").map(item => item.quantity), ["3", "5"]);
  const [shortVideo] = scopeWorkItems(analyzeBrief("یک ویدیوی ۳۰ ثانیه می‌خواهم"), label);
  assert.match(shortVideo.title, /۳۰ ثانیه/);
  assert.equal(shortVideo.scope.quantity, "0.5");
  const conditional = analyzeBrief("ویدیوی ۲ دقیقه در صورت نیاز");
  assert.equal(scopeWorkItems(conditional, label), null);
  conditional[0].confirmed = true;
  assert.ok(scopeWorkItems(conditional, label));
});

test("Labor ranges persist without FX and third-party charges are quoted independently", () => {
  const rows = [{ title: "سایت", min: 28, max: 47 }];
  assert.deepEqual(estimateTotals(rows), { minHours: 28, maxHours: 47, usdMin: 840, usdMax: 1410 });
  assert.equal(calculatePrice(rows, "TOMAN", ""), null);
  const costs = [{ title: "هاست", amount: "۲۵", currency: "USD", frequency: "monthly", payer: "client" }];
  const lines = costText(readCosts(costs));
  const message = persianQuote({ subject: "سایت", amount: 100000000, currency: "TOMAN", rows, costLines: lines });
  assert.match(message, /۱۰۰٬۰۰۰٬۰۰۰ تومان/);
  assert.match(message, /هاست.*USD.*ماهانه.*مشتری/);
  const snapshot = quoteSnapshot({ subject: "سایت", amount: "100000000", currency: "TOMAN", rate: "100000",
    rateDate: null, rows, costs, message }, "مشتری نمونه");
  assert.deepEqual([snapshot.amount, snapshot.exchange_rate, snapshot.min_hours, snapshot.max_hours], [100000000, 100000, 28, 47]);
  assert.equal(snapshot.costs[0].currency, "USD");
  assert.deepEqual([compareEffort(40, 28, 47, false), compareEffort(48, 28, 47, false),
    compareEffort(48, 28, 47, true)], ["within", "above", "changed"]);
});

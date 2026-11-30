import assert from "node:assert/strict";
import test from "node:test";
import handler from "../api/project-quote.js";
import {
  calculatePrice, defaultCurrency, estimateTemplate, numeric, persianQuote, quoteAmount,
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
  assert.equal(quoteAmount("۸۲۴", cad), null);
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
  for (const id of Object.keys(services)) {
    const estimated = calculatePrice(estimateTemplate(id, "fa"), "USD");
    assert.deepEqual([estimated.minHours, estimated.maxHours], services[id].slice(2));
  }
  const original = "محتوای درخواست\n\nخط دوم";
  assert.equal(requestBrief(original, "", ""), original);
  assert.deepEqual(readRequestBrief(original), { body: original, country: "", service: "" });
  assert.deepEqual(readRequestBrief(requestBrief(original, "CA", "agent")), {
    body: original, country: "CA", service: "agent",
  });
});

test("the quote API authorizes the caller before calling FX or AI providers", async (t) => {
  const env = {
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    SUPABASE_URL: "https://db.example",
    GROQ_API_KEY: "test-only",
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
  let item = { title: "آزمایش", min: 1, max: 3 };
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
    assert.equal(String(url), "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(options.headers.Authorization, "Bearer test-only");
    assert.deepEqual(JSON.parse(JSON.parse(options.body).messages[1].content), {
      service: "website", brief: "Site with a booking calendar",
    });
    const content = JSON.stringify({ items: [item] });
    return Response.json({ choices: [{ message: { content } }] });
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
  assert.equal((await run({ action: "rate", currency: "TOMAN" }))[0], 400);
  const estimate = { action: "estimate", service: "website", lang: "fa", brief: "Site with a booking calendar" };
  assert.deepEqual(await run(estimate), [200, { items: [item] }]);
  item = { title: "Invalid", min: 3, max: 1 };
  assert.equal((await run(estimate))[0], 503);
});

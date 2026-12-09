import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import webhook from "../api/telegram-consult.js";

const envValues = {
  MYM_TELEGRAM_BOT_TOKEN: "10000:test",
  MYM_TELEGRAM_CHAT_ID: "9000",
  MYM_TELEGRAM_WEBHOOK_SECRET: "a".repeat(64),
  MYM_ANALYTICS_TOKEN: "b".repeat(64),
  SUPABASE_URL: "https://db.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  GROQ_API_KEY: "model-test-only",
};
const secret = envValues.MYM_TELEGRAM_WEBHOOK_SECRET;
const headers = { "x-telegram-bot-api-secret-token": secret };
const auth = {
  authorization: "Bearer " + createHmac("sha256", secret).update("mym-telegram-webhook-setup-v1").digest("hex"),
};

function update(id, chat, text, extra = {}) {
  return {
    update_id: id,
    message: {
      message_id: id + 1000, chat: { id: chat, type: "private" },
      from: { id: chat, is_bot: false }, text, ...extra,
    },
  };
}

async function deliver(body, sentHeaders = headers) {
  const res = {
    setHeader() {},
    end() {},
    status(code) { this.code = code; return this; },
    json(result) { this.result = result; },
  };
  await webhook({ method: "POST", headers: sentHeaders, body }, res);
  return [res.code, res.result];
}

test("Telegram uses the site model, preserves context, refers unanswered questions, and relays private replies", async (t) => {
  const originals = Object.fromEntries(Object.keys(envValues).map((key) => [key, process.env[key]]));
  Object.assign(process.env, envValues);
  t.after(() => {
    for (const [key, value] of Object.entries(originals))
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
  });

  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema mym_private;
    create table mym_private.collector (digest bytea);
    insert into mym_private.collector values(sha256(convert_to(repeat('b',64),'UTF8')));
  `);
  const directory = new URL("../supabase/migrations/", import.meta.url);
  const file = (await readdir(directory)).find((name) => name.endsWith("_telegram_consult.sql"));
  await db.exec(await readFile(new URL(file, directory), "utf8"));
  assert.equal((await db.query("select has_table_privilege('anon','mym_private.telegram_consult_chats','select') ok")).rows[0].ok, false);
  await assert.rejects(db.query(
    "select public.mym_telegram_consult_state($1,'claim','1:1',$2)",
    ["c".repeat(64), "d".repeat(64)],
  ), /insufficient_privilege/);

  const outbound = [];
  const modelPayloads = [];
  let webhookUrl = "https://other.example/telegram/";
  let failCustomerOnce = false;
  let quota = true;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const address = new URL(url);
    const payload = JSON.parse(options.body);
    if (address.host === "db.example") {
      if (address.pathname.endsWith("mym_reserve_assistant")) return Response.json(quota);
      const { p_token, p_action, p_update, p_chat, p_lease, p_payload } = payload;
      const { rows } = await db.query(
        "select public.mym_telegram_consult_state($1,$2,$3,$4,$5,$6) as data",
        [p_token, p_action, p_update, p_chat, p_lease, p_payload && JSON.stringify(p_payload)],
      );
      return Response.json(rows[0].data);
    }
    if (address.host === "api.groq.com") {
      modelPayloads.push(payload);
      const question = payload.messages.at(-1).content;
      const answer = question.includes("قیمت دقیق") ? { kind: "refer", text: "بررسی لازم است." }
        : { kind: "answer", text: "با یک مجموعهٔ کوچک و قابل‌اندازه‌گیری شروع کنید." };
      return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
    }
    assert.equal(address.host, "api.telegram.org");
    switch (address.pathname.split("/").at(-1)) {
      case "getMe": return Response.json({ ok: true, result: { id: 10000, username: "test_mym_bot" } });
      case "getChat": return Response.json({ ok: true, result: { type: "private", id: 9000 } });
      case "getWebhookInfo": return Response.json({ ok: true, result: { url: webhookUrl, max_connections: 1 } });
      case "setWebhook":
        assert.equal(payload.secret_token, secret);
        assert.deepEqual(payload.allowed_updates, ["message"]);
        assert.equal(payload.drop_pending_updates, false);
        webhookUrl = payload.url;
        return Response.json({ ok: true, result: true });
      case "sendMessage":
        if (failCustomerOnce && payload.chat_id === "2000") {
          failCustomerOnce = false;
          return new Response(null, { status: 502 });
        }
        outbound.push(payload);
        return Response.json({ ok: true, result: { message_id: outbound.length } });
      default: throw Error("Unexpected Telegram method");
    }
  });

  assert.equal((await deliver(update(1, 2000, "سلام"), {}))[0], 401);
  assert.equal((await deliver({}, auth))[0], 409);
  assert.equal(webhookUrl, "https://other.example/telegram/");
  webhookUrl = "";
  assert.equal((await deliver({}, auth))[1].username, "test_mym_bot");

  assert.equal((await deliver(update(1, 2000, "برای دستیار از کجا شروع کنم؟")))[0], 200);
  assert.equal(outbound[0].chat_id, "2000");
  assert.equal((await deliver(update(1, 2000, "برای دستیار از کجا شروع کنم؟")))[0], 200);
  assert.equal(outbound.length, 1);
  assert.equal(modelPayloads[0].model, "openai/gpt-oss-120b");

  const ask = update(2, 2000, "قیمت دقیق پروژهٔ من چقدر است؟");
  failCustomerOnce = true;
  assert.equal((await deliver(ask))[0], 503);
  assert.equal((await deliver(ask))[0], 200);
  assert.equal(modelPayloads.length, 2);
  assert.equal(modelPayloads[1].messages[1].content, "برای دستیار از کجا شروع کنم؟");
  assert.deepEqual(outbound.slice(1).map((item) => item.chat_id), ["9000", "2000"]);

  const original = { from: { id: 10000 }, text: outbound[1].text };
  assert.equal((await deliver(update(3, 9000, "لطفاً محدودهٔ کار را بفرستید.", { reply_to_message: original })))[0], 200);
  assert.equal(outbound.at(-1).chat_id, "2000");
  assert.equal(outbound.at(-1).reply_parameters.message_id, 1002);
  assert.equal(outbound.at(-1).text, "لطفاً محدودهٔ کار را بفرستید.");

  assert.equal((await deliver(update(4, 3000, "پاسخ شخص دیگر", { reply_to_message: original })))[0], 200);
  assert.equal(outbound.at(-1).chat_id, "3000");

  quota = false;
  const count = outbound.length;
  assert.equal((await deliver(update(5, 2000, "/human لطفاً سؤال را بررسی کنید")))[0], 200);
  assert.equal(outbound.length, count + 1);
  assert.equal(outbound.at(-1).chat_id, "2000");
  assert.match(outbound.at(-1).text, /سقف/);
});

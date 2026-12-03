import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import handler from "../api/request-notifications.js";

test("Notifications lease enabled channels only and retry provider failures independently", async t => {
  const key = "a".repeat(64);
  const env = {
    SUPABASE_URL: "https://db.example",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
    MYM_NOTIFICATION_WORKER_KEY: key,
    MYM_NOTIFICATION_FROM: "MYM <from@example.test>",
    MYM_NOTIFICATION_EMAIL: "owner@example.test",
    RESEND_API_KEY: "test-resend",
    MYM_TELEGRAM_CHAT_ID: "12345678",
    MYM_TELEGRAM_BOT_TOKEN: "123:TEST_TOKEN",
    MYM_WHATSAPP_TOKEN: "test-only",
    MYM_WHATSAPP_PHONE_ID: "123456",
    MYM_WHATSAPP_TO: "12025550123",
    MYM_WHATSAPP_TEMPLATE: "test_request",
  };
  const prior = Object.fromEntries(Object.keys(env).map(name => [name,process.env[name]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [name,value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const requestId = crypto.randomUUID();
  const channels = ["email","telegram","whatsapp"];
  const jobs = channels.map(channel => ({
    channel, id:crypto.randomUUID(), lease_id:crypto.randomUUID(), request_id:requestId,
    subject:"پروژهٔ آزمایشی", topic:"assistant", client_email:"client@example.test",
    body:"Country / کشور: IR\nProject type / نوع پروژه: chatbot\n\n" + "شرح درخواست ".repeat(400),
    created_at:"2026-12-03T09:00:00Z",
  }));
  const posts = [];
  const nonce = crypto.randomUUID();
  let wakeupUsed = false;
  const completions = [];
  t.mock.method(globalThis, "fetch", async (url, request) => {
    const destination = String(url);
    const sent = request.body instanceof FormData ? request.body : JSON.parse(request.body);
    posts.push(destination);
    if (destination.endsWith("/mym_consume_request_notification_wakeup")) {
      assert.deepEqual(sent, { p_key:key, p_nonce:nonce });
      const first = !wakeupUsed;
      wakeupUsed = true;
      return Response.json(first);
    }
    if (destination.endsWith("/mym_claim_request_notifications")) {
      assert.deepEqual(sent, { p_key:key, p_channels:channels });
      return Response.json(jobs);
    }
    if (destination.endsWith("/mym_finish_request_notification")) {
      completions.push(sent);
      return Response.json(true);
    }
    if (destination === "https://api.resend.com/emails") {
      assert.deepEqual(sent.to, ["owner@example.test"]);
      assert.match(sent.text, /پروژهٔ آزمایشی[\s\S]+client@example.test[\s\S]+ایران[\s\S]+چت‌بات/);
      assert.ok(sent.text.includes("request=" + requestId));
      assert.equal(request.headers["Idempotency-Key"], "mym-request-" + jobs[0].id);
      return Response.json({ id:"mail" });
    }
    if (destination.endsWith("/sendDocument")) {
      assert.equal(sent.get("chat_id"), "12345678");
      assert.ok((await sent.get("document").text()).includes(jobs[1].body.split("\n\n")[1]));
      return Response.json({ ok:false }, { status:429 });
    }
    if (destination === "https://graph.facebook.com/v27.0/123456/messages") {
      assert.equal(sent.to, "12025550123");
      const [body, urlButton] = sent.template.components;
      assert.equal(body.parameters.length, 3);
      assert.ok(body.parameters[2].text.length <= 470);
      assert.equal(urlButton.parameters[0].text, requestId);
      return Response.json({messages:[{id:"wamid.demo"}]});
    }
    assert.fail("Unexpected URL");
  });
  async function request(token) {
    const res = { setHeader(){}, status(code){this.code=code;return this;}, json(data){this.body=data;}, end(){} };
    await handler({ method:"POST", headers:{ authorization:token } }, res);
    return [res.code,res.body];
  }
  assert.equal((await request("wrong"))[0], 401);
  assert.equal(posts.length, 0);
  assert.deepEqual(await request("Bearer " + key), [200, { enabled:channels, processed:3, sent:2 }]);
  assert.deepEqual(Object.fromEntries(completions.map(value => [value.p_id,value.p_sent])), {
    [jobs[0].id]:true, [jobs[1].id]:false, [jobs[2].id]:true,
  });
  for (const name of ["RESEND_API_KEY","MYM_TELEGRAM_BOT_TOKEN","MYM_WHATSAPP_TOKEN"]) delete process.env[name];
  const priorCount = posts.length;
  assert.deepEqual(await request("Bearer " + key), [200, { enabled:[], processed:0 }]);
  assert.equal(posts.length, priorCount);
  const signedWakeup = "MYM-Wakeup " + nonce + "." + createHmac("sha256", key).update(nonce).digest("hex");
  assert.equal((await request(signedWakeup))[0], 200);
  assert.equal((await request(signedWakeup))[0], 401);
  assert.equal(posts.length, priorCount + 2);
});

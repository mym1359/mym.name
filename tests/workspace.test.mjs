import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import handler from "../api/visit.js";
import { render, routes } from "../src/pages.mjs";

test("Workspace migration, isolation and consultation lifecycle on PostgreSQL", async (t) => {
  const db = new PGlite(),
    id1 = crypto.randomUUID(),
    id2 = crypto.randomUUID(),
    staff = crypto.randomUUID(),
    thread = crypto.randomUUID(),
    reply = crypto.randomUUID();
  const q = async (sql, p = []) => (await db.query(sql, p)).rows;
  const role = async (r, id = "") => {
    await db.exec("reset role; set role " + r);
    await q("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  };
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
   create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
   create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
   grant usage on schema auth to anon,authenticated,service_role;`);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/202611210001_mym_workspace.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await q(
      "insert into mym_private.pending_admin values('owner@example.test')",
    );
    await q(
      "insert into auth.users values($1,'one@example.test',now()),($2,'two@example.test',now()),($3,'owner@example.test',null)",
      [id1, id2, staff],
    );
    await t.test(
      "Administrator appointment requires the designated verified identity",
      async () => {
        await role("authenticated", staff);
        assert.equal((await q("select mym_is_admin() ok"))[0].ok, false);
        await role("postgres");
        await q("update auth.users set email_confirmed_at=now() where id=$1", [
          staff,
        ]);
        assert.equal(
          (await q("select count(*) n from mym_private.pending_admin"))[0].n,
          0,
        );
        await role("authenticated", staff);
        assert.equal((await q("select mym_is_admin() ok"))[0].ok, true);
      },
    );
    await t.test(
      "Creation and retry store one request and one message",
      async () => {
        await role("authenticated", id1);
        const make = () =>
          q(
            "select mym_create_request($1,'analytics','Review measures','Define an initial baseline')",
            [thread],
          );
        await make();
        await make();
        assert.equal((await q("select * from mym_list_requests()")).length, 1);
        assert.equal(
          (await q("select * from mym_thread($1)", [thread])).length,
          1,
        );
        await assert.rejects(
          q("select mym_create_request($1,'analytics','New project',' ')", [
            crypto.randomUUID(),
          ]),
        );
        assert.equal((await q("select * from mym_list_requests()")).length, 1);
      },
    );
    await t.test("Quote drafts are private, durable, and reject stale writes", async () => {
      await role("postgres");
      await db.exec(await readFile(
        new URL("../supabase/migrations/20261130201006_quote_drafts.sql", import.meta.url),
        "utf8",
      ));
      const manual = crypto.randomUUID();
      const linked = crypto.randomUUID();
      const payload = JSON.stringify({ subject: "Persian chat", amount: "900" });
      const insert = (id, requestId = null) => q(
        "insert into mym_quote_drafts(id,request_id,payload) values($1,$2,$3) returning revision",
        [id, requestId, payload],
      );

      await role("authenticated", staff);
      assert.equal(Number((await insert(manual))[0].revision), 1);
      assert.equal(Number((await insert(linked, thread))[0].revision), 1);
      await assert.rejects(insert(crypto.randomUUID(), thread), /unique/i);
      await role("authenticated", id1);
      assert.deepEqual(await q("select id from mym_quote_drafts"), []);
      await assert.rejects(insert(crypto.randomUUID()), /row-level security/i);

      await role("postgres");
      await q("insert into mym_private.administrators values ($1)", [id2]);
      await role("authenticated", id2);
      assert.deepEqual(await q("select id from mym_quote_drafts"), []);
      await role("postgres");
      await q("delete from mym_private.administrators where user_id=$1", [id2]);

      await role("anon");
      await assert.rejects(q("select id from mym_quote_drafts"), /permission denied/i);
      await role("authenticated", staff);
      const rows = await q("select subject,payload from mym_quote_drafts where request_id=$1", [thread]);
      assert.deepEqual(rows, [{ subject: "Persian chat", payload: JSON.parse(payload) }]);

      const save = () => q(
        "update mym_quote_drafts set payload=$2 where id=$1 and revision=1 returning revision",
        [manual, JSON.stringify({ subject: "Updated project" })],
      );
      assert.equal(Number((await save())[0].revision), 2);
      assert.deepEqual(await save(), []);
      await assert.rejects(q("update mym_quote_drafts set revision=0"), /permission denied/i);
    });
    await t.test(
      "Another client cannot read or alter a conversation, grant roles or read totals",
      async () => {
        await role("authenticated", id2);
        assert.equal((await q("select * from mym_list_requests()")).length, 0);
        assert.equal(
          (await q("select * from mym_thread($1)", [thread])).length,
          0,
        );
        for (const [sql, params] of [
          [
            "select mym_reply($1,$2,$3)",
            [thread, crypto.randomUUID(), "Demo follow-up"],
          ],
          ["select mym_set_status($1,'closed')", [thread]],
          ["select mym_metrics()", []],
          ["select * from mym_private.requests", []],
          ["insert into mym_private.administrators values($1)", [id2]],
          ["select mym_record_view('home','en')", []],
        ])
          await assert.rejects(q(sql, params));
      },
    );
    await t.test(
      "Admin can respond once, close, reopen and review the queue",
      async () => {
        await role("authenticated", staff);
        assert.equal(
          (await q("select * from mym_list_requests('','one@example',0)"))
            .length,
          1,
        );
        assert.equal(
          (await q("select * from mym_list_requests('','',0,true)")).length,
          0,
        );
        const send = () =>
          q("select mym_reply($1,$2,'I suggest a baseline')", [thread, reply]);
        await send();
        await send();
        assert.equal(
          (await q("select * from mym_thread($1)", [thread])).length,
          2,
        );
        await q("select mym_set_status($1,'closed')", [thread]);
        await role("authenticated", id1);
        await assert.rejects(
          q("select mym_reply($1,$2,'Follow up')", [
            thread,
            crypto.randomUUID(),
          ]),
          /thread_closed/,
        );
        await role("authenticated", staff);
        await q("select mym_set_status($1,'active')", [thread]);
        await role("authenticated", id1);
        await q("select mym_reply($1,$2,'Thank you')", [
          thread,
          crypto.randomUUID(),
        ]);
        assert.equal(
          (await q("select * from mym_thread($1)", [thread])).length,
          3,
        );
      },
    );
    await t.test("Quote delivery is atomic, idempotent, and history stays private and immutable", async () => {
      await role("postgres");
      await db.exec(await readFile(
        new URL("../supabase/migrations/20261203091652_narhdesk_quote_versions.sql", import.meta.url),
        "utf8",
      ));
      const delivered = crypto.randomUUID();
      const manual = crypto.randomUUID();
      const payload = {
        subject: "سایت", message: "مبلغ پیشنهاد ۹۰۰ دلار",
        amount: 900, currency: "USD", exchange_rate: 1,
        min_hours: 25, max_hours: 40, rows: [{ title: "سایت", min: 25, max: 40 }],
      };
      const record = (id, request, channel, snapshot = payload) => q(
        "select mym_record_quote_version($1,$2,$3,$4) as id",
        [id, request, channel, JSON.stringify(snapshot)],
      );
      await role("authenticated", id1);
      await assert.rejects(record(delivered, thread, "portal"), /insufficient_privilege|permission denied/i);
      assert.deepEqual(await q("select id from mym_quote_versions"), []);
      await role("authenticated", staff);
      await assert.rejects(record(delivered, thread, "portal", { ...payload, amount: 0 }), /check constraint/i);
      assert.equal((await q("select * from mym_thread($1)", [thread])).length, 3);
      assert.equal((await record(delivered, thread, "portal"))[0].id, delivered);
      assert.equal((await record(delivered, thread, "portal"))[0].id, delivered);
      await assert.rejects(record(delivered, thread, "portal", { ...payload, message: "مبلغ دیگری" }), /quote_reply_conflict/);
      await assert.rejects(record(delivered, thread, "portal", { ...payload, amount: 950 }), /quote_version_conflict/);
      assert.equal((await record(manual, null, "offsite"))[0].id, manual);
      assert.equal((await q("select id from mym_quote_versions")).length, 2);
      assert.equal((await q("select * from mym_thread($1)", [thread])).length, 4);
      await q("select mym_set_status($1,'closed')", [thread]);
      await assert.rejects(record(crypto.randomUUID(), thread, "portal"), /thread_closed/);
      assert.equal((await record(delivered, thread, "portal"))[0].id, delivered);
      await q("select mym_set_status($1,'active')", [thread]);
      const update = () => q(
        "update mym_quote_versions set status='accepted',actual_hours=31.25,scope_changed=true where id=$1 and revision=1 returning revision, payload",
        [delivered],
      );
      const [updated] = await update();
      assert.equal(Number(updated.revision), 2);
      assert.deepEqual(updated.payload, payload);
      assert.deepEqual(await update(), []);
      await assert.rejects(q("update mym_quote_versions set payload='{}'"), /permission denied/i);
      await role("authenticated", id1);
      assert.deepEqual(await q("select id from mym_quote_versions"), []);
      assert.deepEqual(await q("update mym_quote_versions set status='declined' returning id"), []);
      assert.equal((await q("select * from mym_thread($1)", [thread]))[0].body, payload.message);
      await role("anon");
      await assert.rejects(q("select id from mym_quote_versions"), /permission denied/i);
    });
    await t.test(
      "Anonymous access is closed and view accounting uses server-only execution",
      async () => {
        await role("anon");
        for (const sql of [
          "select * from mym_list_requests()",
          "select mym_metrics()",
          "select mym_record_view('home','en')",
        ])
          await assert.rejects(q(sql));
        const token = "a".repeat(64);
        await assert.rejects(q("select mym_collect_view('home','en',$1)", [token]));
        await role("postgres");
        await q("insert into mym_private.collector(digest) values(sha256(convert_to($1,'UTF8')))", [token]);
        await role("anon");
        await q("select mym_collect_view('home','en',$1)", [token]);
        await assert.rejects(q("select * from mym_private.collector"));
        await role("service_role");
        await q("select mym_record_view('home','fa')");
        await role("authenticated", staff);
        const m = (await q("select mym_metrics() as m"))[0].m;
        assert.equal(m.accounts, 3);
        assert.equal(m.requests, 1);
        assert.equal(m.views, 2);
        assert.equal(m.en, 1);
        assert.equal(m.fa, 1);
        assert.equal(m.days.length, 30);
        assert.equal(m.pages[0].views, 2);
      },
    );
    await t.test("Reserving model capacity is server-only and enforces both limits", async () => {
      await role("postgres");
      await db.exec(await readFile(new URL("../supabase/migrations/202611230001_consultation_quota.sql", import.meta.url), "utf8"));
      await role("anon");
      const reserve = async (token, visitor) => (await q("select mym_reserve_assistant($1,$2) ok",[token,visitor]))[0].ok;
      const token = "a".repeat(64), visitor = "1".repeat(64);
      await assert.rejects(reserve("invalid",visitor));
      await assert.rejects(q("select * from mym_private.assistant_quota"));
      for(let i=0;i<12;i++) assert.equal(await reserve(token,visitor),true);
      assert.equal(await reserve(token,visitor),false);
      await role("postgres");
      await q("update mym_private.assistant_quota set calls=120 where bucket='all'");
      await role("anon");
      assert.equal(await reserve(token,"2".repeat(64)),false);
    });
    await t.test("Request notifications are private, transactional, and retry only the affected channel", async () => {
      await role("postgres");
      await db.exec(await readFile(
        new URL("../supabase/migrations/20261203095023_request_notification_outbox.sql", import.meta.url),
        "utf8",
      ));
      await db.exec(await readFile(
        new URL("../supabase/migrations/20261203095710_sign_request_notification_wakeups.sql", import.meta.url),
        "utf8",
      ));
      const key = "c".repeat(64);
      await q("insert into mym_private.notification_worker(digest) values(sha256(convert_to($1,'UTF8')))", [key]);
      assert.deepEqual(await q("select * from mym_private.request_notifications"), []);
      const wakeup = crypto.randomUUID();
      const oldWakeup = crypto.randomUUID();
      await q("insert into mym_private.notification_wakeups values($1,now()+interval '90 seconds'),($2,now()-interval '1 second')", [wakeup,oldWakeup]);
      const newRequest = crypto.randomUUID();
      await role("authenticated", id1);
      const create = body => q("select mym_create_request($1, 'assistant', 'درخواست آزمایشی', $2)", [newRequest, body]);
      await assert.rejects(create(" "));
      await create("شرح درخواست");
      await create("شرح درخواست");
      assert.equal((await q("select * from mym_list_requests('',$1)", [newRequest])).length, 1);
      await assert.rejects(q("select * from mym_claim_request_notifications($1,$2)", [key, ["email"]]), /permission denied/i);
      await role("authenticated", id2);
      assert.deepEqual(await q("select * from mym_list_requests('',$1)", [newRequest]), []);
      await role("anon");
      const consume = nonce => q("select mym_consume_request_notification_wakeup($1,$2) as ok", [key,nonce]);
      assert.equal((await consume(wakeup))[0].ok,true);
      assert.equal((await consume(wakeup))[0].ok,false);
      assert.equal((await consume(oldWakeup))[0].ok,false);
      const claim = channels => q("select * from mym_claim_request_notifications($1,$2)", [key, channels]);
      const finish = (job, sent) => q("select mym_finish_request_notification($1,$2,$3,$4) as ok",
        [key, job.id, job.lease_id, sent]);
      await assert.rejects(q("select * from mym_claim_request_notifications($1,$2)", ["d".repeat(64), ["email"]]));
      await assert.rejects(q("select * from mym_private.request_notifications"));
      const [email] = await claim(["email"]);
      assert.deepEqual([email.request_id,email.subject,email.topic,email.client_email,email.body],
        [newRequest,"درخواست آزمایشی","assistant","one@example.test","شرح درخواست"]);
      assert.deepEqual(await claim(["email"]), []);
      assert.equal((await finish(email, true))[0].ok, true);
      const [telegram] = await claim(["telegram"]);
      assert.equal((await finish(telegram, false))[0].ok, true);
      assert.deepEqual(await claim(["telegram"]), []);
      await role("postgres");
      assert.equal((await q("select count(*) n from mym_private.request_notifications where request_id=$1", [newRequest]))[0].n, 3);
      await q("update mym_private.request_notifications set next_attempt_at=now()-interval '1 second' where id=$1", [telegram.id]);
      await role("anon");
      const [retry] = await claim(["email","telegram"]);
      assert.equal(retry.id, telegram.id);
      assert.notEqual(retry.lease_id, telegram.lease_id);
      assert.equal((await finish(telegram, true))[0].ok, false);
      assert.equal((await finish(retry, true))[0].ok, true);
      const [whatsapp] = await claim(["whatsapp"]);
      assert.equal(whatsapp.request_id, newRequest);
    });

  } finally {
    await db.close();
  }
});

test("Static pages provide per-language links, indexable content and private route exclusions", () => {
  for (const lang of ["en", "fa"])
    for (const route of routes) {
      const html = render(lang, route, "https://example.test", false);
      assert.match(
        html,
        new RegExp(
          'lang="' + lang + '" dir="' + (lang === "fa" ? "rtl" : "ltr") + '"',
        ),
      );
      assert.equal((html.match(/<h1[ >]/g) || []).length, 1);
      const isPublic = !["portal", "admin"].includes(route);
      assert.equal(html.includes('hreflang="x-default"'), isPublic);
      assert.equal(html.includes('rel="canonical"'), isPublic);
      assert.match(render(lang, route, "https://example.test", false, true), /noindex,nofollow/);
      if (route.startsWith("work/")) {
        const json = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
        const trail = json["@graph"].find(node => node["@type"] === "BreadcrumbList").itemListElement;
        const segments = route.split("/");
        const origin = "https://example.test/" + (lang === "fa" ? "fa/" : "");
        assert.deepEqual(
          trail.map(({ item }) => item),
          [origin, ...segments.map((_, index) => origin + segments.slice(0, index + 1).join("/") + "/")],
        );
      }
      assert.equal(
        html.includes("noindex,nofollow"),
        ["portal", "admin"].includes(route),
      );
    }
});

test("Both portfolio languages link to the installment study and hosted demo", () => {
  const route = "work/initiative/installment-repayment-review";
  for (const lang of ["en", "fa"]) {
    const prefix = lang === "fa" ? "/fa/" : "/";
    for (const page of ["work", "work/initiative"]) {
      assert.ok(render(lang, page, "", false).includes('href="' + prefix + route + '/"'));
    }
    const study = render(lang, route, "", false);
    assert.ok(study.includes('href="/demos/installment-repayment-review/"'));
    assert.ok(study.includes("https://github.com/mym1359/installment-repayment-review"));
  }
});

test("Analytics endpoint rejects unrecognised requests before writing", async () => {
  const old = process.env.SITE_URL;
  process.env.SITE_URL = "https://example.test";
  try {
    for (const [method, origin, page, code] of [
      ["GET", "https://example.test", "home", 405],
      ["POST", "https://other.test", "home", 403],
      ["POST", "https://example.test", "admin", 400],
    ]) {
      let result;
      const res = {
        setHeader() {},
        status(n) {
          result = n;
          return this;
        },
        end() {},
      };
      await handler(
        {
          method,
          headers: { origin, "content-type": "application/json" },
          body: { page, lang: "en" },
        },
        res,
      );
      assert.equal(result, code);
    }
  } finally {
    if (old === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = old;
  }
});

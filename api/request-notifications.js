import { createHmac, timingSafeEqual } from "node:crypto";
import { readRequestBrief, services } from "../src/quote-model.mjs";

const locations = new Intl.DisplayNames(["fa"], { type: "region" });
const dateFormat = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran",
});
const topicNames = {
  workflow: "گردش‌کار",
  website: "طراحی وب‌سایت",
  ecommerce: "طراحی سایت فروش",
  assistant: "دستیار هوش مصنوعی",
  ai_assistant: "دستیار",
  chatbot: "چت‌بات",
  analytics: "تحلیل داده",
  other: "سایر",
};

const timeout = () => AbortSignal.timeout(8000);
const marker = (value, limit) => {
  const chars = Array.from(value);
  return chars.length <= limit ? value : chars.slice(0, limit - 1).join("") + "…";
};
const singleLine = value => String(value ?? "").replace(/\s+/g, " ").trim();
const bearer = token => "Bearer " + token;

function configuredProviders(env) {
  return {
    ...(env.RESEND_API_KEY && env.MYM_NOTIFICATION_FROM && env.MYM_NOTIFICATION_EMAIL
      ? { email: true } : {}),
    ...(/^[0-9]+:[A-Za-z0-9_-]+$/.test(env.MYM_TELEGRAM_BOT_TOKEN ?? "") &&
        /^[1-9]\d{3,19}$/.test(env.MYM_TELEGRAM_CHAT_ID ?? "")
      ? { telegram: true } : {}),
    ...(env.MYM_WHATSAPP_TOKEN && /^\d+$/.test(env.MYM_WHATSAPP_PHONE_ID ?? "") &&
        /^[1-9]\d{7,14}$/.test(env.MYM_WHATSAPP_TO ?? "") &&
        /^[a-z0-9_]+$/.test(env.MYM_WHATSAPP_TEMPLATE ?? "")
      ? { whatsapp: true } : {}),
  };
}

function formatNotification(job) {
  const brief = readRequestBrief(job.body);
  const requestId = job.request_id;
  const link = "https://www.mym.name/fa/admin/?request=" + encodeURIComponent(requestId);
  const subject = singleLine(job.subject);
  const fields = [
    ["موضوع", subject],
    ["حوزه", topicNames[job.topic] ?? topicNames.other],
    ["ایمیل مشتری", singleLine(job.client_email)],
    ["کشور", brief.country ? locations.of(brief.country) : ""],
    ["نوع خدمت", services[brief.service]?.[0]],
    ["زمان ثبت", dateFormat.format(new Date(job.created_at))],
    ["شناسهٔ درخواست", requestId],
  ].filter(([, value]) => value);
  const metadata = fields.map(([label, value]) => label + " — " + value).join("\n");
  return {
    requestId, link, subject,
    content: `درخواست مشاورهٔ جدید MYM\n\n${metadata}\n\nشرح درخواست\n${brief.body}\n\n${link}`,
    whatsappDetails: marker(fields.slice(1).map(([label, value]) => label + " " + value).join(" | "), 275),
    whatsappBrief: marker(singleLine(brief.body), 470),
  };
}

async function postJson(url, body, headers = {}) {
  const response = await fetch(url, {
    method: "POST", redirect: "error",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body), signal: timeout(),
  });
  if (!response.ok) throw Error("Notification request failed");
  return response.json();
}

async function deliver(job, env) {
  const message = formatNotification(job);
  switch (job.channel) {
    case "email": {
      const result = await postJson("https://api.resend.com/emails", {
        from: env.MYM_NOTIFICATION_FROM,
        to: [env.MYM_NOTIFICATION_EMAIL],
        subject: "درخواست جدید MYM · " + marker(message.subject, 140),
        text: message.content,
      }, { Authorization: bearer(env.RESEND_API_KEY), "Idempotency-Key": "mym-request-" + job.id });
      if (!result.id) throw Error("Unconfirmed email");
      return;
    }
    case "telegram": {
      const prefix = "https://api.telegram.org/bot" + env.MYM_TELEGRAM_BOT_TOKEN;
      let result;
      if (message.content.length <= 4000) {
        result = await postJson(prefix + "/sendMessage", {
          chat_id: env.MYM_TELEGRAM_CHAT_ID, text: message.content,
          link_preview_options: { is_disabled: true },
        });
      } else {
        const data = new FormData();
        data.set("chat_id", env.MYM_TELEGRAM_CHAT_ID);
        data.set("caption", marker("درخواست جدید MYM · " + message.subject, 200) + "\n" + message.link);
        data.set("document", new Blob([message.content], { type: "text/plain;charset=utf-8" }),
          "mym-request-" + message.requestId + ".txt");
        const response = await fetch(prefix + "/sendDocument", {
          method: "POST", redirect: "error", body: data, signal: timeout(),
        });
        if (!response.ok) throw Error("Telegram document failed");
        result = await response.json();
      }
      if (result.ok !== true || !result.result?.message_id) throw Error("Unconfirmed Telegram message");
      return;
    }
    case "whatsapp": {
      const result = await postJson(`https://graph.facebook.com/v27.0/${env.MYM_WHATSAPP_PHONE_ID}/messages`, {
        messaging_product: "whatsapp", recipient_type: "individual", to: env.MYM_WHATSAPP_TO, type: "template",
        template: {
          name: env.MYM_WHATSAPP_TEMPLATE,
          language: { code: env.MYM_WHATSAPP_TEMPLATE_LANGUAGE || "fa" },
          components: [
            { type: "body", parameters: [
              marker(message.subject, 100), message.whatsappDetails, message.whatsappBrief,
            ].map(text => ({ type: "text", text })) },
            { type: "button", sub_type: "url", index: "0", parameters: [
              { type: "text", text: message.requestId },
            ] },
          ],
        },
      }, { Authorization: bearer(env.MYM_WHATSAPP_TOKEN) });
      if (!result.messages?.[0]?.id) throw Error("Unconfirmed WhatsApp message");
      return;
    }
    default:
      throw Error("Unknown notification channel");
  }
}

async function callQueue(env, operation, args) {
  return postJson(new URL("/rest/v1/rpc/mym_" + operation, env.SUPABASE_URL),
    { p_key: env.MYM_NOTIFICATION_WORKER_KEY, ...args },
    { apikey: env.SUPABASE_PUBLISHABLE_KEY });
}

function workerAuthorization(supplied, secret) {
  if (typeof supplied !== "string" || !/^[a-f0-9]{64}$/.test(secret ?? "")) return null;
  const equal = (first, second) => timingSafeEqual(Buffer.from(first), Buffer.from(second));
  if (/^Bearer [a-f0-9]{64}$/.test(supplied) && equal(supplied.slice(7), secret)) return "operator";
  const match = /^MYM-Wakeup ([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.([a-f0-9]{64})$/.exec(supplied);
  if (!match) return null;
  const [, nonce, signature] = match;
  const expected = createHmac("sha256", secret).update(nonce).digest("hex");
  return equal(signature, expected) ? nonce : null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  const env = process.env;
  const auth = workerAuthorization(req.headers.authorization, env.MYM_NOTIFICATION_WORKER_KEY);
  if (!auth) return res.status(401).end();
  const providers = configuredProviders(env);
  const channels = Object.keys(providers);
  try {
    if (auth !== "operator" && !(await callQueue(env, "consume_request_notification_wakeup", { p_nonce: auth }))) {
      return res.status(401).end();
    }
    if (!channels.length) return res.status(200).json({ enabled: [], processed: 0 });
    const jobs = await callQueue(env, "claim_request_notifications", { p_channels: channels });
    const results = await Promise.allSettled(jobs.map(async job => {
      let sent = false;
      if (Object.hasOwn(providers, job.channel)) {
        try {
          await deliver(job, env);
          sent = true;
        } catch {
          // The leased row remains independent of the other providers.
        }
      }
      const saved = await callQueue(env, "finish_request_notification", {
        p_id: job.id, p_lease: job.lease_id, p_sent: sent,
      });
      if (!saved) throw Error("Notification lease expired");
      return sent;
    }));
    const sent = results.filter(result => result.status === "fulfilled" && result.value).length;
    return res.status(200).json({ enabled: channels, processed: results.length, sent });
  } catch {
    return res.status(503).end();
  }
}

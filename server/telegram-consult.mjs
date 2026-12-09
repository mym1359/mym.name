import { createHmac, timingSafeEqual } from "node:crypto";
import { answerQuestion } from "../src/chat-guide.mjs";
import { askConsultation, reserveConsultation } from "./consultation.mjs";

const webhookUrl = "https://www.mym.name/api/telegram-consult/";
const idPattern = /^[1-9]\d{0,18}$/;
const webhookSecretPattern = /^[a-f0-9]{64}$/;
const botTokenPattern = /^([1-9]\d{0,18}):[A-Za-z0-9_-]+$/;

const digest = (secret, data) => createHmac("sha256", secret).update(data).digest("hex");
function matches(supplied, expected) {
  if (typeof supplied !== "string") return false;
  const a = Buffer.from(supplied), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

class TelegramError extends Error {
  constructor(status) {
    super("Telegram request unsuccessful");
    this.status = status;
  }
}

export function telegramConfig(env) {
  const token = env.MYM_TELEGRAM_BOT_TOKEN?.trim();
  const botId = botTokenPattern.exec(token ?? "")?.[1];
  const owner = env.MYM_TELEGRAM_CHAT_ID?.trim();
  const secret = env.MYM_TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!botId || !idPattern.test(owner ?? "") || !webhookSecretPattern.test(secret ?? "")) return null;
  return { token, botId, owner, secret };
}

export const isWebhook = (supplied, config) => matches(supplied, config.secret);
export const isSetup = (supplied, config) =>
  matches(supplied, "Bearer " + digest(config.secret, "mym-telegram-webhook-setup-v1"));

async function telegram(config, method, params = {}) {
  const response = await fetch(`https://api.telegram.org/bot${config.token}/${method}`, {
    method: "POST", redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params), signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) throw new TelegramError(response.status);
  const body = await response.json();
  if (body.ok !== true) throw new TelegramError(body.error_code ?? 502);
  return body.result;
}

export async function configureTelegram(config) {
  const [bot, owner, existing] = await Promise.all([
    telegram(config, "getMe"),
    telegram(config, "getChat", { chat_id: config.owner }),
    telegram(config, "getWebhookInfo"),
  ]);
  if (owner?.type !== "private" || String(owner.id) !== config.owner) {
    return { status: 409, payload: { reason: "owner_chat_not_private" } };
  }
  if (existing?.url && existing.url !== webhookUrl) {
    return { status: 409, payload: { reason: "bot_has_another_webhook", username: bot.username } };
  }
  const installed = await telegram(config, "setWebhook", {
    url: webhookUrl, secret_token: config.secret, allowed_updates: ["message"],
    max_connections: 1, drop_pending_updates: false,
  });
  const confirmed = await telegram(config, "getWebhookInfo");
  if (installed !== true || confirmed.url !== webhookUrl || confirmed.max_connections !== 1)
    throw Error("Webhook was not confirmed");
  return { status: 200, payload: { username: bot.username, webhook: confirmed.url, ownerPrivate: true } };
}

async function state(env, operation, ids, lease = null, payload = null) {
  const key = env.SUPABASE_PUBLISHABLE_KEY;
  if (!key || !env.MYM_ANALYTICS_TOKEN) throw Error("Telegram state unavailable");
  const headers = { apikey: key, "Content-Type": "application/json" };
  if (!key.startsWith("sb_publishable_")) headers.Authorization = "Bearer " + key;
  const response = await fetch(new URL("/rest/v1/rpc/mym_telegram_consult_state", env.SUPABASE_URL), {
    method: "POST", redirect: "error", headers,
    body: JSON.stringify({
      p_token: env.MYM_ANALYTICS_TOKEN, p_action: operation,
      p_update: ids.update, p_chat: ids.chat, p_lease: lease, p_payload: payload,
    }),
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw Error("Telegram state unavailable");
  return response.json();
}

function language(message) {
  const text = message.text ?? "";
  if (/\p{Script=Arabic}/u.test(text)) return "fa";
  if (!text.startsWith("/") && /[a-z]/i.test(text)) return "en";
  return message.from?.language_code?.startsWith("fa") ? "fa" : "en";
}

const copy = {
  fa: {
    start: "سلام، من دستیار مشاورهٔ هوش مصنوعی MYM هستم. سؤال کاری‌تان را به‌صورت متن بنویسید. سؤال برای تهیهٔ پاسخ به سرویس مدل ارسال می‌شود و اگر به بررسی انسانی نیاز داشته باشد، به‌طور خصوصی به محمد یداله مقدم ارجاع داده می‌شود. لطفاً اطلاعات محرمانه نفرستید. برای درخواست بررسی مستقیم، ‎/human و سپس سؤال را بنویسید. برای پاک‌کردن زمینهٔ گفت‌وگو ‎/reset را بفرستید.",
    text: "لطفاً سؤال را به‌صورت متن بفرستید.",
    long: "لطفاً سؤال را در کمتر از ۱٬۰۰۰ نویسه یا در چند پیام کوتاه بفرستید.",
    human: "بعد از ‎/human سؤال‌تان را بنویسید. نمونه: ‎/human برای پروژه‌ام به راهنمایی نیاز دارم.",
    referred: "سؤال شما برای بررسی به محمد یداله مقدم فرستاده شد. پاسخ در همین گفت‌وگو به شما می‌رسد.",
    limited: "فعلاً سقف تعداد سؤال‌ها پر شده است. لطفاً کمی بعد دوباره بپرسید.",
    reset: "زمینهٔ گفت‌وگو پاک شد.",
    fallback: "پاسخ راهنمای سایت: ",
  },
  en: {
    start: "I’m MYM’s AI consulting assistant. Send a question as text. The AI provider processes your question and recent chat context. Questions needing human review are forwarded privately to Mohammad Yadollah Moghaddam. Please leave out confidential details. Use /human followed by your question to request human review. Use /reset to clear the chat context.",
    text: "Please send your question as text.",
    long: "Please keep your question below 1,000 characters or split it into shorter messages.",
    human: "Please add your question after /human. For example, /human I need help scoping my project.",
    referred: "I sent your question to Mohammad Yadollah Moghaddam for review. His reply will arrive in this chat.",
    limited: "The usage limit has been reached. Please try again later.",
    reset: "The chat context was cleared.",
    fallback: "From the site guide: ",
  },
};

function outgoing(to, text, replyTo) {
  return {
    chat_id: to, text, link_preview_options: { is_disabled: true },
    ...(replyTo ? { reply_parameters: { message_id: Number(replyTo), allow_sending_without_reply: true } } : {}),
  };
}

function referral(config, customer, incoming, question, t) {
  const target = `${customer}:${incoming}`;
  const proof = digest(config.secret, "mym-referral:" + target);
  return {
    messages: [
      {
        ...outgoing(config.owner,
          `سؤال ارجاع‌شده از دستیار MYM\n\n${question}\n\nبرای پاسخ به مشتری، روی همین پیام Reply کنید.\nMYM:${target}:${proof}`),
        reply_markup: { force_reply: true },
      },
      outgoing(customer, t.referred, incoming),
    ],
  };
}

function referralTarget(message, config) {
  const original = message.reply_to_message;
  if (String(original?.from?.id) !== config.botId) return null;
  const marker = /(?:^|\n)MYM:([1-9]\d{0,18}):([1-9]\d{0,12}):([a-f0-9]{64})$/.exec(original.text ?? "");
  if (!marker) return null;
  const [, customer, incoming, proof] = marker;
  return matches(proof, digest(config.secret, `mym-referral:${customer}:${incoming}`))
    ? { customer, incoming } : null;
}

async function planResponse(config, message, customer, history) {
  const lang = language(message), t = copy[lang];
  const incoming = message.message_id;
  const tell = (text) => ({ messages: [outgoing(customer, text, incoming)] });
  const text = message.text?.trim() ?? "";
  if (!text) return tell(t.text);

  const target = customer === config.owner ? referralTarget(message, config) : null;
  if (target) return { messages: [outgoing(target.customer, text, target.incoming)] };

  const command = /^\/(start|help|reset|human)(?:@[A-Za-z0-9_]+)?(?=\s|$)/i.exec(text);
  switch (command?.[1].toLowerCase()) {
    case "start":
    case "help":
      return tell(t.start);
    case "reset":
      return { ...tell(t.reset), history: [] };
    case "human":
      if (!text.slice(command[0].length).trim()) return tell(t.human);
      break;
  }
  const question = command ? text.slice(command[0].length).trim() : text;
  if (question.length > 1000) return tell(t.long);

  if (!(await reserveConsultation("telegram:" + config.botId + ":" + customer))) return tell(t.limited);
  if (command) return referral(config, customer, incoming, question, t);

  let result;
  try {
    result = await askConsultation({ lang, history, question });
  } catch {
    const fallback = answerQuestion(question, lang);
    result = { ...fallback, text: t.fallback + fallback.text };
  }
  if (["refer", "outside"].includes(result.kind)) {
    return referral(config, customer, incoming, question, t);
  }
  return {
    ...tell(result.text),
    history: [...history, { role: "user", content: question },
      { role: "assistant", content: result.text.slice(0, 1000) }].slice(-4),
  };
}

export async function processTelegram(config, update, env) {
  const message = update?.message;
  const customer = String(message?.chat?.id);
  if (message?.chat?.type !== "private" || message.from?.is_bot ||
    String(message.from?.id) !== customer || !idPattern.test(customer) ||
    !Number.isSafeInteger(message.message_id) || message.message_id <= 0 ||
    !Number.isSafeInteger(update.update_id) || update.update_id < 0) return true;

  const ids = {
    update: `${config.botId}:${update.update_id}`,
    chat: digest(config.secret, "mym-chat:" + customer),
  };
  const job = await state(env, "claim", ids);
  if (job.state !== "claimed") return job.state === "complete";
  try {
    let plan = job.plan;
    if (!plan) {
      plan = await planResponse(config, message, customer, job.history);
      await state(env, "plan", ids, job.lease, plan);
    }
    for (let i = job.sent; i < plan.messages.length; i++) {
      const outbound = plan.messages[i];
      try {
        await telegram(config, "sendMessage", outbound);
      } catch (error) {
        if (!(error instanceof TelegramError) || error.status !== 403 || outbound.chat_id === config.owner) throw error;
      }
      const step = { step: i + 1 };
      await state(env, "sent", ids, job.lease, step)
        .catch(() => state(env, "sent", ids, job.lease, step));
    }
    await state(env, "finish", ids, job.lease);
    return true;
  } catch {
    await state(env, "release", ids, job.lease).catch(() => {});
    return false;
  }
}

import {
  configureTelegram, isSetup, isWebhook, processTelegram, telegramConfig,
} from "../server/telegram-consult.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  const config = telegramConfig(process.env);
  if (!config) return res.status(503).end();
  try {
    if (isSetup(req.headers.authorization, config)) {
      const result = await configureTelegram(config);
      return res.status(result.status).json(result.payload);
    }
    if (!isWebhook(req.headers["x-telegram-bot-api-secret-token"], config))
      return res.status(401).end();
    const handled = await processTelegram(config, req.body, process.env);
    return res.status(handled ? 200 : 503).end();
  } catch {
    return res.status(503).end();
  }
}

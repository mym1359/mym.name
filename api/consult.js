import {
  askConsultation, ConsultationProviderError, reserveConsultation, validInput,
} from "../server/consultation.mjs";

export { validInput, parseAnswer } from "../server/consultation.mjs";

const productionHosts = new Set(["mym.name", "www.mym.name", "mym-studio.vercel.app"]);

function trustedConsultationOrigin({ origin, host }) {
  if (!URL.canParse(process.env.SITE_URL)) return false;
  const canonical = new URL(process.env.SITE_URL);
  if (host === canonical.host && origin === canonical.origin) return true;
  return productionHosts.has(host) && origin === `https://${host}`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  if (!trustedConsultationOrigin(req.headers)) return res.status(403).end();
  if (!req.headers["content-type"]?.startsWith("application/json"))
    return res.status(415).end();
  if (!validInput(req.body)) return res.status(400).end();
  const { lang, history, question } = req.body;
  const token = process.env.GROQ_API_KEY?.trim();
  if (!token) return res.status(503).end();
  try {
    const ip = String(
      req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"] || "unknown",
    ).split(",")[0].trim();
    if (!(await reserveConsultation(ip))) return res.status(429).end();
    return res.status(200).json(await askConsultation({ lang, history, question }));
  } catch (error) {
    console.warn("Consultation assistant unavailable");
    return res.status(error instanceof ConsultationProviderError ? error.status : 503).end();
  }
}

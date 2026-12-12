function returnPath(value) {
  const fallback = document.documentElement.lang === "fa" ? "/fa/portal/" : "/portal/";
  if (!value) return fallback;
  try {
    const url = new URL(value, location.origin);
    const siteOrigins = ["https://www.mym.name", "https://mym.name", "https://mym-studio.vercel.app"];
    if (url.origin !== location.origin && !siteOrigins.includes(url.origin)) return fallback;
    if (!/^\/(?:fa\/)?(?:portal|admin)\/$/.test(url.pathname)) return fallback;
    const request = url.searchParams.get("request") ?? "";
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request)) {
      return url.pathname + "?request=" + request.toLowerCase();
    }
    return url.pathname + (url.pathname.endsWith("/portal/") && url.searchParams.get("new") === "1" ? "?new=1" : "");
  } catch {
    return fallback;
  }
}

const next = returnPath(new URLSearchParams(location.search).get("next"));
const fa = next.startsWith("/fa/");
const fragment = new URLSearchParams(location.hash.slice(1));
const tokenHash = fragment.get("token_hash") ?? "";
const valid = fragment.get("type") === "email" && /^[A-Za-z0-9_-]{20,128}$/.test(tokenHash);
const title = fa ? "تأیید ورود با ایمیل" : "Confirm email sign-in";
const message = document.querySelector("#confirm-message");
const button = document.querySelector("#confirm-email");
const back = document.querySelector("#email-return");
const invalid = fa
  ? "پیوند معتبر نیست یا منقضی شده است. از پنل یک پیوند تازه درخواست کنید."
  : "This link is invalid or expired. Request a new link from the workspace.";

if (location.hash) history.replaceState(null, "", location.pathname + location.search);
document.documentElement.lang = fa ? "fa" : "en";
document.documentElement.dir = fa ? "rtl" : "ltr";
document.title = title + " | MYM";
document.querySelector("#confirm-title").textContent = title;
back.href = next;
back.textContent = fa ? "بازگشت به پنل ورود" : "Back to sign-in";
button.textContent = fa ? "تأیید و ادامه" : "Confirm and continue";
button.disabled = !valid;
message.textContent = valid
  ? fa ? "برای تأیید ایمیل و ورود، دکمه را بزنید." : "Select Continue to verify your email and sign in."
  : invalid;

button.addEventListener("click", async () => {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const config = await fetch("/assets/config.json", { cache: "no-store" }).then((response) => response.json());
    const { createClient } = await import("@supabase/supabase-js");
    const client = createClient(config.url, config.key, {
      auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true },
    });
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    if (!error && data.session) {
      location.replace(next);
      return;
    }
    message.textContent = invalid;
  } catch {
    message.textContent = fa ? "اتصال برقرار نشد. دوباره تلاش کنید." : "Could not connect. Try again.";
    button.disabled = false;
  }
});

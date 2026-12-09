import { projects } from "./content.mjs";

const layout = {
  darj: { anchor: [-0.78, -0.56, 0.11] },
  sepam: { anchor: [0.74, -0.39, 0.2] },
  "iran-archive": {
    anchor: [-0.86, 0.02, -0.12],
    label: { fa: "گنجینهٔ ایران", en: "Iran archive" },
  },
  "family-loan-fund": {
    anchor: [-0.56, 0.64, 0.15],
    label: { fa: "قرض‌الحسنهٔ خانوادگی", en: "Family loan fund" },
  },
  initiative: { anchor: [0.52, 0.23, 0.03] },
};
const orbitProjects = projects.filter((project) => Object.hasOwn(layout, project.id));

export function orbitSection({ lang, c, eye, btn, url, projectLabel }) {
  const fa = lang === "fa",
    labels = fa
      ? {
          field: "مدار پروژه‌ها",
          hint: "برای چرخش بکشید · برای جزئیات، یک پروژه را انتخاب کنید",
          rotate: "چرخش",
          pause: "توقف حرکت",
          play: "ادامه حرکت",
          reset: "نمای اولیه",
          zoomIn: "بزرگ‌نمایی",
          zoomOut: "کوچک‌نمایی",
          close: "بستن",
          control: "کنترل نمای پروژه‌ها",
          scene:
            "برای چرخاندن از کلیدهای جهت و برای تغییر اندازه از مثبت و منفی استفاده کنید.",
        }
      : {
          field: "Project orbit",
          hint: "Drag to orbit · Select a project to explore",
          rotate: "Orbit",
          pause: "Pause motion",
          play: "Resume motion",
          reset: "Reset view",
          zoomIn: "Zoom in",
          zoomOut: "Zoom out",
          close: "Close",
          control: "Project map controls",
          scene: "Use arrow keys to orbit and plus or minus to zoom.",
        };
  return `<section class="hero observatory" aria-label="${c.identity}">
   <div class="observatory-inner wrap">
    <div class="hero-copy">${eye(c.identity)}<h1>${c.headline[0]} <em>${c.headline[1]}</em></h1>
      <p class="hero-intro">${c.intro}</p>
      <div class="hero-buttons">${btn("primary", url("portal") + "?new=1", c.consult, "chat")}${btn("ghost", "#projects", c.explore, "grid")}</div>
    </div>
    <div class="orbit-stage" data-orbit dir="ltr" aria-label="${labels.field}">
      <img class="orbit-fallback" src="/art/hero-800.webp" srcset="/art/hero-800.webp 800w, /art/hero.webp 1200w" sizes="(max-width: 740px) 100vw, 55vw" width="1200" height="800" fetchpriority="low" decoding="async" alt="">
      <canvas class="orbit-canvas" tabindex="0" aria-label="${labels.scene}"></canvas>
      <div class="orbit-eyeline" lang="${lang}" dir="${fa ? "rtl" : "ltr"}"><i aria-hidden="true"></i>${labels.field}</div>
      ${orbitProjects.map((p) => {
        const { anchor, label } = layout[p.id];
        return `<a data-node="${p.id}" data-anchor="${anchor.join(",")}" class="orbit-node" href="${url("work/" + p.id)}" aria-controls="orbit-card-${p.id}"><i aria-hidden="true"></i><span>${label?.[lang] || p[lang].name}</span></a>`;
      }).join("")}
      ${orbitProjects.map((p) => `<article class="orbit-card" id="orbit-card-${p.id}" hidden dir="${fa ? "rtl" : "ltr"}"><div class="orbit-card-head"><span>${projectLabel(p.type)}</span><button type="button" data-orbit-close aria-label="${labels.close}">×</button></div><h2>${p[lang].name}</h2><p>${p[lang].summary}</p><a href="${url("work/" + p.id)}">${c.projectLink}</a></article>`).join("")}
    </div>
    <div class="orbit-foot"><p>${labels.hint}</p><div class="orbit-controls" hidden role="group" aria-label="${labels.control}">
       <button type="button" data-orbit-action="out" aria-label="${labels.zoomOut}">−</button><button type="button" data-orbit-action="in" aria-label="${labels.zoomIn}">+</button>
       <button type="button" data-orbit-action="motion" data-pause="${labels.pause}" data-play="${labels.play}">${labels.pause}</button><button type="button" data-orbit-action="reset">${labels.reset}</button>
    </div></div>
   </div></section>`;
}

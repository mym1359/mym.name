import { initiativeRoute } from "./mortgage-project.mjs";
import { installmentProject as caseStudy } from "../projects/installment-repayment-review/docs/portfolio-case-study.mjs";

// The Federal Reserve hosts the same interagency guidance as the FDIC.
const fdicPrinciples = "https://www.fdic.gov/sites/default/files/2024-03/pr20061a.pdf";
const fedPrinciples = "https://www.federalreserve.gov/newsevents/pressreleases/files/bcreg20200520a1.pdf";
export const installmentProject = Object.fromEntries(
  Object.entries(caseStudy).map(([lang, article]) => [
    lang,
    {
      ...article,
      sections: article.sections.map((section) => ({
        ...section,
        links: section.links.map((link) =>
          link.url === fdicPrinciples ? { ...link, url: fedPrinciples } : link,
        ),
      })),
    },
  ]),
);

export const installmentProjectRoute = initiativeRoute + "/installment-repayment-review";
export const installmentDemoUrl = "/demos/installment-repayment-review/";

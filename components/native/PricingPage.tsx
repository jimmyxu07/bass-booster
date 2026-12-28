import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionBody, SectionTable } from "./ContentBits";

type FaqEntry = { question: string; answer: string };
type PlanItem = { title: string; body: string };

/** Pricing. The store has not opened (the copy says so, so the page
 * renders no checkout control anywhere). The three plan states render as
 * cards — the word split at the em dash is typesetting only, every word
 * of the approved title stays — Free carrying the one usable action, the
 * two Pro states quieter with their honest coming-soon words. Then the
 * Free-vs-Pro fact table, the quality paragraph, and the billing FAQ. */
export function PricingPage({ route, content, config }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  const plans = sections.find((section) => section.id === "plans");
  const comparison = sections.find((section) => section.id === "comparison");
  const billing = sections.find((section) => section.id === "faq");
  const items = (plans?.items ?? []) as PlanItem[];

  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <article className="pricing">
            <header className="pricing-head">
              <h1>{content.h1}</h1>
              {content.heroText ? (
                <p className="lede">{renderInlineCopy(content.heroText, "hero")}</p>
              ) : null}
              {content.ctas?.length ? (
                <p className="hero-ctas">
                  {content.ctas.map((cta) =>
                    cta.primary ? (
                      <a key={cta.href} className="primary" href={cta.href}>
                        {renderInlineCopy(cta.label)}
                      </a>
                    ) : (
                      <a key={cta.href} className="quiet" href={cta.href}>
                        {renderInlineCopy(cta.label)}
                      </a>
                    ),
                  )}
                </p>
              ) : null}
            </header>
            {plans ? (
              <section id="plans">
                <h2>{plans.title}</h2>
                <SectionBody body={plans.body} keyPrefix="plans-body" />
                <div className="plan-grid">
                  {items.map((item, index) => {
                    const dash = item.title.indexOf(" — ");
                    const name = dash === -1 ? item.title : item.title.slice(0, dash);
                    const price = dash === -1 ? "" : item.title.slice(dash + 3);
                    return (
                      <div
                        key={item.title}
                        className={index === 0 ? "plan-card lead" : "plan-card soon"}
                      >
                        <h3 className="plan-name">{name}</h3>
                        {price ? <p className="plan-price">{price}</p> : null}
                        <SectionBody body={item.body} keyPrefix={`plan-${index}`} />
                      </div>
                    );
                  })}
                </div>
                {plans.table ? <SectionTable table={plans.table} keyPrefix="plans-table" /> : null}
              </section>
            ) : null}
            {comparison ? (
              <section id="comparison">
                <h2>{comparison.title}</h2>
                <SectionBody body={comparison.body} keyPrefix="comparison-body" />
              </section>
            ) : null}
            <section id="faq">
              <h2>{billing?.title ?? "Billing questions"}</h2>
              <SectionBody body={billing?.body} keyPrefix="faq-intro" />
              <div className="faq-list">
                {faq.map((item) => (
                  <details className="faq-item" key={item.question}>
                    <summary>{item.question}</summary>
                    <p>{renderInlineCopy(item.answer, `faq-a:${item.question.slice(0, 10)}`)}</p>
                  </details>
                ))}
              </div>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

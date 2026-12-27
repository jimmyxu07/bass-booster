import type { NativeRouteProps } from "./registry.tsx";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { PayButton } from "@/components/PayButton";
import { RestorePurchase } from "@/components/RestorePurchase";
import { renderInlineCopy } from "@/lib/md-inline";

/** The pricing page: what the free tier includes today, what the Pro plans
 * add, one comparison table, and an FAQ. Buy controls render only while
 * /api/pay/status reports sales actually open (SALES_OPEN + keys + products);
 * with sales closed the plans keep their prices and the buttons stay off. */
export function PricingPage({ route, content, config }: NativeRouteProps) {
  const sections = content.sections ?? [];
  const faq = content.faq ?? [];
  const plans = sections.find((section) => section.id === "plans");
  const compare = sections.find((section) => section.id === "compare");
  const rest = sections.filter((section) => section.id !== "plans" && section.id !== "compare");
  const table = compare?.table;
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <article className="legal">
            <h1>{content.h1}</h1>
            {content.heroText ? <p>{renderInlineCopy(content.heroText, "hero")}</p> : null}
            {content.ctas?.length ? (
              <p className="hero-ctas">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className={cta.primary ? "primary" : "quiet"} href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </p>
            ) : null}
            {plans ? (
              <section id="plans">
                <h2>{plans.title}</h2>
                {plans.body ? <p>{renderInlineCopy(plans.body, "plans-body")}</p> : null}
                {plans.items?.length ? (
                  <div className="plan-cards">
                    {plans.items.map((item) => (
                      <div className={item.recommended ? "plan-card recommended" : "plan-card"} key={item.title}>
                        {item.recommended ? <p className="plan-badge">Recommended</p> : null}
                        <h3>{item.title}</h3>
                        {item.price ? (
                          <p className="plan-price">
                            {item.price}
                            {item.period ? <span className="plan-period">{` ${item.period}`}</span> : null}
                          </p>
                        ) : null}
                        <p>{renderCopy(item.body)}</p>
                        {item.tier && item.tier !== "free" && item.cta ? (
                          <PayButton plan={item.tier} label={item.cta} />
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                <p className="billing-portal-row">
                  <a href="/api/pay/portal" data-shipsite-billing-portal="">Manage or cancel your Pro subscription</a>
                  <span> — this opens your payment provider&apos;s billing portal. No pass in this browser yet? Restore it below with the email on your receipt.</span>
                </p>
                <RestorePurchase />
              </section>
            ) : null}
            {table ? (
              <section id="compare">
                <h2>{compare?.title}</h2>
                {compare?.body ? <p>{renderInlineCopy(compare.body, "compare-body")}</p> : null}
                <div className="table-scroll">
                <table className="compare-table">
                  {table.caption ? <caption>{table.caption}</caption> : null}
                  <thead>
                    <tr>
                      {table.columns.map((column) => (
                        <th key={column} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {table.rows.map((row) => (
                      <tr key={row.cells[0]}>
                        {row.cells.map((cell, index) =>
                          index === 0 ? (
                            <th key={index} scope="row">
                              {cell}
                            </th>
                          ) : (
                            <td key={index}>{cell}</td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </section>
            ) : null}
            {rest.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.body ? <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p> : null}
                {section.id === "when" ? (
                  /* the tier status strip: a code-drawn diagram for the eye,
                     driven by the same content that states the sale */
                  <ul className="tier-status" aria-label="Tier availability today">
                    {section.items?.map((item) => (
                      <li className="tier-cell" key={item.title}>
                        <b>{item.title}</b>
                        <span className={item.pillLive ? "pill live" : "pill"}>{item.pill}</span>
                        {item.body ? <span>{` ${item.body}`}</span> : null}
                        {item.body2 ? <span>{` ${item.body2}`}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {section.items?.length && section.id !== "when" ? (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        {item.body ? <span>{` ${item.body}`}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            {faq.length ? (
              <section id="faq">
                <h2>Questions people ask</h2>
                <div className="faq-list">
                  {faq.map((entry) => (
                    <details className="faq-item" key={entry.question}>
                      <summary>{entry.question}</summary>
                      {entry.answer.split("\n\n").map((chunk, index) => (
                        <p key={index}>{renderInlineCopy(chunk, `faq-${entry.question.slice(0, 24)}-${index}`)}</p>
                      ))}
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}

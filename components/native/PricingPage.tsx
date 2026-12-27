import type { NativeRouteProps } from "./registry.tsx";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { renderInlineCopy } from "@/lib/md-inline";

/** The pricing page: what the free tier includes today, what the planned Pro
 * tier will add, one comparison table, and an FAQ. Nothing is on sale, so
 * there is no buy control and no price anywhere — the page says so plainly
 * (owner-accounts: while sign-in is not set up, plans render as coming soon
 * with no buy control). */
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
                        <p>{renderCopy(item.body)}</p>
                        {item.tier ? (
                          /* the paid plan's checkout entry point. Sales are
                             closed today, so it renders in its coming-soon
                             state: /api/pay/checkout answers a navigation with
                             a redirect back here until the paid launch opens. */
                          <p className="plan-cta">
                            <span className="pill pending">Coming soon</span>{" "}
                            <a
                              href={`/api/pay/checkout?plan=${item.tier}`}
                              data-shipsite-checkout
                              data-product={item.tier}
                            >
                              Checkout opens with the paid launch
                            </a>
                          </p>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}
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
                  /* the tier status strip: the run of text under this
                     heading carries a code-drawn diagram for the eye */
                  <ul className="tier-status" aria-label="Tier availability today">
                    <li className="tier-cell"><b>Free</b><span className="pill live">Live</span></li>
                    <li className="tier-cell"><b>Pro</b><span className="pill">Not yet</span></li>
                  </ul>
                ) : null}
                {section.items?.length ? (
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

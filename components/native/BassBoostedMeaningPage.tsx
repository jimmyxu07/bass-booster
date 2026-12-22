import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };
type SectionTable = { columns: string[]; rows: string[][]; caption?: string };

/** The same `.table-scroll` kit the sibling guides render on these .legal
 * bones — data rows restate what the section's words carry. */
function sectionTable(section: { table?: unknown }) {
  const table = section.table as SectionTable | undefined;
  if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows)) return null;
  return (
    <div className="table-scroll">
      <table>
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row[0]}>
              <th scope="row">{row[0]}</th>
              {row.slice(1).map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** /bass-boosted-meaning/: the owner's definition page for the search
 * "bass boosted meaning". A plain reading page on the legal pages'
 * bones — same ink, type and section kit as the sibling guides; the
 * content renders untouched and hands the reader to the tool pages. */
export function BassBoostedMeaningPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <article className="legal">
            <h1>{content.h1}</h1>
            {content.heroText ? (
              <p>{renderInlineCopy(content.heroText, "hero")}</p>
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
            {sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.body ? (
                  <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                ) : null}
                {section.table ? sectionTable(section) : null}
                {section.items?.length ? (
                  <ul className="points">
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        {item.body ? (
                          <span className="li-body">{renderInlineCopy(item.body, `${section.id}-item`)}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            <p className="related-note">
              Reading before boosting is fine — but the edit takes one click.{" "}
              <a href="/how-to-boost-bass/">How to boost bass</a> walks through the whole
              job step by step, the <a href="/bass-boost-tool/">Bass Boost Tool</a> runs
              the same engine with heavier presets, and the{" "}
              <a href="/bass-booster-converter/">Bass Booster Converter</a> adds the
              format change after the boost.
            </p>
            {faq.length ? (
              <section id="faq">
                <h2>{t.faqHeading}</h2>
                <div className="faq-list">
                  {faq.map((item) => (
                    <details className="faq-item" key={item.question}>
                      <summary>{item.question}</summary>
                      <p>{renderInlineCopy(item.answer, `faq-a:${item.question.slice(0, 10)}`)}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/bass-boosted/">Make a bass boosted song</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-booster-converter/">Bass Booster Converter</a>
                <a className="quiet" href="/privacy/">Privacy Policy</a>
                <a className="quiet" href="/contact/">Contact</a>
              </p>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

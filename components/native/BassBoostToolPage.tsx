import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };
type SectionTable = { columns: string[]; rows: string[][]; caption?: string };
type Closing = { id: string; title: string; body: string; cta?: { label: string; href: string } };

function sectionTable(section: { table?: unknown }): SectionTable | null {
  const table = section.table as SectionTable | undefined;
  return table && Array.isArray(table.columns) && Array.isArray(table.rows) ? table : null;
}

/** The bass boost tool page itself: the in-browser tool at the top (the
 * section.hero wrapper with the #tool anchor is the tool's), with H1 and one
 * short hint beside the drop zone so the input is visible at 320×568 and on
 * desktop, then the copy agent's sections in order: the three-step loop, the
 * A/B before/after listen, the preset↔scene table, the frequency/gain
 * starting points, the anti-clipping notes, the kept FAQ, and a closing CTA
 * back up to the on-page tool. Nothing new runs behind it. */
export function BassBoostToolPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  const closing = (content as { closing?: Closing }).closing;
  const heroHint = (content as { heroHint?: string }).heroHint;
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          {/* the lede and the ctas render below the tool (heroFoot), like on
              /bass-increaser-online/, so the first screen — 320×568 included
              — shows the H1, one short hint and the drop zone alone */}
          <BassBoosterTool
            uiStrings={t}
            heroSlot={
              <div className="tool-hero-copy">
                <h1>{content.h1}</h1>
                {heroHint ? (
                  <p className="lede">{renderInlineCopy(heroHint, "hero-hint")}</p>
                ) : null}
              </div>
            }
            heroFoot={
              <div className="hero-foot">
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
              </div>
            }
          />
          <article className="legal">
            {sections.map((section) => {
              const table = sectionTable(section);
              const after = (section as { after?: string }).after;
              return (
                <section id={section.id} key={section.id}>
                  <h2>{section.title}</h2>
                  {section.body ? (
                    <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                  ) : null}
                  {table ? (
                    <div className="table-scroll">
                      <table>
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
                            <tr key={row[0]}>
                              <th scope="row">{row[0]}</th>
                              {row.slice(1).map((cell, cellIndex) => (
                                <td key={cellIndex}>{renderInlineCopy(cell)}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                  {section.steps?.length ? (
                    <ol className="steps">
                      {section.steps.map((step) => (
                        <li key={step.title}>
                          <b>{step.title}</b>
                          <span>{renderInlineCopy(` ${step.body}`, `${section.id}-step:${step.title.slice(0, 10)}`)}</span>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {section.items?.length ? (
                    <ul>
                      {section.items.map((item) => (
                        <li key={item.title}>
                          <b>{item.title}</b>
                          <span>{renderInlineCopy(` ${item.body}`, `${section.id}-item:${item.title.slice(0, 10)}`)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {after ? (
                    <p>{renderInlineCopy(after, `${section.id}-after`)}</p>
                  ) : null}
                </section>
              );
            })}
            <p id="guide-or-tool" className="related-note">
              Prefer the numbers? The full walkthrough of every slider — boost
              strength, cutoff frequency, per-scene settings — lives on the{" "}
              <a href="/how-to-boost-bass/">how-to boost bass</a> guide, and the
              plain-English definition is on{" "}
              <a href="/bass-booster/">what is a bass booster</a>.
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
            {closing ? (
              <section id={closing.id}>
                <h2>{closing.title}</h2>
                <p>{renderInlineCopy(closing.body, `${closing.id}-body`)}</p>
                {closing.cta ? (
                  <p className="hero-ctas">
                    <a className="primary" href={closing.cta.href}>
                      {renderInlineCopy(closing.cta.label)}
                    </a>
                  </p>
                ) : null}
              </section>
            ) : null}
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/how-to-make-bass-boosted-song/">Make a bass boosted song</a>
                <a className="quiet" href="/bass-booster/">What is a bass booster?</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-increaser-online/">Bass increaser online</a>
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

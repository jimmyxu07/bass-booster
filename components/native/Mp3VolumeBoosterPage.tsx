import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStringKey } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };
type SectionTable = { columns: string[]; rows: string[][]; caption?: string };

function sectionTable(section: { table?: unknown }): SectionTable | null {
  const table = section.table as SectionTable | undefined;
  return table && Array.isArray(table.columns) && Array.isArray(table.rows) ? table : null;
}

type GuideFigure = {
  src: string;
  width: number;
  height: number;
  altKey: UiStringKey;
  captionKey: UiStringKey;
};

/** One self-authored diagram per key section, illustrating the copy. */
const GUIDE_FIGURES: Record<string, GuideFigure> = {
  steps: {
    src: "/images/diagram-boost-workflow.svg",
    width: 1200,
    height: 460,
    altKey: "figureWorkflowDiagramAlt",
    captionKey: "figureWorkflowDiagramCaption",
  },
  "prevent-clipping": {
    src: "/images/diagram-clipping-guard.svg",
    width: 1200,
    height: 460,
    altKey: "figureClippingGuardAlt",
    captionKey: "figureClippingGuardCaption",
  },
  "formats-and-output": {
    src: "/images/badge-audio-formats.svg",
    width: 1200,
    height: 420,
    altKey: "figureFormatsBadgesAlt",
    captionKey: "figureFormatsBadgesCaption",
  },
};

/** The volume-boost guide, on the legal pages' reading column — the same
 * ink, type and section bones as /how-to-boost-bass/; the copy agent's
 * words render untouched. It answers the gain side of the job the bass
 * guides leave open (louder without clipping, what anti-clipping saves,
 * when a quiet track needs bass too), then hands the reader to the tool
 * and the neighbouring pages. */
export function Mp3VolumeBoosterPage({ route, content, config }: NativeRouteProps) {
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
            {sections.map((section) => {
              const table = sectionTable(section);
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
                {section.items?.length ? (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        {item.body ? (
                          <span>
                            {renderInlineCopy(` ${item.body}`, `${section.id}-item:${item.title.slice(0, 12)}`)}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {GUIDE_FIGURES[section.id] ? (
                  <figure className="section-figure guide-figure">
                    <img
                      src={GUIDE_FIGURES[section.id].src}
                      alt={t[GUIDE_FIGURES[section.id].altKey]}
                      width={GUIDE_FIGURES[section.id].width}
                      height={GUIDE_FIGURES[section.id].height}
                      loading="lazy"
                    />
                    <figcaption>{t[GUIDE_FIGURES[section.id].captionKey]}</figcaption>
                  </figure>
                ) : null}
              </section>
              );
            })}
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
                <a className="quiet" href="/bass-booster/">What is a bass booster?</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/volume-booster-extension/">Extension vs file boosting</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-boosted/">Make a bass boosted song</a>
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

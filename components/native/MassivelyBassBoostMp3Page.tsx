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
  "what-massive-means": {
    src: "/images/diagram-spectrum-before-after.svg",
    width: 1200,
    height: 620,
    altKey: "figureSpectrumAlt",
    captionKey: "figureSpectrumCaption",
  },
  steps: {
    src: "/images/diagram-boost-workflow.svg",
    width: 1200,
    height: 460,
    altKey: "figureWorkflowDiagramAlt",
    captionKey: "figureWorkflowDiagramCaption",
  },
  "avoid-clipping": {
    src: "/images/diagram-clipping-guard.svg",
    width: 1200,
    height: 460,
    altKey: "figureClippingGuardAlt",
    captionKey: "figureClippingGuardCaption",
  },
  "mp3-or-wav": {
    src: "/images/badge-audio-formats.svg",
    width: 1200,
    height: 420,
    altKey: "figureFormatsBadgesAlt",
    captionKey: "figureFormatsBadgesCaption",
  },
};

/** The massive-boost guide, on the legal pages' reading column — the same
 * ink, type and section bones as /how-to-boost-bass/; the copy agent's
 * words render untouched. It answers the extreme-gain end of the job the
 * general guide leaves open (heavy low-shelf gain, where distortion
 * starts, how anti-clipping keeps it clean), then hands the reader to the
 * tool and the neighbouring pages. The CTA into the tool renders as the
 * primary button, not an underlined link — the owner rejected the quiet
 * link for the one action a visitor needs to find. */
export function MassivelyBassBoostMp3Page({ route, content, config }: NativeRouteProps) {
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
                        {step.body ? (
                          <span className="li-body">{renderInlineCopy(step.body, `${section.id}-step`)}</span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                ) : null}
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
                {after ? <p>{renderInlineCopy(after, `${section.id}-after`)}</p> : null}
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
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-booster/">What is a bass booster?</a>
                <a className="quiet" href="/mp3-volume-booster/">MP3 volume booster</a>
                <a className="quiet" href="/bass-boosted/">Make a bass boosted song</a>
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

import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStringKey } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };
type SectionTable = { columns: string[]; rows: string[][]; caption?: string };

type GuideFigure = {
  src: string;
  width: number;
  height: number;
  altKey: UiStringKey;
  captionKey: UiStringKey;
};

/** The same `.table-scroll` kit the bass-boosted and car guides render on
 * these .legal bones — data rows restate what the section's words carry. */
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

/** One self-authored diagram per key section, illustrating the copy. */
const GUIDE_FIGURES: Record<string, GuideFigure> = {
  "about-the-tool": {
    src: "/images/diagram-bass-eq-curve.svg",
    width: 1200,
    height: 620,
    altKey: "figureEqCurveAlt",
    captionKey: "figureEqCurveCaption",
  },
  steps: {
    src: "/images/diagram-boost-workflow.svg",
    width: 1200,
    height: 460,
    altKey: "figureWorkflowDiagramAlt",
    captionKey: "figureWorkflowDiagramCaption",
  },
  "scene-tuning": {
    src: "/images/chart-bass-frequency-ranges.svg",
    width: 1200,
    height: 560,
    altKey: "figureBassRangeChartAlt",
    captionKey: "figureBassRangeChartCaption",
  },
  clipping: {
    src: "/images/diagram-clipping-guard.svg",
    width: 1200,
    height: 460,
    altKey: "figureClippingGuardAlt",
    captionKey: "figureClippingGuardCaption",
  },
  "bass-boost-online-free-mp3": {
    src: "/images/diagram-spectrum-before-after.svg",
    width: 1200,
    height: 620,
    altKey: "figureSpectrumAlt",
    captionKey: "figureSpectrumCaption",
  },
};

/** The how-to guide, on the legal pages' reading column — the same ink,
 * type and section bones as /privacy/ and /terms/; the copy agent's words
 * render untouched. It answers what the tool page's first screen can't
 * (the steps, the scene presets, the anti-clipping check), then hands the
 * reader to the tool and to the neighbouring pages. */
export function HowToBoostBassPage({ route, content, config }: NativeRouteProps) {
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
                {section.groups?.length ? (
                  section.groups.map((group) => (
                    <div className="points-group" key={group.heading}>
                      <h3>{group.heading}</h3>
                      <ul className="points">
                        {group.items.map((item) => (
                          <li key={item.title}>
                            <b>{item.title}</b>
                            {item.body ? (
                              <span className="li-body">{renderInlineCopy(item.body, `${section.id}-item`)}</span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                ) : section.items?.length ? (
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
            ))}
            <p className="related-note">
              These steps drive the site's own tool — the one most people find by searching for a{" "}
              <a href="/bass-increaser-online/">bass increaser online</a>. Same engine, same
              presets, everything in your browser. Prefer to keep reading before you boost? The{" "}
              <a href="/bass-boosted/">bass boosted</a> guide covers the heavier club-style sound,
              and <a href="/bass-booster-for-car/">bass booster for car</a> for in-car tuning. Want the
              full recipe with a setting for every step? <a href="/how-to-make-bass-boosted-song/">how
              to make a bass boosted song</a> walks one track through each slider.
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
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-booster/">What is a bass booster?</a>
                <a className="quiet" href="/bass-boosted/">Bass boosted examples</a>
                <a className="quiet" href="/how-to-make-bass-boosted-song/">Make a bass boosted song</a>
                <a className="quiet" href="/bass-increaser-online/">Bass increaser online</a>
                <a className="quiet" href="/bass-boost-tool/">Bass Boost Tool</a>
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

import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

type SectionFigure = {
  src: string;
  width: number;
  height: number;
  altKey: keyof UiStrings;
  captionKey: keyof UiStrings;
};

/** A diagram sits inside the section whose copy it illustrates — placed by
 * section id, rendered after that section's words. */
const SECTION_FIGURES: Record<string, SectionFigure> = {
  "what-massive-means": {
    src: "/images/diagram-spectrum-before-after.svg",
    width: 900,
    height: 540,
    altKey: "figureSpectrumAlt",
    captionKey: "figureSpectrumCaption",
  },
  steps: {
    src: "/images/diagram-boost-workflow.svg",
    width: 960,
    height: 300,
    altKey: "figureFlowDiagramAlt",
    captionKey: "figureFlowDiagramCaption",
  },
  "mp3-or-wav": {
    src: "/images/badge-audio-formats.svg",
    width: 760,
    height: 200,
    altKey: "figureBadgesAlt",
    captionKey: "figureBadgesCaption",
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
              const figure = SECTION_FIGURES[section.id];
              return (
                <section id={section.id} key={section.id}>
                  <h2>{section.title}</h2>
                  {section.body ? (
                    <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                  ) : null}
                  {section.items?.length ? (
                    <ul>
                      {section.items.map((item) => (
                        <li key={item.title}>
                          <b>{item.title}</b>
                          {item.body ? (
                            <span>{` ${item.body}`}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {figure ? (
                    <figure className="section-figure">
                      <img
                        src={figure.src}
                        alt={t[figure.altKey]}
                        width={figure.width}
                        height={figure.height}
                        loading="lazy"
                      />
                      <figcaption>{t[figure.captionKey]}</figcaption>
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

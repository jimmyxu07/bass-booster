import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { SectionBody, SectionItems, SectionPicture, SectionSteps } from "./ContentBits";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** /bass-booster/ — the tool itself, set for the everyday job. The console
 * opens at the plan's starting point for this page (8 dB / 120 Hz) with the
 * h1 above it and the lede + actions below. Under it the copy's sections
 * render in content order (never by id) as prose/media rows on the site's
 * content-grid, then the FAQ and one closing line back up to the tool. */
export function BassBoosterGuidePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <BassBoosterTool
            uiStrings={t}
            startSettings={{ intensity: 8, cutoff: 120 }}
            heroSlot={
              <div className="tool-hero-copy">
                <h1>{content.h1}</h1>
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
        </div>
        {sections.map((section, i) => (
          <section className="content-section" id={section.id} key={section.id}>
            <div className={section.image ? `wrap content-grid${i % 2 === 1 ? " flip" : ""}` : "wrap"}>
              <div className="section-copy">
                <h2>{section.title}</h2>
                <SectionBody body={section.body} keyPrefix={`${section.id}-body`} />
                <SectionItems items={section.items} keyPrefix={`${section.id}-items`} />
                <SectionSteps steps={section.steps} keyPrefix={`${section.id}-steps`} />
              </div>
              {section.image ? <SectionPicture image={section.image} /> : null}
            </div>
          </section>
        ))}
        <div className="wrap">
          <article className="legal">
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
            <section id="try-it">
              <p>
                Have a track ready? <a href="#tool">Boost bass now</a> — the
                drop zone sits at the top of this page.
              </p>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

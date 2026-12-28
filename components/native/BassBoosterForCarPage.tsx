import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { SectionBody, SectionItems, SectionSteps } from "./ContentBits";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** /bass-booster-for-car/ — the car-audio tool page. The console opens at
 * the road-tuned starting point (12 dB / 80 Hz) with the h1 above it and
 * the lede + actions below; the copy's sections, the FAQ and the quiet
 * links follow on the reading column. Sections render in content order,
 * never by id. */
export function BassBoosterForCarPage({ route, content, config }: NativeRouteProps) {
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
            startSettings={{ intensity: 12, cutoff: 80 }}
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
          <article className="legal">
            {sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                <SectionBody body={section.body} keyPrefix={`${section.id}-body`} />
                <SectionItems items={section.items} keyPrefix={`${section.id}-items`} />
                <SectionSteps steps={section.steps} keyPrefix={`${section.id}-steps`} />
              </section>
            ))}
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
                <a className="quiet" href="#tool">Boost a track for the car</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/how-to-make-bass-boosted-song/">Make a bass boosted song</a>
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

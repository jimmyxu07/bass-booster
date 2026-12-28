import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionBody, SectionItems, SectionSteps } from "./ContentBits";

type FaqEntry = { question: string; answer: string };

/** The how-to guide, on the legal pages' reading column — the same ink,
 * type and section bones as /privacy/ and /terms/; the copy agent's words
 * render untouched. It answers what the tool page's first screen can't
 * (the steps, the starting points, the mobile notes, the export tips),
 * then hands the reader to the tool and to the neighbouring pages. */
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
                <SectionBody body={section.body} keyPrefix={`${section.id}-body`} />
                <SectionItems items={section.items} keyPrefix={section.id} />
                <SectionSteps steps={section.steps} keyPrefix={section.id} />
              </section>
            ))}
            {faq.length ? (
              <section id="faq-list">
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
            <p className="related-note">
              These steps drive the site's own tool — the one most people find by searching for a{" "}
              <a href="/bass-increaser-online/">bass increaser online</a>. Same engine, same
              presets, everything in your browser. Prefer to keep reading before you boost? The{" "}
              <a href="/bass-boosted/">bass boosted</a> guide covers the heavier club-style sound,
              and <a href="/bass-booster-for-car/">bass booster for car</a> for in-car tuning. Want the
              full recipe with a setting for every step? <a href="/how-to-make-bass-boosted-song/">how
              to make a bass boosted song</a> walks one track through each slider.
            </p>
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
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

import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionBody, SectionItems, SectionSteps } from "./ContentBits";

type FaqEntry = { question: string; answer: string };

/** /mp3-volume-booster/: the volume-boost question as a reading page on
 * the legal pages' bones — the same ink, type and section kit as the
 * sibling guides (SectionBody / SectionItems / SectionSteps). It answers
 * the gain side of the job the bass guides leave open — what louder
 * actually does to a mix, when a quiet track needs bass instead — then
 * walks the fix's steps and hands the reader to the tool. No figures: the
 * copy's paired comparison rows are the page's own picture. */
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
            {sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                <SectionBody body={section.body} keyPrefix={`${section.id}-body`} />
                <SectionItems items={section.items} keyPrefix={section.id} />
                <SectionSteps steps={section.steps} keyPrefix={section.id} />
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
            <p className="related-note">
              Settled on more low end? The <a href="/bass-booster/">online bass booster</a> runs
              the same fix the steps above describe — free, in your browser, no upload. For pure
              loudness, the <a href="/volume-booster-extension/">extension vs website</a> guide
              explains why a browser extension cannot rescue a quiet file, and the{" "}
              <a href="/bass-booster-converter/">Bass Booster Converter</a> boosts and re-exports
              to MP3 in one pass. Want to shape the boost by hand on a full
              track? The <a href="/bass-boosted/">bass boost generator</a> is
              the same engine with a preset tuned for boosted songs.
            </p>
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/volume-booster-extension/">Extension or website for volume</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-boosted/">Bass boosted songs</a>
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

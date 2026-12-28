import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionBody, SectionItems, SectionSteps } from "./ContentBits";

type FaqEntry = { question: string; answer: string };

/** The recipe guide, on the legal pages' reading column — the same ink,
 * type and section bones as /how-to-boost-bass/. The plan is explicit
 * that a guide carries a named link into the tool exactly where the
 * reader is ready to try, never the whole tool embedded again: the copy's
 * steps point at the site's booster as they go, the call to action at the
 * top opens it, and the note under the sections hands the reader over.
 * The tool itself lives on the home page and the tool pages. */
export function HowToMakeBassBoostedSongPage({ route, content, config }: NativeRouteProps) {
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
            <p id="guide-or-tool" className="related-note">
              Ready to try it? <a href="/">Bass Booster</a> is the tool these steps walk through —
              load the track, set the intensity, download the boosted file, all in the browser.
              Finished versions to compare yours against are on the <a href="/bass-boosted/">bass
              boosted</a> page, the slider-by-slider walkthrough is on{" "}
              <a href="/how-to-boost-bass/">how to boost bass</a>, and the{" "}
              <a href="/bass-boosted-meaning/">what bass boosted means</a> explainer covers the
              term behind the recipe.
            </p>
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/bass-boosted/">Bass boosted songs</a>
                <a className="quiet" href="/bass-boosted-meaning/">What bass boosted means</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-boost-tool/">Bass boost tool</a>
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

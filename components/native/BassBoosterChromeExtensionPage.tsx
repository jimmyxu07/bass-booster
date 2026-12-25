import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** The Chrome-extension scope-and-limits guide, on the legal pages'
 * reading column — the same ink, type and section bones as
 * /how-to-boost-bass/; the copy agent's words render untouched. It
 * answers what a browser extension can and can't do to bass, then
 * hands the reader to the file-based tool and the neighbouring pages. */
export function BassBoosterChromeExtensionPage({ route, content, config }: NativeRouteProps) {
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
                {section.items?.length ? (
                  <ul className="points">
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        {item.body ? (
                          <span className="li-body">
                            {renderInlineCopy(item.body, `${section.id}-item:${item.title.slice(0, 12)}`)}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            <p className="related-note">
              Reading about extensions because you want more low end from your files? That job
              belongs to the <a href="/bass-booster/">bass booster</a> guide — it explains the
              file-based route this page's browser extension can't take — and to the free tool on{" "}
              <a href="/">the home page</a>, which boosts bass and exports the file itself. The{" "}
              <a href="/volume-booster-extension/">extension vs file</a> guide covers the volume
              side of the same split, and <a href="/how-to-boost-bass/">how to boost bass</a>
              {" "}walks the export steps end to end.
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
                <a className="quiet" href="/bass-booster/">What is a bass booster?</a>
                <a className="quiet" href="/volume-booster-extension/">Extension vs file boosting</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-boost-tool/">Bass Boost Tool</a>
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

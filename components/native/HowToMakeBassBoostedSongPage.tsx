import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** How to make a bass boosted song: the recipe guide. The copy agent's words
 * render as they are — and because the copy promises "the tool is right
 * below", the existing BassBoosterTool is embedded above the sections, the
 * same component /bass-boost-tool/ uses. No new tool logic. The step sections
 * follow, then the kept FAQ and the related-pages links back to the tool and
 * the examples page. */
export function HowToMakeBassBoostedSongPage({ route, content, config }: NativeRouteProps) {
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
            heroSlot={
              <div className="tool-hero-copy">
                <h1>{content.h1}</h1>
                {content.heroText ? (
                  <p className="lede">{renderInlineCopy(content.heroText, "hero")}</p>
                ) : null}
              </div>
            }
            heroFoot={
              <div className="hero-foot">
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
                {section.body ? (
                  <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                ) : null}
                {section.items?.length ? (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        <span>{renderInlineCopy(` ${item.body}`, `${section.id}-item:${item.title.slice(0, 10)}`)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            <p id="guide-or-tool" className="related-note">
              Finished examples to compare against live on the{" "}
              <a href="/bass-boosted/">bass boosted</a> page; the slider-by-slider
              walkthrough is on <a href="/how-to-boost-bass/">how to boost bass</a>,
              and the tool with its preset table sits on{" "}
              <a href="/bass-boost-tool/">bass boost tool</a>.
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
                <a className="quiet" href="/bass-boosted/">Bass boosted examples</a>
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

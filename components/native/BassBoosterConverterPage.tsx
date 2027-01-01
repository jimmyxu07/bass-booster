import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionBody, SectionItems, SectionSteps } from "./ContentBits";

type FaqEntry = { question: string; answer: string };

/** The bass booster converter page: the same in-browser engine as
 * /bass-boost-tool/ (its own content page carries the boost-then-convert
 * order), opened with this page's H1, hint and ctas — the CTA's #tool anchor
 * is the tool's own hero section. Nothing new runs behind it. */
export function BassBoosterConverterPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          {/* The lede and ctas render below the tool (heroFoot), like on
              /bass-increaser-online/, so the first screen shows the H1 and
              the drop zone alone. */}
          <BassBoosterTool
            uiStrings={t}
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
                {section.id === "boost-then-export" ? (
                  <p>
                    Not sure about the term for the result? Our short guide to{" "}
                    <a href="/bass-boosted-meaning/">what bass boosted means</a> explains
                    the label before you export.
                  </p>
                ) : null}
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
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-boost-tool/">Bass Boost Tool</a>
                <a className="quiet" href="/bass-boosted-meaning/">Bass Boosted Meaning</a>
                <a className="quiet" href="/mp3-volume-booster/">MP3 Volume Booster</a>
                <a className="quiet" href="/bass-increaser-online/">Bass increaser online</a>
                <a className="quiet" href="/privacy/">Privacy Policy</a>
                <a className="quiet" href="/contact/">Contact</a>
              </p>
            </section>
            <section id="try-it">
              <p>
                Have a file ready? <a href="#tool">Boost and export now</a> —
                the drop zone sits at the top of this page.
              </p>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

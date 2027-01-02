import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** The Bass Increaser Online landing: the synonym phrase searchers type
 * routed into the same in-browser tool the home page serves (one instance
 * per page; the tool's own markup rules live inside the component), on the
 * same .legal reading bones as the sibling tool_adjacent page /bass-boosted/.
 * The copy agent's words in content/bass-increaser-online.json render
 * untouched; nothing new runs behind it. */
export function BassIncreaserOnlinePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          {/* the lede and the quiet links render below the tool (heroFoot),
              outside the tool's bottom like on home, so the first screen
              asks for the file and the boost alone; the tool owns the
              section.hero wrapper */}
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
                        {item.body ? (
                          <span>{renderInlineCopy(` ${item.body}`, `${section.id}-item`)}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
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
              Boosting a whole song rather than increasing the bass in a file?
              The <a href="/bass-boosted/">bass boost generator</a> runs the
              same offline tool with a heavier preset and the same before and
              after preview. Wondering what the label itself names? Our page
              on <a href="/bass-boosted-meaning/">what bass boosted means</a>
              explains the term in plain words. Need the heaviest low end an
              MP3 can carry? The page on{" "}
              <a href="/massively-bass-boost-mp3/">massive MP3 bass boost</a> is
              the tool preset to its extreme setting, with the MP3-quality
              notes to match.
            </p>
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/bass-boosted/">Make a bass boosted song</a>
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

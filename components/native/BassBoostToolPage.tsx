import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionBody, SectionItems, SectionSteps, SectionTable } from "./ContentBits";

type FaqEntry = { question: string; answer: string };
type Closing = { id: string; title: string; body: string; cta?: { label: string; href: string } };

/** The bass boost tool page itself: the in-browser tool at the top (the
 * section.hero wrapper with the #tool anchor is the tool's), with H1 and one
 * short hint beside the drop zone so the input is visible at 320×568 and on
 * desktop, then the copy agent's sections in order (what the boost does,
 * why it runs in the browser, the three-step loop, where to start the
 * dials), the kept FAQ, a closing CTA and one last line back up to the
 * on-page tool. Nothing new runs behind it. */
export function BassBoostToolPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  const closing = (content as { closing?: Closing }).closing;
  const heroHint = (content as { heroHint?: string }).heroHint;
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          {/* the lede and the ctas render below the tool (heroFoot), like on
              /bass-increaser-online/, so the first screen — 320×568 included
              — shows the H1, one short hint and the drop zone alone */}
          <BassBoosterTool
            uiStrings={t}
            heroSlot={
              <div className="tool-hero-copy">
                <h1>{content.h1}</h1>
                {heroHint ? (
                  <p className="lede">{renderInlineCopy(heroHint, "hero-hint")}</p>
                ) : null}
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
            {sections.map((section) => {
              const after = (section as { after?: string }).after;
              return (
                <section id={section.id} key={section.id}>
                  <h2>{section.title}</h2>
                  <SectionBody body={section.body} keyPrefix={`${section.id}-body`} />
                  {section.table ? (
                    <SectionTable table={section.table} keyPrefix={section.id} />
                  ) : null}
                  <SectionSteps steps={section.steps} keyPrefix={section.id} />
                  <SectionItems items={section.items} keyPrefix={section.id} />
                  {after ? (
                    <p>{renderInlineCopy(after, `${section.id}-after`)}</p>
                  ) : null}
                </section>
              );
            })}
            <p id="guide-or-tool" className="related-note">
              Prefer the numbers? The full walkthrough of every slider — boost
              strength, cutoff frequency, per-scene settings — lives on the{" "}
              <a href="/how-to-boost-bass/">how-to boost bass</a> guide, and the
              everyday-tool page is{" "}
              <a href="/bass-booster/">the online bass booster</a>.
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
            {closing ? (
              <section id={closing.id}>
                <h2>{closing.title}</h2>
                <p>{renderInlineCopy(closing.body, `${closing.id}-body`)}</p>
                {closing.cta ? (
                  <p className="hero-ctas">
                    <a className="primary" href={closing.cta.href}>
                      {renderInlineCopy(closing.cta.label)}
                    </a>
                  </p>
                ) : null}
              </section>
            ) : null}
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/how-to-make-bass-boosted-song/">Make a bass boosted song</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-increaser-online/">Bass increaser online</a>
                <a className="quiet" href="/bass-booster-converter/">Bass Booster Converter</a>
                <a className="quiet" href="/privacy/">Privacy Policy</a>
                <a className="quiet" href="/contact/">Contact</a>
              </p>
            </section>
            <section id="try-it">
              <p>
                Have a file ready? <a href="#tool">Boost a file now</a> — the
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

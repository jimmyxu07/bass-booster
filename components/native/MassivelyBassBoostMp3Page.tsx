import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { SectionBody, SectionItems, SectionPicture, SectionSteps, SectionTable } from "./ContentBits";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** /massively-bass-boost-mp3/ — the heavy-lift variant of the tool, opened
 * at the extreme end of its range (14 dB / 80 Hz, the tool's Deep preset)
 * so the page arrives already tuned for the massive boost its copy explains,
 * anti-clipping guard on. The h1 rides in the tool's hero slot and the lede
 * + ctas below the console (heroFoot), so the first screen is the console
 * alone; then the guide sections — the MP3-quality notes with the local
 * picture, the file-limits table, the how-heavy steps, the closing line —
 * the FAQ and the sibling links read underneath on the same .legal bones as
 * the other guides. The CTA into the tool renders as the primary button,
 * not an underlined link — the owner rejected the quiet link for the one
 * action a visitor needs to find. */
export function MassivelyBassBoostMp3Page({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          {/* the lede and ctas render below the tool (heroFoot), like on the
              other tool pages, so the first screen shows the console alone */}
          <BassBoosterTool
            uiStrings={t}
            startSettings={{ intensity: 14, cutoff: 80 }}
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
                {section.table ? (
                  <SectionTable table={section.table} keyPrefix={section.id} />
                ) : null}
                <SectionPicture image={section.image} className="guide-figure" />
                <SectionSteps steps={section.steps} keyPrefix={section.id} />
                <SectionItems items={section.items} keyPrefix={section.id} />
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
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/mp3-volume-booster/">MP3 volume booster</a>
                <a className="quiet" href="/bass-boosted/">Make a bass boosted song</a>
                <a className="quiet" href="/privacy/">Privacy Policy</a>
                <a className="quiet" href="/contact/">Contact</a>
              </p>
            </section>
            <section id="try-it">
              <p>
                Have an MP3 ready? <a href="#tool">Boost it now</a> — the drop
                zone sits at the top of this page.
              </p>
              <p>
                Working from a whole song instead of an MP3? The{" "}
                <a href="/bass-boosted/">bass boost generator</a> serves the
                same console, preset for boosted tracks.
              </p>
            </section>
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

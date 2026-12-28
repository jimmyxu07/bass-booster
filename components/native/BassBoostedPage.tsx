import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { SectionBody, SectionItems, SectionPicture, SectionSteps } from "./ContentBits";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** The Bass Boosted page: the owner's ask is that this page does the
 * job itself — "boost the bass on your songs online, free — no upload, no
 * watermark, WAV download" — so it serves the same in-browser tool the home
 * page serves (one instance per page; the tool's own markup rules live
 * inside the component), opened at this page's preset (12 dB / 120 Hz) with
 * the h1 above the console and the lede + actions below it. The copy's
 * sections render in content order on the same .legal bones as the sibling
 * guides (steps, list, closing picture), then the FAQ and one last line
 * back up to the tool. */
export function BassBoostedPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          {/* the lede renders below the tool (heroFoot), outside the tool's
              bottom like on home, so the first screen asks for the file and
              the boost alone; the tool owns the section.hero wrapper */}
          <BassBoosterTool
            uiStrings={t}
            startSettings={{ intensity: 12, cutoff: 120 }}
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
                <SectionPicture image={section.image} className="guide-figure" />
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
                <a className="quiet" href="/how-to-make-bass-boosted-song/">Make a bass boosted song</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/bass-booster/">The online bass booster</a>
                <a className="quiet" href="/privacy/">Privacy Policy</a>
                <a className="quiet" href="/contact/">Contact</a>
              </p>
            </section>
            <section id="try-it">
              <p>
                Have a song ready? <a href="#tool">Bass boost it now</a> — the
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

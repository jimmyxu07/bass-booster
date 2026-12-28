import type { NativeRouteProps } from "./registry";
import type { PageSection } from "@/lib/content";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";
import { SectionPicture, SectionTable } from "./ContentBits";

type FaqEntry = { question: string; answer: string };

/* Split a list item written as "**Lead** rest" into its title and body. */
function splitLead(item: string) {
  const m = /^\*\*(.+?)\*\*\s*([\s\S]*)$/.exec(item);
  return m ? { lead: m[1], rest: m[2] } : { lead: item, rest: "" };
}

function HomeSection({
  section,
  faq,
  t,
}: {
  section: PageSection;
  faq: FaqEntry[];
  t: UiStrings;
}) {
  if (section.id === "faq") {
    return (
      <section className="faq-band" id="faq">
        <div className="wrap">
          <div className="faq-grid">
            <div className="faq-intro">
              <h2>{section.title}</h2>
              {section.body ? (
                <p className="faq-lede">{renderInlineCopy(section.body, "faq-lede")}</p>
              ) : null}
              {/* quick facts drawn in code from claims already on the page:
                  the screen after the heading carries a table the eye can
                  land on */}
              <table className="compare-table faq-facts">
                <caption className="visually-hidden">Bass Booster quick facts</caption>
                <tbody>
                  <tr><th scope="row">Input</th><td>MP3, WAV, FLAC and OGG</td></tr>
                  <tr><th scope="row">Export</th><td>Full-length WAV, no watermark</td></tr>
                  <tr><th scope="row">Processing</th><td>In your browser — the file never uploads</td></tr>
                  <tr><th scope="row">Sign-up</th><td>None</td></tr>
                  <tr><th scope="row">Cost</th><td>Free</td></tr>
                </tbody>
              </table>
              <p className="faq-contact">
                {t.faqContactLead} <a href="/contact/">{t.faqContactLink}</a>{" "}
                {t.faqContactTail}
              </p>
            </div>
            <div className="faq-list">
              {faq.map((item) => (
                <details className="faq-item" key={item.question}>
                  <summary>{item.question}</summary>
                  <p>{renderInlineCopy(item.answer, `faq-a:${item.question.slice(0, 10)}`)}</p>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }
  const picture = section.image;
  const flip = section.id === "privacy";
  return (
    <section className="content-section" id={section.id}>
      <div className={`wrap content-grid${flip ? " flip" : ""}`}>
        <div className="section-copy">
          <h2>{section.title}</h2>
          {section.body
            ? section.body.split("\n\n").map((chunk, index) => (
                <p key={index}>{renderInlineCopy(chunk, `${section.id}-body-${index}`)}</p>
              ))
            : null}
          {section.steps?.length ? (
            <ol className="steps">
              {section.steps.map((step) => (
                <li key={step.title}>
                  <b>{step.title}</b>
                  {step.body ? (
                    <span className="step-body">{renderInlineCopy(` ${step.body}`, `${section.id}-step:${step.title.slice(0, 10)}`)}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : null}
          {section.items?.length ? (
            <ul className="points">
              {section.items.map((item) => (
                <li key={item.title}>
                  <b>{item.title}</b>
                  {item.body ? (
                    <span>{renderInlineCopy(` ${item.body}`, `${section.id}-item:${item.title.slice(0, 10)}`)}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {section.table ? <SectionTable table={section.table} keyPrefix={section.id} /> : null}
        </div>
        {picture ? <SectionPicture image={picture} /> : null}
              </div>
    </section>
  );
}

/** The home page: claim and tool share the first screen (the comp's one
 * photo sits under everything at low opacity); the approved sections run
 * below it in the order the copy sets. */
export function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <article>
          <div className="backdrop" aria-hidden="true">
            <img src="/images/hero-car-audio.png" alt="" />
          </div>
          <div className="wrap">
            {/* the hero section holds only the claim and the panel: the lede,
                the quiet links, the demo chips and the licences all render
                below the section — outside the tool's bottom — so the first
                screen asks for the file and the boost alone */}
            <BassBoosterTool
              uiStrings={t}
              heroSlot={
                <div className="hero-copy">
                  <h1 className="site-claim">{content.h1}</h1>
                  <p className="tagline">{t.displayLine}</p>
                </div>
              }
              heroFoot={
                <div className="hero-foot">
                  {/* the lede runs under the tool, not above it: the first
                      screen's one-path rule keeps explanation out of the
                      visitor's way before the first input */}
                  {t.heroLede ? <p className="lede">{t.heroLede}</p> : null}
                  {content.heroText ? (
                    <p className="lede">{renderInlineCopy(content.heroText, "hero")}</p>
                  ) : null}
                  {content.ctas?.length ? (
                    <p className="hero-ctas">
                      {content.ctas.map((cta) => (
                        <a key={cta.href} className="quiet" href={cta.href}>
                          {cta.label}
                        </a>
                      ))}
                    </p>
                  ) : null}
                </div>
              }
            />
          </div>
          {sections.map((section) => (
            <HomeSection key={section.id} section={section} faq={faq} t={t} />
          ))}
        </article>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

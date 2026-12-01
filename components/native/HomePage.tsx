import type { NativeRouteProps } from "./registry";
import type { PageSection } from "@/lib/content";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/* Split a list item written as "**Lead** rest" into its title and body. */
function splitLead(item: string) {
  const m = /^\*\*(.+?)\*\*\s*([\s\S]*)$/.exec(item);
  return m ? { lead: m[1], rest: m[2] } : { lead: item, rest: "" };
}

/** The page's own pictures per section row: each sits beside the prose it
 * illustrates, alternating sides the way the composition draws the rows.
 * A section may carry two — a photograph of the scene and a diagram of the
 * mechanism — stacked in the media column. */
type PagePicture = {
  src: string;
  width: number;
  height: number;
  altKey: keyof UiStrings;
  captionKey: keyof UiStrings;
};

const PICTURES: Record<string, PagePicture[]> = {
  "how-it-works": [
    {
      src: "/images/section-workflow.png",
      width: 1880,
      height: 1059,
      altKey: "figureWorkflowAlt",
      captionKey: "figureWorkflowCaption",
    },
    {
      src: "/images/diagram-boost-workflow.svg",
      width: 960,
      height: 300,
      altKey: "figureFlowDiagramAlt",
      captionKey: "figureFlowDiagramCaption",
    },
  ],
  "why-local": [
    {
      src: "/images/section-local.png",
      width: 867,
      height: 1300,
      altKey: "figureLocalAlt",
      captionKey: "figureLocalCaption",
    },
  ],
  "formats-limits": [
    {
      src: "/images/section-formats.png",
      width: 1880,
      height: 1253,
      altKey: "figureFormatsAlt",
      captionKey: "figureFormatsCaption",
    },
    {
      src: "/images/badge-audio-formats.svg",
      width: 760,
      height: 200,
      altKey: "figureBadgesAlt",
      captionKey: "figureBadgesCaption",
    },
  ],
};

const FLIPPED_SECTIONS = new Set(["why-local"]);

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
  const picture = PICTURES[section.id];
  return (
    <section className="content-section" id={section.id}>
      <div className={`wrap content-grid${FLIPPED_SECTIONS.has(section.id) ? " flip" : ""}`}>
        <div className="section-copy">
          <h2>{section.title}</h2>
          {section.body ? <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p> : null}
          {section.steps?.length ? (
            <ol className="steps">
              {section.steps.map((step) => (
                <li key={step.title}>
                  <b>{step.title}</b>
                  {step.body ? <span className="step-body">{` ${step.body}`}</span> : null}
                </li>
              ))}
            </ol>
          ) : null}
          {section.items?.length ? (
            <ul className="points">
              {section.items.map((item) => (
                <li key={item.title}>
                  <b>{item.title}</b>
                  {item.body ? <span>{` ${item.body}`}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {picture && picture.length ? (
          <div className="figure-stack">
            {picture.map((item) => (
              <figure className="section-figure" key={item.src}>
                <img
                  src={item.src}
                  alt={t[item.altKey]}
                  width={item.width}
                  height={item.height}
                  loading="lazy"
                />
                <figcaption>{t[item.captionKey]}</figcaption>
              </figure>
            ))}
          </div>
        ) : null}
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
            <section className="hero">
              <div className="hero-copy">
                <h1 className="site-claim">{content.h1}</h1>
                <p className="tagline">{t.displayLine}</p>
                <p className="lede">{t.heroLede}</p>
              </div>
              <BassBoosterTool uiStrings={t} />
              <div className="hero-foot">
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
            </section>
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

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

/** The page's own pictures, one per section row: each sits beside the prose
 * it illustrates, alternating sides the way the composition draws the rows. */
type PagePicture = {
  src: string;
  width: number;
  height: number;
  altKey: keyof UiStrings;
  captionKey: keyof UiStrings;
  flip?: boolean;
  extra?: {
    src: string;
    width: number;
    height: number;
    altKey: keyof UiStrings;
    captionKey: keyof UiStrings;
  };
  extra2?: {
    src: string;
    width: number;
    height: number;
    altKey: keyof UiStrings;
    captionKey: keyof UiStrings;
  };
};

const PICTURES: Record<string, PagePicture> = {
  "how-it-works": {
    src: "/images/section-workflow.png",
    width: 1880,
    height: 1059,
    altKey: "figureWorkflowAlt",
    captionKey: "figureWorkflowCaption",
    extra: {
      src: "/images/diagram-boost-workflow.svg",
      width: 1200,
      height: 460,
      altKey: "figureWorkflowDiagramAlt",
      captionKey: "figureWorkflowDiagramCaption",
    },
    extra2: {
      src: "/images/diagram-preset-comparison.svg",
      width: 1200,
      height: 480,
      altKey: "figurePresetCompareAlt",
      captionKey: "figurePresetCompareCaption",
    },
  },
  "why-local": {
    src: "/images/section-local.png",
    width: 867,
    height: 1300,
    altKey: "figureLocalAlt",
    captionKey: "figureLocalCaption",
    flip: true,
  },
  "formats-limits": {
    src: "/images/section-formats.png",
    width: 1880,
    height: 1253,
    altKey: "figureFormatsAlt",
    captionKey: "figureFormatsCaption",
    extra: {
      src: "/images/badge-audio-formats.svg",
      width: 1200,
      height: 420,
      altKey: "figureFormatsBadgesAlt",
      captionKey: "figureFormatsBadgesCaption",
    },
  },
};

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
  const picture = PICTURES[section.id];
  return (
    <section className="content-section" id={section.id}>
      <div className={`wrap content-grid${picture?.flip ? " flip" : ""}`}>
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
          {section.table ? (
            <div className="table-scroll">
              <table className="compare-table">
                {section.table.caption ? <caption>{section.table.caption}</caption> : null}
                <thead>
                  <tr>
                    {section.table.columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {section.table.rows.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      <th scope="row">{renderInlineCopy(row.cells[0], `${section.id}-row-${rowIndex}`)}</th>
                      {row.cells.slice(1).map((cell, cellIndex) => (
                        <td key={cellIndex}>{renderInlineCopy(cell, `${section.id}-cell-${rowIndex}-${cellIndex}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
        {picture ? (
          <figure className="section-figure">
            <img
              src={picture.src}
              alt={t[picture.altKey]}
              width={picture.width}
              height={picture.height}
              loading="lazy"
            />
            <figcaption>{t[picture.captionKey]}</figcaption>
          </figure>
        ) : null}
        {picture?.extra ? (
          <figure className="section-figure section-figure-extra">
            <img
              src={picture.extra.src}
              alt={t[picture.extra.altKey]}
              width={picture.extra.width}
              height={picture.extra.height}
              loading="lazy"
            />
            <figcaption>{t[picture.extra.captionKey]}</figcaption>
          </figure>
        ) : null}
        {picture?.extra2 ? (
          <figure className="section-figure section-figure-extra">
            <img
              src={picture.extra2.src}
              alt={t[picture.extra2.altKey]}
              width={picture.extra2.width}
              height={picture.extra2.height}
              loading="lazy"
            />
            <figcaption>{t[picture.extra2.captionKey]}</figcaption>
          </figure>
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

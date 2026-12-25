import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };
type SectionTable = { columns: string[]; rows: string[][]; caption?: string };
type SectionFigure = { src: string; alt: string; caption?: string; width?: number; height?: number };
type GuideSection = {
  id: string;
  title: string;
  body?: string;
  items?: { title: string; body?: string }[];
  table?: SectionTable;
  figure?: SectionFigure;
};

/** Tables and figures land where the text explains them — the same
 * `.table-scroll` / `.section-figure` kit the bass-boosted guide renders on
 * these .legal bones. Cells and captions stay terse: they restate what the
 * section's own words already carry, never a new fact. */
function sectionTable(table: SectionTable) {
  return (
    <div className="table-scroll">
      <table>
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row[0]}>
              <th scope="row">{row[0]}</th>
              {row.slice(1).map((cell, index) => (
                <td key={index}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function sectionFigure(figure: SectionFigure) {
  return (
    <figure className="section-figure">
      <img
        src={figure.src}
        alt={figure.alt}
        width={figure.width}
        height={figure.height}
        loading="lazy"
      />
      {figure.caption ? <figcaption>{figure.caption}</figcaption> : null}
    </figure>
  );
}

/** The "what is it" guide, beside /how-to-boost-bass/ on the legal pages'
 * reading column — the same ink, type and section bones as /privacy/ and
 * /terms/; the copy agent's words render untouched. It answers what the
 * tool page's first screen can't (what boosting does, online vs app vs
 * extension, how to choose), then hands the reader to the tool and to the
 * neighbouring pages. */
export function BassBoosterGuidePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const allSections = (content.sections ?? []) as GuideSection[];
  const sections = allSections.filter((section) => section.id !== "try-it");
  const closing = allSections.find((section) => section.id === "try-it");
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
                {section.body
                  ? section.body.split("\n\n").map((chunk, index) => (
                      <p key={index}>
                        {renderInlineCopy(chunk, `${section.id}-body-${index}`)}
                      </p>
                    ))
                  : null}
                {section.figure ? sectionFigure(section.figure) : null}
                {section.table ? sectionTable(section.table) : null}
                {section.items?.length ? (
                  <ul>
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
              </section>
            ))}
            <p className="related-note">
              The same job travels under other names: if you were searching for a{" "}
              <a href="/bass-increaser-online/">bass increaser online</a>, this is it — the same
              in-browser boost, the same presets, no upload. And if what you searched for was the{" "}
              <a href="/bass-boosted/">bass boosted meaning</a>, our page on bass boosted songs
              explains the term and lets you make one free. For a one-click answer, the{" "}
              <a href="/bass-boost-tool/">Bass Boost Tool</a> runs the same engine behind
              ready-made strength presets, before/after comparison right in the player.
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
                {closing.body ? (
                  <p>{renderInlineCopy(closing.body, `${closing.id}-body`)}</p>
                ) : null}
                {closing.items?.length ? (
                  <ul>
                    {closing.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        {item.body ? (
                          <span>{renderInlineCopy(` ${item.body}`, `${closing.id}-item:${item.title.slice(0, 10)}`)}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ) : null}
            <section id="more-on-this-site">
              <p className="hero-ctas">
                <a className="quiet" href="/">Bass Booster</a>
                <a className="quiet" href="/how-to-boost-bass/">How to boost bass</a>
                <a className="quiet" href="/massively-bass-boost-mp3/">Massive MP3 bass boost</a>
                <a className="quiet" href="/mp3-volume-booster/">MP3 volume booster</a>
                <a className="quiet" href="/volume-booster-extension/">Extension vs file boosting</a>
                <a className="quiet" href="/bass-boosted/">Make a bass boosted song</a>
                <a className="quiet" href="/bass-increaser-online/">Bass increaser online</a>
                <a className="quiet" href="/bass-boost-tool/">Bass Boost Tool</a>
                <a className="quiet" href="/bass-booster-chrome-extension/">Chrome extension</a>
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

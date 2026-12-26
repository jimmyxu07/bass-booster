import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { BassBoosterTool } from "./BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };
type SectionTable = { columns: string[]; rows: string[][]; caption?: string };

function sectionTable(section: { table?: unknown }): SectionTable | null {
  const table = section.table as SectionTable | undefined;
  return table && Array.isArray(table.columns) && Array.isArray(table.rows) ? table : null;
}

/** The before/after evidence for this page's copy: a waveform pair and an
 * A/B listen made by running this site's own tool on its credited demo
 * sample (scripts/make-bass-boosted-evidence.mjs generates the four files
 * from the tool's real WAV export — the "strong · car" preset, guard on).
 * The figures are content, not the tool itself: they prove what the tool
 * above produces. */
function BeforeAfterEvidence() {
  return (
    <div className="ab-evidence">
      <figure className="section-figure">
        <img
          src="/images/bass-boosted-before.svg"
          alt="Waveform of the original demo sample"
          width={1200}
          height={160}
          loading="lazy"
        />
        <figcaption>Before — the original sample, whole track</figcaption>
      </figure>
      <figure className="section-figure">
        <img
          src="/images/bass-boosted-after.svg"
          alt="Waveform of the same sample after a bass boost in this site's tool"
          width={1200}
          height={160}
          loading="lazy"
        />
        <figcaption>
          After — the same track boosted with the tool's “Strong · car” preset (10 dB at 150 Hz), anti-clipping guard
          on
        </figcaption>
      </figure>
      <div className="ab-track">
        <b>Before</b>
        <audio controls preload="none" src="/audio/bass-boosted-before.wav"></audio>
      </div>
      <div className="ab-track">
        <b>After</b>
        <audio controls preload="none" src="/audio/bass-boosted-after.wav"></audio>
      </div>
      <p className="ab-note">
        A/B listen: a 20-second excerpt of the same passage, exactly as this tool produces it — the same demo
        track credited with the tool above.
      </p>
    </div>
  );
}

/** The Bass Boosted page: the owner's ask is that this page does the
 * job itself — "boost the bass on your songs online, free — no upload, no
 * watermark, WAV download" — so it serves the same in-browser tool the home
 * page serves (one instance per page; the tool's own markup rules live
 * inside the component), with the page's guide sections, presets table,
 * before/after evidence and FAQ reading below it on the same .legal bones
 * as the sibling guides. */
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
            heroSlot={
              <div className="tool-hero-copy">
                <h1>{content.h1}</h1>
              </div>
            }
            heroFoot={
              content.heroText ? (
                <div className="hero-foot">
                  <p className="lede">{renderInlineCopy(content.heroText, "hero")}</p>
                </div>
              ) : undefined
            }
          />
          <article className="legal">
            {sections.map((section) => {
              const table = sectionTable(section);
              return (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.body ? (
                  <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                ) : null}
                {table ? (
                  <div className="table-scroll">
                    <table>
                      {table.caption ? <caption>{table.caption}</caption> : null}
                      <thead>
                        <tr>
                          {table.columns.map((column) => (
                            <th key={column} scope="col">
                              {column}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.rows.map((row) => (
                          <tr key={row[0]}>
                            <th scope="row">{row[0]}</th>
                            {row.slice(1).map((cell, cellIndex) => (
                              <td key={cellIndex}>{renderInlineCopy(cell)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {section.id === "before-and-after" ? <BeforeAfterEvidence /> : null}
                {section.id === "clipping" ? (
                  <figure className="section-figure guide-figure">
                    <img
                      src="/images/diagram-clipping-guard.svg"
                      alt={t.figureClippingGuardAlt}
                      width={1200}
                      height={460}
                      loading="lazy"
                    />
                    <figcaption>{t.figureClippingGuardCaption}</figcaption>
                  </figure>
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
              );
            })}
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
                <a className="quiet" href="/bass-booster/">What is a bass booster?</a>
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

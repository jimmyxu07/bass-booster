import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

const INK = "#f4eee1";
const MUTED = "#9a917f";
const EDGE = "#5a5140";
const SURFACE = "#241e15";
const NODE = "#1d1812";
const AMBER = "#f4a83b";

/** The privacy page's one figure: the file's real journey, drawn from the
 * tool's actual pipeline — everything on the device lane, one item on the
 * server lane. No arrow crosses the gap, because no data does. */
function JourneyFigure() {
  return (
    <figure className="journey">
      <svg viewBox="0 0 700 300" role="img" aria-label="Diagram: the audio file is decoded, boosted and re-encoded on your device; the site's server only stores contact messages.">
        {/* device lane */}
        <rect x="10" y="10" width="400" height="280" rx="12" fill={SURFACE} stroke={EDGE} />
        <text x="34" y="44" fontSize="13" fill={MUTED}>Your device</text>
        <rect x="34" y="64" width="340" height="48" rx="10" fill={NODE} stroke={EDGE} />
        <text x="204" y="93" fontSize="14" fill={INK} textAnchor="middle">Your audio file</text>
        <path d="M204 112 L204 126" stroke={EDGE} strokeWidth="2" />
        <polygon points="198,126 210,126 204,134" fill={EDGE} />
        <rect x="34" y="136" width="340" height="48" rx="10" fill={NODE} stroke={EDGE} />
        <text x="204" y="165" fontSize="14" fill={INK} textAnchor="middle">Bass boost, in this tab</text>
        <path d="M204 184 L204 198" stroke={EDGE} strokeWidth="2" />
        <polygon points="198,198 210,198 204,206" fill={EDGE} />
        <rect x="34" y="208" width="340" height="48" rx="10" fill={NODE} stroke={AMBER} strokeWidth="2" />
        <text x="204" y="237" fontSize="14" fill={INK} textAnchor="middle">Boosted file, saved by you</text>
        {/* the gap nothing crosses */}
        <path d="M440 24 L440 276" stroke="#3a3223" strokeWidth="2" strokeDasharray="4 7" />
        {/* server lane */}
        <rect x="470" y="10" width="220" height="280" rx="12" fill={SURFACE} stroke={EDGE} />
        <text x="494" y="44" fontSize="13" fill={MUTED}>The site&#8217;s server</text>
        <rect x="494" y="64" width="172" height="48" rx="10" fill={NODE} stroke={EDGE} />
        <text x="580" y="93" fontSize="14" fill={INK} textAnchor="middle">Contact messages</text>
        <text x="580" y="140" fontSize="13" fill={MUTED} textAnchor="middle">Nothing else is stored.</text>
      </svg>
      <figcaption>
        The boost runs entirely in the browser: the file is decoded, processed and re-encoded on the device, and the
        site&#8217;s server only ever receives a message you send through the contact form.
      </figcaption>
    </figure>
  );
}

/** The privacy policy: the reading column the system sets, the sections in
 * the copy's order, the pipeline figure as the one visual moment, and the
 * policy's FAQ to close. */
export function PrivacyPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const faq = (content.faq ?? []) as FaqEntry[];
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <article className="legal">
            <h1>{content.h1}</h1>
            {content.heroText ? <p>{renderInlineCopy(content.heroText, "hero")}</p> : null}
            {content.ctas?.length ? (
              <p className="hero-ctas">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className="quiet" href={cta.href}>
                    {cta.label}
                  </a>
                ))}
              </p>
            ) : null}
            {sections.map((section) => (
              <section id={section.id} key={section.id}>
                <h2>{section.title}</h2>
                {section.body ? <p>{renderInlineCopy(section.body, `${section.id}-body`)}</p> : null}
                {section.items?.length ? (
                  <ul>
                    {section.items.map((item) => (
                      <li key={item.title}>
                        <b>{item.title}</b>
                        {item.body ? <span>{` ${item.body}`}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
            <JourneyFigure />
            {faq.length ? (
              <section id="privacy-faq">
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
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

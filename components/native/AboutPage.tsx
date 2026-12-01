import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

type FaqEntry = { question: string; answer: string };

/** The About page: the reading column the system sets — the same header,
 * footer, ink and section bones as /privacy/, /terms/ and
 * /how-to-boost-bass/. The approved copy renders untouched; the page answers
 * who runs the tool and why the file never leaves the device, then hands the
 * reader back to the tool, the how-to guide and the contact page. */
export function AboutPage({ route, content, config }: NativeRouteProps) {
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
                  <a
                    key={cta.href}
                    className={cta.primary ? "primary" : "quiet"}
                    href={cta.href}
                  >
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
            {faq.length ? (
              <section id="about-faq">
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
            {content.moreOn?.length ? (
              <section id="more-on-this-site">
                <p className="hero-ctas">
                  {content.moreOn.map((link) => (
                    <a key={link.href} className="quiet" href={link.href}>
                      {link.label}
                    </a>
                  ))}
                </p>
              </section>
            ) : null}
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { ContactForm } from "@/components/site/ContactForm";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

/** The contact page: the form sits where the eye lands — left, widest,
 * beside the copy that says what to put in it. One page, one job: reach a
 * person. */
export function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const whatToWrite = sections.find((section) => section.id === "what-to-write");
  const rest = sections.filter((section) => section.id !== "what-to-write");
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <article>
            <section className="page-head">
              <h1>{content.h1}</h1>
              {content.heroText ? <p className="lede">{renderInlineCopy(content.heroText, "hero")}</p> : null}
              {content.ctas?.length ? (
                <p className="hero-ctas">
                  {content.ctas.map((cta) => (
                    <a key={cta.href} className="quiet" href={cta.href}>
                      {cta.label}
                    </a>
                  ))}
                </p>
              ) : null}
            </section>
            <div className="contact-grid">
              <ContactForm uiStrings={t} />
              <div className="contact-aside">
                {whatToWrite ? (
                  <section id={whatToWrite.id}>
                    <h2>{whatToWrite.title}</h2>
                    {whatToWrite.body ? <p className="sub">{renderInlineCopy(whatToWrite.body, `${whatToWrite.id}-body`)}</p> : null}
                    {whatToWrite.items?.length ? (
                      <ul className="points">
                        {whatToWrite.items.map((item) => (
                          <li key={item.title}>
                            <b>{item.title}</b>
                            {item.body ? <span>{` ${item.body}`}</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </section>
                ) : null}
                <figure className="section-figure contact-figure">
                  <img
                    src="/images/contact-desk.png"
                    alt={t.contactFigureAlt}
                    width={975}
                    height={1300}
                    loading="lazy"
                  />
                  <figcaption>{t.contactFigureCaption}</figcaption>
                </figure>
                {rest.map((section) => (
                  <section id={section.id} key={section.id}>
                    <h2>{section.title}</h2>
                    {section.body ? <p className="sub">{renderInlineCopy(section.body, `${section.id}-body`)}</p> : null}
                  </section>
                ))}
              </div>
            </div>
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

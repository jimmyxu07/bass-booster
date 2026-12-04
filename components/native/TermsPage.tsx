import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { renderInlineCopy } from "@/lib/md-inline";

/** The terms of use: the plainest reading page the site has — one centred
 * column, the sections in the copy's order, nothing else. The inline
 * [contact form] link in the copy carries questions to the form. */
export function TermsPage({ route, content, config }: NativeRouteProps) {
  const sections = content.sections ?? [];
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
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

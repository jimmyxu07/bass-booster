import type { NativeRouteProps } from "./registry.tsx";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { renderInlineCopy } from "@/lib/md-inline";

/** /about/: a plain reading page — who the tool is for, how a result is
 * made, what it does not do, and who runs it. No figure, no FAQ; the
 * primary action leads back into the tool. */
export function AboutPage({ route, content, config }: NativeRouteProps) {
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
                  <a key={cta.href} className={cta.primary ? "primary" : "quiet"} href={cta.href}>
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

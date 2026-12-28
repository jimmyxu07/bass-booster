import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { renderInlineCopy } from "@/lib/md-inline";

type AboutSection = {
  id: string;
  title: string;
  body?: string;
};

/** /about/: who runs it, how a result is made, and what it deliberately
 * does not do. One row: the prose (who, how) left; "What it does not do"
 * right as a quiet tinted side note, so the page closes on the one job
 * the site keeps for itself. No figure, no FAQ. */
export function AboutPage({ route, content, config }: NativeRouteProps) {
  const sections = (content.sections ?? []) as AboutSection[];
  const main = sections.filter((section) => section.id !== "not");
  const aside = sections.filter((section) => section.id === "not");
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="main" className="site-main">
        <div className="wrap">
          <article>
            <section className="page-head">
              <h1>{content.h1}</h1>
              {content.heroText ? (
                <p className="lede">{renderInlineCopy(content.heroText, "hero")}</p>
              ) : null}
              {content.ctas?.length ? (
                <p className="hero-ctas">
                  {content.ctas.map((cta) => (
                    <a
                      key={cta.href}
                      className={cta.primary ? "primary" : "quiet"}
                      href={cta.href}
                    >
                      {renderInlineCopy(cta.label)}
                    </a>
                  ))}
                </p>
              ) : null}
            </section>
            <div className="about-grid">
              <div className="about-main">
                {main.map((section) => (
                  <section id={section.id} key={section.id}>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <p className="sub">{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                    ) : null}
                  </section>
                ))}
              </div>
              <div className="about-aside">
                {aside.map((section) => (
                  <section id={section.id} key={section.id}>
                    <h2>{section.title}</h2>
                    {section.body ? (
                      <p className="sub">{renderInlineCopy(section.body, `${section.id}-body`)}</p>
                    ) : null}
                  </section>
                ))}
              </div>
            </div>
          </article>
        </div>
      </main>
      <SiteFooter config={config} updated={route.lastModified} />
    </>
  );
}

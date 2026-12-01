import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { ACTIONS, NAV } from "./chrome-bits";
import { ClosingCta, ctasOf, sectionsOf, type ContentShape } from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// About: a plain, honest reading page — who runs the site, how a result is
// made, the limits, and how to reach the person behind it.
export default function AboutPage({ content, config }: Props) {
  const closing = ctasOf(content).find((c) => c.primary) ?? ctasOf(content)[0];
  return (
    <>
      <SiteHeader brandName={config.brandName} brandLogo={config.brandLogo} nav={NAV} actions={ACTIONS} />
      <main id="main">
        <div className="container">
          <header className="page-head">
            <h1>{content.h1}</h1>
            {content.heroText ? (
              <p className="lead">
                <InlineText text={content.heroText} />
              </p>
            ) : null}
          </header>
          <div className="reading">
            {sectionsOf(content).map((s) => (
              <section id={s.id} key={s.id}>
                {s.title ? <h2>{s.title}</h2> : null}
                {s.body ? (
                  <p>
                    <InlineText text={s.body} />
                  </p>
                ) : null}
              </section>
            ))}
          </div>
          {closing ? <ClosingCta label={closing.label} href={closing.href === "/" ? "/#tool" : closing.href} /> : null}
        </div>
      </main>
      <SiteFooter brandName={config.brandName} groups={config.footerGroups ?? []} note={config.footerNote ?? undefined} />
    </>
  );
}

import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { ACTIONS, NAV } from "./chrome-bits";
import { sectionsOf, type ContentShape } from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

function fmtDate(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// Privacy policy: a calm legal reading page — headline, the promise line, the
// sections, the date the policy was last changed.
export default function PrivacyPage({ content, config }: Props) {
  const modified = content.schema?.dateModified;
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
            {modified ? (
              <p className="table-note">
                Updated <time dateTime={modified}>{fmtDate(modified)}</time>.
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
        </div>
      </main>
      <SiteFooter brandName={config.brandName} groups={config.footerGroups ?? []} note={config.footerNote ?? undefined} />
    </>
  );
}

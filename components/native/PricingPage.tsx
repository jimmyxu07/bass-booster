import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import TiersPanel from "@/components/site/TiersPanel";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS, NAV } from "./chrome-bits";
import { FaqList, ItemsList, TableBlock, ctasOf, faqOf, findSection, type ContentShape } from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// Pricing: the buyer's page. Toggle, three tier cards with today's price as
// the big figure, one comparison table, then the quiet upgrade note and the
// questions buyers actually ask.
export default function PricingPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const plans = findSection(content, "plans");
  const upgrade = findSection(content, "upgrade");
  const faq = faqOf(content);
  const ctas = ctasOf(content);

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

          <section className="section" id={plans?.id}>
            <h2>{plans?.title}</h2>
            {plans?.body ? (
              <p className="prose">
                <InlineText text={plans.body} />
              </p>
            ) : null}
            <TiersPanel items={plans?.items ?? []} uiStrings={t} />
            {plans?.table ? (
              <div className="table-gap">
                <TableBlock table={plans.table} />
              </div>
            ) : null}
          </section>

          {upgrade ? (
            <section className="section" id={upgrade?.id}>
              <h2>{upgrade.title}</h2>
              {upgrade.body ? (
                <p className="prose">
                  <InlineText text={upgrade.body} />
                </p>
              ) : null}
            </section>
          ) : null}

          <FaqList faq={faq} heading={t.faqListHeading} />

          {ctas.length ? (
            <section className="section closing">
              {ctas.map((c) =>
                c.primary ? (
                  <a key={c.label} className="btn btn-primary" href={c.href}>
                    {c.label}
                  </a>
                ) : (
                  <a key={c.label} className="quiet" href={c.href}>
                    {c.label}
                  </a>
                ),
              )}
            </section>
          ) : null}
        </div>
      </main>
      <SiteFooter brandName={config.brandName} groups={config.footerGroups ?? []} note={config.footerNote ?? undefined} />
    </>
  );
}

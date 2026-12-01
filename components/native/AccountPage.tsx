import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import AccountGate from "@/components/site/AccountGate";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS, NAV } from "./chrome-bits";
import { FaqList, ItemsList, faqOf, sectionsOf, type ContentShape, type SecView } from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// Account: the live session card first (loading, signed-out, or the plan),
// then what each plan carries and how the data behaves, then the questions.
export default function AccountPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const faq = faqOf(content);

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

          <AccountGate uiStrings={t} />

          {sectionsOf(content).map((s: SecView) => (
            <section className="section" id={s.id} key={s.id}>
              {s.title ? <h2>{s.title}</h2> : null}
              {s.body ? (
                <p className="prose">
                  <InlineText text={s.body} />
                </p>
              ) : null}
              {s.items ? <ItemsList items={s.items} /> : null}
            </section>
          ))}

          <FaqList faq={faq} heading={t.faqListHeading} />
        </div>
      </main>
      <SiteFooter brandName={config.brandName} groups={config.footerGroups ?? []} note={config.footerNote ?? undefined} />
    </>
  );
}

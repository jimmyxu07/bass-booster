import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS, NAV } from "./chrome-bits";
import {
  ClosingCta,
  FaqList,
  PicFigure,
  TableBlock,
  ctasOf,
  faqOf,
  sectionsOf,
  type ContentShape,
  type SecView,
} from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// Explainer: what a bass booster is (beside the frequency-range chart), the
// options compared in one table, and why the in-browser route wins. Ends at the tool.
export default function BassBoosterPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const faq = faqOf(content);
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

          {sectionsOf(content).map((s: SecView) => {
            const figure = s.id === "definition";
            const body = s.body ? (
              <p className="prose">
                <InlineText text={s.body} />
              </p>
            ) : null;
            return (
              <section className="section" id={s.id} key={s.id}>
                {s.title ? <h2>{s.title}</h2> : null}
                {figure ? (
                  <div className="split">
                    <div>{body}</div>
                    <PicFigure
                      src="/images/chart-bass-frequency-ranges.svg"
                      alt={t.figBassRangeAlt}
                      caption={t.figBassRangeCaption}
                    />
                  </div>
                ) : (
                  <>
                    {body}
                    {s.table ? <TableBlock table={s.table} /> : null}
                  </>
                )}
              </section>
            );
          })}

          <FaqList faq={faq} heading={t.faqListHeading} />
          {closing ? <ClosingCta label={closing.label} href="/#tool" /> : null}
        </div>
      </main>
      <SiteFooter brandName={config.brandName} groups={config.footerGroups ?? []} note={config.footerNote ?? undefined} />
    </>
  );
}

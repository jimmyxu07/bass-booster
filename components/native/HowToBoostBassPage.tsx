import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS, NAV } from "./chrome-bits";
import {
  ClosingCta,
  FaqList,
  ItemsList,
  PicFigure,
  StepsList,
  ctasOf,
  faqOf,
  sectionsOf,
  type ContentShape,
  type SecView,
} from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// How-to guide: answer first, then the steps on the real tool, the scene
// settings, and how the guard keeps loud passages clean. Ends back at the tool.
export default function HowToBoostBassPage({ content, config }: Props) {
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
            const withFigure = s.id === "clipping";
            const body = s.body ? (
              <p className="prose">
                <InlineText text={s.body} />
              </p>
            ) : null;
            return (
              <section className={"section" + (s.id === "scene-tuning" ? " section-alt" : "")} id={s.id} key={s.id}>
                {s.title ? <h2>{s.title}</h2> : null}
                {withFigure ? (
                  <div className="split">
                    <div>
                      {body}
                      {s.items ? <ItemsList items={s.items} two /> : null}
                    </div>
                    <PicFigure src="/images/diagram-bass-eq-curve.svg" alt={t.figEqCurveAlt} caption={t.figEqCurveCaption} />
                  </div>
                ) : (
                  <>
                    {body}
                    {s.steps ? <StepsList steps={s.steps} /> : null}
                    {s.items ? <ItemsList items={s.items} /> : null}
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

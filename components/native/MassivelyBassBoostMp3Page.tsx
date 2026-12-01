import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS } from "./chrome-bits";
import {
  ClosingCta,
  FaqList,
  PicFigure,
  StepsList,
  ctasOf,
  faqOf,
  sectionsOf,
  type ContentShape,
  type SecView,
  ItemsList,
} from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// Massively boost guide: the three steps, how far to push before it stops
// helping, the guard. The spectrum before/after figure sits beside "how far".
export default function MassivelyBassBoostMp3Page({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const faq = faqOf(content);
  const closing = ctasOf(content).find((c) => c.primary) ?? ctasOf(content)[0];

  return (
    <>
      <SiteHeader config={config} actions={ACTIONS} />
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
            const figure = s.id === "what-massive-means";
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
                    <div>
                      {body}
                      {s.steps ? <StepsList steps={s.steps} /> : null}
            {s.items ? <ItemsList items={s.items} /> : null}
                    </div>
                    <PicFigure
                      src="/images/diagram-spectrum-before-after.svg"
                      alt={t.figSpectrumAlt}
                      caption={t.figSpectrumCaption}
                    />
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
      <SiteFooter config={config} />
    </>
  );
}

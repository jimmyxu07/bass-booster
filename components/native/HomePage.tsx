import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import BassBoosterTool from "@/components/native/BassBoosterTool";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS, NAV } from "./chrome-bits";
import {
  ClosingCta,
  FaqList,
  ItemsList,
  PicFigure,
  StepsList,
  TableBlock,
  ctasOf,
  faqOf,
  findSection,
  sectionsOf,
  type ContentShape,
} from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// The home: headline, one lede, the tool, then the sections that answer what a
// first-time booster asks (how it works, why local, what formats), FAQ, and a
// closing action that names the tool's own verb.
export default function HomePage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const faq = faqOf(content);
  const closing = ctasOf(content).find((c) => c.primary) ?? ctasOf(content)[0];

  const how = findSection(content, "how-it-works");
  const why = findSection(content, "why-local");
  const formats = findSection(content, "formats-limits");
  const placed = new Set(["how-it-works", "why-local", "formats-limits", "faq"]);
  const rest = sectionsOf(content).filter((s) => !placed.has(s.id));

  // The planned photos: two anchor the steps band; the other two sit beside
  // their own sections. If a section id ever moves, its photo joins the band,
  // so every planned picture still renders.
  const bandPhotos: { src: string; alt: string; caption: string }[] = [
    { src: "/images/section-workflow.png", alt: t.figWorkflowAlt, caption: t.figWorkflowCaption },
    { src: "/images/hero-car-audio.png", alt: t.figCarAlt, caption: t.figCarCaption },
  ];
  if (!why) bandPhotos.push({ src: "/images/section-local.png", alt: t.figLocalAlt, caption: t.figLocalCaption });
  if (!formats) bandPhotos.push({ src: "/images/section-formats.png", alt: t.figFormatsAlt, caption: t.figFormatsCaption });

  return (
    <>
      <SiteHeader brandName={config.brandName} brandLogo={config.brandLogo} nav={NAV} actions={ACTIONS} />
      <main id="main">
        <div className="container">
          <section className="hero">
            <h1>{content.h1}</h1>
            {content.heroText ? (
              <p className="lead">
                <InlineText text={content.heroText} />
              </p>
            ) : null}
          </section>

          <section id="tool" className="tool-band">
            <BassBoosterTool uiStrings={t} />
          </section>

          {how ? (
            <section className="section" id={how.id}>
              <h2>{how.title}</h2>
              {how.body ? (
                <p className="prose">
                  <InlineText text={how.body} />
                </p>
              ) : null}
              {how.steps ? <StepsList steps={how.steps} /> : null}
              <div className="figure-row">
                {bandPhotos.map((p) => (
                  <PicFigure key={p.src} src={p.src} alt={p.alt} caption={p.caption} />
                ))}
              </div>
            </section>
          ) : null}

          {why ? (
            <section className="section section-alt" id={why.id}>
              <div className="split">
                <div>
                  <h2>{why.title}</h2>
                  {why.body ? (
                    <p className="prose">
                      <InlineText text={why.body} />
                    </p>
                  ) : null}
                  {why.items ? <ItemsList items={why.items} two /> : null}
                </div>
                <PicFigure src="/images/section-local.png" alt={t.figLocalAlt} caption={t.figLocalCaption} />
              </div>
            </section>
          ) : null}

          {formats ? (
            <section className="section" id={formats.id}>
              <div className="split">
                <div>
                  <h2>{formats.title}</h2>
                  {formats.body ? (
                    <p className="prose">
                      <InlineText text={formats.body} />
                    </p>
                  ) : null}
                  {formats.table ? <TableBlock table={formats.table} /> : null}
                  {formats.items ? <ItemsList items={formats.items} two /> : null}
                </div>
                <PicFigure src="/images/section-formats.png" alt={t.figFormatsAlt} caption={t.figFormatsCaption} />
              </div>
            </section>
          ) : null}

          {rest.map((s) => (
            <section className="section" id={s.id} key={s.id}>
              {s.title ? <h2>{s.title}</h2> : null}
              {s.body ? (
                <p className="prose">
                  <InlineText text={s.body} />
                </p>
              ) : null}
              {s.steps ? <StepsList steps={s.steps} /> : null}
              {s.items ? <ItemsList items={s.items} /> : null}
              {s.table ? <TableBlock table={s.table} /> : null}
            </section>
          ))}

          <FaqList faq={faq} heading={t.faqListHeading} id="faq" />

          {closing ? <ClosingCta label={closing.label} href="/#tool" /> : null}
        </div>
      </main>
      <SiteFooter brandName={config.brandName} groups={config.footerGroups ?? []} note={config.footerNote ?? undefined} />
    </>
  );
}

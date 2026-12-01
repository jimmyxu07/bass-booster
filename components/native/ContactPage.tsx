import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import ContactForm from "@/components/site/ContactForm";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS } from "./chrome-bits";
import { ItemsList, PicFigure, findSection, sectionsOf, type ContentShape } from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// Contact: the form is the first thing after the headline; what to include and
// what the mail reaches sit beside it as a sticky aside.
export default function ContactPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const write = findSection(content, "what-to-write");
  const include = findSection(content, "reply-times");
  const scope = findSection(content, "what-we-cannot-help");
  const rest = sectionsOf(content).filter((s) => !["what-to-write", "reply-times", "what-we-cannot-help"].includes(s.id));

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

          <PicFigure src="/images/contact-desk.png" alt={t.figDeskAlt} caption={t.figDeskCaption} />

          <div className="split">
            <section id={write?.id}>
              {write?.title ? <h2>{write.title}</h2> : null}
              {write?.body ? (
                <p className="prose">
                  <InlineText text={write.body} />
                </p>
              ) : null}
              {write?.items ? <ItemsList items={write.items} /> : null}
              <ContactForm uiStrings={t} />
            </section>
            <aside className="aside-card" aria-label="What to know before writing">
              <section id={include?.id}>
                {include?.title ? <h2>{include.title}</h2> : null}
                {include?.body ? (
                  <p>
                    <InlineText text={include.body} />
                  </p>
                ) : null}
              </section>
              <section id={scope?.id}>
                {scope?.title ? <h2>{scope.title}</h2> : null}
                {scope?.body ? (
                  <p>
                    <InlineText text={scope.body} />
                  </p>
                ) : null}
              </section>
            </aside>
          </div>

          {rest.map((s) => (
            <section className="section" id={s.id} key={s.id}>
              {s.title ? <h2>{s.title}</h2> : null}
              {s.body ? (
                <p className="prose">
                  <InlineText text={s.body} />
                </p>
              ) : null}
            </section>
          ))}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}

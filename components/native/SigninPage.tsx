import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import { ACTIONS, NAV } from "./chrome-bits";
import { FaqList, ItemsList, ctasOf, faqOf, findSection, sectionsOf, type ContentShape } from "./blocks";
import { InlineText } from "./inline";
import type { Route, SiteConfig } from "@/lib/content";

type Props = { content: ContentShape; config: SiteConfig; route: Route };

// Sign-in: what an account is for, the one Google button, the skip link, and
// what signing in does not do (privacy note), then the questions.
export default function SigninPage({ content, config }: Props) {
  const t = uiStringsFor(config.language);
  const faq = faqOf(content);
  const googleCta = ctasOf(content).find((c) => c.action === "google_login") ?? ctasOf(content)[0];
  const benefits = findSection(content, "what-signing-in-does");
  const privacy = findSection(content, "privacy-of-signin");
  const rest = sectionsOf(content).filter(
    (s) => !["what-signing-in-does", "privacy-of-signin"].includes(s.id),
  );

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

          <section className="section" id={benefits?.id}>
            {benefits?.title ? <h2>{benefits.title}</h2> : null}
            {benefits?.items ? <ItemsList items={benefits.items} /> : null}
            <div className="signin-actions">
              <a className="btn btn-primary" href="/api/auth/google/start" data-shipsite-google-login>
                {googleCta?.label ?? t.signinGoogleAria}
              </a>
              <a className="quiet" href="/">
                {t.signinSkip}
              </a>
            </div>
          </section>

          {privacy ? (
            <section className="section section-alt" id={privacy?.id}>
              <h2>{privacy.title}</h2>
              {privacy.body ? (
                <p className="prose">
                  <InlineText text={privacy.body} />
                </p>
              ) : null}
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

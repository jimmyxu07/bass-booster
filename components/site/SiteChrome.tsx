"use client";

import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { isPreviewDeployment } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteAnalytics, type AnalyticsTags } from "./SiteAnalytics";

type NavLink = { label: string; href: string };
type FooterGroup = { title: string; links: NavLink[] };

function normalizePath(path: string | undefined): string {
  const value = (path ?? "/").trim();
  if (!value.startsWith("/")) return `/${value}`;
  return value.length > 1 && value.endsWith("/") ? value.slice(0, -1) : value;
}

/** The shared header: brand on the left, the site's links grouped close
 * together on the right (the config's nav, then the contact action), spaced
 * links, aria-current on the page you are on. */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const pathname = usePathname();
  const here = normalizePath(pathname ?? currentPath);
  const navEntries: NavLink[] = (config.nav ?? []).filter((entry) => normalizePath(entry.href) !== "/");
  const contactEntry: NavLink | undefined =
    (config.footerGroups ?? []).flatMap((group: FooterGroup) => group.links).find((link) => link.href.startsWith("/contact"));

  return (
    <>
      <a className="skip" href="#main">
        {t.skipToContent}
      </a>
      <header className="site-header">
        <div className="wrap header-row">
          <a
            className="brand"
            href="/"
            aria-current={here === "/" ? "page" : undefined}
          >
            {config.brandLogo ? <img src={config.brandLogo} alt="" width={30} height={30} /> : null}
            <span>{config.brandName}</span>
          </a>
          <nav className="primary" aria-label={t.navAria}>
            {navEntries.map((entry) => (
              <a key={entry.href} href={entry.href} aria-current={here === normalizePath(entry.href) ? "page" : undefined}>
                {entry.label}
              </a>
            ))}
            {contactEntry ? (
              <a className="action" href={contactEntry.href} aria-current={here === normalizePath(contactEntry.href) ? "page" : undefined}>
                {contactEntry.label}
              </a>
            ) : null}
          </nav>
        </div>
      </header>
    </>
  );
}

/** The shared footer: the config's link groups, the owner's note, and the
 * page-view analytics so every page of the site reports the same way. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  const t = uiStringsFor(config.language);
  const tags = ((config as SiteConfig & { analyticsTags?: AnalyticsTags }).analyticsTags ?? null) as AnalyticsTags | null;
  return (
    <>
      <footer className="site-footer">
        <div className="wrap footer-grid">
          {(config.footerGroups ?? []).map((group: FooterGroup) => (
            <div className="footer-col" key={group.title}>
              <h3>{group.title}</h3>
              <ul>
                {group.links.map((link) => (
                  <li key={`${group.title}:${link.href}`}>
                    <a href={link.href}>{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="wrap footer-note">
          <p>{config.footerNote}</p>
          <p className="fine">{t.footerCopyright}</p>
        </div>
      </footer>
      <SiteAnalytics tags={tags} production={!isPreviewDeployment()} />
    </>
  );
}

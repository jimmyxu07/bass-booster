"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "@/lib/site-config";
import { isPreviewDeployment } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";
import { SiteAnalytics, type AnalyticsTags } from "./SiteAnalytics";
import { AccountArea } from "@/components/AccountArea";

type NavLink = { label: string; href: string };
type FooterGroup = { title: string; links: NavLink[] };

function normalizePath(path: string | undefined): string {
  const value = (path ?? "/").trim();
  if (!value.startsWith("/")) return `/${value}`;
  return value.length > 1 && value.endsWith("/") ? value.slice(0, -1) : value;
}

/** The shared header: brand on the left, the site's links grouped close
 * together on the right (the config's nav, then the contact action), spaced
 * links, aria-current on the page you are on. On a phone the inline links
 * fold behind the Menu toggle, whose panel under the header carries the
 * same links. */
export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const pathname = usePathname();
  const here = normalizePath(pathname ?? currentPath);
  const [menuOpen, setMenuOpen] = useState(false);
  const navEntries: NavLink[] = (config.nav ?? []).filter((entry) => normalizePath(entry.href) !== "/");
  const contactEntry: NavLink | undefined =
    (config.footerGroups ?? []).flatMap((group: FooterGroup) => group.links).find((link) => link.href.startsWith("/contact"));
  // The header's action is each page's own next step; pages without one
  // keep the contact link.
  const actionEntry: NavLink | undefined = config.headerActions?.[here] ?? contactEntry;
  // Desktop shows only the primary links inline; the rest stay one click
  // away in the Menu panel and in the footer. Ten nowrap links plus the
  // action cannot fit the header row beside the brand without squeezing
  // (post-launch finding, ver_4e73b3bd-349).
  const INLINE_NAV_HREFS = ["/bass-boost-tool/", "/how-to-boost-bass/", "/pricing/", "/about/"];
  const inlineEntries = navEntries.filter((entry) => INLINE_NAV_HREFS.includes(entry.href));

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
          <div className="header-end">
          <nav className="site-nav" aria-label={t.navAria}>
            {inlineEntries.map((entry) => (
              <a key={entry.href} href={entry.href} aria-current={here === normalizePath(entry.href) ? "page" : undefined}>
                {entry.label}
              </a>
            ))}
            {actionEntry ? (
              <a className="action" href={actionEntry.href} aria-current={here === normalizePath(actionEntry.href) ? "page" : undefined}>
                {actionEntry.label}
              </a>
            ) : null}
            {navEntries.length ? (
              <button
                type="button"
                className="menu-toggle"
                aria-expanded={menuOpen}
                aria-controls="mobile-nav"
                onClick={() => setMenuOpen((open) => !open)}
              >
                {t.menuLabel}
              </button>
            ) : null}
          </nav>
          <AccountArea />
          </div>
        </div>
        <nav id="mobile-nav" className="mobile-nav" aria-label={t.navAria} hidden={!menuOpen}>
          {navEntries.map((entry) => (
            <a
              key={entry.href}
              href={entry.href}
              aria-current={here === normalizePath(entry.href) ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {entry.label}
            </a>
          ))}
        </nav>
      </header>
    </>
  );
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "2026-11-28" -> "28 November 2026", hand-formatted so the server render
 * and the browser agree without depending on runtime locale data. */
function formatUpdatedDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1]} ${m[1]}`;
}

/** The shared footer: the config's link groups, the owner's note, and the
 * page-view analytics so every page of the site reports the same way. The
 * smallprint carries the page's own last-updated date. */
export function SiteFooter({ config, updated }: { config: SiteConfig; updated?: string }) {
  const t = uiStringsFor(config.language);
  const pathname = usePathname();
  const here = normalizePath(pathname ?? "");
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
                    <a
                      href={link.href}
                      aria-current={normalizePath(link.href) === here ? "page" : undefined}
                    >{link.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="wrap footer-note">
          <p>{config.footerNote}</p>
          <p className="fine">
            {t.footerCopyright} · <a href="https://shipsite.ai" rel="noreferrer">{t.madeWithShipsite}</a>
          </p>
          {updated ? (
            <p className="fine updated-line">
              {t.footerUpdated}{" "}
              <time dateTime={updated}>{formatUpdatedDate(updated)}</time>
            </p>
          ) : null}
        </div>
      </footer>
      <SiteAnalytics tags={tags} production={!isPreviewDeployment()} />
    </>
  );
}

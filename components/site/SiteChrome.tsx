"use client";

// The site's chrome: the header (brand, nav with aria-current, actions) and
// the footer (the config's groups, the note, the smallprint). Both take their
// words as props from the page — a client component never imports
// lib/site-config itself.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export type NavEntry = { label: string; href: string };
export type FooterGroup = { title: string; links: NavEntry[] };

function normalize(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <span className="brand-mark" aria-hidden="true" style={{ width: size, height: size }}>
      <svg viewBox="0 0 48 48" width={size * 0.62} height={size * 0.62}>
        <circle cx="24" cy="24" r="14" fill="none" stroke="#201404" strokeWidth="4" />
        <circle cx="24" cy="24" r="5" fill="#201404" />
        <rect x="2" y="22.4" width="6" height="3.2" rx="1.6" fill="#201404" />
        <rect x="40" y="22.4" width="6" height="3.2" rx="1.6" fill="#201404" />
      </svg>
    </span>
  );
}

export function SiteHeader({
  brandName,
  brandLogo,
  nav,
  actions,
}: {
  brandName: string;
  brandLogo?: string | null;
  nav: NavEntry[];
  actions?: ReactNode;
}) {
  const pathname = normalize(usePathname() || "/");
  const isCurrent = (href: string) => {
    const target = normalize(href);
    return target === pathname || (target !== "/" && pathname.startsWith(target));
  };
  return (
    <header className="site-header">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="wrap header-row">
        <Link href="/" className="brand" aria-label={`${brandName} — home`}>
          {brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brandLogo} alt="" width={30} height={30} className="brand-logo" />
          ) : (
            <BrandMark />
          )}
          <span className="brand-name">{brandName}</span>
        </Link>
        <nav className="site-nav" aria-label="Main">
          {nav.map((entry) => (
            <Link
              key={entry.href}
              href={entry.href}
              className="nav-link"
              aria-current={isCurrent(entry.href) ? "page" : undefined}
            >
              {entry.label}
            </Link>
          ))}
        </nav>
        <div className="header-actions">{actions}</div>
      </div>
    </header>
  );
}

export function SiteFooter({
  brandName,
  groups,
  note,
  smallprint,
}: {
  brandName: string;
  groups: FooterGroup[];
  note?: string;
  smallprint?: ReactNode;
}) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <div className="footer-grid">
          {groups.map((group) => (
            <nav key={group.title} className="footer-group" aria-label={group.title}>
              <h3>{group.title}</h3>
              {group.links.map((link) => (
                <Link key={link.href} href={link.href} className="footer-link">
                  {link.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        {note ? <p className="footer-note">{note}</p> : null}
        <div className="footer-small">
          <span>© {new Date().getFullYear()} {brandName}</span>
          {smallprint}
          <a className="footer-built" href="https://shipsite.ai" rel="noopener noreferrer">
            Built with ShipSite
          </a>
        </div>
      </div>
    </footer>
  );
}

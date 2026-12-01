"use client";

// The site's chrome, built on the site config: the header paints
// config.brandLogo, renders config.nav with aria-current and shows the
// page's actions; the footer renders config.footerGroups, config.footerNote
// and the site's one last-updated line. A client component takes the config
// as props from the page — it never imports lib/site-config for runtime
// values (the type import below is erased at build time).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { SiteConfig } from "@/lib/site-config";

export type NavEntry = { label: string; href: string };
export type FooterGroup = { title: string; links: NavEntry[] };

/** The site's one content date, rendered in the footer smallprint. */
const CONTENT_UPDATED = "2026-12-01";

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
  config,
  actions,
  currentPath,
}: {
  config: SiteConfig;
  actions?: ReactNode;
  currentPath?: string;
}) {
  const fromRouter = usePathname();
  const pathname = normalize(currentPath ?? fromRouter ?? "/");
  const [menuOpen, setMenuOpen] = useState(false);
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
        <Link href="/" className="brand" aria-label={`${config.brandName} — home`}>
          {config.brandLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={config.brandLogo} alt="" width={30} height={30} className="brand-logo" />
          ) : (
            <BrandMark />
          )}
          <span className="brand-name">{config.brandName}</span>
        </Link>
        <nav className="site-nav" aria-label="Main">
          {(config.nav ?? []).map((entry) => (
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
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? "Close" : "Menu"}
        </button>
      </div>
      {menuOpen ? (
        <nav id="mobile-nav" className="mobile-nav" aria-label="Main">
          {(config.nav ?? []).map((entry) => (
            <Link
              key={entry.href}
              href={entry.href}
              className="nav-link"
              aria-current={isCurrent(entry.href) ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {entry.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

export function SiteFooter({ config, smallprint }: { config: SiteConfig; smallprint?: ReactNode }) {
  const groups = config.footerGroups ?? [];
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
        {config.footerNote ? <p className="footer-note">{config.footerNote}</p> : null}
        <div className="footer-small">
          <span>© {new Date().getFullYear()} {config.brandName}</span>
          <span className="footer-updated">
            Content last updated{" "}
            <time dateTime={CONTENT_UPDATED}>1 December 2026</time>
          </span>
          {smallprint}
          <a className="footer-built" href="https://shipsite.ai" rel="noopener noreferrer">
            Built with ShipSite
          </a>
        </div>
      </div>
    </footer>
  );
}

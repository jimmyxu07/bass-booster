"use client";

import { useEffect } from "react";
import { onAnalyticsEvent, track } from "@/lib/telemetry";

/** The analytics ids the owner connected in Studio, read from
 * lib/site-config.json by the server and passed in as data — never read from
 * a client component. A platform without its id is simply not loaded. */
export type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

type AnalyticsWindow = {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((verb: string, ...rest: unknown[]) => void) & { q?: unknown[] };
};

function loadTags(tags: AnalyticsTags) {
  const w = window as unknown as AnalyticsWindow;
  if (tags.ga4) {
    w.dataLayer = w.dataLayer || [];
    w.gtag = function gtag() {
      w.dataLayer!.push(arguments);
    };
    w.gtag("js", new Date());
    w.gtag("config", tags.ga4);
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`;
    document.head.appendChild(s);
  }
  if (tags.clarity) {
    w.clarity =
      w.clarity ||
      function clarity(...args: unknown[]) {
        (w.clarity!.q = w.clarity!.q || []).push(args);
      };
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`;
    document.head.appendChild(s);
  }
  if (tags.gtm) {
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`;
    document.head.appendChild(s);
  }
  if (tags.cloudflare) {
    const s = document.createElement("script");
    s.defer = true;
    s.setAttribute("data-cf-beacon", JSON.stringify({ token: tags.cloudflare }));
    s.src = "https://static.cloudflareinsights.com/beacon.min.js";
    document.head.appendChild(s);
  }
  if (tags.plausible?.src) {
    const s = document.createElement("script");
    s.defer = true;
    s.setAttribute("data-domain", tags.plausible.domain ?? "");
    s.src = tags.plausible.src;
    document.head.appendChild(s);
  }
}

/** Page-view tracking (entrance + returning) and the platform forwarders.
 * The tags only load on production; previews stay measurement-free. */
export function SiteAnalytics({ tags, production }: { tags?: AnalyticsTags | null; production: boolean }) {
  useEffect(() => {
    let entrance = false;
    let returning = false;
    try {
      const tabKey = "bb.tab-open";
      let external = false;
      try {
        external = Boolean(document.referrer) && new URL(document.referrer).host !== location.host;
      } catch {
        external = false;
      }
      entrance = !sessionStorage.getItem(tabKey) || external;
      if (entrance) {
        sessionStorage.setItem(tabKey, "1");
        sessionStorage.setItem("bb.landing", location.pathname);
        const first = localStorage.getItem("bb.first-visit");
        const today = new Date().toISOString().slice(0, 10);
        if (first && first !== today) returning = true;
        if (!first) localStorage.setItem("bb.first-visit", today);
      }
    } catch {
      entrance = true;
    }
    track("page_view", entrance ? { entrance: true, returning } : {});

    const off = onAnalyticsEvent((name, props) => {
      const w = window as unknown as {
        gtag?: (...args: unknown[]) => void;
        plausible?: (name: string, opts: { props?: Record<string, unknown> }) => void;
        clarity?: (verb: string, ...rest: unknown[]) => void;
      };
      if (typeof w.gtag === "function") w.gtag("event", name, props);
      if (typeof w.plausible === "function") w.plausible(name, { props });
      if (typeof w.clarity === "function") {
        w.clarity("event", name);
        w.clarity("set", "funnel_step", name);
      }
    });
    return off;
  }, []);

  useEffect(() => {
    if (production && tags && typeof tags === "object") {
      try {
        loadTags(tags);
      } catch {
        // a blocked tag script never breaks the page
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}

"use client";

// The site's analytics loaders, built from the public ids in
// lib/site-config.json analyticsTags. Authored JSX may never contain a
// <script> tag or dangerouslySetInnerHTML (js_admission blocks the version),
// so this component renders nothing: one useEffect on a production build
// (NEXT_PUBLIC_BUILD_ENV=production) appends each tag to <head> with
// document.createElement. Preview and dev copies fire nothing at the
// platforms. Events the site reports through track() are forwarded to the
// loaded platforms through onAnalyticsEvent, so a tool event lands in the
// same analytics as page views — aggregate counts only, never file contents.

import { useEffect } from "react";
import { onAnalyticsEvent, trackPageView } from "@/lib/telemetry";

export type AnalyticsTags = {
  clarity?: string;
  cloudflare?: string;
  plausible?: { src: string; domain: string };
};

type PlausibleFn = (event: string, options?: { props?: Record<string, unknown> }) => void;
type ClarityFn = (action: string, name?: string) => void;
type ClarityStub = ClarityFn & { q?: unknown[] };

export default function Analytics({ tags }: { tags: AnalyticsTags }) {
  // One page_view per mount: entrance vs internal navigation, never a reload.
  // This fires on every build — it goes to the site's own events endpoint.
  useEffect(() => {
    trackPageView();
  }, []);

  // The tags themselves load on a production build only, appended to <head>
  // with DOM APIs, once per full page load. The layout mounts once per visit,
  // so the flag only guards a double-mount (React StrictMode in dev).
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    const w = window as Window & {
      plausible?: PlausibleFn;
      clarity?: ClarityStub;
      __bbAnalyticsLoaded?: boolean;
    };
    if (w.__bbAnalyticsLoaded) return;
    w.__bbAnalyticsLoaded = true;

    if (tags.plausible) {
      const s = document.createElement("script");
      s.defer = true;
      s.src = tags.plausible.src;
      s.setAttribute("data-domain", tags.plausible.domain);
      document.head.appendChild(s);
    }
    if (tags.clarity) {
      // The official snippet only queues calls until the tag script loads;
      // reproduce that queue here and append the same tag script, so no
      // raw HTML is injected.
      if (!w.clarity) {
        const clarity = ((...args: unknown[]) => {
          clarity.q?.push(args);
        }) as ClarityStub;
        clarity.q = [];
        w.clarity = clarity;
      }
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.clarity.ms/tag/${tags.clarity}`;
      document.head.appendChild(s);
    }
    if (tags.cloudflare) {
      const s = document.createElement("script");
      s.defer = true;
      s.src = "https://static.cloudflareinsights.com/beacon.min.js";
      s.setAttribute("data-cf-beacon", JSON.stringify({ token: tags.cloudflare }));
      document.head.appendChild(s);
    }
  }, [tags.plausible, tags.clarity, tags.cloudflare]);

  // Forwarders register regardless of build, but they only act when the
  // platform's global exists (the tags above load in production builds).
  useEffect(() => {
    const w = window as unknown as { plausible?: PlausibleFn; clarity?: ClarityFn };
    const offs: Array<() => void> = [];
    if (tags.plausible) {
      offs.push(
        onAnalyticsEvent((name, props) => {
          if (typeof w.plausible === "function") w.plausible(name, { props });
        }),
      );
    }
    if (tags.clarity) {
      offs.push(
        onAnalyticsEvent((name) => {
          if (typeof w.clarity === "function") w.clarity("event", name);
        }),
      );
    }
    return () => {
      for (const off of offs) off();
    };
  }, [tags.plausible, tags.clarity]);

  return null;
}

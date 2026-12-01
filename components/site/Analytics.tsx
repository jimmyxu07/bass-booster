"use client";

// The site's analytics loaders, built from the public ids in
// lib/site-config.json analyticsTags. The scripts render only in a production
// build (NEXT_PUBLIC_BUILD_ENV=production): preview and dev copies fire
// nothing at the platforms. Events the site reports through track() are
// forwarded to the loaded platforms through onAnalyticsEvent, so a tool event
// lands in the same analytics as page views — aggregate counts only, never
// file contents.

import { useEffect } from "react";
import { onAnalyticsEvent, trackPageView } from "@/lib/telemetry";

export type AnalyticsTags = {
  clarity?: string;
  cloudflare?: string;
  plausible?: { src: string; domain: string };
};

type PlausibleFn = (event: string, options?: { props?: Record<string, unknown> }) => void;
type ClarityFn = (action: string, name?: string) => void;

export default function Analytics({ tags }: { tags: AnalyticsTags }) {
  // One page_view per mount: entrance vs internal navigation, never a reload.
  // This fires on every build — it goes to the site's own events endpoint.
  useEffect(() => {
    trackPageView();
  }, []);

  // Forwarders register regardless of build, but they only act when the
  // platform's global exists (the scripts below load in production builds).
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

  if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return null;
  return (
    <>
      {tags.plausible ? <script defer src={tags.plausible.src} data-domain={tags.plausible.domain} /> : null}
      {tags.clarity ? (
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "${tags.clarity}");`,
          }}
        />
      ) : null}
      {tags.cloudflare ? (
        <script
          defer
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={JSON.stringify({ token: tags.cloudflare })}
        />
      ) : null}
    </>
  );
}

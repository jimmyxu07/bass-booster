// The site's one analytics helper. Every event the site reports goes through
// track(): it lands in window.__shipsiteEvents, is forwarded to whichever
// analytics platforms the page loaded, and is POSTed to the site's own Worker
// at /api/_site/events (which keeps it in the D1 table shipsite_events).
// Never what the visitor typed or uploaded — a format, a duration, a lane.

export type SiteEvent = { name: string; path: string; props?: Record<string, unknown>; at: string };
type Forwarder = (name: string, props: Record<string, unknown>) => void;
type Unsubscribe = () => void;

const forwarders: Forwarder[] = [];

/** Register a platform forwarder; returns an unsubscribe. */
export function onAnalyticsEvent(fn: Forwarder): Unsubscribe {
  forwarders.push(fn);
  return () => {
    const at = forwarders.indexOf(fn);
    if (at >= 0) forwarders.splice(at, 1);
  };
}

/** Report one event, once per occurrence, at the moment it happens. */
export function track(name: string, props?: Record<string, unknown>): void {
  if (typeof window === "undefined") return;
  const path = typeof location !== "undefined" ? location.pathname : "/";
  const at = new Date().toISOString();
  const w = window as unknown as { __shipsiteEvents?: SiteEvent[] };
  (w.__shipsiteEvents ||= []).push({ name, path, at });
  for (const fn of forwarders) {
    try {
      fn(name, props ?? {});
    } catch {
      // a broken platform forwarder never breaks the tool
    }
  }
  try {
    const body = JSON.stringify({ name, path, props: props ?? {} });
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      void fetch("/api/_site/events", { method: "POST", body, keepalive: true }).catch(() => {});
    }
  } catch {
    // analytics never blocks the visitor
  }
}

/**
 * One page_view per mount. An entrance is a visit from outside the site: no
 * referrer, or a referrer on another host — and never a reload. Everything
 * else is an internal navigation.
 */
export function trackPageView(): void {
  if (typeof window === "undefined") return;
  let entrance = false;
  let reload = false;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    reload = nav ? nav.type === "reload" : false;
    const ref = document.referrer;
    const refHost = ref ? new URL(ref).host : "";
    entrance = !refHost ? !reload : refHost !== window.location.host && !reload;
  } catch {
    entrance = false;
  }
  track("page_view", { entrance: entrance ? "entrance" : "internal", reload });
}

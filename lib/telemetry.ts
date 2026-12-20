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
    // keepalive fetch first: it survives leaving the page just like a beacon,
    // and — unlike a beacon, which is only ever "queued" — its response proves
    // the report landed. The measurement kit drops its own coverage of a step
    // it saw once it sees this helper reported it; trusting a queued beacon as
    // delivered is what silently lost the export record (found 2026-12-20).
    try {
      void fetch("/api/_site/events", { method: "POST", body, keepalive: true }).catch(() => {
        if (typeof navigator !== "undefined" && navigator.sendBeacon) {
          navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
        }
      });
    } catch {
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
      }
    }
  } catch {
    // analytics never blocks the visitor
  }
}

/** The selling funnel's one delegate (owner-accounts, selling-funnel.v1):
 * reports paywall_shown and cta_click for the marked cards and links, and
 * decorates every same-origin data-shipsite-cta link with the funnel query.
 * Installed once on the client, beside the event helper. */
export function installShipsiteFunnel(trackFn: (name: string, props: Record<string, unknown>) => void): unknown {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  const w = window as typeof window & { __shipsiteFunnel?: unknown };
  if (w.__shipsiteFunnel) return w.__shipsiteFunnel;
  var MOMENTS = ["wait", "limit", "result", "export", "return", "page"];
  var TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/i;
  var VARIANT = /^(?:[a-z0-9][a-z0-9_.-]{0,39}|[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7}(?:,[a-z][a-z0-9_]{2,15}:[a-z][a-z0-9_]{0,7})*)$/;
  var ref = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  var state = { version: "selling-funnel.v1", ref: ref, events: [] as Array<{ name: string; props: Record<string, unknown>; at: string }> };
  w.__shipsiteFunnel = state;
  function own(el: Element) {
    var out: Record<string, unknown> = {};
    var moment = el.getAttribute("data-shipsite-moment");
    if (moment && MOMENTS.indexOf(moment) >= 0) out.moment = moment;
    var offer = el.getAttribute("data-shipsite-offer");
    if (offer && TAG.test(offer)) out.offer_id = offer;
    var variant = el.getAttribute("data-shipsite-variant");
    if (variant && variant.length <= 80 && VARIANT.test(variant)) out.variant = variant;
    return out;
  }
  function tagsOf(el: Element) {
    var out = own(el);
    var wall = el.closest("[data-shipsite-paywall]");
    if (wall && wall !== el) { var wown = own(wall); for (var key in wown) if (!(key in out)) out[key] = wown[key]; }
    return out;
  }
  function report(name: string, props: Record<string, unknown>) {
    var body = Object.assign({}, props, { ref: ref });
    state.events.push({ name: name, props: body, at: new Date().toISOString() });
    try { trackFn(name, body); } catch (e) {}
  }
  function decorate(a: Element | null) {
    if (!a || !a.getAttribute || !a.getAttribute("href")) return;
    try {
      var url = new URL(a.getAttribute("href") as string, location.href);
      if (url.origin !== location.origin) return;
      var t = tagsOf(a);
      url.searchParams.set("sfr", ref);
      if (t.offer_id) url.searchParams.set("offer", String(t.offer_id));
      if (t.variant) url.searchParams.set("variant", String(t.variant));
      if (t.moment) url.searchParams.set("moment", String(t.moment));
      var next = url.pathname + url.search + url.hash;
      if (a.getAttribute("href") !== next) a.setAttribute("href", next);
    } catch (e) {}
  }
  function shown(el: Element) {
    if (el.closest("[hidden]") || el.closest('[aria-hidden="true"]')) return false;
    var r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    var s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity || 1) > 0;
  }
  var showing = new WeakSet();
  function scan() {
    document.querySelectorAll("[data-shipsite-paywall]").forEach(function (el) {
      var now = shown(el);
      if (now && !showing.has(el)) { showing.add(el); report("paywall_shown", tagsOf(el)); }
      else if (!now && showing.has(el)) showing.delete(el);
    });
    document.querySelectorAll("a[data-shipsite-cta]").forEach(decorate);
  }
  document.addEventListener("click", function (event) {
    var el = event.target && (event.target as Element).closest ? (event.target as Element).closest("[data-shipsite-cta]") : null;
    if (!el) return;
    var a = el.closest("a[href]");
    if (a) decorate(a);
    report("cta_click", tagsOf(el));
  }, true);
  var pending = false;
  function later() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; scan(); });
  }
  new MutationObserver(later).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class", "style", "open", "data-state", "aria-hidden"] });
  document.addEventListener("transitionend", later, true);
  document.addEventListener("animationend", later, true);
  window.addEventListener("load", later);
  scan();
  return state;
}

"use client";

import { useEffect } from "react";
import siteConfig from "./site-config.json";
import measurementMode, { firstPartyOnly } from "./shipsite-measure-mode";
import { mayReport } from "./shipsite-events";

type PlausibleTags = {
  src?: string;
  domain?: string;
};

type AnalyticsTagsConfig = {
  ga4?: string;
  clarity?: string;
  gtm?: string;
  cloudflare?: string;
  plausible?: PlausibleTags;
};

type SiteConfigWithAnalytics = {
  analyticsTags?: AnalyticsTagsConfig;
};

type PlausibleQueueFn = ((...args: unknown[]) => void) & {
  q?: unknown[][];
};

type ClarityQueueFn = ((...args: unknown[]) => void) & {
  q?: unknown[][];
};

type GtagFn = (...args: unknown[]) => void;

type LoadedTagState = {
  plausible?: string;
  ga4?: string;
  clarity?: string;
  gtm?: string;
};

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: GtagFn;
  plausible?: PlausibleQueueFn;
  clarity?: ClarityQueueFn;
  __shipsiteConsent?: boolean;
  __shipsiteMeasurementAllowed?: () => boolean;
  __shipsiteProductionAnalytics?: LoadedTagState;
};

export const PRODUCTION_HOST = "bassbooster.online";

export const FALLBACK_ANALYTICS_TAGS = {
  ga4: "G-R996NP6J6W",
  clarity: "zl67q00t1z",
  gtm: "GTM-WCHMRJC5",
  plausible: {
    src: "https://plausible.shipsolo.io/js/script.js",
    domain: "bassbooster.online",
  },
} as const;

function cleanValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function isHttpsScriptUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function resolveAnalyticsTags(
  config: SiteConfigWithAnalytics | null | undefined = siteConfig as SiteConfigWithAnalytics,
): {
  ga4: string;
  clarity: string;
  gtm: string;
  plausible: { src: string; domain: string };
} {
  const configured = config?.analyticsTags;
  const plausibleSrc = cleanValue(configured?.plausible?.src);
  const plausibleDomain = cleanValue(configured?.plausible?.domain);
  return {
    ga4: cleanValue(configured?.ga4) || FALLBACK_ANALYTICS_TAGS.ga4,
    clarity: cleanValue(configured?.clarity) || FALLBACK_ANALYTICS_TAGS.clarity,
    gtm: cleanValue(configured?.gtm) || FALLBACK_ANALYTICS_TAGS.gtm,
    plausible: {
      src: isHttpsScriptUrl(plausibleSrc) ? plausibleSrc : FALLBACK_ANALYTICS_TAGS.plausible.src,
      domain: plausibleDomain || FALLBACK_ANALYTICS_TAGS.plausible.domain,
    },
  };
}

function isPreviewHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return false;
  if (host === "workers.dev" || host.endsWith(".workers.dev")) return true;
  if (host === "shipsite-preview.dev" || host.endsWith(".shipsite-preview.dev")) return true;
  return host.split(".").includes("shipsite-preview");
}

function isLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "127.0.0.1" || host === "::1" || host === "[::1]") return true;
  if (/^[\d.]+$/.test(host) || host.startsWith("[")) return true;
  return false;
}

export function isProductionRuntime(
  loc: Pick<Location, "hostname"> | undefined = typeof window !== "undefined" ? window.location : undefined,
): boolean {
  const buildEnv = process.env.NEXT_PUBLIC_BUILD_ENV;
  if (buildEnv && buildEnv !== "production") return false;

  let host = "";
  try {
    host = loc?.hostname?.trim().toLowerCase() || "";
  } catch {
    return false;
  }
  if (!host || isPreviewHostname(host) || isLocalHostname(host)) return false;

  if (host === PRODUCTION_HOST || host === `www.${PRODUCTION_HOST}`) return true;

  if (buildEnv === "production") {
    let configuredHost = "";
    try {
      configuredHost = process.env.NEXT_PUBLIC_SITE_URL
        ? new URL(process.env.NEXT_PUBLIC_SITE_URL).hostname.toLowerCase()
        : "";
    } catch {
      configuredHost = "";
    }
    if (
      configuredHost &&
      !isPreviewHostname(configuredHost) &&
      !isLocalHostname(configuredHost) &&
      (host === configuredHost || host === `www.${configuredHost}`)
    ) {
      return true;
    }
  }

  return false;
}

function isArgumentsObject(value: unknown): value is IArguments {
  return Object.prototype.toString.call(value) === "[object Arguments]";
}

function appendScript(doc: Document, configure: (script: HTMLScriptElement) => void): HTMLScriptElement {
  const script = doc.createElement("script");
  configure(script);
  (doc.head || doc.documentElement).appendChild(script);
  return script;
}

function hasPlausibleScript(doc: Document, src: string, domain: string): boolean {
  const scripts = Array.from(doc.querySelectorAll("script[src]"));
  return scripts.some((el) => {
    const elSrc = el.getAttribute("src") || "";
    const elDomain = el.getAttribute("data-domain") || "";
    if (elSrc === src) return true;
    if (
      elSrc.startsWith("https://plausible.shipsolo.io/js/") ||
      elSrc.startsWith("https://plausible.io/js/")
    ) {
      return !elDomain || elDomain === domain;
    }
    return false;
  });
}

function hasGa4Script(doc: Document, ga4Id: string): boolean {
  const encoded = encodeURIComponent(ga4Id);
  const scripts = Array.from(doc.querySelectorAll("script[src]"));
  return scripts.some((el) => {
    const elSrc = el.getAttribute("src") || "";
    return elSrc.includes("googletagmanager.com/gtag/js") && (elSrc.includes(`id=${encoded}`) || elSrc.includes(ga4Id));
  });
}

function hasGa4Configured(w: AnalyticsWindow, ga4Id: string): boolean {
  if (w.__shipsiteProductionAnalytics?.ga4 === ga4Id) return true;
  if (!Array.isArray(w.dataLayer)) return false;
  return w.dataLayer.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const args = isArgumentsObject(entry) ? Array.from(entry) : Array.isArray(entry) ? entry : null;
    return Boolean(args && args[0] === "config" && args[1] === ga4Id);
  });
}

function hasClarityScript(doc: Document, clarityId: string): boolean {
  const encoded = encodeURIComponent(clarityId);
  const scripts = Array.from(doc.querySelectorAll("script[src]"));
  return scripts.some((el) => {
    const elSrc = el.getAttribute("src") || "";
    return elSrc.includes("clarity.ms/tag/") && (elSrc.includes(encoded) || elSrc.includes(clarityId));
  });
}

function hasGtmScript(doc: Document, gtmId: string): boolean {
  const encoded = encodeURIComponent(gtmId);
  const scripts = Array.from(doc.querySelectorAll("script[src]"));
  return scripts.some((el) => {
    const elSrc = el.getAttribute("src") || "";
    return elSrc.includes("googletagmanager.com/gtm.js") && (elSrc.includes(`id=${encoded}`) || elSrc.includes(gtmId));
  });
}

function hasGtmInitialized(w: AnalyticsWindow): boolean {
  if (w.__shipsiteProductionAnalytics?.gtm) return true;
  if (!Array.isArray(w.dataLayer)) return false;
  return w.dataLayer.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    if (Array.isArray(entry) || isArgumentsObject(entry)) return false;
    return (entry as Record<string, unknown>).event === "gtm.js";
  });
}

function isMeasurementAllowed(w: AnalyticsWindow): boolean {
  if (firstPartyOnly || measurementMode === "none") return false;
  if (typeof w.__shipsiteMeasurementAllowed === "function") {
    try {
      return w.__shipsiteMeasurementAllowed() === true;
    } catch {
      return false;
    }
  }
  return mayReport();
}

export function installProductionAnalyticsTags(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") return () => {};
  const w = window as AnalyticsWindow;
  const doc = w.document;

  const tryInstall = (): boolean => {
    if (!isProductionRuntime(w.location)) return false;
    if (!isMeasurementAllowed(w)) return false;

    const analyticsTags = resolveAnalyticsTags();
    const state = (w.__shipsiteProductionAnalytics ||= {});

    const plausibleSrc = analyticsTags.plausible.src;
    const plausibleDomain = analyticsTags.plausible.domain;
    const plausibleKey = `${plausibleSrc}|${plausibleDomain}`;
    if (
      plausibleSrc &&
      plausibleDomain &&
      state.plausible !== plausibleKey &&
      !hasPlausibleScript(doc, plausibleSrc, plausibleDomain)
    ) {
      if (typeof w.plausible !== "function") {
        const plausible: PlausibleQueueFn = (...args: unknown[]) => {
          (plausible.q = plausible.q || []).push(args);
        };
        w.plausible = plausible;
      }
      appendScript(doc, (script) => {
        script.src = plausibleSrc;
        script.defer = true;
        script.setAttribute("data-domain", plausibleDomain);
      });
      state.plausible = plausibleKey;
    }

    if (
      analyticsTags.ga4 &&
      state.ga4 !== analyticsTags.ga4 &&
      !hasGa4Configured(w, analyticsTags.ga4)
    ) {
      w.dataLayer = w.dataLayer || [];
      if (typeof w.gtag !== "function") {
        w.gtag = function gtag() {
          w.dataLayer!.push(arguments);
        };
      }
      w.gtag("js", new Date());
      w.gtag("config", analyticsTags.ga4);
      if (!hasGa4Script(doc, analyticsTags.ga4)) {
        appendScript(doc, (script) => {
          script.async = true;
          script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(analyticsTags.ga4)}`;
        });
      }
      state.ga4 = analyticsTags.ga4;
    }

    if (
      analyticsTags.clarity &&
      state.clarity !== analyticsTags.clarity &&
      !hasClarityScript(doc, analyticsTags.clarity) &&
      typeof w.clarity !== "function"
    ) {
      const clarity: ClarityQueueFn = (...args: unknown[]) => {
        (clarity.q = clarity.q || []).push(args);
      };
      w.clarity = clarity;
      appendScript(doc, (script) => {
        script.async = true;
        script.src = `https://www.clarity.ms/tag/${encodeURIComponent(analyticsTags.clarity)}`;
      });
      state.clarity = analyticsTags.clarity;
    }

    if (
      analyticsTags.gtm &&
      state.gtm !== analyticsTags.gtm &&
      !hasGtmInitialized(w) &&
      !hasGtmScript(doc, analyticsTags.gtm)
    ) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(doc, (script) => {
        script.async = true;
        script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(analyticsTags.gtm)}`;
      });
      state.gtm = analyticsTags.gtm;
    }

    return true;
  };

  if (tryInstall()) return () => {};

  if (measurementMode !== "session") return () => {};

  const onConsentChange = () => {
    if (tryInstall()) cleanup();
  };
  const cleanup = () => {
    w.removeEventListener("shipsite:analytics-consent", onConsentChange);
    w.removeEventListener("click", onConsentChange, true);
    w.removeEventListener("keydown", onConsentChange, true);
  };
  w.addEventListener("shipsite:analytics-consent", onConsentChange);
  w.addEventListener("click", onConsentChange, true);
  w.addEventListener("keydown", onConsentChange, true);
  return cleanup;
}

export function ProductionAnalyticsTags(): null {
  useEffect(() => installProductionAnalyticsTags(), []);
  return null;
}

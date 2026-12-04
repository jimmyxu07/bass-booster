import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage.tsx";
import { ContactPage } from "./ContactPage.tsx";
import { PrivacyPage } from "./PrivacyPage.tsx";
import { TermsPage } from "./TermsPage.tsx";
import { BassBoosterGuidePage } from "./BassBoosterGuidePage.tsx";
import { HowToBoostBassPage } from "./HowToBoostBassPage.tsx";
import { MassivelyBassBoostMp3Page } from "./MassivelyBassBoostMp3Page.tsx";
import { BassBoostedPage } from "./BassBoostedPage.tsx";
import { PricingPage } from "./PricingPage.tsx";
import { AboutPage } from "./AboutPage.tsx";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/contact/": ContactPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/bass-booster/": BassBoosterGuidePage,
  "/how-to-boost-bass/": HowToBoostBassPage,
  "/massively-bass-boost-mp3/": MassivelyBassBoostMp3Page,
  "/bass-boosted/": BassBoostedPage,
  "/pricing/": PricingPage,
  "/about/": AboutPage,
};


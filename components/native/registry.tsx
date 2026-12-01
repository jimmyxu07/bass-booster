import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import AboutPage from "./AboutPage";
import AccountPage from "./AccountPage";
import BassBoosterPage from "./BassBoosterPage";
import ContactPage from "./ContactPage";
import HowToBoostBassPage from "./HowToBoostBassPage";
import MassivelyBassBoostMp3Page from "./MassivelyBassBoostMp3Page";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import SigninPage from "./SigninPage";
import TermsPage from "./TermsPage";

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
  "/about/": AboutPage,
  "/account/": AccountPage,
  "/bass-booster/": BassBoosterPage,
  "/contact/": ContactPage,
  "/how-to-boost-bass/": HowToBoostBassPage,
  "/massively-bass-boost-mp3/": MassivelyBassBoostMp3Page,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/signin/": SigninPage,
  "/terms/": TermsPage,
};


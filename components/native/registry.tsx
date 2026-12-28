import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { AboutPage } from "./AboutPage";
import { BassBoostToolPage } from "./BassBoostToolPage";
import { BassBoostedMeaningPage } from "./BassBoostedMeaningPage";
import { BassBoostedPage } from "./BassBoostedPage";
import { BassBoosterChromeExtensionPage } from "./BassBoosterChromeExtensionPage";
import { BassBoosterConverterPage } from "./BassBoosterConverterPage";
import { BassBoosterForCarPage } from "./BassBoosterForCarPage";
import { BassBoosterGuidePage } from "./BassBoosterGuidePage";
import { BassIncreaserOnlinePage } from "./BassIncreaserOnlinePage";
import { ContactPage } from "./ContactPage";
import { CookiesPage } from "./CookiesPage";
import { HowToBoostBassPage } from "./HowToBoostBassPage";
import { HowToMakeBassBoostedSongPage } from "./HowToMakeBassBoostedSongPage";
import { MassivelyBassBoostMp3Page } from "./MassivelyBassBoostMp3Page";
import { Mp3VolumeBoosterPage } from "./Mp3VolumeBoosterPage";
import { PricingPage } from "./PricingPage";
import { PrivacyPage } from "./PrivacyPage";
import { TermsPage } from "./TermsPage";
import { VolumeBoosterExtensionPage } from "./VolumeBoosterExtensionPage";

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
  "/bass-boost-tool/": BassBoostToolPage,
  "/bass-boosted-meaning/": BassBoostedMeaningPage,
  "/bass-boosted/": BassBoostedPage,
  "/bass-booster-chrome-extension/": BassBoosterChromeExtensionPage,
  "/bass-booster-converter/": BassBoosterConverterPage,
  "/bass-booster-for-car/": BassBoosterForCarPage,
  "/bass-booster/": BassBoosterGuidePage,
  "/bass-increaser-online/": BassIncreaserOnlinePage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/how-to-boost-bass/": HowToBoostBassPage,
  "/how-to-make-bass-boosted-song/": HowToMakeBassBoostedSongPage,
  "/massively-bass-boost-mp3/": MassivelyBassBoostMp3Page,
  "/mp3-volume-booster/": Mp3VolumeBoosterPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/volume-booster-extension/": VolumeBoosterExtensionPage,
};


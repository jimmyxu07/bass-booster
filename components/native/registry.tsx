import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { ContactPage } from "./ContactPage";
import { PrivacyPage } from "./PrivacyPage";
import { TermsPage } from "./TermsPage";
import { BassBoosterGuidePage } from "./BassBoosterGuidePage";
import { HowToBoostBassPage } from "./HowToBoostBassPage";
import { MassivelyBassBoostMp3Page } from "./MassivelyBassBoostMp3Page";
import { Mp3VolumeBoosterPage } from "./Mp3VolumeBoosterPage";
import { VolumeBoosterExtensionPage } from "./VolumeBoosterExtensionPage";
import { BassBoosterForCarPage } from "./BassBoosterForCarPage";
import { BassBoostedPage } from "./BassBoostedPage";
import { BassIncreaserOnlinePage } from "./BassIncreaserOnlinePage";
import { BassBoostToolPage } from "./BassBoostToolPage";
import { BassBoosterConverterPage } from "./BassBoosterConverterPage";
import { BassBoostedMeaningPage } from "./BassBoostedMeaningPage";
import { HowToMakeBassBoostedSongPage } from "./HowToMakeBassBoostedSongPage";
import { BassBoosterChromeExtensionPage } from "./BassBoosterChromeExtensionPage";
import { PricingPage } from "./PricingPage";
import { AboutPage } from "./AboutPage";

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
  "/bass-boost-tool/": BassBoostToolPage,
  "/bass-booster-converter/": BassBoosterConverterPage,
  "/bass-boosted-meaning/": BassBoostedMeaningPage,
  "/bass-booster-chrome-extension/": BassBoosterChromeExtensionPage,
  "/contact/": ContactPage,
  "/privacy/": PrivacyPage,
  "/terms/": TermsPage,
  "/bass-booster/": BassBoosterGuidePage,
  "/how-to-boost-bass/": HowToBoostBassPage,
  "/how-to-make-bass-boosted-song/": HowToMakeBassBoostedSongPage,
  "/massively-bass-boost-mp3/": MassivelyBassBoostMp3Page,
  "/bass-boosted/": BassBoostedPage,
  "/bass-increaser-online/": BassIncreaserOnlinePage,
  "/pricing/": PricingPage,
  "/about/": AboutPage,
  "/mp3-volume-booster/": Mp3VolumeBoosterPage,
  "/volume-booster-extension/": VolumeBoosterExtensionPage,
  "/bass-booster-for-car/": BassBoosterForCarPage,
};


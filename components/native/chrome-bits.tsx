import type { ReactNode } from "react";

// The header navigation and the header action every page shares. The nav keeps
// the two guides and Pricing close together on the right of the brand; Sign in
// is the one header action. (Config draws the same row; these constants keep
// the eleven page components from each re-deriving it.)

export const NAV = [
  { label: "How to boost bass", href: "/how-to-boost-bass/" },
  { label: "What is a bass booster", href: "/bass-booster/" },
  { label: "Pricing", href: "/pricing/" },
];

export const ACTIONS: ReactNode = (
  <a className="btn btn-ghost btn-sm" href="/signin/" data-shipsite-google-login>
    Sign in
  </a>
);

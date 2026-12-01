import type { Metadata } from "next";
import rawSiteConfig from "@/lib/site-config.json";
import Analytics, { type AnalyticsTags } from "@/components/site/Analytics";
import "./globals.css";
import "./tool-loop.css";
// The Big Shoulders Display package's exports map is "./*" -> "./*.css", so the
// specifier carries no ".css" suffix; Public Sans maps ".css" directly.
import "@fontsource/big-shoulders-display/500";
import "@fontsource/big-shoulders-display/600";
import "@fontsource/big-shoulders-display/700";
import "@fontsource/public-sans/400.css";
import "@fontsource/public-sans/500.css";
import "@fontsource/public-sans/600.css";
import "@fontsource/public-sans/700.css";

export const metadata: Metadata = {
  title: "Bass Booster – Boost Bass in MP3, WAV, FLAC & OGG Online",
  description:
    "Boost the bass of any song right in your browser. Free, no upload, no sign-up, no watermark — pick a boost level, hear it, download it. MP3, WAV, FLAC, OGG.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // PageRenderer owns <html>/<head>/<body> (data-composition="native-authored");
  // a second <html> here hydrates as an error on every route.
  const tags = (rawSiteConfig as { analyticsTags?: AnalyticsTags }).analyticsTags;
  return (
    <>
      {tags ? <Analytics tags={tags} /> : null}
      {children}
    </>
  );
}

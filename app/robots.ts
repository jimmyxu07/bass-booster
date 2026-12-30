import type { MetadataRoute } from "next";
import { isPreviewDeployment, siteOrigin } from "../lib/site-config";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const origin = siteOrigin();
  // Preview builds (workers.dev / shipsite-preview site URL, or an explicit
  // non-production build env) must not be crawled. The production domain
  // stays allowed even when NEXT_PUBLIC_BUILD_ENV is unset. Sitemap URL is
  // unchanged.
  if (isPreviewDeployment()) {
    return { rules: { userAgent: "*", disallow: "/" }, sitemap: `${origin}/sitemap.xml`, host: origin };
  }
  return { rules: { userAgent: "*", allow: "/" }, sitemap: `${origin}/sitemap.xml`, host: origin };
}

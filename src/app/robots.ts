import type { MetadataRoute } from "next";
import { site } from "@/lib/site-config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // The staff portal holds patient contact details. robots.txt is only
        // a request, so it is the weakest of the three layers keeping this
        // out of search results — the others are `X-Robots-Tag` from
        // middleware and `robots: noindex` in the staff layout. None of them
        // is access control; that is `requireStaff()`.
        disallow: ["/staff", "/staff/"],
      },
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}

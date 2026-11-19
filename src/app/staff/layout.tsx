import type { Metadata } from "next";

/**
 * The staff portal.
 *
 * Deliberately plain and unmistakably not the public site: an internal tool
 * should look like one, so nobody confuses a patient record with a web page
 * they could screen-share.
 *
 * `robots: noindex, nofollow` here, `X-Robots-Tag` from middleware, and
 * `Disallow: /staff` in robots.txt. Three layers, because a diagnostic
 * centre's patient list turning up in a search result is unrecoverable.
 */
export const metadata: Metadata = {
  title: { default: "Staff portal", template: "%s · Soteria staff" },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
};

export default function StaffLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <div className="flex min-h-dvh flex-col bg-ink-50">{children}</div>;
}

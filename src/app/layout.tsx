import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { site } from "@/lib/site-config";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} — MRI, CT & Ultrasound in Osogbo`,
    template: `%s · ${site.shortName}`,
  },
  description: site.description,
  keywords: [
    "MRI scan Osogbo",
    "CT scan Osogbo",
    "ultrasound Osogbo",
    "radiology Osun State",
    "diagnostic imaging Nigeria",
    "radiodiagnostics centre",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "en_NG",
    url: site.url,
    siteName: site.name,
    title: `${site.name} — MRI, CT & Ultrasound in Osogbo`,
    description: site.description,
    images: [
      {
        url: "/images/building-front.jpg",
        width: 1280,
        height: 963,
        alt: `${site.name}, Agunbelewo, Osogbo`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${site.name} — MRI, CT & Ultrasound in Osogbo`,
    description: site.description,
    images: ["/images/building-front.jpg"],
  },
  robots: { index: true, follow: true },
  icons: { icon: "/images/soteria-logo.png" },
};

export const viewport: Viewport = {
  themeColor: "#13354d",
};

/**
 * Document shell only: html, body, font and the public site's metadata
 * defaults.
 *
 * Chrome lives one level down, so the marketing site and the staff portal can
 * look nothing like each other — see `(public)/layout.tsx` and
 * `staff/layout.tsx`.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-NG" className={inter.variable}>
      <body className="flex min-h-dvh flex-col">{children}</body>
    </html>
  );
}

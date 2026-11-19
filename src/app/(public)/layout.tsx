import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { WhatsAppFab } from "@/components/whatsapp-button";
import { LocalBusinessSchema } from "@/components/schema";

/**
 * The public marketing site: header, footer, WhatsApp button, business schema.
 *
 * This is a route group, so it adds nothing to any URL — `(public)/about` is
 * still `/about`. It exists so the staff portal under `/staff` can have
 * completely different chrome, and so nothing from the public site can leak
 * into it by accident.
 */
export default function PublicLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-brand-900 focus:px-4 focus:py-2.5 focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <WhatsAppFab />
      <LocalBusinessSchema />
    </>
  );
}

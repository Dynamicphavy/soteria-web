import { NextResponse, type NextRequest } from "next/server";

/**
 * Two jobs, both cheap, neither of them the actual access control.
 *
 *   1. Keep the whole staff area out of search engines.
 *   2. Send visitors with no session cookie to the sign-in page, so they get
 *      a sign-in form instead of a flash of empty page.
 *
 * It only looks at whether a cookie is *present*. It does not validate it:
 * middleware runs on the edge runtime with no database access, and a check
 * that cannot read the session is not a check. The real authorisation is
 * `requireStaff()` / `requireAdmin()` inside every route — see
 * `src/lib/auth/guards.ts`.
 *
 * If this file were deleted tomorrow, the portal would still be secure. That
 * is the property to preserve.
 */

const SESSION_COOKIE = "soteria_staff_session";

/** Reachable without a session: the sign-in form and its POST target. */
const PUBLIC_STAFF_PATHS = ["/staff/sign-in"];

export function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const isPublic = PUBLIC_STAFF_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  if (!isPublic && !request.cookies.has(SESSION_COOKIE)) {
    // Keep the query string the visitor was heading to, minus any `next` of
    // its own. Without that, `/staff?next=…` nests one inside another and the
    // sign-in page ends up echoing a URL somebody else chose. Still only ever
    // a same-site path, and read back through isSafeNext().
    const incoming = new URLSearchParams(search);
    incoming.delete("next");
    const query = incoming.toString();

    const url = request.nextUrl.clone();
    url.pathname = "/staff/sign-in";
    url.search = "";
    url.searchParams.set("next", query ? `${pathname}?${query}` : pathname);

    const response = NextResponse.redirect(url);
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  // Patient data must not sit in a shared or browser cache.
  response.headers.set("Cache-Control", "no-store, must-revalidate");
  response.headers.set("Referrer-Policy", "same-origin");
  return response;
}

export const config = {
  matcher: ["/staff", "/staff/:path*"],
};

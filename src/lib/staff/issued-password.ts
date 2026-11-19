/**
 * How a newly issued password reaches the screen that shows it.
 *
 * The portal's pattern everywhere else is that an action redirects and the
 * result arrives in the query string — `?notice=merged`. A password cannot
 * travel that way. Query strings end up in server logs, in browser history,
 * in a `Referer` header on the next request, and in whatever analytics the
 * centre eventually puts on the site. The whole point of generating the
 * password server-side is that it exists in exactly two places: the
 * administrator's screen, and nowhere.
 *
 * So it travels in a short-lived, httpOnly cookie instead, scoped to /staff,
 * set by the action and read by the page that renders it once.
 *
 * The honest cost of that choice: for up to two minutes the password sits in
 * the administrator's own cookie jar and is sent with each portal request.
 * That is worse than not existing and considerably better than a URL — it is
 * not logged, not in history, not readable by script, and not sent to the
 * public side of the site. "Hide this" clears it immediately, and it expires
 * by itself regardless. A page render cannot clear a cookie in Next, which is
 * why both exist.
 *
 * Not the database, either: a column holding a plaintext password, however
 * briefly, is a column somebody will later find in a backup.
 */

import { cookies } from "next/headers";

export const ISSUED_COOKIE = "soteria_staff_issued";

/** Long enough to read down a phone line, short enough not to linger. */
export const ISSUED_TTL_SECONDS = 120;

export type IssuedPassword = {
  accountId: string;
  /** The staff member's name, so the screen can say whose password this is. */
  name: string;
  password: string;
  reason: "invited" | "reset";
};

function options() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    // Never sent to the public site, which has no business seeing it.
    path: "/staff",
  };
}

export async function stashIssuedPassword(issued: IssuedPassword) {
  (await cookies()).set(ISSUED_COOKIE, JSON.stringify(issued), {
    ...options(),
    maxAge: ISSUED_TTL_SECONDS,
  });
}

/**
 * Reads the stashed password, or null.
 *
 * Returns null rather than throwing on anything unexpected: a stale or
 * hand-edited cookie should make the notice disappear, not the page.
 */
export async function readIssuedPassword(): Promise<IssuedPassword | null> {
  const raw = (await cookies()).get(ISSUED_COOKIE)?.value;
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;

    const { accountId, name, password, reason } = parsed as Record<
      string,
      unknown
    >;
    if (
      typeof accountId !== "string" ||
      typeof name !== "string" ||
      typeof password !== "string" ||
      (reason !== "invited" && reason !== "reset")
    ) {
      return null;
    }

    return { accountId, name, password, reason };
  } catch {
    return null;
  }
}

export async function clearIssuedPassword() {
  (await cookies()).set(ISSUED_COOKIE, "", { ...options(), maxAge: 0 });
}

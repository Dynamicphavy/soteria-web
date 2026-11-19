/**
 * The cookie half of authentication.
 *
 * This is the only file that knows a session is carried in a cookie.
 * Everything underneath it (`store.ts`, `session-policy.ts`, `passwords.ts`)
 * is request-agnostic and directly testable.
 */

import { cookies } from "next/headers";
import {
  ABSOLUTE_TIMEOUT_MS,
  SESSION_COOKIE,
} from "./session-policy";
import { loadSession, revokeSession, type StaffSession } from "./store";

function cookieOptions(expires?: Date) {
  return {
    httpOnly: true,
    // Lax rather than Strict: Strict would drop the cookie when a staff
    // member follows the link in a notification email, landing them on a
    // sign-in page for no reason. Lax still blocks cross-site POSTs, and
    // server actions check the request origin as well.
    sameSite: "lax" as const,
    // Off over plain HTTP in development, on everywhere else. The live site
    // needs a valid certificate regardless — see the README.
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expires ?? new Date(Date.now() + ABSOLUTE_TIMEOUT_MS),
  };
}

export async function setSessionCookie(token: string, expiresAt: Date) {
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(expiresAt));
}

export async function clearSessionCookie() {
  (await cookies()).set(SESSION_COOKIE, "", {
    ...cookieOptions(new Date(0)),
    maxAge: 0,
  });
}

/**
 * The signed-in staff member, or null.
 *
 * Call this (or a guard built on it) in every server component, server action
 * and route handler under /staff. Middleware is a convenience, not a
 * guarantee — see `middleware.ts`.
 */
export async function getStaffSession(): Promise<StaffSession | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return loadSession(token);
}

/** Ends the current session and clears the cookie. */
export async function signOutCurrentSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeSession(token);
  await clearSessionCookie();
}

/**
 * Route guards.
 *
 * Every page, server action and route handler under /staff begins with one of
 * these. Not middleware — middleware runs before the request reaches the
 * route and can be skipped by a matcher mistake or a rewrite, and the data
 * here is patient contact detail. The check belongs next to the data.
 *
 * `requireStaff()` and `requireAdmin()` redirect rather than return, so the
 * only way past them is to be signed in with the right role.
 *
 * Server actions use `authorizeAction()`. There is deliberately no function
 * here that hands back a session without checking it: an action is a public
 * HTTP endpoint, and the obvious-looking name has to be the safe one.
 */

import { redirect } from "next/navigation";
import { getStaffSession } from "./session";
import { hasRole } from "./roles";
import type { StaffRole, StaffSession } from "./store";

// Re-exported so callers that already import from the guards keep working.
export { hasRole };
export type { StaffRole, StaffSession };

/** Where an unauthenticated visitor is sent, carrying where they were going. */
export function signInPath(next?: string): string {
  if (!next || !isSafeNext(next)) return "/staff/sign-in";
  return `/staff/sign-in?next=${encodeURIComponent(next)}`;
}

/**
 * Only same-site, absolute-path redirects are honoured.
 *
 * Without this, `?next=https://evil.example/` turns our sign-in page into an
 * open redirect, which is a convincing way to phish the very staff we are
 * trying to protect. `//host` is rejected too: browsers read it as
 * protocol-relative and leave the site.
 */
export function isSafeNext(next: string): boolean {
  return (
    next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")
  );
}

export function safeNext(next: string | undefined, fallback = "/staff"): string {
  return next && isSafeNext(next) ? next : fallback;
}

/**
 * Requires a signed-in staff member.
 *
 * @param next Path to return to after signing in.
 */
export async function requireStaff(next?: string): Promise<StaffSession> {
  const session = await getStaffSession();
  if (!session) redirect(signInPath(next));

  // A password an administrator issued has to be replaced before the account
  // can see anything. Everything except the change-password page itself is
  // off limits until then.
  if (session.user.mustChangePassword && next !== "/staff/change-password") {
    redirect("/staff/change-password");
  }

  return session;
}

/** Requires an administrator. Staff who are signed in but not admins get 403. */
export async function requireAdmin(next?: string): Promise<StaffSession> {
  const session = await requireStaff(next);
  if (!hasRole(session.user.role, "administrator")) {
    redirect("/staff/not-allowed");
  }
  return session;
}

/**
 * The session a server action is allowed to act on.
 *
 * Why actions need their own guard rather than `requireStaff()`: some of them
 * report back by returning form state rather than by redirecting, so this
 * hands the decision to the caller instead of making it. What it does not do
 * is leave the decision open — a request that is not allowed through gets a
 * `redirectTo` worked out here, and the caller only chooses how to use it.
 *
 * The two refusals it makes, and why both belong here rather than at
 * fourteen call sites:
 *
 *   • **no session** — expired, revoked, or never signed in.
 *   • **a password an administrator issued and nobody has replaced yet.**
 *     `requireStaff()` already refuses to render any page for such an
 *     account. Checking it only there left every mutation in the portal wide
 *     open to a session holding a four-word temporary password that had just
 *     been read down a phone line — which is the exact thing
 *     `must_change_password` exists to render useless. The gate has to be on
 *     the actions too, or it is not a gate.
 *
 * `changePasswordAction` is the one action that must work for such an
 * account, and it reads the session through `getStaffSession()` directly.
 * That is the only sanctioned exception, and it is the action whose whole
 * purpose is to clear the flag.
 */
export type ActionAuth =
  | { ok: true; session: StaffSession }
  | {
      ok: false;
      reason: "signed-out" | "must-change-password";
      /** Where this request should be sent instead. */
      redirectTo: string;
    };

export async function authorizeAction(next?: string): Promise<ActionAuth> {
  const session = await getStaffSession();

  if (!session) {
    return { ok: false, reason: "signed-out", redirectTo: signInPath(next) };
  }

  if (session.user.mustChangePassword) {
    return {
      ok: false,
      reason: "must-change-password",
      redirectTo: "/staff/change-password",
    };
  }

  return { ok: true, session };
}

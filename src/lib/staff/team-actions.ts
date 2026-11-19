"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authorizeAction } from "../auth/guards";
import {
  changeMemberRole,
  eraseMember,
  inviteMember,
  resetMemberPassword,
  setMemberAccess,
  type TeamFailure,
} from "./team";
import { clearIssuedPassword, stashIssuedPassword } from "./issued-password";

/**
 * Form actions for staff account management.
 *
 * Plain `<form action={…}>`, like every other action in the portal, so all of
 * this works with JavaScript off, and each one re-checks the session: a
 * server action is a public HTTP endpoint, and having been served the page
 * that holds the form proves nothing about the request that submits it.
 *
 * Results come back as `?notice=` and `?problem=` codes, which the screens
 * turn into a sentence — with one exception. A password never goes in a URL;
 * see `issued-password.ts` for how that one travels instead.
 */

function str(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

function refresh() {
  revalidatePath("/staff/team");
}

/** Codes the team screens know how to say out loud. */
export type TeamNotice =
  | "invited"
  | "role_changed"
  | "disabled"
  | "enabled"
  | "password_issued"
  | "erased";

export type TeamProblem = TeamFailure;

/** Where to send someone back to, given the account they were acting on. */
function memberPath(accountId: string, query: string): string {
  return accountId
    ? `/staff/team/${accountId}${query}`
    : `/staff/team${query}`;
}

export async function inviteMemberAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/team");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const result = await inviteMember(session, {
    name: str(data, "name"),
    email: str(data, "email"),
    role: str(data, "role"),
  });

  if (!result.ok) {
    redirect(`/staff/team?problem=${result.code}`);
  }

  // The password goes in a cookie, not in this redirect. The account's name
  // travels with it so the screen can say whose password it is without
  // another round trip.
  if (result.password && result.accountId) {
    await stashIssuedPassword({
      accountId: result.accountId,
      name: result.accountName ?? str(data, "name").trim(),
      password: result.password,
      reason: "invited",
    });
  }

  refresh();
  redirect("/staff/team?notice=invited");
}

export async function changeMemberRoleAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/team");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const accountId = str(data, "accountId");
  const result = await changeMemberRole(session, accountId, str(data, "role"));

  refresh();
  redirect(
    memberPath(
      accountId,
      result.ok ? "?notice=role_changed" : `?problem=${result.code}`,
    ),
  );
}

export async function setMemberAccessAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/team");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const accountId = str(data, "accountId");
  const disabled = str(data, "disabled") === "yes";
  const result = await setMemberAccess(session, accountId, disabled);

  refresh();
  redirect(
    memberPath(
      accountId,
      result.ok
        ? `?notice=${disabled ? "disabled" : "enabled"}`
        : `?problem=${result.code}`,
    ),
  );
}

export async function resetMemberPasswordAction(
  data: FormData,
): Promise<void> {
  const auth = await authorizeAction("/staff/team");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const accountId = str(data, "accountId");
  const result = await resetMemberPassword(session, accountId);

  if (!result.ok) {
    redirect(memberPath(accountId, `?problem=${result.code}`));
  }

  if (result.password && result.accountId) {
    await stashIssuedPassword({
      accountId: result.accountId,
      name: result.accountName ?? "",
      password: result.password,
      reason: "reset",
    });
  }

  refresh();
  redirect(memberPath(accountId, "?notice=password_issued"));
}

export async function eraseMemberAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/team");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const accountId = str(data, "accountId");
  const result = await eraseMember(
    session,
    accountId,
    str(data, "confirm") === "yes",
  );

  refresh();
  redirect(
    memberPath(
      accountId,
      result.ok ? "?notice=erased" : `?problem=${result.code}`,
    ),
  );
}

/**
 * Hides a password that is on screen.
 *
 * Its own action rather than a link, because clearing a cookie is a change
 * and a GET should not make one. It expires on its own in any case; this is
 * for the administrator who has finished reading it out and would rather it
 * were gone.
 */
export async function hideIssuedPasswordAction(
  data: FormData,
): Promise<void> {
  // Checked like every other action, even though it only clears a cookie of
  // the caller's own: an endpoint that skips the guard because what it does
  // looks harmless is how guards stop being uniform.
  const auth = await authorizeAction("/staff/team");
  if (!auth.ok) redirect(auth.redirectTo);

  await clearIssuedPassword();

  const accountId = str(data, "accountId");
  redirect(memberPath(accountId, ""));
}

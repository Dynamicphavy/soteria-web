"use server";

import { redirect } from "next/navigation";
import { passwordProblem } from "./password-policy";
import { safeNext } from "./guards";
import {
  clearSessionCookie,
  getStaffSession,
  setSessionCookie,
  signOutCurrentSession,
} from "./session";
import { changePassword, signIn } from "./store";

export type AuthFormState = {
  status: "idle" | "error";
  message?: string;
  errors?: Record<string, string>;
  /** Echoed back so a mistyped password does not also lose the email. */
  values?: Record<string, string>;
};

function str(data: FormData, key: string) {
  const v = data.get(key);
  return typeof v === "string" ? v.trim() : "";
}

/* ------------------------------------------------------------------ */
/* Sign in                                                            */
/* ------------------------------------------------------------------ */

export async function signInAction(
  _prev: AuthFormState,
  data: FormData,
): Promise<AuthFormState> {
  const email = str(data, "email");
  const password = typeof data.get("password") === "string"
    ? (data.get("password") as string)
    : "";
  const next = safeNext(str(data, "next") || undefined);

  if (!email || !password) {
    return {
      status: "error",
      message: "Enter your email address and password.",
      values: { email },
    };
  }

  const result = await signIn(email, password);

  if (!result.ok) {
    // One message for a wrong password and for an address with no account.
    // Distinguishing them would hand an attacker a list of staff emails.
    const message =
      result.reason === "locked"
        ? "Too many failed attempts. Please wait a few minutes and try again, " +
          "or ask an administrator to help."
        : result.reason === "disabled"
          ? "That account has been disabled. Please speak to an administrator."
          : "That email address and password do not match an account.";

    return { status: "error", message, values: { email } };
  }

  await setSessionCookie(result.token, result.expiresAt);

  redirect(result.user.mustChangePassword ? "/staff/change-password" : next);
}

/* ------------------------------------------------------------------ */
/* Sign out                                                           */
/* ------------------------------------------------------------------ */

export async function signOutAction() {
  await signOutCurrentSession();
  redirect("/staff/sign-in");
}

/* ------------------------------------------------------------------ */
/* Change password                                                    */
/* ------------------------------------------------------------------ */

export async function changePasswordAction(
  _prev: AuthFormState,
  data: FormData,
): Promise<AuthFormState> {
  const session = await getStaffSession();
  if (!session) {
    return {
      status: "error",
      message: "Your session has expired. Please sign in again.",
    };
  }

  const current = data.get("current");
  const next = data.get("next-password");
  const confirm = data.get("confirm");

  if (
    typeof current !== "string" ||
    typeof next !== "string" ||
    typeof confirm !== "string"
  ) {
    return { status: "error", message: "Please fill in all three fields." };
  }

  const errors: Record<string, string> = {};

  if (!current) errors.current = "Enter your current password.";
  if (next !== confirm) errors.confirm = "These two do not match.";

  const problem = passwordProblem(next);
  if (problem) errors["next-password"] = problem;

  if (next && current && next === current) {
    errors["next-password"] = "Choose something different from your current password.";
  }

  if (Object.keys(errors).length > 0) {
    return { status: "error", message: "Please check the fields below.", errors };
  }

  const result = await changePassword(
    session.user.id,
    current,
    next,
    undefined,
    // Keep this session alive; end every other one, in case the reason for
    // the change is that someone else had the old password.
    session.id,
  );

  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "wrong-password"
          ? "That is not your current password."
          : "Something went wrong. Please sign in again.",
      errors: { current: "Incorrect." },
    };
  }

  redirect("/staff?password-changed=1");
}

/** Used by the sign-in page when a stale cookie is present but invalid. */
export async function discardStaleSessionCookie() {
  await clearSessionCookie();
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authorizeAction } from "../auth/guards";
import {
  markDifferentPeople,
  mergeReviewed,
  reopenForReview,
  separateMerged,
} from "./duplicates";

/**
 * Form actions for duplicate review.
 *
 * All four are plain `<form action={…}>` handlers rather than
 * `useActionState` ones, so every one of them works with JavaScript off.
 * They report back through the query string — `?notice=` and `?problem=` —
 * which the screens turn into a sentence. That keeps the result of an action
 * in a URL you can reload, and keeps patient data out of it: the codes are
 * about the review, never about the people.
 *
 * As everywhere else in the portal, each one re-checks the session. A server
 * action is a public HTTP endpoint; having been served the page that holds
 * the form proves nothing about the request that submits it.
 */

function str(data: FormData, key: string): string {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

function refresh(paths: string[]) {
  for (const path of paths) revalidatePath(path);
}

/** Codes the review screens know how to say out loud. */
export type ReviewNotice =
  | "dismissed"
  | "reopened"
  | "merged"
  | "separated";

export type { ReviewFailure as ReviewProblem } from "./duplicates";

export async function dismissPairAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/duplicates");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const candidateId = str(data, "candidateId");
  const result = await markDifferentPeople(session, candidateId);

  refresh(["/staff/duplicates", "/staff/patients"]);
  redirect(
    result.ok
      ? "/staff/duplicates?notice=dismissed"
      : `/staff/duplicates?problem=${result.code}`,
  );
}

export async function reopenPairAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/duplicates");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const candidateId = str(data, "candidateId");
  const result = await reopenForReview(session, candidateId);

  refresh(["/staff/duplicates", "/staff/patients"]);
  redirect(
    result.ok
      ? "/staff/duplicates?notice=reopened"
      : `/staff/duplicates?problem=${result.code}`,
  );
}

export async function mergePairAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/duplicates");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const candidateId = str(data, "candidateId");
  const survivorId = str(data, "survivorId");
  const confirmed = str(data, "confirm") === "yes";

  const result = await mergeReviewed(session, {
    candidateId,
    survivorId,
    confirmed,
  });

  if (!result.ok) {
    // Back to the comparison, which is where the explanation belongs.
    redirect(`/staff/duplicates/${candidateId}?problem=${result.code}`);
  }

  const outcome = result.outcome;
  refresh([
    "/staff/duplicates",
    "/staff/patients",
    `/staff/patients/${outcome?.survivorId}`,
    `/staff/patients/${outcome?.absorbedId}`,
  ]);

  // Land on the record that now holds both histories — the thing the merge
  // was for.
  redirect(`/staff/patients/${outcome?.survivorId ?? survivorId}?notice=merged`);
}

export async function separateMergedAction(data: FormData): Promise<void> {
  const auth = await authorizeAction("/staff/patients");
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const absorbedId = str(data, "absorbedId");
  const result = await separateMerged(session, absorbedId);

  if (!result.ok) {
    redirect(`/staff/patients/${absorbedId}?problem=${result.code}`);
  }

  const survivorId = result.outcome?.survivorId ?? "";
  refresh([
    "/staff/duplicates",
    "/staff/patients",
    `/staff/patients/${survivorId}`,
    `/staff/patients/${absorbedId}`,
  ]);

  redirect(`/staff/patients/${absorbedId}?notice=separated`);
}

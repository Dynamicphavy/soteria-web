/**
 * Duplicate review, with authorisation and auditing attached.
 *
 * Who may do what, and why:
 *
 *   • *reading* the flagged pairs, and *dismissing* one — any member of
 *     staff. "These are two different people" is a judgement the person who
 *     answered the phone is usually best placed to make.
 *   • *merging*, and separating a merge again — administrators only. A merge
 *     changes what every other member of staff sees when they look that
 *     person up, and it is the one action here that is not confined to a
 *     single record.
 *
 * That split is a decision, not a requirement of the brief; it is listed in
 * STAFF_PORTAL.md among the things for the centre to confirm.
 */

import { getDb } from "../db/client";
import { recordAudit } from "../db/audit";
import {
  CANDIDATE_PAGE_SIZE,
  countOpenCandidates,
  dismissCandidate,
  getDuplicateCandidate,
  listDuplicateCandidates,
  mergePatients,
  reopenCandidate,
  unmergePatient,
  type CandidateListPage,
  type DuplicateCandidate,
  type MergeOutcome,
  type UnmergeOutcome,
} from "../db/merge";

/** The outcome of a merge that actually happened. */
export type MergeSuccess = Extract<MergeOutcome, { ok: true }>;
export type UnmergeSuccess = Extract<UnmergeOutcome, { ok: true }>;
import { getPatientRecord, type PatientRecord } from "../db/patients";
import { isUuid } from "./record";
import { parseCandidateStatus, type CandidateStatus } from "./duplicate-policy";
import { hasRole } from "../auth/roles";
import type { StaffSession } from "../auth/store";

export { CANDIDATE_PAGE_SIZE, countOpenCandidates };
export type { CandidateListPage, DuplicateCandidate };

export type ReviewParams = {
  status?: CandidateStatus;
  page: number;
};

export function parseReviewParams(
  searchParams: Record<string, string | string[] | undefined>,
): ReviewParams {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] : value;

  const rawPage = Number(first(searchParams.page));
  const page =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.min(Math.trunc(rawPage), 10_000)
      : 1;

  return { status: parseCandidateStatus(first(searchParams.status)), page };
}

export function reviewHref(
  params: ReviewParams,
  // `page: null` means "back to the first page", which is what changing a
  // filter should do.
  changes: { status?: CandidateStatus; page?: number | null } = {},
): string {
  const merged = { ...params, ...changes };
  const query = new URLSearchParams();
  if (merged.status) query.set("status", merged.status);
  if (merged.page && merged.page > 1) query.set("page", String(merged.page));
  const search = query.toString();
  return search ? `/staff/duplicates?${search}` : "/staff/duplicates";
}

/** True when this person may merge records. */
export function canMerge(session: StaffSession): boolean {
  return hasRole(session.user.role, "administrator");
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

export async function reviewQueue(
  session: StaffSession,
  params: ReviewParams,
): Promise<CandidateListPage> {
  const db = await getDb();
  const page = await listDuplicateCandidates(
    { status: params.status, page: params.page },
    db,
  );

  // The queue shows people's names and numbers two at a time, so looking at
  // it is as sensitive as a search. Recorded the same way, and with as
  // little: counts and a filter, never a name.
  await recordAudit(db, {
    action: "patient.searched",
    actorUserId: session.user.id,
    detail: {
      screen: "duplicates",
      byStatus: params.status ?? null,
      pageNumber: page.page,
      resultsShown: page.candidates.length,
      totalMatches: page.total,
      filtered: Boolean(params.status),
    },
  });

  return page;
}

export type CandidateComparison = {
  candidate: DuplicateCandidate;
  /** Full records for both sides, in the pair's own order. */
  a: PatientRecord;
  b: PatientRecord;
};

/**
 * The pair, with both records in full, for the comparison screen.
 *
 * Deciding whether two records are one person means reading what each of
 * them actually submitted — a name and a phone number is not enough. So this
 * loads both, and records a view against both, because that is what has
 * happened.
 */
export async function compareCandidate(
  session: StaffSession,
  candidateId: string,
): Promise<CandidateComparison | null> {
  if (!isUuid(candidateId)) return null;

  const db = await getDb();
  const candidate = await getDuplicateCandidate(candidateId, db);
  if (!candidate) return null;

  const [a, b] = await Promise.all([
    getPatientRecord(candidate.a.id, db),
    getPatientRecord(candidate.b.id, db),
  ]);
  if (!a || !b) return null;

  for (const id of [candidate.a.id, candidate.b.id]) {
    await recordAudit(db, {
      action: "patient.viewed",
      actorUserId: session.user.id,
      entityType: "patient",
      entityId: id,
      detail: { via: "duplicate_review", candidateId },
    });
  }

  return { candidate, a, b };
}

/* ------------------------------------------------------------------ */
/* Acting                                                              */
/* ------------------------------------------------------------------ */

/**
 * `code` exists so the caller can branch without reading the sentence. A
 * server action deciding what went wrong by matching on prose is a bug
 * waiting for somebody to improve the wording.
 */
export type ReviewFailure =
  | "unknown"
  | "state"
  | "confirm"
  | "forbidden"
  | "merged";

export type ReviewResult =
  | { ok: true; message: string }
  | { ok: false; code: ReviewFailure; message: string };

const NO_SUCH_PAIR: ReviewResult = {
  ok: false,
  code: "unknown",
  message: "That pair of records no longer exists.",
};

const ALREADY_REVIEWED: ReviewResult = {
  ok: false,
  code: "state",
  message:
    "Somebody has already reviewed this pair. Reload the page to see where it stands.",
};

/**
 * A pair one of whose records has since been merged into another.
 *
 * Not "already reviewed": the pair is exactly as it was left, it is one of
 * the two records that has stopped being a record. Putting it back on the
 * list would add a line nobody could ever clear.
 */
const MERGED_AWAY: ReviewResult = {
  ok: false,
  code: "merged",
  message:
    "One of these two records has since been merged into another, so this " +
    "pair cannot be put back on the list. If the two records are still worth " +
    "comparing, the pair to look at is the surviving record's.",
};

export async function markDifferentPeople(
  session: StaffSession,
  candidateId: string,
): Promise<ReviewResult> {
  if (!isUuid(candidateId)) return NO_SUCH_PAIR;

  const outcome = await dismissCandidate(candidateId, session.user.id);
  if (!outcome.ok) {
    return outcome.reason === "unknown" ? NO_SUCH_PAIR : ALREADY_REVIEWED;
  }

  return { ok: true, message: "Marked as two different people." };
}

export async function reopenForReview(
  session: StaffSession,
  candidateId: string,
): Promise<ReviewResult> {
  if (!isUuid(candidateId)) return NO_SUCH_PAIR;

  const outcome = await reopenCandidate(candidateId, session.user.id);
  if (!outcome.ok) {
    if (outcome.reason === "unknown") return NO_SUCH_PAIR;
    if (outcome.reason === "merged_away") return MERGED_AWAY;
    return ALREADY_REVIEWED;
  }

  return { ok: true, message: "Put back on the review list." };
}

export type MergeRequest = {
  candidateId: string;
  /** The record to keep. Must be one of the pair. */
  survivorId: string;
  /** Typed confirmation from the form, because a merge is not a mis-click. */
  confirmed: boolean;
};

export async function mergeReviewed(
  session: StaffSession,
  request: MergeRequest,
): Promise<ReviewResult & { outcome?: MergeSuccess }> {
  if (!canMerge(session)) {
    return {
      ok: false,
      code: "forbidden",
      message:
        "Only an administrator can merge two records. Ask one to review this pair.",
    };
  }

  if (!isUuid(request.candidateId) || !isUuid(request.survivorId)) {
    return NO_SUCH_PAIR;
  }

  if (!request.confirmed) {
    return {
      ok: false,
      code: "confirm",
      message: "Tick the confirmation to merge these two records.",
    };
  }

  const db = await getDb();
  const candidate = await getDuplicateCandidate(request.candidateId, db);
  if (!candidate) return NO_SUCH_PAIR;
  if (candidate.status !== "open") return ALREADY_REVIEWED;

  // The survivor has to be one of this pair. Without this check the form
  // could be used to merge any two records in the database.
  const ids = [candidate.a.id, candidate.b.id];
  if (!ids.includes(request.survivorId)) return NO_SUCH_PAIR;

  const absorbedId = ids.find((id) => id !== request.survivorId)!;

  const outcome = await mergePatients(
    request.survivorId,
    absorbedId,
    session.user.id,
    db,
  );

  if (!outcome.ok) {
    return outcome.reason === "already_merged" ? ALREADY_REVIEWED : NO_SUCH_PAIR;
  }

  return {
    ok: true,
    outcome,
    message: `Merged. ${describeMerge(outcome)}`,
  };
}

function describeMerge(outcome: Extract<MergeOutcome, { ok: true }>): string {
  const parts = [
    `${outcome.submissionsAbsorbed} ${
      outcome.submissionsAbsorbed === 1 ? "submission" : "submissions"
    } now shown on the surviving record`,
  ];
  if (outcome.notesAbsorbed > 0) {
    parts.push(
      `${outcome.notesAbsorbed} ${outcome.notesAbsorbed === 1 ? "note" : "notes"} carried over`,
    );
  }
  if (outcome.filled.length > 0) {
    parts.push(`${outcome.filled.join(" and ")} filled in from the other record`);
  }
  if (outcome.carriedForward > 0) {
    parts.push(
      `${outcome.carriedForward} other possible duplicate re-raised against it`,
    );
  }
  return `${parts.join("; ")}.`;
}

export async function separateMerged(
  session: StaffSession,
  absorbedId: string,
): Promise<ReviewResult & { outcome?: UnmergeSuccess }> {
  if (!canMerge(session)) {
    return {
      ok: false,
      code: "forbidden",
      message: "Only an administrator can separate two merged records.",
    };
  }

  if (!isUuid(absorbedId)) return NO_SUCH_PAIR;

  const outcome = await unmergePatient(absorbedId, session.user.id);
  if (!outcome.ok) {
    return outcome.reason === "unknown"
      ? NO_SUCH_PAIR
      : {
          ok: false,
          code: "state",
          message: "That record is not merged into another one.",
        };
  }

  return {
    ok: true,
    outcome,
    message:
      "Separated. The two records are listed as a possible duplicate again, " +
      "and any contact detail the surviving record filled in stays where it is.",
  };
}

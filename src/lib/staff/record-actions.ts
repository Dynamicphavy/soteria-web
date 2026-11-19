"use server";

import { revalidatePath } from "next/cache";
import { parseStatus } from "../db/search-terms";
import { redirect } from "next/navigation";
import { authorizeAction } from "../auth/guards";
import {
  changeFollowUp,
  reviseNote,
  withdrawNote,
  writeNote,
} from "./record";

/**
 * Form actions for the patient record.
 *
 * Every one of them re-checks the session. A server action is a public HTTP
 * endpoint — rendering the page that contains the form proves nothing about
 * the request that submits it, and a session can expire between the two.
 */

export type RecordFormState = {
  status: "idle" | "success" | "error";
  message?: string;
  /** Which note the error belongs to, so it appears in the right place. */
  noteId?: string;
  /** Returned on a failed edit so the typed text is not lost. */
  value?: string;
};

const EXPIRED: RecordFormState = {
  status: "error",
  message: "Your session has expired. Please sign in again.",
};

/**
 * An account still on a password an administrator issued cannot change a
 * record, any more than it can open one. Said here rather than reported as an
 * expired session, because it is a different problem with a different answer.
 */
const MUST_CHANGE_PASSWORD: RecordFormState = {
  status: "error",
  message:
    "Choose your own password before changing a record. Open “Change " +
    "password” from the top of any page.",
};

/** The form-state answer to a request the guard will not let through. */
function refused(reason: "signed-out" | "must-change-password"): RecordFormState {
  return reason === "must-change-password" ? MUST_CHANGE_PASSWORD : EXPIRED;
}

function str(data: FormData, key: string) {
  const value = data.get(key);
  return typeof value === "string" ? value : "";
}

/** Refreshes the record page, and the lookup, whose status column just moved. */
function refresh(patientId: string) {
  revalidatePath(`/staff/patients/${patientId}`);
  revalidatePath("/staff/patients");
}

/**
 * Follow-up status, as a plain form action.
 *
 * No `useActionState`, so the four status buttons work with JavaScript off:
 * the page re-renders with the new status, which is the only feedback this
 * needs. There is nothing to validate beyond "is it one of the four", and a
 * value that is not gets ignored rather than reported.
 *
 * A request the guard refuses is redirected rather than ignored. With no
 * JavaScript there is no form state to return, and a button that silently
 * does nothing is the worst of the available answers.
 */
export async function setStatus(data: FormData): Promise<void> {
  const patientId = str(data, "patientId");

  const auth = await authorizeAction(`/staff/patients/${patientId}`);
  // Was a silent `return`, which left somebody pressing a button that did
  // nothing. Sending them where the problem is stated is the least we owe
  // them, and it is what the guard works out.
  if (!auth.ok) redirect(auth.redirectTo);
  const { session } = auth;

  const status = parseStatus(str(data, "status"));
  if (!status) return;

  const result = await changeFollowUp(session, patientId, status);
  if (result.ok) refresh(patientId);
}

export async function setStatusAction(
  _prev: RecordFormState,
  data: FormData,
): Promise<RecordFormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return refused(auth.reason);
  const { session } = auth;

  const patientId = str(data, "patientId");
  const status = parseStatus(str(data, "status"));

  if (!status) {
    return { status: "error", message: "That is not a follow-up status." };
  }

  const result = await changeFollowUp(session, patientId, status);
  if (!result.ok) return { status: "error", message: result.message };

  refresh(patientId);
  return { status: "success", message: result.message };
}

export async function addNoteAction(
  _prev: RecordFormState,
  data: FormData,
): Promise<RecordFormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return refused(auth.reason);
  const { session } = auth;

  const patientId = str(data, "patientId");
  const body = str(data, "body");

  const result = await writeNote(session, patientId, body);
  if (!result.ok) {
    return { status: "error", message: result.message, value: body };
  }

  refresh(patientId);
  return { status: "success", message: result.message };
}

export async function editNoteAction(
  _prev: RecordFormState,
  data: FormData,
): Promise<RecordFormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return refused(auth.reason);
  const { session } = auth;

  const noteId = str(data, "noteId");
  const body = str(data, "body");

  const result = await reviseNote(session, noteId, body);
  if (!result.ok) {
    return {
      status: "error",
      message: result.message,
      noteId,
      value: body,
    };
  }

  if (result.patientId) refresh(result.patientId);
  return { status: "success", message: result.message };
}

export async function deleteNoteAction(
  _prev: RecordFormState,
  data: FormData,
): Promise<RecordFormState> {
  const auth = await authorizeAction();
  if (!auth.ok) return refused(auth.reason);
  const { session } = auth;

  const noteId = str(data, "noteId");
  const result = await withdrawNote(session, noteId);

  if (!result.ok) {
    return { status: "error", message: result.message, noteId };
  }

  if (result.patientId) refresh(result.patientId);
  return { status: "success", message: result.message };
}

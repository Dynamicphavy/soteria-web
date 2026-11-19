"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, NotebookPen, Pencil, Trash2 } from "lucide-react";
import {
  addNoteAction,
  deleteNoteAction,
  editNoteAction,
  type RecordFormState,
} from "@/lib/staff/record-actions";
import { MAX_NOTE_LENGTH } from "@/lib/staff/note-policy";
import { formatDateTime, relativeDay } from "@/lib/format";
import { cn } from "@/components/ui";

export type NoteView = {
  id: string;
  body: string;
  authorName: string | null;
  createdAt: Date;
  updatedAt: Date;
  edited: boolean;
  /** Computed on the server: the author, or an administrator. */
  canEdit: boolean;
};

const initial: RecordFormState = { status: "idle" };

const textareaClass =
  "w-full rounded-lg border border-ink-300 bg-white px-3 py-2.5 text-base text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none";

function Pending({ children, idle }: { children: string; idle: string }) {
  const { pending } = useFormStatus();
  return <>{pending ? children : idle}</>;
}

function Problem({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="mt-2 flex items-start gap-1.5 text-sm font-medium text-accent-700"
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      {message}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Adding                                                              */
/* ------------------------------------------------------------------ */

function AddNote({ patientId }: { patientId: string }) {
  const [state, action] = useActionState(addNoteAction, initial);

  return (
    <form action={action} className="mt-4">
      <input type="hidden" name="patientId" value={patientId} />
      <label htmlFor="body" className="sr-only">
        Add an internal note
      </label>
      <textarea
        id="body"
        name="body"
        rows={3}
        required
        maxLength={MAX_NOTE_LENGTH}
        defaultValue={state.status === "error" ? (state.value ?? "") : ""}
        placeholder="What was agreed, what still needs doing, who you spoke to…"
        aria-describedby="note-guidance"
        className={textareaClass}
      />
      {state.status === "error" && state.message ? (
        <Problem message={state.message} />
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <SubmitButton />
        <p id="note-guidance" className="text-xs leading-relaxed text-ink-500">
          Visible to all staff and attributed to you. Notes can be edited, and
          what they said before is kept.
        </p>
      </div>
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-800 disabled:opacity-60"
    >
      {pending ? "Saving…" : "Add note"}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* One note                                                            */
/* ------------------------------------------------------------------ */

function NoteItem({ note }: { note: NoteView }) {
  const [editing, setEditing] = useState(false);
  const [editState, editAction] = useActionState(editNoteAction, initial);
  const [deleteState, deleteAction] = useActionState(deleteNoteAction, initial);

  // A successful edit re-renders the list from the server, so the form only
  // needs to close itself.
  const open = editing && editState.status !== "success";

  return (
    <li className="py-4">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs text-ink-500">
        <span className="font-semibold text-ink-700">
          {note.authorName ?? "A former member of staff"}
        </span>
        <time
          dateTime={note.createdAt.toISOString()}
          title={formatDateTime(note.createdAt)}
        >
          {relativeDay(note.createdAt)}
        </time>
        {note.edited ? (
          <span title={`Last edited ${formatDateTime(note.updatedAt)}`}>
            · edited
          </span>
        ) : null}
      </div>

      {open ? (
        <form action={editAction} className="mt-2">
          <input type="hidden" name="noteId" value={note.id} />
          <label htmlFor={`body-${note.id}`} className="sr-only">
            Edit this note
          </label>
          <textarea
            id={`body-${note.id}`}
            name="body"
            rows={3}
            required
            maxLength={MAX_NOTE_LENGTH}
            defaultValue={editState.value ?? note.body}
            className={textareaClass}
          />
          {editState.status === "error" && editState.message ? (
            <Problem message={editState.message} />
          ) : null}
          <div className="mt-2 flex gap-2">
            <button
              type="submit"
              className="rounded-lg bg-brand-700 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-800"
            >
              <Pending idle="Save">Saving…</Pending>
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-ink-300 px-3 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-1.5 leading-relaxed whitespace-pre-line text-ink-800">
          {note.body}
        </p>
      )}

      {note.canEdit && !open ? (
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </button>

          <form action={deleteAction}>
            <input type="hidden" name="noteId" value={note.id} />
            <button
              type="submit"
              className="flex items-center gap-1.5 text-xs font-semibold text-accent-700 hover:underline"
            >
              <Trash2 className="size-3.5" aria-hidden />
              <Pending idle="Withdraw">Withdrawing…</Pending>
            </button>
          </form>
        </div>
      ) : null}

      {deleteState.status === "error" && deleteState.message ? (
        <Problem message={deleteState.message} />
      ) : null}
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* The panel                                                           */
/* ------------------------------------------------------------------ */

export function NotesPanel({
  patientId,
  notes,
}: {
  patientId: string;
  notes: NoteView[];
}) {
  return (
    <section
      aria-labelledby="notes-heading"
      className={cn("rounded-card border border-ink-200 bg-white p-5")}
    >
      <h2
        id="notes-heading"
        className="flex items-center gap-2 font-semibold text-ink-900"
      >
        <NotebookPen className="size-5 text-brand-600" aria-hidden />
        Internal notes
      </h2>

      <AddNote patientId={patientId} />

      {notes.length > 0 ? (
        <ul className="mt-5 divide-y divide-ink-100 border-t border-ink-200">
          {notes.map((note) => (
            <NoteItem key={note.id} note={note} />
          ))}
        </ul>
      ) : (
        <p className="mt-5 border-t border-ink-200 pt-4 text-sm text-ink-500">
          No notes yet.
        </p>
      )}
    </section>
  );
}

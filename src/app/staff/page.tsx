import { redirect } from "next/navigation";

/**
 * `/staff` is not a page of its own.
 *
 * The brief is explicit that staff sign in and land on the patient lookup,
 * so this forwards there rather than putting a dashboard in the way of the
 * one thing anybody came to do.
 *
 * No access check here on purpose: `/staff/patients` runs `requireStaff()`,
 * and duplicating the check would mean two places to keep right.
 */
export default async function StaffIndexPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;

  // Carry the password-changed confirmation across, so the message is not
  // lost on the way.
  const query =
    raw["password-changed"] === "1" ? "?password-changed=1" : "";

  redirect(`/staff/patients${query}`);
}

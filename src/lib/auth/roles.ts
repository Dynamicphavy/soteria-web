/**
 * Role comparison, kept in a file of its own.
 *
 * `guards.ts` imports `next/navigation`, so anything that pulls `hasRole`
 * from there drags the Next runtime along with it — including the test suite,
 * which runs in plain Node. This has no imports at all.
 */

import type { StaffRole } from "./store";

const RANK: Record<StaffRole, number> = { staff: 1, administrator: 2 };

/** True when `role` is at least `required`. Administrators satisfy both. */
export function hasRole(role: StaffRole, required: StaffRole): boolean {
  return RANK[role] >= RANK[required];
}

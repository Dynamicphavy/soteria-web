import type { TeamProblem } from "@/lib/staff/team-actions";

export type { TeamProblem };

/**
 * Every way an account change can fail, said plainly.
 *
 * The codes come from `team.ts`, which also carries the full sentence. The
 * sentence is not what travels: it would mean putting prose in a URL, and a
 * screen that re-words a message would quietly stop matching the code it
 * was given.
 */
export const TEAM_PROBLEMS: Record<TeamProblem, string> = {
  forbidden: "Only an administrator can manage staff accounts.",
  unknown: "There is no such account.",
  unchanged: "That account was already as you asked for. Nothing has changed.",
  last_administrator:
    "That is the only administrator with access. Give somebody else the administrator role first — otherwise nobody could grant access to anyone again.",
  erased:
    "That account's details have been erased. It is kept so old notes stay attributable, and it cannot be used again.",
  still_active:
    "Take that account's access away first. Erasing somebody's details while they can still sign in would be a mistake, not a decision.",
  self: "You cannot change your own account here. Ask another administrator, or use “Change password” if that is what you need.",
  invalid: "Check the form — something was missing or did not look right.",
  duplicate:
    "There is already an account for that email address. If you cannot see it, its access may be turned off.",
};

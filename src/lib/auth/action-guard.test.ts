/**
 * Every server action goes through the guard.
 *
 * `authorizeAction()` needs a request in flight — it reads a cookie — so it
 * cannot be called from a plain Node test, and the behaviour itself is
 * checked against the running app. What *can* be checked here is the thing
 * that actually went wrong: fourteen actions reached for a helper that handed
 * back a session without asking whether the account was still on a password
 * an administrator had issued, and nothing noticed.
 *
 * So this reads the action modules as text and insists they all use the
 * guard. It is a structural test rather than a behavioural one, and it is
 * aimed at the next person to add an action, who will copy whatever the file
 * above theirs does.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const LIB = path.join(process.cwd(), "src", "lib");

/**
 * `src/lib/auth/actions.ts` is the one exception, and the only one there
 * should ever be: `changePasswordAction` has to work for an account that has
 * not changed its password, because clearing that flag is its whole purpose.
 * It reads the session through `getStaffSession()` directly.
 */
const EXEMPT = new Set([path.join("auth", "actions.ts")]);

function serverActionModules(): string[] {
  const found: string[] = [];

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
        const source = readFileSync(full, "utf8");
        if (/^\s*["']use server["']/.test(source)) found.push(full);
      }
    }
  };

  walk(LIB);
  return found;
}

test("every server action module is found, so this test cannot pass vacuously", () => {
  const modules = serverActionModules().map((f) => path.relative(LIB, f));
  // actions.ts (public forms), auth/actions.ts, and the three staff ones.
  assert.ok(
    modules.length >= 5,
    `expected to find the server action modules, found ${modules.join(", ")}`,
  );
});

test("no server action takes a session without the guard's say-so", () => {
  for (const file of serverActionModules()) {
    const relative = path.relative(LIB, file);
    if (EXEMPT.has(relative)) continue;

    const source = readFileSync(file, "utf8");

    // A module with no session at all is fine — the public forms have none.
    if (!/getStaffSession|authorizeAction|StaffSession/.test(source)) continue;

    assert.match(
      source,
      /authorizeAction\(/,
      `${relative} handles a staff session but never calls authorizeAction()`,
    );

    assert.doesNotMatch(
      source,
      /getStaffSession/,
      `${relative} reads the session directly, which skips the ` +
        "must-change-password check. Use authorizeAction().",
    );
  }
});

test("the guard refuses both ways, and names which", () => {
  // Reading the guard rather than running it: the two refusals and their
  // destinations are the contract the actions are written against.
  const source = readFileSync(path.join(LIB, "auth", "guards.ts"), "utf8");

  assert.match(source, /reason: "signed-out"/);
  assert.match(source, /reason: "must-change-password"/);
  assert.match(source, /redirectTo: "\/staff\/change-password"/);

  // And the helper that used to hand back an unchecked session is gone, not
  // merely unused — an exported one would be picked up again.
  assert.doesNotMatch(source, /staffSessionOrNull/);
});

/**
 * Creates a staff account.  `npm run staff:create -- --email … --name … [--role …]`
 *
 * There is no public sign-up, so the very first administrator has to come
 * from somewhere. After that, use this for anyone the portal's own account
 * management cannot yet handle.
 *
 * The password is generated here and printed once. You do not type one in:
 * a password passed as a command-line argument ends up in shell history and
 * in the output of `ps` for every other user on the machine. The account is
 * flagged `must_change_password`, so it is useless until the person signs in
 * and chooses their own.
 */

import { getDb } from "../src/lib/db/client";
import { migrate } from "../src/lib/db/migrate";
import {
  countStaffUsers,
  createStaffUser,
  findStaffUserByEmail,
  normalizeStaffEmail,
  type StaffRole,
} from "../src/lib/auth/store";
import { generateTemporaryPassword } from "../src/lib/auth/passwords";

function arg(name: string): string | undefined {
  const flag = `--${name}`;
  const index = process.argv.indexOf(flag);
  if (index !== -1 && process.argv[index + 1]) return process.argv[index + 1];

  const inline = process.argv.find((a) => a.startsWith(`${flag}=`));
  return inline?.slice(flag.length + 1);
}

const USAGE = `
Usage:
  npm run staff:create -- --email someone@example.com --name "Their Name" [--role administrator|staff]

The first account created is an administrator unless you say otherwise.
`.trim();

async function main() {
  const email = arg("email");
  const name = arg("name");

  if (!email || !name) {
    console.error(USAGE);
    process.exit(1);
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.error(`"${email}" does not look like an email address.`);
    process.exit(1);
  }

  const db = await getDb();

  try {
    await migrate(db, { log: false });

    const existing = await countStaffUsers(db);

    const requested = arg("role");
    if (requested && requested !== "administrator" && requested !== "staff") {
      console.error(`--role must be "administrator" or "staff".`);
      process.exit(1);
    }

    // The first account has to be an administrator, or nobody can ever grant
    // anyone else access.
    const role: StaffRole =
      (requested as StaffRole | undefined) ??
      (existing === 0 ? "administrator" : "staff");

    if (existing === 0 && role !== "administrator") {
      console.error(
        "The first account must be an administrator — otherwise no one can " +
          "grant access to anybody else.",
      );
      process.exit(1);
    }

    if (await findStaffUserByEmail(email, db)) {
      console.error(
        `An account already exists for ${normalizeStaffEmail(email)}. ` +
          "This script will not overwrite it.",
      );
      process.exit(1);
    }

    const password = generateTemporaryPassword();
    const user = await createStaffUser(
      { email, name, role, password, mustChangePassword: true },
      db,
    );

    console.log(`
Account created.

  Name      ${user.name}
  Email     ${user.email}
  Role      ${user.role}

  Temporary password:  ${password}

Give this to them directly — in person, or by a channel that is not the email
address above. They must change it the first time they sign in; nothing in the
portal is reachable until they do.

This password is not stored anywhere in readable form and cannot be shown
again. If it is lost, run this script for a new account or reset it from the
portal once account management is built.
`);
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error("[staff:create] failed:", error);
  process.exit(1);
});

/**
 * Password hashing.
 *
 * scrypt, from Node's own crypto module. No cryptography is implemented here
 * — this file chooses parameters, encodes them alongside the hash, and
 * compares in constant time. That is deliberately all it does.
 *
 * Stored format:
 *
 *   scrypt$<N>$<r>$<p>$<salt base64>$<hash base64>
 *
 * The parameters travel with the hash, so the cost can be raised later and
 * existing passwords keep verifying against the parameters they were made
 * with. `needsRehash()` says when a stored hash is below current policy.
 */

import {
  randomBytes,
  scrypt,
  timingSafeEqual,
  type ScryptOptions,
} from "node:crypto";

/**
 * `promisify(scrypt)` drops the overload that takes options, so the cost
 * parameters cannot be passed through it. Hence the hand-rolled wrapper.
 */
function scryptAsync(
  password: string,
  salt: Buffer,
  keylen: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, options, (error, derived) => {
      if (error) reject(error);
      else resolve(derived);
    });
  });
}

/** Current cost. Raise N over time; old hashes keep working. */
export const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 } as const;

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

/**
 * scrypt needs roughly 128 · N · r bytes. Node's default cap is 32 MB, which
 * is enough for the parameters above, but set it explicitly so raising N
 * later fails loudly rather than mysteriously.
 */
function maxmem(N: number, r: number) {
  return Math.max(32 * 1024 * 1024, 256 * N * r);
}

export async function hashPassword(password: string): Promise<string> {
  const { N, r, p } = SCRYPT_PARAMS;
  const salt = randomBytes(SALT_LENGTH);

  const hash = await scryptAsync(password.normalize("NFKC"), salt, KEY_LENGTH, {
    N,
    r,
    p,
    maxmem: maxmem(N, r),
  });

  return [
    "scrypt",
    N,
    r,
    p,
    salt.toString("base64"),
    hash.toString("base64"),
  ].join("$");
}

type Parsed = {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  hash: Buffer;
};

function parse(stored: string): Parsed | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;

  const [, rawN, rawR, rawP, salt, hash] = parts;
  const N = Number(rawN);
  const r = Number(rawR);
  const p = Number(rawP);

  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) {
    return null;
  }
  // Guard against a corrupted or hostile row asking for absurd work.
  if (N < 1024 || N > 1 << 22 || r < 1 || r > 32 || p < 1 || p > 16) {
    return null;
  }

  try {
    return {
      N,
      r,
      p,
      salt: Buffer.from(salt, "base64"),
      hash: Buffer.from(hash, "base64"),
    };
  } catch {
    return null;
  }
}

/**
 * Constant-time verification.
 *
 * Returns false for a malformed stored hash rather than throwing, so one bad
 * row cannot turn into a 500 on the sign-in page.
 */
export async function verifyPassword(
  password: string,
  stored: string,
): Promise<boolean> {
  const parsed = parse(stored);
  if (!parsed) return false;

  const { N, r, p, salt, hash } = parsed;

  const candidate = await scryptAsync(password.normalize("NFKC"), salt, hash.length, {
    N,
    r,
    p,
    maxmem: maxmem(N, r),
  });

  if (candidate.length !== hash.length) return false;
  return timingSafeEqual(candidate, hash);
}

/** True when a stored hash was made with weaker parameters than we now use. */
export function needsRehash(stored: string): boolean {
  const parsed = parse(stored);
  if (!parsed) return true;
  return (
    parsed.N < SCRYPT_PARAMS.N ||
    parsed.r < SCRYPT_PARAMS.r ||
    parsed.p < SCRYPT_PARAMS.p
  );
}

/**
 * A password for a new account, printed once and changed on first sign-in.
 *
 * Words rather than characters: it has to survive being read down a phone
 * line to a colleague. 4 words from a 48-word list plus 4 digits is around
 * 35 bits — weak for a lasting password, which is why `must_change_password`
 * is set, and the account is useless until it is changed.
 */
const WORDS = [
  "amber", "anchor", "basket", "bridge", "candle", "canvas", "cedar", "cobalt",
  "copper", "coral", "cotton", "crimson", "dahlia", "delta", "ember", "fern",
  "garnet", "ginger", "granite", "harbour", "indigo", "ivory", "jasmine",
  "juniper", "kettle", "lantern", "lemon", "linen", "marble", "meadow",
  "mosaic", "nutmeg", "olive", "orchid", "pebble", "pepper", "quartz",
  "ribbon", "saffron", "sapphire", "silver", "sorrel", "thistle", "timber",
  "velvet", "walnut", "willow", "zinnia",
];

export function generateTemporaryPassword(): string {
  const picked: string[] = [];
  while (picked.length < 4) {
    // randomInt-free: rejection sampling on a byte keeps the distribution even.
    const byte = randomBytes(1)[0];
    if (byte >= 256 - (256 % WORDS.length)) continue;
    picked.push(WORDS[byte % WORDS.length]);
  }

  const digits = String(randomBytes(2).readUInt16BE() % 10000).padStart(4, "0");
  return `${picked.join("-")}-${digits}`;
}

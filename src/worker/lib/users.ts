import { normalizeUsername } from "../../shared/auth-validate";
import { ulid } from "../../shared/ids";
import type { Env } from "../index";
import { track } from "./metrics";
import { PBKDF2_ITERATIONS, type StoredPassword } from "./password";

/** Lo que queda en las partidas ajenas de quien borró su cuenta. */
export const DELETED_NAME = "Cuenta borrada";

interface NewUser {
  username: string;
  /** Null si entra con Google. */
  password: StoredPassword | null;
  email?: string | null;
  googleSub?: string | null;
  /** Nombre de quien invitó, tal cual venía en el enlace. */
  ref?: unknown;
}

/** Bytes al azar donde iría el hash: ninguna contraseña los produce. */
export function noPassword(): StoredPassword {
  return {
    hash: crypto.getRandomValues(new Uint8Array(32)),
    salt: crypto.getRandomValues(new Uint8Array(16)),
    iterations: PBKDF2_ITERATIONS,
  };
}

/** Da de alta la cuenta. Null si el nombre ya está en uso. */
export async function insertUser(env: Env, user: NewUser) {
  // Un enlace de referido roto nunca puede impedir que alguien se registre.
  let referredBy: string | null = null;
  if (typeof user.ref === "string" && user.ref.trim()) {
    const inviter = await env.DB.prepare("SELECT id FROM users WHERE username_norm = ? AND deleted_at IS NULL")
      .bind(normalizeUsername(user.ref)).first<{ id: string }>();
    referredBy = inviter?.id ?? null;
  }

  const id = ulid();
  const now = Date.now();
  const username = user.username.normalize("NFKC").trim();
  const { hash, salt, iterations } = user.password ?? noPassword();
  try {
    await env.DB.prepare(
      `INSERT INTO users (id, username, username_norm, password_hash, password_salt, kdf_iterations,
                          created_at, last_seen_at, referred_by, email, google_sub, has_password)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      id, username, normalizeUsername(username), hash, salt, iterations, now, now, referredBy,
      user.email ?? null, user.googleSub ?? null, user.password ? 1 : 0,
    ).run();
  } catch (err) {
    // ux_users_norm es el árbitro: comprobar antes y luego insertar tiene carrera.
    if (String(err).includes("users.username_norm")) return null;
    throw err;
  }

  track(env, "user_register");
  if (referredBy) track(env, "referral_signup");
  return { id, username, hash };
}

export const isUniqueError = (err: unknown) => String(err).includes("UNIQUE");

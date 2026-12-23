import type { Env } from "../index";
import { sha256Hex } from "./http";

export type TokenPurpose = "confirm" | "reset" | "google";

const TTL_MS: Record<TokenPurpose, number> = {
  confirm: 24 * 60 * 60 * 1000,
  reset: 30 * 60 * 1000,
  google: 30 * 60 * 1000,
};

export interface AuthToken {
  id: string;
  user_id: string | null;
  email: string | null;
  google_sub: string | null;
}

/** Token opaco de 256 bits. En la base solo se guarda su sha256. */
export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Crea un permiso de un solo uso. El anterior del mismo tipo deja de servir. */
export async function issueToken(
  env: Env, purpose: TokenPurpose, data: { userId?: string; email?: string | null; googleSub?: string },
): Promise<string> {
  const token = newToken();
  const userId = data.userId ?? null;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_tokens WHERE purpose = ? AND (user_id = ? OR google_sub = ?)")
      .bind(purpose, userId, data.googleSub ?? null),
    env.DB.prepare(
      "INSERT INTO auth_tokens (id, purpose, user_id, email, google_sub, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(
      await sha256Hex(token), purpose, userId, data.email ?? null, data.googleSub ?? null,
      Date.now() + TTL_MS[purpose],
    ),
  ]);
  return token;
}

export async function findToken(env: Env, purpose: TokenPurpose, token: unknown): Promise<AuthToken | null> {
  if (typeof token !== "string" || token.length !== 43) return null;
  return env.DB.prepare(
    "SELECT id, user_id, email, google_sub FROM auth_tokens WHERE id = ? AND purpose = ? AND expires_at > ?",
  ).bind(await sha256Hex(token), purpose, Date.now()).first<AuthToken>();
}

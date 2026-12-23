import { findItem, isUnlocked, type StableStats } from "../../shared/stable";
import type { Env } from "../index";
import { fail, json, readBody } from "../lib/http";
import type { SessionUser } from "../lib/session";

const NEEDS_ACCOUNT = "El establo necesita una cuenta.";

const readStats = (env: Env, user: SessionUser) =>
  env.DB.prepare("SELECT races, wins, podiums, best_wpm FROM user_stats WHERE user_id = ?")
    .bind(user.id).first<StableStats>();

/** GET /api/stable — lo que llevas puesto y las cifras que desbloquean el resto. */
export async function getStable(env: Env, user: SessionUser | null) {
  if (!user) return fail(401, NEEDS_ACCOUNT);
  return json({ mount: user.mount, hat: user.hat, stats: (await readStats(env, user)) ?? {} });
}

/** POST /api/stable — se cambia de montura o sombrero. */
export async function saveStable(request: Request, env: Env, user: SessionUser | null) {
  if (!user) return fail(401, NEEDS_ACCOUNT);
  const body = (await readBody(request)) as { mount?: unknown; hat?: unknown };
  const mount = findItem("mount", body.mount ?? user.mount);
  const hat = findItem("hat", body.hat ?? user.hat);
  if (!mount || !hat) return fail(400, "Eso no está en el establo.");

  const stats = (await readStats(env, user)) ?? {};
  if (!isUnlocked(mount, stats) || !isUnlocked(hat, stats)) return fail(403, "Todavía no lo has ganado.");

  await env.DB.prepare("UPDATE users SET mount = ?, hat = ? WHERE id = ?")
    .bind(mount.id, hat.id, user.id).run();
  return json({ mount: mount.id, hat: hat.id });
}

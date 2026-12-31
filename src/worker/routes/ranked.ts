import { START_RATING } from "../../shared/elo";
import type { Env } from "../index";
import { ensureSeason, inheritRatings } from "../jobs/seasons";
import { refuseNewRoom } from "../lib/capacity";
import { fail, json } from "../lib/http";
import { track } from "../lib/metrics";
import type { SessionUser } from "../lib/session";

export const matchmaker = (env: Env) => env.MATCHMAKER.get(env.MATCHMAKER.idFromName("ranked:v1"));

/** El ranked exige cuenta: sin identidad estable no hay clasificación. */
const NEEDS_ACCOUNT = "El ranked necesita una cuenta.";

/** Entra en la cola con el rating de la temporada activa. */
export async function rankedQueue(env: Env, user: SessionUser | null) {
  if (!user) return fail(401, NEEDS_ACCOUNT);
  const full = await refuseNewRoom(env);
  if (full) return full;
  const season = await ensureSeason(env);
  await inheritRatings(env.DB, [user.id]);
  const row = await env.DB.prepare(
    "SELECT rating FROM elo_ratings WHERE season_id = ? AND user_id = ?",
  ).bind(season, user.id).first<{ rating: number }>();

  track(env, "ranked_queue", { labels: [user.username] });
  return json(await matchmaker(env).join(user.id, row?.rating ?? START_RATING, season));
}

export async function rankedStatus(env: Env, user: SessionUser | null) {
  if (!user) return fail(401, NEEDS_ACCOUNT);
  return json(await matchmaker(env).status(user.id));
}

export async function rankedLeave(env: Env, user: SessionUser | null) {
  if (!user) return fail(401, NEEDS_ACCOUNT);
  await matchmaker(env).leave(user.id);
  return json({ ok: true });
}

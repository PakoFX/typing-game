import { weakKeys, type KeyCount } from "../../shared/key-stats";
import type { Env } from "../index";
import { fail, json } from "../lib/http";
import type { SessionUser } from "../lib/session";

export async function practice(request: Request, env: Env, user: SessionUser | null) {
  if (!user) return fail(401, "Inicia sesión para practicar.");
  const params = new URL(request.url).searchParams;
  const lang = params.get("lang") === "en" ? "en" : "es";
  const { results } = await env.DB.prepare(
    "SELECT ch, hits, misses FROM key_stats WHERE user_id = ?",
  ).bind(user.id).all<KeyCount>();
  const weak = weakKeys(results);

  // SQLite solo convierte a minúsculas el ASCII. Quitamos ambas variantes
  // (también Ñ y vocales acentuadas) y medimos la proporción que se quitó.
  const keys = [...new Set(weak.flatMap(({ ch }) => [ch, ch.toUpperCase()]))];
  const stripped = keys.reduce(sql => `replace(${sql}, ?, '')`, "text");
  const order = keys.length ? `1.0 * length(${stripped}) / char_len,` : "";
  const { results: phrases } = await env.DB.prepare(
    `SELECT id, text FROM phrases
      WHERE active = 1 AND lang = ? AND char_len > 0
      ORDER BY id = ?, ${order} random() LIMIT 5`,
  ).bind(lang, params.get("exclude") ?? "", ...keys).all<{ id: string; text: string }>();
  if (!phrases.length) return fail(404, "No hay frases disponibles.");
  const pool = phrases.length > 1 ? phrases.filter(p => p.id !== params.get("exclude")) : phrases;
  return json({ weak, phrase: pool[Math.floor(Math.random() * pool.length)] });
}

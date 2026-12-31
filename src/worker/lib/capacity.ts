import { STALE_MS } from "../do/room/RoomDirectory";
import type { Env } from "../index";
import { fail } from "./http";

const DEFAULT_MAX_ONLINE = 500;

/**
 * Freno de seguridad: con demasiada gente conectada no se abren más salas, para que
 * las que ya corren sigan bien. Entrar o volver a una abierta sí se puede.
 * Null si todavía cabe. El tope se cambia en MAX_ONLINE, en wrangler.jsonc.
 */
export async function refuseNewRoom(env: Env): Promise<Response | null> {
  const max = Number(env.MAX_ONLINE) || DEFAULT_MAX_ONLINE;
  const row = await env.DB.prepare("SELECT COALESCE(SUM(people), 0) AS n FROM room_load WHERE updated_at > ?")
    .bind(Date.now() - STALE_MS).first<{ n: number }>();
  if ((row?.n ?? 0) < max) return null;
  console.warn("tope de gente conectada", row?.n);
  return fail(503, "Hay muchísima gente jugando ahora mismo. Entra a una sala ya abierta o inténtalo en unos minutos.", { reason: "server_full" });
}

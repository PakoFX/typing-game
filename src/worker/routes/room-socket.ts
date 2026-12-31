import type { Env } from "../index";
import { fail, isSameOrigin } from "../lib/http";
import { refuseNewRoom } from "../lib/capacity";
import { roomStub } from "../lib/rooms";
import { ensureGuestId, getSessionUser } from "../lib/session";
import { matchmaker } from "./ranked";

/**
 * La autenticación del WebSocket ocurre AQUÍ, no en el Durable Object.
 *
 * El navegador no puede poner cabeceras en `new WebSocket()`, así que la cookie
 * de sesión es la única credencial disponible, y solo viaja si el socket es del
 * mismo origen. Por eso todo vive en un Worker con assets.
 *
 * El DO se fía de las cabeceras X-* porque no es enrutable desde internet: solo
 * este Worker tiene el binding, y aquí se sobrescriben todas.
 */
export async function handleRoomSocket(request: Request, env: Env, ctx: ExecutionContext) {
  if (request.headers.get("upgrade") !== "websocket") return fail(426, "se_esperaba_websocket");

  // El upgrade no está protegido por SameSite como un fetch.
  if (!isSameOrigin(request)) return fail(403, "origen_no_valido");

  const url = new URL(request.url);
  const code = (url.searchParams.get("room") ?? "").toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return fail(400, "codigo_no_valido");
  url.searchParams.set("room", code);

  const user = await getSessionUser(env, request, ctx);
  const guest = user ? null : ensureGuestId(request);

  // Mirar no tiene caballo ni nombre: se resuelve antes que todo lo demás.
  const watch = url.searchParams.get("watch") === "1";

  // El cliente pide ranked, pero quien decide es el Matchmaker: solo entran los
  // que él emparejó en esta sala.
  const wantsRanked = url.searchParams.get("ranked") === "1";
  if (wantsRanked && watch) return fail(403, "no_se_puede_mirar");
  const ranked = wantsRanked && user ? await matchmaker(env).authorize(user.id, code) : null;
  if (wantsRanked && !ranked) return fail(403, "ranked_no_asignado");

  if (url.searchParams.get("create") === "1" && !ranked) {
    const full = await refuseNewRoom(env);
    if (full) return full;
  }

  const headers = new Headers(request.headers);
  headers.set("x-auth-user", user?.id ?? "");
  headers.set("x-auth-guest", guest?.id ?? "");
  // En ranked se juega con el nombre de la cuenta.
  headers.set("x-auth-name", (ranked ? null : url.searchParams.get("name")) || user?.username || "Jinete");
  headers.set("x-ranked", ranked ? JSON.stringify(ranked) : "");
  headers.set("x-daily", !ranked && url.searchParams.get("daily") === "1" ? "1" : "");
  headers.set("x-mount", user?.mount ?? "");
  headers.set("x-hat", user?.hat ?? "");
  headers.set("x-watch", watch ? "1" : "");

  const res = await roomStub(env, code, ranked !== null).fetch(new Request(url, { headers, method: request.method }));

  // Sin esta cookie, un invitado nuevo que se reconecta sería otro jugador.
  if (!res.webSocket || !guest?.setCookie) return res;
  return new Response(null, {
    status: 101,
    webSocket: res.webSocket,
    headers: { "set-cookie": guest.setCookie },
  });
}

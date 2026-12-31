import { MAX_PLAYERS } from "../../shared/constants";
import type { EnterRefusal, RoomAccess, RoomPhase, RoomSettings } from "../../shared/protocol";
import type { Env } from "../index";
import { STALE_MS } from "../do/room/RoomDirectory";
import { friendIdsSql } from "../lib/friends";
import { fail, json, readBody } from "../lib/http";
import { roomStub } from "../lib/rooms";
import { ensureGuestId, type SessionUser } from "../lib/session";
import { checkThrottle, clientIp, recordFailure } from "../lib/throttle";

export interface RoomRow {
  code: string;
  access: RoomAccess;
  host: string;
  people: number;
  bots: number;
  phase: RoomPhase;
  settings: string;
  /** Amigos tuyos que están dentro. */
  friends: string | null;
}

/** Salas que esta persona puede encontrar: las «solo amigos», si lo es de quien manda. */
export async function visibleRooms(env: Env, userId: string | null, now = Date.now()) {
  const { results } = await env.DB.prepare(
    `WITH mine AS (${friendIdsSql("?1")})
     SELECT r.code, r.access, r.host, r.people, r.bots, r.phase, r.settings,
            (SELECT json_group_array(u.username) FROM json_each(r.member_ids) m
               JOIN users u ON u.id = m.value WHERE m.value IN (SELECT * FROM mine)) AS friends
       FROM open_rooms r
      WHERE r.updated_at > ?2
        AND (r.access <> 'friends' OR r.host_id = ?1 OR r.host_id IN (SELECT * FROM mine))
      ORDER BY r.phase = 'lobby' AND r.people < ${MAX_PLAYERS} DESC, r.updated_at DESC
      LIMIT 50`,
  ).bind(userId, now - STALE_MS).all<RoomRow>();
  return results.map((r) => ({
    ...r,
    settings: JSON.parse(r.settings) as Pick<RoomSettings, "lang" | "category" | "difficulty" | "mode" | "powers">,
    friends: JSON.parse(r.friends ?? "[]") as string[],
    // En la sala un bot cede su lugar; en carrera no.
    joinable: r.people + (r.phase === "lobby" ? 0 : r.bots) < MAX_PLAYERS,
    racing: r.phase !== "lobby",
  }));
}

/** GET /api/rooms */
export async function listRooms(env: Env, user: SessionUser | null) {
  return json({ rooms: await visibleRooms(env, user?.id ?? null) });
}

const REFUSALS: Record<EnterRefusal, [number, string]> = {
  not_found: [404, "Esa sala no existe o ya se cerró."],
  password_required: [403, "Esta sala pide contraseña."],
  wrong_password: [403, "Contraseña incorrecta."],
  friends_only: [403, "Solo pueden entrar los amigos del anfitrión."],
  kicked: [403, "El anfitrión te sacó de esta sala."],
  racing: [409, "Esa carrera ya empezó y no admite a nadie más."],
  full: [409, "La sala está llena."],
};

/**
 * POST /api/rooms/enter — se pregunta antes de abrir el socket, porque el
 * navegador no deja leer por qué se rechazó uno. Es también donde se da la
 * contraseña: en la dirección del socket acabaría en los registros.
 */
export async function enterRoom(request: Request, env: Env, user: SessionUser | null) {
  const body = await readBody(request);
  const code = String(body.room ?? "").toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return fail(400, "El código de sala son 6 caracteres.");
  const password = typeof body.password === "string" ? body.password : null;

  const bucket = [`room:${code}:${await clientIp(request)}`];
  if (password !== null) {
    const { locked, retryAfterSeconds } = await checkThrottle(env, bucket);
    if (locked) return fail(429, `Demasiados intentos. Espera ${retryAfterSeconds} segundos.`);
  }

  const guest = user ? null : ensureGuestId(request);
  const who = { userId: user?.id ?? null, guestId: guest?.id ?? null };
  const refusal = await roomStub(env, code, false).enter(who, password, body.watch === true);
  if (refusal === "wrong_password") await recordFailure(env, bucket);
  // Si la sala se cerró sin poder avisar, quien la toca limpia la lista. Una recién
  // creada no corre riesgo: solo se borra lo que no se ha renovado hace un momento.
  if (refusal === "not_found") {
    await env.DB.prepare("DELETE FROM open_rooms WHERE code = ? AND updated_at < ?").bind(code, Date.now() - 10_000).run();
  }

  const res = refusal ? fail(REFUSALS[refusal][0], REFUSALS[refusal][1], { reason: refusal }) : json({ ok: true });
  // Al invitado se le reconoce por esta cookie al abrir el socket.
  if (guest?.setCookie) res.headers.append("set-cookie", guest.setCookie);
  return res;
}

import { normalizeUsername } from "../../shared/auth-validate";
import type { FriendTie } from "../../shared/protocol";
import type { Env } from "../index";
import { pairOf } from "../lib/friends";
import { fail, json, readBody } from "../lib/http";
import { roomStub } from "../lib/rooms";
import type { SessionUser } from "../lib/session";
import { visibleRooms } from "./rooms";

/** Tope de amigos y solicitudes juntos: nadie necesita más y evita el envío masivo. */
const MAX_LINKS = 200;

interface Person {
  id: string;
  username: string;
}

/** GET /api/friends — amigos, solicitudes y en qué sala visible está cada quien. */
export async function listFriends(env: Env, user: SessionUser) {
  const { results } = await env.DB.prepare(
    `SELECT u.username, f.requested_by = ?1 AS mine, f.accepted_at IS NOT NULL AS accepted
       FROM friendships f JOIN users u ON u.id = CASE WHEN f.low_id = ?1 THEN f.high_id ELSE f.low_id END
      WHERE ?1 IN (f.low_id, f.high_id) AND u.deleted_at IS NULL
      ORDER BY u.username_norm`,
  ).bind(user.id).all<{ username: string; mine: number; accepted: number }>();

  const accepted = results.filter((r) => r.accepted);
  const rooms = accepted.length ? await visibleRooms(env, user.id) : [];
  return json({
    friends: accepted.map(({ username }) => {
      const room = rooms.find((r) => r.friends.includes(username));
      return { username, room: room ? { code: room.code, access: room.access, joinable: room.joinable } : null };
    }),
    incoming: results.filter((r) => !r.accepted && !r.mine).map((r) => r.username),
    outgoing: results.filter((r) => !r.accepted && r.mine).map((r) => r.username),
  });
}

/** GET /api/friends/room?room=&ranked=1 — qué relación hay con cada lugar de la sala; sin relación no aparece. */
export async function friendsInRoom(url: URL, env: Env, user: SessionUser) {
  const code = url.searchParams.get("room") ?? "";
  if (!/^[A-Z0-9]{6}$/.test(code)) return fail(400, "El código de sala son 6 caracteres.");
  const people = await roomStub(env, code, url.searchParams.get("ranked") === "1").accountsBeside(user.id);
  const ties: Record<number, FriendTie> = {};
  if (people.length > 0) {
    const { results } = await env.DB.prepare(
      `SELECT CASE WHEN low_id = ?1 THEN high_id ELSE low_id END AS id, requested_by = ?1 AS mine, accepted_at IS NOT NULL AS accepted
         FROM friendships WHERE ?1 IN (low_id, high_id)`,
    ).bind(user.id).all<{ id: string; mine: number; accepted: number }>();
    for (const { slot, userId } of people) {
      const row = results.find((r) => r.id === userId);
      if (row) ties[slot] = row.accepted ? "friends" : row.mine ? "outgoing" : "incoming";
    }
  }
  return json({ ties });
}

async function findPerson(env: Env, user: SessionUser, body: Record<string, unknown>): Promise<Person | null> {
  // Desde la sala: el apodo puede no ser su usuario, así que se pregunta por el lugar.
  if (typeof body.room === "string" && /^[A-Z0-9]{6}$/.test(body.room) && Number.isSafeInteger(body.slot)) {
    const id = await roomStub(env, body.room, body.ranked === true).accountAt(user.id, body.slot as number);
    return id ? env.DB.prepare("SELECT id, username FROM users WHERE id = ? AND deleted_at IS NULL").bind(id).first<Person>() : null;
  }
  if (typeof body.username !== "string") return null;
  return env.DB.prepare("SELECT id, username FROM users WHERE username_norm = ? AND deleted_at IS NULL")
    .bind(normalizeUsername(body.username)).first<Person>();
}

/** POST /api/friends/add — pide amistad, o acepta si la otra persona ya la había pedido. */
export async function addFriend(request: Request, env: Env, user: SessionUser) {
  const person = await findPerson(env, user, await readBody(request));
  if (!person) return fail(404, "No encontramos a esa persona.");
  if (person.id === user.id) return fail(400, "Ese eres tú.");

  const [low, high] = pairOf(user.id, person.id);
  const row = await env.DB.prepare(
    `INSERT INTO friendships (low_id, high_id, requested_by, created_at)
     SELECT ?1, ?2, ?3, ?4
      WHERE EXISTS (SELECT 1 FROM friendships WHERE low_id = ?1 AND high_id = ?2)
         OR (SELECT COUNT(*) FROM friendships WHERE ?3 IN (low_id, high_id)) < ${MAX_LINKS}
     ON CONFLICT(low_id, high_id) DO UPDATE SET
       accepted_at = COALESCE(accepted_at, CASE WHEN requested_by <> ?3 THEN ?4 END)
     RETURNING accepted_at`,
  ).bind(low, high, user.id, Date.now()).first<{ accepted_at: number | null }>();
  if (!row) return fail(409, "Ya tienes demasiadas amistades y solicitudes. Quita alguna primero.");
  return json({ username: person.username, friends: row.accepted_at !== null });
}

/** POST /api/friends/remove — quita a un amigo, rechaza su solicitud o cancela la propia. */
export async function removeFriend(request: Request, env: Env, user: SessionUser) {
  const { username } = await readBody(request);
  const person = await findPerson(env, user, { username });
  if (!person) return fail(404, "No encontramos a esa persona.");
  await env.DB.prepare("DELETE FROM friendships WHERE low_id = ? AND high_id = ?")
    .bind(...pairOf(user.id, person.id)).run();
  return json({ ok: true });
}

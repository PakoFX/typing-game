import type { RoomState, Slot } from "./types";

/** Se renueva aunque nada cambie: una fila vieja es de una sala que ya no está. */
const REFRESH_MS = 10 * 60_000;
export const STALE_MS = 45 * 60_000;

/** Lo que la lista enseña de la sala, o null si no debe salir. */
export function listing(room: RoomState, slots: readonly Slot[]) {
  if (!room.roomCode || room.access === "code" || room.ranked || room.daily !== null) return null;
  const people = slots.filter((s) => s.bot === null && !s.gone && !s.left);
  const here = people.filter((s) => s.connected);
  const host = people.find((s) => s.isOwner);
  if (here.length === 0 || !host) return null;
  const { lang, category, difficulty, mode, powers } = room.settings;
  return {
    access: room.access, host: host.nickname, hostId: host.userId,
    people: people.length, bots: slots.filter((s) => s.bot !== null && !s.gone).length, phase: room.phase,
    settings: JSON.stringify({ lang, category, difficulty, mode, powers }),
    members: JSON.stringify(here.flatMap((s) => s.userId ?? [])),
  };
}

/** Mantiene en D1 la fila de esta sala y cuánta gente tiene. Escribe solo si cambió algo de lo que se enseña. */
export class RoomDirectory {
  private published: string | null = null;
  private at = 0;
  /** Una escritura tras otra: si se cruzaran, podría quedar la vieja. */
  private queue: Promise<void> = Promise.resolve();

  constructor(private db: D1Database) {}

  publish(room: RoomState, slots: readonly Slot[], code = room.roomCode): Promise<void> {
    const row = listing(room, slots);
    const people = slots.filter((s) => s.bot === null && s.connected && !s.gone).length;
    const next = JSON.stringify([row, people]);
    const now = Date.now();
    if (!code || (next === this.published && ((row === null && people === 0) || now - this.at < REFRESH_MS))) return this.queue;
    this.published = next;
    this.at = now;
    const statement = row === null
      ? this.db.prepare("DELETE FROM open_rooms WHERE code = ?").bind(code)
      : this.db.prepare(
          `INSERT OR REPLACE INTO open_rooms (code, access, host, host_id, people, bots, phase, settings, member_ids, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(code, row.access, row.host, row.hostId, row.people, row.bots, row.phase, row.settings, row.members, now);
    // Las de ranked viven aparte: su código podría coincidir con el de otra.
    const key = room.ranked ? `ranked:${code}` : code;
    const load = people === 0
      ? this.db.prepare("DELETE FROM room_load WHERE code = ?").bind(key)
      : this.db.prepare("INSERT OR REPLACE INTO room_load (code, people, updated_at) VALUES (?, ?, ?)").bind(key, people, now);
    this.queue = this.queue.then(async () => { await this.db.batch([statement, load]); }).catch((err) => {
      // La sala funciona igual sin salir en la lista; el próximo cambio lo reintenta.
      this.published = null;
      console.error("no se pudo actualizar la lista de salas", err);
    });
    return this.queue;
  }
}

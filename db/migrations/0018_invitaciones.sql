-- Quién tiene el juego abierto. Una fila por cuenta, que se renueva mientras juega.
CREATE TABLE presence (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  seen_at INTEGER NOT NULL,
  busy    INTEGER NOT NULL DEFAULT 0           -- 1: dentro de una sala
);

-- Invitaciones a una sala. Una por pareja: la nueva sustituye a la anterior.
CREATE TABLE room_invites (
  from_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  dismissed  INTEGER NOT NULL DEFAULT 0,       -- se conserva: frena volver a avisar enseguida
  PRIMARY KEY (from_id, to_id)
);
CREATE INDEX ix_room_invites_to ON room_invites(to_id, created_at);

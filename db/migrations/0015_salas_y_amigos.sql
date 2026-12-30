-- Salas que se pueden encontrar sin tener el código. Las escribe cada RaceRoom
-- cuando algo cambia; las que son «solo con código» nunca aparecen aquí.
CREATE TABLE open_rooms (
  code       TEXT PRIMARY KEY,
  access     TEXT NOT NULL CHECK (access IN ('public','password','friends')),
  host       TEXT NOT NULL,                    -- apodo de quien manda en la sala
  host_id    TEXT,                             -- NULL si es invitado
  people     INTEGER NOT NULL,
  bots       INTEGER NOT NULL,
  phase      TEXT NOT NULL,
  settings   TEXT NOT NULL,                    -- JSON con lo que se enseña en la lista
  member_ids TEXT NOT NULL,                    -- JSON: cuentas conectadas, para «tu amigo está aquí»
  updated_at INTEGER NOT NULL
);
CREATE INDEX ix_open_rooms_updated ON open_rooms(updated_at);

-- Una fila por pareja, con los ids en orden: así no puede haber dos solicitudes cruzadas.
CREATE TABLE friendships (
  low_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  high_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  accepted_at  INTEGER,                        -- NULL: solicitud sin contestar
  PRIMARY KEY (low_id, high_id),
  CHECK (low_id < high_id)
);
CREATE INDEX ix_friendships_high ON friendships(high_id);

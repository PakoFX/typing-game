-- Cada contrarreloj trae su identificador: si se pierde la respuesta y el
-- cliente reintenta, no se suma dos veces. Se borran al día siguiente.
CREATE TABLE solo_attempts (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX ix_solo_attempts_created ON solo_attempts(created_at);

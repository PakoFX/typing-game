-- Cuánta gente hay conectada en cada sala, salga o no en la lista. Sirve para no
-- abrir más salas cuando ya hay demasiada gente jugando.
CREATE TABLE room_load (
  code       TEXT PRIMARY KEY,
  people     INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID;

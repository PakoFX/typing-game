-- Pulsaciones por carácter esperado, acumuladas por jugador.
CREATE TABLE key_stats (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ch      TEXT NOT NULL,
  hits    INTEGER NOT NULL DEFAULT 0,
  misses  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, ch)
);

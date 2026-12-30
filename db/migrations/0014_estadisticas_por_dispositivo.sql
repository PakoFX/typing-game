-- Las cifras de user_stats, separadas por celular y computadora. Empieza en cero:
-- de las carreras anteriores no se guardó con qué se jugaron.
CREATE TABLE device_stats (
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device       TEXT NOT NULL CHECK (device IN ('phone','pc')),
  races        INTEGER NOT NULL DEFAULT 0,
  wins         INTEGER NOT NULL DEFAULT 0,
  podiums      INTEGER NOT NULL DEFAULT 0,
  best_wpm     REAL NOT NULL DEFAULT 0,
  sum_wpm      REAL NOT NULL DEFAULT 0,
  sum_accuracy REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, device)
);

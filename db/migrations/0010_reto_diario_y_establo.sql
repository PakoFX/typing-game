-- Reto del día: la misma frase para todos.
CREATE TABLE daily_challenges (
  day       TEXT PRIMARY KEY,                -- YYYY-MM-DD en hora del centro de México
  phrase_id TEXT NOT NULL REFERENCES phrases(id)
);

-- El mejor intento de cada quien. Lo mide el servidor: el reto se corre en una sala.
CREATE TABLE daily_results (
  day       TEXT NOT NULL REFERENCES daily_challenges(day) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  finish_ms INTEGER NOT NULL,
  wpm       REAL NOT NULL,
  accuracy  REAL NOT NULL,
  attempts  INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (day, user_id)
);
CREATE INDEX ix_daily_board ON daily_results(day, finish_ms);

-- Lo que cada quien lleva puesto. Los identificadores viven en src/shared/stable.ts.
ALTER TABLE users ADD COLUMN mount TEXT NOT NULL DEFAULT 'caballo';
ALTER TABLE users ADD COLUMN hat   TEXT NOT NULL DEFAULT 'ninguno';

-- Correo ya confirmado. Mientras no se confirma vive solo en auth_tokens, así
-- que nadie puede apartar el correo de otra persona.
ALTER TABLE users ADD COLUMN email TEXT;
-- Identificador estable de Google. El correo puede cambiar; esto no.
ALTER TABLE users ADD COLUMN google_sub TEXT;
-- 0 = entró con Google y nunca puso contraseña: password_hash son bytes al azar.
ALTER TABLE users ADD COLUMN has_password INTEGER NOT NULL DEFAULT 1;

CREATE UNIQUE INDEX ux_users_email  ON users(email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX ux_users_google ON users(google_sub) WHERE google_sub IS NOT NULL;

-- Permisos de un solo uso. Como en sessions, se guarda el hash y no el token.
CREATE TABLE auth_tokens (
  id         TEXT PRIMARY KEY,
  purpose    TEXT NOT NULL CHECK (purpose IN ('confirm','reset','google')),
  user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,   -- NULL: alta con Google a medias
  email      TEXT,
  google_sub TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX ix_auth_tokens_user    ON auth_tokens(user_id);
CREATE INDEX ix_auth_tokens_expires ON auth_tokens(expires_at);

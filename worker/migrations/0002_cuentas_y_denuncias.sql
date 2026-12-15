-- Verificación de email, aceptación de términos, baja de cuentas, links por email y denuncias/consultas.
ALTER TABLE users ADD COLUMN email_verified_at INTEGER;
ALTER TABLE users ADD COLUMN terms_version TEXT;
ALTER TABLE users ADD COLUMN terms_accepted_at INTEGER;
ALTER TABLE users ADD COLUMN deleted_at INTEGER;

-- Links de un solo uso: recuperar contraseña y verificar email. Se guarda solo el hash.
CREATE TABLE tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('reset','verify')),
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX tokens_user ON tokens(user_id, kind);

-- Denuncias de publicaciones y consultas del formulario de contacto.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('denuncia','consulta')),
  item_id TEXT REFERENCES items(id),
  user_id TEXT REFERENCES users(id),
  name TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'abierta' CHECK (status IN ('abierta','resuelta','descartada')),
  created_at INTEGER NOT NULL
);
CREATE INDEX reports_status ON reports(status, created_at);
CREATE UNIQUE INDEX reports_once ON reports(item_id, user_id) WHERE kind = 'denuncia';

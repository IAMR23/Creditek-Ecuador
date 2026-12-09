BEGIN;

CREATE TABLE IF NOT EXISTS uphone_usuario_asignaciones (
  id SERIAL PRIMARY KEY,
  "usuarioUphone" VARCHAR(100) NOT NULL,
  "usuarioId" INTEGER NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL,
  "agenciaUphone" VARCHAR(80) NOT NULL,
  canal VARCHAR(30) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uphone_usuario_asignaciones_clave_uidx
  ON uphone_usuario_asignaciones (UPPER(BTRIM("usuarioUphone")));
CREATE INDEX IF NOT EXISTS uphone_usuario_asignaciones_usuario_idx
  ON uphone_usuario_asignaciones ("usuarioId");

COMMIT;

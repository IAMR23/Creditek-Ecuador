-- Verificacion previa
SELECT to_regclass('public.fichas_ingreso_usuarios') AS tabla_existente;

CREATE TABLE IF NOT EXISTS fichas_ingreso_usuarios (
  id SERIAL PRIMARY KEY,
  "usuarioId" INTEGER NOT NULL UNIQUE REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE CASCADE,
  datos JSONB NOT NULL DEFAULT '{}'::jsonb,
  "fotoCroquis" VARCHAR(500) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS fichas_ingreso_usuarios_updated_at_idx
  ON fichas_ingreso_usuarios ("updatedAt" DESC);

-- Verificacion final
SELECT "usuarioId", "updatedAt" FROM fichas_ingreso_usuarios ORDER BY "updatedAt" DESC LIMIT 10;

CREATE TABLE IF NOT EXISTS tiktok_listas (
  id BIGSERIAL PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  "creadoPorId" INTEGER NOT NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "usuarioAgenciaId" INTEGER NOT NULL REFERENCES usuario_agencia(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS tiktok_listas_creado_por_fecha_idx
  ON tiktok_listas ("creadoPorId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS tiktok_clientes (
  id BIGSERIAL PRIMARY KEY,
  "listaId" BIGINT NOT NULL REFERENCES tiktok_listas(id) ON UPDATE CASCADE ON DELETE CASCADE,
  telefono VARCHAR(10) NOT NULL,
  cedula VARCHAR(10),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tiktok_clientes_telefono_formato_chk CHECK (telefono ~ '^09[0-9]{8}$'),
  CONSTRAINT tiktok_clientes_cedula_formato_chk CHECK (cedula IS NULL OR cedula ~ '^[0-9]{10}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS tiktok_clientes_lista_telefono_unique
  ON tiktok_clientes ("listaId", telefono);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tiktok_clientes_telefono_formato_chk') THEN
    ALTER TABLE tiktok_clientes
      ADD CONSTRAINT tiktok_clientes_telefono_formato_chk CHECK (telefono ~ '^09[0-9]{8}$') NOT VALID;
    ALTER TABLE tiktok_clientes VALIDATE CONSTRAINT tiktok_clientes_telefono_formato_chk;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tiktok_clientes_cedula_formato_chk') THEN
    ALTER TABLE tiktok_clientes
      ADD CONSTRAINT tiktok_clientes_cedula_formato_chk CHECK (cedula IS NULL OR cedula ~ '^[0-9]{10}$') NOT VALID;
    ALTER TABLE tiktok_clientes VALIDATE CONSTRAINT tiktok_clientes_cedula_formato_chk;
  END IF;
END $$;

-- Verificacion segura posterior a la migracion:
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public' AND table_name IN ('tiktok_listas', 'tiktok_clientes');
-- SELECT COUNT(*) AS filas_invalidas FROM tiktok_clientes
-- WHERE telefono !~ '^09[0-9]{8}$' OR (cedula IS NOT NULL AND cedula !~ '^[0-9]{10}$');

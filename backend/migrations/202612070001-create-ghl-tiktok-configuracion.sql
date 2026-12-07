CREATE TABLE IF NOT EXISTS ghl_tiktok_configuracion (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  activo BOOLEAN NOT NULL DEFAULT FALSE,
  "mensajeIds" INTEGER[] NOT NULL DEFAULT '{}',
  "instanceIndexes" INTEGER[] NOT NULL DEFAULT '{}',
  "batchSize" INTEGER NOT NULL DEFAULT 3 CHECK ("batchSize" BETWEEN 1 AND 20),
  "intervalMinutes" INTEGER NOT NULL DEFAULT 5 CHECK ("intervalMinutes" BETWEEN 1 AND 1440),
  "actualizadoPorId" INTEGER NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE ghl_tiktok_configuracion
  ALTER COLUMN "createdAt" SET DEFAULT NOW(),
  ALTER COLUMN "updatedAt" SET DEFAULT NOW();

INSERT INTO ghl_tiktok_configuracion (id, "createdAt", "updatedAt")
VALUES (1, NOW(), NOW())
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS ghl_clientes_piso_configuracion (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  activo BOOLEAN NOT NULL DEFAULT FALSE,
  "horaEnvio" VARCHAR(5) NOT NULL DEFAULT '09:00',
  "mensajeIds" INTEGER[] NOT NULL DEFAULT '{}',
  "instanceIndexes" INTEGER[] NOT NULL DEFAULT '{}',
  "batchSize" INTEGER NOT NULL DEFAULT 3,
  "intervalMinutes" INTEGER NOT NULL DEFAULT 5,
  "actualizadoPorId" INTEGER NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ghl_clientes_piso_lotes (
  id BIGSERIAL PRIMARY KEY,
  "fechaOrigen" DATE NOT NULL UNIQUE,
  estado VARCHAR(30) NOT NULL DEFAULT 'preparing',
  "ejecucionId" BIGINT NULL REFERENCES ghl_difusion_ejecuciones(id) ON UPDATE CASCADE ON DELETE SET NULL,
  total INTEGER NOT NULL DEFAULT 0,
  pendientes INTEGER NOT NULL DEFAULT 0,
  excluidos INTEGER NOT NULL DEFAULT 0,
  errores INTEGER NOT NULL DEFAULT 0,
  error TEXT NULL,
  "preparadoAt" TIMESTAMPTZ NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ghl_clientes_piso_detalles (
  id BIGSERIAL PRIMARY KEY,
  "loteId" BIGINT NOT NULL REFERENCES ghl_clientes_piso_lotes(id) ON UPDATE CASCADE ON DELETE CASCADE,
  "solicitudId" BIGINT NULL REFERENCES uphone_solicitudes(id) ON UPDATE CASCADE ON DELETE SET NULL,
  "dedupeKey" VARCHAR(180) NOT NULL,
  cedula VARCHAR(30) NULL,
  agencia VARCHAR(180) NULL,
  cliente VARCHAR(220) NULL,
  telefono VARCHAR(20) NULL,
  "contactId" VARCHAR(100) NULL,
  "instanceIndex" INTEGER NULL,
  "syncStatus" VARCHAR(30) NOT NULL DEFAULT 'pending',
  estado VARCHAR(30) NOT NULL DEFAULT 'pending',
  motivo TEXT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE ("loteId", "dedupeKey")
);

CREATE INDEX IF NOT EXISTS ghl_clientes_piso_lotes_estado_fecha_idx
  ON ghl_clientes_piso_lotes (estado, "fechaOrigen");
CREATE INDEX IF NOT EXISTS ghl_clientes_piso_detalles_lote_estado_idx
  ON ghl_clientes_piso_detalles ("loteId", estado);
CREATE INDEX IF NOT EXISTS ghl_clientes_piso_detalles_contacto_idx
  ON ghl_clientes_piso_detalles ("contactId");

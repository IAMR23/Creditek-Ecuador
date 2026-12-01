CREATE TABLE IF NOT EXISTS ghl_clientes_piso_mensajes (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(120) NOT NULL,
  contenido TEXT NOT NULL,
  "creadoPorId" INTEGER NOT NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "actualizadoPorId" INTEGER NOT NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS ghl_clientes_piso_mensajes_nombre_unique
  ON ghl_clientes_piso_mensajes (LOWER(BTRIM(nombre)));

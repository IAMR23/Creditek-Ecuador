BEGIN;

SELECT to_regclass('public.usuarios') AS usuarios,
       to_regclass('public.agencias') AS agencias,
       to_regclass('public.gastos_vendedores') AS gastos_vendedores;

CREATE TABLE IF NOT EXISTS gastos_vendedores (
  id SERIAL PRIMARY KEY,
  "vendedorId" INTEGER NOT NULL REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "agenciaId" INTEGER REFERENCES agencias(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  producto VARCHAR(200) NOT NULL,
  valor NUMERIC(12,2) NOT NULL,
  evidencia VARCHAR(500) NOT NULL,
  documento VARCHAR(100) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'gastos_vendedores_valor_chk'
      AND conrelid = 'gastos_vendedores'::regclass
  ) THEN
    ALTER TABLE gastos_vendedores
      ADD CONSTRAINT gastos_vendedores_valor_chk
      CHECK (valor > 0 AND valor < 10000000000);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS gastos_vendedores_created_at_idx
  ON gastos_vendedores ("createdAt" DESC);
CREATE INDEX IF NOT EXISTS gastos_vendedores_vendedor_created_at_idx
  ON gastos_vendedores ("vendedorId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS gastos_vendedores_agencia_idx
  ON gastos_vendedores ("agenciaId");

COMMIT;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'gastos_vendedores'
ORDER BY ordinal_position;

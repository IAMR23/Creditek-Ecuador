BEGIN;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'gastos_vendedores'
  AND column_name = 'fechaGasto';

ALTER TABLE IF EXISTS public.gastos_vendedores
  ADD COLUMN IF NOT EXISTS "fechaGasto" DATE;

UPDATE public.gastos_vendedores
SET "fechaGasto" = ("createdAt" AT TIME ZONE 'America/Guayaquil')::date
WHERE "fechaGasto" IS NULL;

ALTER TABLE IF EXISTS public.gastos_vendedores
  ALTER COLUMN "fechaGasto" SET NOT NULL;

CREATE INDEX IF NOT EXISTS gastos_vendedores_fecha_gasto_idx
  ON public.gastos_vendedores ("fechaGasto" DESC);

COMMIT;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'gastos_vendedores'
  AND column_name = 'fechaGasto';

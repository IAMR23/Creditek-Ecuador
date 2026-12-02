BEGIN;

-- Verificacion previa.
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'roles_creditek_ajustes'
  AND column_name = 'estadoNomina';

ALTER TABLE public.roles_creditek_ajustes
  ADD COLUMN IF NOT EXISTS "estadoNomina" VARCHAR(24)
    NOT NULL DEFAULT 'NOMINA';

UPDATE public.roles_creditek_ajustes
SET "estadoNomina" = 'NOMINA'
WHERE "estadoNomina" IS NULL
   OR "estadoNomina" NOT IN ('NOMINA', 'PENDIENTE_PAGO', 'OCULTO');

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'roles_creditek_ajustes_estado_nomina_check'
  ) THEN
    ALTER TABLE public.roles_creditek_ajustes
      ADD CONSTRAINT roles_creditek_ajustes_estado_nomina_check
      CHECK ("estadoNomina" IN ('NOMINA', 'PENDIENTE_PAGO', 'OCULTO'));
  END IF;
END $$;

-- Verificacion final.
SELECT "estadoNomina", COUNT(*) AS total
FROM public.roles_creditek_ajustes
GROUP BY "estadoNomina"
ORDER BY "estadoNomina";

COMMIT;

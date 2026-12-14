BEGIN;

DO $$
BEGIN
  IF to_regclass('public.gastos_vendedores') IS NOT NULL THEN
    ALTER TABLE public.gastos_vendedores
      ALTER COLUMN "agenciaId" DROP NOT NULL;
  END IF;
END $$;

COMMIT;

SELECT column_name, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'gastos_vendedores'
  AND column_name IN ('vendedorId', 'agenciaId')
ORDER BY column_name;

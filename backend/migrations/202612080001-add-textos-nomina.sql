-- Verificación previa: confirma si las columnas ya existen.
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'roles_creditek_ajustes'
  AND column_name = 'novedadTexto'
ORDER BY column_name;

-- Cambio compatible con registros históricos y seguro para reejecución.
ALTER TABLE roles_creditek_ajustes
  ADD COLUMN IF NOT EXISTS "novedadTexto" TEXT NOT NULL DEFAULT '';

-- Verificación posterior.
SELECT
  COUNT(*) AS total_registros,
  COUNT(*) FILTER (WHERE "novedadTexto" IS NULL) AS novedades_nulas
FROM roles_creditek_ajustes;

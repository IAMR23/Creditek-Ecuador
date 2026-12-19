-- Verificación previa: mostrar los equipos actualmente guardados.
SELECT "equipoCopa", COUNT(*) AS vendedores
FROM copa_creditek_vendedores_configuracion
GROUP BY "equipoCopa"
ORDER BY "equipoCopa" NULLS FIRST;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM copa_creditek_vendedores_configuracion
    WHERE "equipoCopa" IS NOT NULL
      AND "equipoCopa" NOT IN (
        'Martha Bucaram',
        'Martha Bucaram 2',
        'Caupicho',
        'Nueva Aurora',
        'Sangolquí'
      )
  ) THEN
    RAISE EXCEPTION
      'Existen equipos Copa no reconocidos. Revise los datos antes de cambiar la restricción.';
  END IF;
END $$;

BEGIN;

ALTER TABLE copa_creditek_vendedores_configuracion
  DROP CONSTRAINT IF EXISTS copa_creditek_vendedores_equipo_chk;

ALTER TABLE copa_creditek_vendedores_configuracion
  ADD CONSTRAINT copa_creditek_vendedores_equipo_chk CHECK (
    "equipoCopa" IS NULL OR "equipoCopa" IN (
      'Martha Bucaram',
      'Martha Bucaram 2',
      'Caupicho',
      'Nueva Aurora',
      'Sangolquí'
    )
  );

COMMIT;

-- Verificación posterior: confirmar la definición y los valores existentes.
SELECT pg_get_constraintdef(oid) AS definicion
FROM pg_constraint
WHERE conname = 'copa_creditek_vendedores_equipo_chk';

SELECT "equipoCopa", COUNT(*) AS vendedores
FROM copa_creditek_vendedores_configuracion
GROUP BY "equipoCopa"
ORDER BY "equipoCopa" NULLS FIRST;

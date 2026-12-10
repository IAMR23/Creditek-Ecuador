BEGIN;

-- Verificacion previa de la restriccion y de los valores almacenados.
SELECT conname, pg_get_constraintdef(oid) AS definicion
FROM pg_constraint
WHERE conname = 'facturas_categoria_check'
  AND conrelid = 'public.facturas'::regclass;

SELECT categoria, COUNT(*) AS total
FROM public.facturas
GROUP BY categoria
ORDER BY categoria NULLS FIRST;

DO $$
DECLARE
  definicion_actual TEXT;
BEGIN
  SELECT pg_get_constraintdef(oid)
  INTO definicion_actual
  FROM pg_constraint
  WHERE conname = 'facturas_categoria_check'
    AND conrelid = 'public.facturas'::regclass;

  IF definicion_actual IS NULL
    OR POSITION('PAPELERIA' IN definicion_actual) = 0
    OR POSITION('VARIOS' IN definicion_actual) = 0
  THEN
    IF definicion_actual IS NOT NULL THEN
      ALTER TABLE public.facturas
        DROP CONSTRAINT facturas_categoria_check;
    END IF;

    ALTER TABLE public.facturas
      ADD CONSTRAINT facturas_categoria_check
      CHECK (categoria IS NULL OR categoria IN (
        'INDRIVE',
        'ENVIO_MERCADERIA',
        'PEAJE',
        'GASOLINA',
        'COMIDA',
        'MANTENIMIENTO_REPUESTOS',
        'PAPELERIA',
        'VARIOS'
      ));
  END IF;
END $$;

-- Verificacion final: la definicion debe incluir PAPELERIA y VARIOS.
SELECT conname, pg_get_constraintdef(oid) AS definicion
FROM pg_constraint
WHERE conname = 'facturas_categoria_check'
  AND conrelid = 'public.facturas'::regclass;

SELECT categoria, COUNT(*) AS total
FROM public.facturas
GROUP BY categoria
ORDER BY categoria NULLS FIRST;

COMMIT;

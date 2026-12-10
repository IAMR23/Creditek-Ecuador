BEGIN;

-- Verificacion previa.
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'facturas'
  AND column_name = 'categoria';

ALTER TABLE public.facturas
  ADD COLUMN IF NOT EXISTS categoria VARCHAR(40);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'facturas_categoria_check'
      AND conrelid = 'public.facturas'::regclass
  ) THEN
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

CREATE INDEX IF NOT EXISTS facturas_categoria_idx
  ON public.facturas (categoria);

-- Verificacion final. Los registros historicos pueden permanecer sin categoria.
SELECT categoria, COUNT(*) AS total
FROM public.facturas
GROUP BY categoria
ORDER BY categoria NULLS FIRST;

COMMIT;

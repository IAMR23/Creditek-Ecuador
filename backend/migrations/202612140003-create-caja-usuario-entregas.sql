BEGIN;

CREATE TABLE IF NOT EXISTS public.caja_usuario_entregas (
  id SERIAL PRIMARY KEY,
  "usuarioId" INTEGER NOT NULL REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "valorInicial" NUMERIC(12,2) NOT NULL,
  "fechaRecepcion" DATE NOT NULL,
  "creadoPorId" INTEGER NOT NULL REFERENCES public.usuarios(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'caja_usuario_entregas_valor_chk'
      AND conrelid = 'public.caja_usuario_entregas'::regclass
  ) THEN
    ALTER TABLE public.caja_usuario_entregas
      ADD CONSTRAINT caja_usuario_entregas_valor_chk
      CHECK ("valorInicial" > 0 AND "valorInicial" < 10000000000);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS caja_usuario_entregas_usuario_fecha_idx
  ON public.caja_usuario_entregas ("usuarioId", "fechaRecepcion" DESC);
CREATE INDEX IF NOT EXISTS caja_usuario_entregas_fecha_idx
  ON public.caja_usuario_entregas ("fechaRecepcion" DESC);

COMMIT;

SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'caja_usuario_entregas'
ORDER BY ordinal_position;

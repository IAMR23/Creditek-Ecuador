BEGIN;

CREATE TABLE IF NOT EXISTS public.facturas_caja_entregas (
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
    WHERE conname = 'facturas_caja_entregas_valor_chk'
      AND conrelid = 'public.facturas_caja_entregas'::regclass
  ) THEN
    ALTER TABLE public.facturas_caja_entregas
      ADD CONSTRAINT facturas_caja_entregas_valor_chk
      CHECK ("valorInicial" > 0 AND "valorInicial" < 10000000000);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS facturas_caja_entregas_usuario_fecha_idx
  ON public.facturas_caja_entregas ("usuarioId", "fechaRecepcion" DESC);
CREATE INDEX IF NOT EXISTS facturas_caja_entregas_fecha_idx
  ON public.facturas_caja_entregas ("fechaRecepcion" DESC);

COMMIT;

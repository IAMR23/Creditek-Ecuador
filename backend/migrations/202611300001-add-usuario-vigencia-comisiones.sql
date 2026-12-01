-- Verificación previa. Los registros existentes continúan como reglas generales.
SELECT COUNT(*) AS reglas_existentes
FROM comisiones_configuracion;

ALTER TABLE comisiones_configuracion
  ADD COLUMN IF NOT EXISTS "usuarioId" INTEGER NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'comisiones_configuracion_usuario_fk'
  ) THEN
    ALTER TABLE comisiones_configuracion
      ADD CONSTRAINT comisiones_configuracion_usuario_fk
      FOREIGN KEY ("usuarioId") REFERENCES usuarios(id)
      ON UPDATE CASCADE ON DELETE RESTRICT;
  END IF;
END $$;

-- Compatibilidad con una versión previa de esta migración que incluía vigencia.
-- Las columnas antiguas, si existen, se conservan para no destruir datos, pero
-- dejan de condicionar la creación o el cálculo de comisiones particulares.
ALTER TABLE comisiones_configuracion
  DROP CONSTRAINT IF EXISTS comisiones_configuracion_vigencia_valida;

DROP INDEX IF EXISTS comisiones_config_unique;
DROP INDEX IF EXISTS comisiones_config_particular_unique;
DROP INDEX IF EXISTS comisiones_config_usuario_vigencia_idx;

CREATE UNIQUE INDEX IF NOT EXISTS comisiones_config_general_unique
  ON comisiones_configuracion (
    grupo,
    periodo,
    subgrupo,
    "unidadesVendidas",
    orden
  )
  WHERE "usuarioId" IS NULL;

CREATE INDEX IF NOT EXISTS comisiones_config_particular_active_idx
  ON comisiones_configuracion (
    "usuarioId",
    "rolPagoId",
    periodo,
    COALESCE("unidadesVendidas", '')
  )
  WHERE "usuarioId" IS NOT NULL AND activo = TRUE;

CREATE INDEX IF NOT EXISTS comisiones_config_usuario_idx
  ON comisiones_configuracion ("usuarioId", "rolPagoId", periodo, activo)
  WHERE "usuarioId" IS NOT NULL;

-- Verificación posterior: ninguna fila histórica se vuelve particular.
SELECT
  COUNT(*) FILTER (WHERE "usuarioId" IS NULL) AS reglas_generales,
  COUNT(*) FILTER (WHERE "usuarioId" IS NOT NULL) AS reglas_particulares
FROM comisiones_configuracion;

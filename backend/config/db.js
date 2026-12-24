const fs = require("fs");
const path = require("path");
const { Sequelize } = require("sequelize");

const DB_NAME = process.env.DB_NAME || "CREDITEK";
const DB_USER = process.env.DB_USER || "postgres";
const DB_PASS = process.env.DB_PASS || "Creditk2025@.";
const DB_HOST = process.env.DB_HOST || "localhost";
const DB_PORT = process.env.DB_PORT || 5432;

const sequelize = new Sequelize(DB_NAME, DB_USER, DB_PASS, {
  host: DB_HOST,
  port: DB_PORT,
  dialect: "postgres",
  logging: false,
  timezone: "-05:00",
  dialectOptions: {
    useUTC: false,
  },
});

const addColumnIfMissing = async (
  queryInterface,
  tableName,
  columnName,
  definition
) => {
  const columns = await queryInterface.describeTable(tableName);

  if (!columns[columnName]) {
    await queryInterface.addColumn(tableName, columnName, definition);
  }
};

const ensureEntregaTipoSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("entregas")) return;

  await addColumnIfMissing(queryInterface, "entregas", "tipoEntrega", {
    type: Sequelize.STRING(20),
    allowNull: true,
  });

  await sequelize.query(`
    UPDATE entregas
    SET "tipoEntrega" = 'Entrega'
    WHERE "tipoEntrega" IS NULL;

    ALTER TABLE entregas
      ALTER COLUMN "tipoEntrega" SET DEFAULT 'Entrega',
      ALTER COLUMN "tipoEntrega" SET NOT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'entregas_tipo_entrega_check'
          AND conrelid = 'entregas'::regclass
      ) THEN
        ALTER TABLE entregas
          ADD CONSTRAINT entregas_tipo_entrega_check
          CHECK ("tipoEntrega" IN ('Entrega', 'Envio'));
      END IF;
    END $$;
  `);
};

const ensureEntregaOperacionSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();

  if (tables.includes("entregas")) {
    await addColumnIfMissing(queryInterface, "entregas", "version", {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });
  }

  if (tables.includes("usuario_agencia_entrega")) {
    await addColumnIfMissing(
      queryInterface,
      "usuario_agencia_entrega",
      "fecha_desasignacion",
      {
        type: Sequelize.DATE,
        allowNull: true,
      },
    );
  }
};

const ensureGhlRepartoExecutionControlSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("ghl_reparto_ejecuciones")) return;

  // Cada ALTER TYPE se ejecuta por separado para que PostgreSQL confirme el
  // nuevo valor ENUM antes de utilizarlo en el indice parcial.
  for (const value of [
    "pause_requested",
    "paused",
    "cancel_requested",
    "cancelled",
    "interrupted",
  ]) {
    await sequelize.query(
      `ALTER TYPE enum_ghl_reparto_ejecuciones_estado ADD VALUE IF NOT EXISTS '${value}'`,
    );
  }

  await sequelize.query(`
    ALTER TABLE ghl_reparto_ejecuciones
      ADD COLUMN IF NOT EXISTS "pauseRequestedAt" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "pausedAt" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "resumedAt" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "cancelRequestedAt" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "heartbeatAt" TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS "processedCount" INTEGER NOT NULL DEFAULT 0;
  `);

  if (tables.includes("ghl_reparto_ejecucion_detalles")) {
    for (const value of ["pending", "cancelled"]) {
      await sequelize.query(
        `ALTER TYPE enum_ghl_reparto_ejecucion_detalles_estado ADD VALUE IF NOT EXISTS '${value}'`,
      );
    }
    await sequelize.query(`
      ALTER TABLE ghl_reparto_ejecucion_detalles
        ADD COLUMN IF NOT EXISTS retryable BOOLEAN NOT NULL DEFAULT TRUE,
        ADD COLUMN IF NOT EXISTS "attemptCount" INTEGER NOT NULL DEFAULT 0;
    `);
  }

  await sequelize.query(`DROP INDEX IF EXISTS ghl_reparto_ejecucion_activa_unique;`);
  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS ghl_reparto_ejecucion_activa_unique
    ON ghl_reparto_ejecuciones ("configuracionId")
    WHERE estado IN ('running', 'pause_requested', 'paused', 'cancel_requested');
  `);
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS ghl_reparto_ejecucion_heartbeat_idx
    ON ghl_reparto_ejecuciones (estado, "heartbeatAt");
  `);
};

const ensureGhlAdvisorAvailabilitySchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();

  if (tables.includes("ghl_reparto_configuraciones")) {
    await sequelize.query(`
      ALTER TYPE enum_ghl_reparto_configuraciones_modo
        ADD VALUE IF NOT EXISTS 'refresh_non_management';
    `);
    await sequelize.query(`
      ALTER TABLE ghl_reparto_configuraciones
        ADD COLUMN IF NOT EXISTS "intervaloMinutos" INTEGER NOT NULL DEFAULT 1;
    `);
  }

  if (tables.includes("ghl_reparto_ejecucion_detalles")) {
    await sequelize.query(`
      ALTER TABLE ghl_reparto_ejecucion_detalles
        ADD COLUMN IF NOT EXISTS "assignedAt" TIMESTAMPTZ;
    `);
    await sequelize.query(`
      UPDATE ghl_reparto_ejecucion_detalles
      SET "assignedAt" = COALESCE("assignedAt", "updatedAt")
      WHERE estado = 'assigned' AND "assignedAt" IS NULL;
    `);
  }
};

const ensureGhlRepartoCapacitySchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();

  if (tables.includes("ghl_reparto_configuraciones")) {
    await sequelize.query(`
      ALTER TABLE ghl_reparto_configuraciones
        ADD COLUMN IF NOT EXISTS "maxPendientesPorAsesor" INTEGER;
      ALTER TABLE ghl_reparto_configuraciones
        ALTER COLUMN "maxPendientesPorAsesor" SET DEFAULT 10;
      UPDATE ghl_reparto_configuraciones
      SET "maxPendientesPorAsesor" = 10
      WHERE "maxPendientesPorAsesor" IS NULL
         OR "maxPendientesPorAsesor" NOT BETWEEN 1 AND 1000;
      ALTER TABLE ghl_reparto_configuraciones
        ALTER COLUMN "maxPendientesPorAsesor" SET NOT NULL;
    `);
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'ghl_reparto_config_max_pendientes_check'
            AND conrelid = 'ghl_reparto_configuraciones'::regclass
        ) THEN
          ALTER TABLE ghl_reparto_configuraciones
            ADD CONSTRAINT ghl_reparto_config_max_pendientes_check
            CHECK ("maxPendientesPorAsesor" BETWEEN 1 AND 1000);
        END IF;
      END $$;
    `);
  }

  if (tables.includes("ghl_reparto_ejecuciones")) {
    await sequelize.query(`
      ALTER TABLE ghl_reparto_ejecuciones
        ADD COLUMN IF NOT EXISTS "totalPlanificadas" INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "totalOmitidasCambioEtapa" INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "totalOmitidasAsesorPausado" INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "totalOmitidasPropietarioCambiado" INTEGER NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "totalPendientesCapacidad" INTEGER NOT NULL DEFAULT 0;
    `);
  }
};

const ensureGhlRefreshExcludedStagesSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("ghl_reparto_configuraciones")) return;
  await sequelize.query(`
    ALTER TABLE ghl_reparto_configuraciones
      ADD COLUMN IF NOT EXISTS "stageIds" VARCHAR(100)[],
      ADD COLUMN IF NOT EXISTS "stageNombres" VARCHAR(200)[];
    UPDATE ghl_reparto_configuraciones
    SET "stageIds" = ARRAY["stageId"]::VARCHAR(100)[],
        "stageNombres" = ARRAY["stageNombre"]::VARCHAR(200)[]
    WHERE "stageIds" IS NULL OR cardinality("stageIds") = 0
       OR "stageNombres" IS NULL OR cardinality("stageNombres") = 0;
    ALTER TABLE ghl_reparto_configuraciones
      ALTER COLUMN "stageIds" SET DEFAULT ARRAY[]::VARCHAR(100)[],
      ALTER COLUMN "stageIds" SET NOT NULL,
      ALTER COLUMN "stageNombres" SET DEFAULT ARRAY[]::VARCHAR(200)[],
      ALTER COLUMN "stageNombres" SET NOT NULL;
  `);
  await sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'ghl_reparto_config_stage_arrays_check'
          AND conrelid = 'ghl_reparto_configuraciones'::regclass
      ) THEN
        ALTER TABLE ghl_reparto_configuraciones
          ADD CONSTRAINT ghl_reparto_config_stage_arrays_check
          CHECK (
            cardinality("stageIds") > 0
            AND cardinality("stageIds") = cardinality("stageNombres")
          );
      END IF;
    END $$;
  `);
};

const ensureGhlFlowScheduleSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("ghl_reparto_tiempo_real_configuraciones")) return;

  await sequelize.query(`
    ALTER TABLE ghl_reparto_tiempo_real_configuraciones
      ADD COLUMN IF NOT EXISTS "horaInicioPlay" VARCHAR(5) NOT NULL DEFAULT '00:00',
      ADD COLUMN IF NOT EXISTS "horaPausaAutomatica" VARCHAR(5) NOT NULL DEFAULT '18:00',
      ADD COLUMN IF NOT EXISTS "horariosFlujoActivo" BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS "horariosFlujo" JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS "nivelesFlujo" JSONB NOT NULL DEFAULT '{}'::jsonb;
  `);
  await sequelize.query(`
    UPDATE ghl_reparto_tiempo_real_configuraciones
    SET "horaInicioPlay" = '00:00'
    WHERE "horaInicioPlay" IS NULL
       OR "horaInicioPlay" !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';

    UPDATE ghl_reparto_tiempo_real_configuraciones
    SET "horaPausaAutomatica" = '18:00'
    WHERE "horaPausaAutomatica" IS NULL
       OR "horaPausaAutomatica" !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$';

    ALTER TABLE ghl_reparto_tiempo_real_configuraciones
      ALTER COLUMN "horaInicioPlay" SET DEFAULT '00:00',
      ALTER COLUMN "horaInicioPlay" SET NOT NULL,
      ALTER COLUMN "horaPausaAutomatica" SET DEFAULT '18:00',
      ALTER COLUMN "horaPausaAutomatica" SET NOT NULL;
  `);
};

const ensureGhlBroadcastQueueSchema = async (tables) => {
  if (!tables.includes("ghl_difusion_ejecuciones")) return;
  await sequelize.query(`
    ALTER TABLE ghl_difusion_ejecuciones
      ADD COLUMN IF NOT EXISTS mensajes JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS imagenes JSONB NOT NULL DEFAULT '[]'::jsonb,
      ADD COLUMN IF NOT EXISTS "scheduledAt" TIMESTAMPTZ;
    UPDATE ghl_difusion_ejecuciones
    SET "scheduledAt" = COALESCE("scheduledAt", "createdAt");
    ALTER TABLE ghl_difusion_ejecuciones
      ALTER COLUMN "scheduledAt" SET DEFAULT NOW(),
      ALTER COLUMN "scheduledAt" SET NOT NULL;
    UPDATE ghl_difusion_ejecuciones
    SET mensajes = jsonb_build_array(mensaje)
    WHERE mensajes IS NULL
       OR jsonb_typeof(mensajes) <> 'array'
       OR jsonb_array_length(mensajes) = 0;
    DROP INDEX IF EXISTS ghl_difusion_ejecucion_activa_unique;
    CREATE INDEX IF NOT EXISTS ghl_difusion_ejecucion_activa_fecha_idx
    ON ghl_difusion_ejecuciones ("nextBatchAt", id)
    WHERE estado IN ('pending', 'running');
    CREATE INDEX IF NOT EXISTS ghl_difusion_ejecucion_programada_idx
    ON ghl_difusion_ejecuciones ("scheduledAt" DESC);
  `);
  if (!tables.includes("ghl_difusion_ejecucion_detalles")) return;
  await sequelize.query(`
    ALTER TABLE ghl_difusion_ejecucion_detalles
      ADD COLUMN IF NOT EXISTS mensaje TEXT,
      ADD COLUMN IF NOT EXISTS "imagenUrl" TEXT,
      ADD COLUMN IF NOT EXISTS "imagenNombre" VARCHAR(255);
    DO $$
    DECLARE
      tag_status_constraint TEXT;
    BEGIN
      SELECT pg_get_constraintdef(oid)
      INTO tag_status_constraint
      FROM pg_constraint
      WHERE conname = 'ghl_difusion_detalles_tag_estado_check'
        AND conrelid = 'ghl_difusion_ejecucion_detalles'::regclass;

      IF tag_status_constraint IS NULL OR POSITION('skipped' IN tag_status_constraint) = 0 THEN
        ALTER TABLE ghl_difusion_ejecucion_detalles
          DROP CONSTRAINT IF EXISTS ghl_difusion_detalles_tag_estado_check;
        ALTER TABLE ghl_difusion_ejecucion_detalles
          ADD CONSTRAINT ghl_difusion_detalles_tag_estado_check
          CHECK ("tagStatus" IN ('pending', 'tagged', 'failed', 'skipped', 'cancelled'));
      END IF;
    END $$;
  `);
  if (tables.includes("ghl_difusion_mensajes")) {
    await sequelize.query(`
      ALTER TABLE ghl_difusion_mensajes
        ADD COLUMN IF NOT EXISTS "categoriaId" INTEGER,
        ADD COLUMN IF NOT EXISTS "imagenUrl" TEXT,
        ADD COLUMN IF NOT EXISTS "imagenNombre" VARCHAR(255);
      CREATE UNIQUE INDEX IF NOT EXISTS ghl_difusion_mensajes_nombre_unique
      ON ghl_difusion_mensajes (LOWER(TRIM(nombre)));
      CREATE INDEX IF NOT EXISTS ghl_difusion_mensajes_updated_at_idx
      ON ghl_difusion_mensajes ("updatedAt" DESC);
    `);
  }
};

const ensureUphoneCedulaSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("uphone_solicitudes")) return;

  await addColumnIfMissing(queryInterface, "uphone_solicitudes", "cedulaNormalizada", {
    type: Sequelize.STRING(30),
    allowNull: true,
  });
  await addColumnIfMissing(queryInterface, "uphone_solicitudes", "fechaSolicitudDia", {
    type: Sequelize.DATEONLY,
    allowNull: true,
  });
  await sequelize.query(`
    DROP INDEX IF EXISTS uphone_solicitudes_cedula_normalizada_unique;

    WITH cedulas_normalizadas AS (
      SELECT
        id,
        ("fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date AS fecha_solicitud_dia,
        CASE
          WHEN LENGTH(REGEXP_REPLACE(COALESCE(cedula, ''), '[^0-9]', '', 'g')) >= 6
            THEN REGEXP_REPLACE(cedula, '[^0-9]', '', 'g')
          ELSE NULL
        END AS cedula_normalizada
      FROM uphone_solicitudes
    ), cedulas_ordenadas AS (
      SELECT
        id,
        fecha_solicitud_dia,
        cedula_normalizada,
        ROW_NUMBER() OVER (
          PARTITION BY cedula_normalizada, fecha_solicitud_dia
          ORDER BY id
        ) AS posicion
      FROM cedulas_normalizadas
    )
    UPDATE uphone_solicitudes AS solicitud
    SET
      "fechaSolicitudDia" = cedulas_ordenadas.fecha_solicitud_dia,
      "cedulaNormalizada" = CASE
        WHEN cedulas_ordenadas.cedula_normalizada IS NOT NULL
         AND cedulas_ordenadas.posicion = 1
          THEN cedulas_ordenadas.cedula_normalizada
        ELSE NULL
      END
    FROM cedulas_ordenadas
    WHERE solicitud.id = cedulas_ordenadas.id
      AND (
        solicitud."fechaSolicitudDia" IS DISTINCT FROM cedulas_ordenadas.fecha_solicitud_dia
        OR solicitud."cedulaNormalizada" IS DISTINCT FROM CASE
          WHEN cedulas_ordenadas.cedula_normalizada IS NOT NULL
           AND cedulas_ordenadas.posicion = 1
            THEN cedulas_ordenadas.cedula_normalizada
          ELSE NULL
        END
      );

    CREATE UNIQUE INDEX IF NOT EXISTS uphone_solicitudes_cedula_fecha_unique
      ON uphone_solicitudes ("cedulaNormalizada", "fechaSolicitudDia");
  `);
};

const ensureCierreCajaSchema = async (queryInterface, tables) => {
  if (!tables.includes("cierre_caja")) return;

  await addColumnIfMissing(queryInterface, "cierre_caja", "agenciaId", {
    type: Sequelize.INTEGER,
    allowNull: true,
    references: {
      model: "agencias",
      key: "id",
    },
    onUpdate: "CASCADE",
    onDelete: "SET NULL",
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "usuarioId", {
    type: Sequelize.INTEGER,
    allowNull: true,
    references: {
      model: "usuarios",
      key: "id",
    },
    onUpdate: "CASCADE",
    onDelete: "SET NULL",
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "usuarioCreacion", {
    type: Sequelize.STRING,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "usuarioModificacion", {
    type: Sequelize.STRING,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "fechaCreacion", {
    type: Sequelize.DATE,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "fechaModificacion", {
    type: Sequelize.DATE,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "observacionContabilidad", {
    type: Sequelize.STRING,
    allowNull: true,
  });

await addColumnIfMissing(queryInterface, "cierre_caja", "estadoCierre", {
  type: Sequelize.ENUM("CERRADO", "REABIERTO", "ANULADO"),
  allowNull: false,
  defaultValue: "CERRADO",
});

  await addColumnIfMissing(queryInterface, "cierre_caja", "reabiertoPorUsuarioId", {
    type: Sequelize.INTEGER,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "fechaReapertura", {
    type: Sequelize.DATE,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "motivoReapertura", {
    type: Sequelize.STRING,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "recerradoPorUsuarioId", {
    type: Sequelize.INTEGER,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "cierre_caja", "fechaRecierre", {
    type: Sequelize.DATE,
    allowNull: true,
  });

  if (tables.includes("usuario_agencia")) {
    await sequelize.query(`
      UPDATE cierre_caja AS c
      SET
        "usuarioId" = COALESCE(c."usuarioId", ua."usuarioId"),
        "agenciaId" = COALESCE(c."agenciaId", ua."agenciaId")
      FROM usuario_agencia AS ua
      WHERE c."usuarioAgenciaId" = ua.id
        AND (c."usuarioId" IS NULL OR c."agenciaId" IS NULL);
    `);
  }

  await sequelize.query(`
  UPDATE cierre_caja
  SET
    "estadoCierre" = COALESCE(
      "estadoCierre",
      'CERRADO'::"enum_cierre_caja_estadoCierre"
    ),
    "usuarioCreacion" = COALESCE("usuarioCreacion", "usuarioId"::text),
    "fechaCreacion" = COALESCE("fechaCreacion", "createdAt", NOW()),
    "usuarioModificacion" = COALESCE("usuarioModificacion", "usuarioId"::text),
    "fechaModificacion" = COALESCE("fechaModificacion", "updatedAt", NOW())
  WHERE "estadoCierre" IS NULL
    OR "usuarioCreacion" IS NULL
    OR "fechaCreacion" IS NULL
    OR "usuarioModificacion" IS NULL
    OR "fechaModificacion" IS NULL;
`);


  await sequelize.query(`
    WITH ranked AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY "usuarioId", fecha
          ORDER BY "createdAt" DESC NULLS LAST, id DESC
        ) AS rn
      FROM cierre_caja
      WHERE "usuarioId" IS NOT NULL
        AND "estadoCierre" <> 'ANULADO'
    )
    UPDATE cierre_caja AS c
    SET 
      "estadoCierre" = 'ANULADO',
      "updatedAt" = NOW()
    FROM ranked AS r
    WHERE c.id = r.id
      AND r.rn > 1;
  `);

  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS cierre_caja_usuario_fecha_activo_unique
    ON cierre_caja ("usuarioId", fecha)
    WHERE "usuarioId" IS NOT NULL 
      AND "estadoCierre" <> 'ANULADO';
  `);
};

const ensureMovimientoCajaSchema = async (queryInterface, tables) => {
  if (tables.includes("movimiento_caja_temp")) {
    await addColumnIfMissing(queryInterface, "movimiento_caja_temp", "entidad", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await addColumnIfMissing(queryInterface, "movimiento_caja_temp", "clienteId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "clientes",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  }

  if (tables.includes("movimientos_caja")) {
    await addColumnIfMissing(queryInterface, "movimientos_caja", "entidad", {
      type: Sequelize.STRING,
      allowNull: true,
    });
    await addColumnIfMissing(queryInterface, "movimientos_caja", "clienteId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "clientes",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });
  }
};

const ensureDenominacionesCajaSchema = async (tables) => {
  if (tables.includes("denominaciones_caja_temp")) {
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS denominaciones_caja_temp_activa_unique
      ON denominaciones_caja_temp ("usuarioAgenciaId", valor)
      WHERE estado = 'ACTIVO';
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS denominaciones_caja_temp_usuario_agencia_idx
      ON denominaciones_caja_temp ("usuarioAgenciaId", estado);
    `);
  }

  if (tables.includes("denominaciones_caja_historial")) {
    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS denominaciones_caja_historial_usuario_agencia_idx
      ON denominaciones_caja_historial ("usuarioAgenciaId", "fechaSnapshot");
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS denominaciones_caja_historial_cierre_idx
      ON denominaciones_caja_historial ("cierreId");
    `);
  }
};

const ensureMarketingSchema = async (queryInterface, tables) => {
  if (tables.includes("presupuesto_marketing")) {
    const columnasPresupuestoMarketing =
      await queryInterface.describeTable("presupuesto_marketing");

    await addColumnIfMissing(queryInterface, "presupuesto_marketing", "fechaInicio", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    await addColumnIfMissing(queryInterface, "presupuesto_marketing", "fechaFin", {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    await addColumnIfMissing(queryInterface, "presupuesto_marketing", "tipoModulo", {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue: "MARKETING",
    });

    await sequelize.query(`
      UPDATE presupuesto_marketing
      SET "tipoModulo" = 'MARKETING'
      WHERE "tipoModulo" IS NULL;
    `);

    if (columnasPresupuestoMarketing.departamentoId) {
      await queryInterface.changeColumn("presupuesto_marketing", "departamentoId", {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "agencias",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      });

      await sequelize.query(`
        ALTER TABLE presupuesto_marketing
        ALTER COLUMN "departamentoId" DROP NOT NULL;
      `);
    }
  }

  if (tables.includes("gastos_marketing")) {
    const columnasGastosMarketing =
      await queryInterface.describeTable("gastos_marketing");

    await addColumnIfMissing(queryInterface, "gastos_marketing", "tipoModulo", {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue: "MARKETING",
    });

    await sequelize.query(`
      UPDATE gastos_marketing
      SET "tipoModulo" = 'MARKETING'
      WHERE "tipoModulo" IS NULL;
    `);

    if (columnasGastosMarketing.departamentoId) {
      await queryInterface.changeColumn("gastos_marketing", "departamentoId", {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "agencias",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "RESTRICT",
      });

      await sequelize.query(`
        ALTER TABLE gastos_marketing
        ALTER COLUMN "departamentoId" DROP NOT NULL;
      `);
    }
  }

  if (tables.includes("pautas_marketing")) {
    await addColumnIfMissing(
      queryInterface,
      "pautas_marketing",
      "contenidos",
      {
        type: Sequelize.JSONB,
        allowNull: false,
        defaultValue: [],
      },
    );

    await sequelize.query(`
      UPDATE pautas_marketing
      SET contenidos = jsonb_build_array(
        jsonb_build_object(
          'producto', producto,
          'tipoContenido', "tipoContenido"
        )
      )
      WHERE COALESCE(contenidos, '[]'::jsonb) = '[]'::jsonb
        AND producto IS NOT NULL
        AND "tipoContenido" IS NOT NULL;
    `);
  }

  if (tables.includes("copa_creditek_vendedores_configuracion")) {
    const columnasConfiguracionCopa = await queryInterface.describeTable(
      "copa_creditek_vendedores_configuracion",
    );
    const debeMigrarMetaCopa = !columnasConfiguracionCopa.meta;

    await addColumnIfMissing(
      queryInterface,
      "copa_creditek_vendedores_configuracion",
      "mostrarEnMarcador",
      {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    );

    await addColumnIfMissing(
      queryInterface,
      "copa_creditek_vendedores_configuracion",
      "meta",
      {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
    );

    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'copa_creditek_vendedores_meta_chk'
        ) THEN
          ALTER TABLE copa_creditek_vendedores_configuracion
            ADD CONSTRAINT copa_creditek_vendedores_meta_chk CHECK (meta >= 0);
        END IF;
      END $$;
    `);

    if (
      debeMigrarMetaCopa &&
      tables.includes("copa_creditek_semanas_vendedores")
    ) {
      await sequelize.query(`
        WITH ultima_meta AS (
          SELECT DISTINCT ON ("usuarioId")
            "usuarioId",
            meta
          FROM copa_creditek_semanas_vendedores
          WHERE meta IS NOT NULL
            AND meta > 0
          ORDER BY
            "usuarioId",
            "updatedAt" DESC NULLS LAST,
            "fechaFin" DESC,
            "fechaInicio" DESC,
            id DESC
        )
        INSERT INTO copa_creditek_vendedores_configuracion (
          "usuarioId",
          meta,
          "createdAt",
          "updatedAt"
        )
        SELECT
          "usuarioId",
          meta,
          NOW(),
          NOW()
        FROM ultima_meta
        ON CONFLICT ("usuarioId") DO NOTHING;

        WITH ultima_meta AS (
          SELECT DISTINCT ON ("usuarioId")
            "usuarioId",
            meta
          FROM copa_creditek_semanas_vendedores
          WHERE meta IS NOT NULL
            AND meta > 0
          ORDER BY
            "usuarioId",
            "updatedAt" DESC NULLS LAST,
            "fechaFin" DESC,
            "fechaInicio" DESC,
            id DESC
        )
        UPDATE copa_creditek_vendedores_configuracion AS configuracion
        SET
          meta = ultima_meta.meta,
          "updatedAt" = NOW()
        FROM ultima_meta
        WHERE configuracion."usuarioId" = ultima_meta."usuarioId"
          AND COALESCE(configuracion.meta, 0) = 0;
      `);
    }
  }
};

const ensureSistemasTareasSchema = async (queryInterface, tables) => {
  if (!tables.includes("sistemas_tareas")) return;

  await addColumnIfMissing(queryInterface, "sistemas_tareas", "finalizadoEn", {
    type: Sequelize.DATE,
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "sistemas_tareas", "fechaFin", {
    type: Sequelize.DATEONLY,
    allowNull: true,
  });

  await sequelize.query(`
    UPDATE sistemas_tareas
    SET "finalizadoEn" = COALESCE("finalizadoEn", "updatedAt", NOW())
    WHERE estado = 'finalizado'
      AND "finalizadoEn" IS NULL;
  `);

  await sequelize.query(`
    UPDATE sistemas_tareas
    SET "fechaFin" = DATE("finalizadoEn")
    WHERE estado = 'finalizado'
      AND "fechaFin" IS NULL
      AND "finalizadoEn" IS NOT NULL;
  `);
};

const ensureInventarioSistemasSchema = async (queryInterface, tables) => {
  if (!tables.includes("sistemas_inventarios")) return;

  await addColumnIfMissing(queryInterface, "sistemas_inventarios", "cantidad", {
    type: Sequelize.INTEGER,
    allowNull: false,
    defaultValue: 1,
  });

  await addColumnIfMissing(queryInterface, "sistemas_inventarios", "precio", {
    type: Sequelize.DECIMAL(12, 2),
    allowNull: true,
  });
};

const ensurePersonasSchema = async (queryInterface, tables) => {
  if (tables.includes("roles")) {
    await sequelize.query(`
      UPDATE roles
      SET activo = TRUE,
          descripcion = COALESCE(descripcion, 'Promotor comercial'),
          "updatedAt" = NOW()
      WHERE LOWER(BTRIM(nombre)) = 'promotor';

      INSERT INTO roles (nombre, descripcion, activo, "createdAt", "updatedAt")
      SELECT
        'promotor',
        'Promotor comercial',
        TRUE,
        NOW(),
        NOW()
      WHERE NOT EXISTS (
        SELECT 1
        FROM roles
        WHERE LOWER(BTRIM(nombre)) = 'promotor'
      );
    `);
  }

  if (!tables.includes("clientes")) return;

  const columnasClientes = await queryInterface.describeTable("clientes");
  if (columnasClientes.cliente && !columnasClientes.cliente.allowNull) {
    await queryInterface.changeColumn("clientes", "cliente", {
      type: Sequelize.STRING,
      allowNull: true,
    });
  }

  await addColumnIfMissing(queryInterface, "clientes", "rolId", {
    type: Sequelize.INTEGER,
    allowNull: true,
    references: {
      model: "roles",
      key: "id",
    },
    onUpdate: "CASCADE",
    onDelete: "SET NULL",
  });

  await sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint AS constraint_data
        INNER JOIN pg_attribute AS attribute_data
          ON attribute_data.attrelid = constraint_data.conrelid
         AND attribute_data.attnum = ANY(constraint_data.conkey)
        WHERE constraint_data.contype = 'f'
          AND constraint_data.conrelid = 'clientes'::regclass
          AND attribute_data.attname = 'rolId'
      ) THEN
        ALTER TABLE clientes
        ADD CONSTRAINT clientes_rol_id_fkey
        FOREIGN KEY ("rolId") REFERENCES roles(id)
        ON UPDATE CASCADE ON DELETE SET NULL;
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS clientes_cedula_normalizada_idx
    ON clientes (BTRIM(cedula))
    WHERE cedula IS NOT NULL AND BTRIM(cedula) <> '';

    CREATE INDEX IF NOT EXISTS clientes_telefono_normalizado_idx
    ON clientes (BTRIM(telefono))
    WHERE telefono IS NOT NULL AND BTRIM(telefono) <> '';

    CREATE INDEX IF NOT EXISTS clientes_rol_id_idx
    ON clientes ("rolId");
  `);

  if (!tables.includes("gestionesComerciales")) return;

  await addColumnIfMissing(
    queryInterface,
    "gestionesComerciales",
    "clienteId",
    {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "clientes",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    },
  );
  await sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint AS constraint_data
        INNER JOIN pg_attribute AS attribute_data
          ON attribute_data.attrelid = constraint_data.conrelid
         AND attribute_data.attnum = ANY(constraint_data.conkey)
        WHERE constraint_data.contype = 'f'
          AND constraint_data.conrelid = '"gestionesComerciales"'::regclass
          AND attribute_data.attname = 'clienteId'
      ) THEN
        ALTER TABLE "gestionesComerciales"
        ADD CONSTRAINT gestiones_comerciales_cliente_id_fkey
        FOREIGN KEY ("clienteId") REFERENCES clientes(id)
        ON UPDATE CASCADE ON DELETE SET NULL;
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS gestiones_comerciales_cliente_id_idx
    ON "gestionesComerciales" ("clienteId");

    WITH prospectos_con_cedula AS (
      SELECT DISTINCT ON (NULLIF(BTRIM("cedulaGestionado"), ''))
        NULLIF(BTRIM("cedulaGestionado"), '') AS cedula,
        NULLIF(BTRIM("celularGestionado"), '') AS telefono
      FROM "gestionesComerciales"
      WHERE NULLIF(BTRIM("cedulaGestionado"), '') IS NOT NULL
      ORDER BY NULLIF(BTRIM("cedulaGestionado"), ''), id
    )
    UPDATE clientes AS cliente
    SET cedula = prospecto.cedula,
        "updatedAt" = NOW()
    FROM prospectos_con_cedula AS prospecto
    WHERE prospecto.cedula IS NOT NULL
      AND prospecto.telefono IS NOT NULL
      AND NULLIF(BTRIM(cliente.cedula), '') IS NULL
      AND BTRIM(cliente.telefono) = prospecto.telefono
      AND NOT EXISTS (
        SELECT 1
        FROM clientes AS existente
        WHERE NULLIF(BTRIM(existente.cedula), '') = prospecto.cedula
      );

    WITH prospectos AS (
      SELECT DISTINCT ON (COALESCE(
        NULLIF(BTRIM("cedulaGestionado"), ''),
        'TEL:' || NULLIF(BTRIM("celularGestionado"), '')
      ))
        NULLIF(BTRIM("cedulaGestionado"), '') AS cedula,
        NULLIF(BTRIM("celularGestionado"), '') AS telefono
      FROM "gestionesComerciales"
      WHERE NULLIF(BTRIM("cedulaGestionado"), '') IS NOT NULL
         OR NULLIF(BTRIM("celularGestionado"), '') IS NOT NULL
      ORDER BY COALESCE(
        NULLIF(BTRIM("cedulaGestionado"), ''),
        'TEL:' || NULLIF(BTRIM("celularGestionado"), '')
      ), id
    )
    INSERT INTO clientes (
      cliente,
      cedula,
      telefono,
      correo,
      direccion,
      "createdAt",
      "updatedAt"
    )
    SELECT
      NULL,
      prospecto.cedula,
      prospecto.telefono,
      NULL,
      NULL,
      NOW(),
      NOW()
    FROM prospectos AS prospecto
    WHERE NOT EXISTS (
      SELECT 1
      FROM clientes AS existente
      WHERE NULLIF(BTRIM(existente.cedula), '') = prospecto.cedula
         OR (
           prospecto.telefono IS NOT NULL
           AND NULLIF(BTRIM(existente.telefono), '') = prospecto.telefono
           AND NULLIF(BTRIM(existente.cedula), '') IS NULL
         )
    );

    WITH prospectos_solo_telefono AS (
      SELECT DISTINCT ON (NULLIF(BTRIM("celularGestionado"), ''))
        NULLIF(BTRIM("celularGestionado"), '') AS telefono
      FROM "gestionesComerciales"
      WHERE NULLIF(BTRIM("cedulaGestionado"), '') IS NULL
        AND NULLIF(BTRIM("celularGestionado"), '') IS NOT NULL
      ORDER BY NULLIF(BTRIM("celularGestionado"), ''), id
    )
    INSERT INTO clientes (
      cliente,
      cedula,
      telefono,
      correo,
      direccion,
      "createdAt",
      "updatedAt"
    )
    SELECT NULL, NULL, prospecto.telefono, NULL, NULL, NOW(), NOW()
    FROM prospectos_solo_telefono AS prospecto
    WHERE NOT EXISTS (
      SELECT 1
      FROM clientes AS existente
      WHERE NULLIF(BTRIM(existente.telefono), '') = prospecto.telefono
    );

    WITH relaciones AS (
      SELECT
        gestion.id AS gestion_id,
        COALESCE(
          (
            SELECT persona.id
            FROM clientes AS persona
            WHERE NULLIF(BTRIM(gestion."cedulaGestionado"), '') IS NOT NULL
              AND NULLIF(BTRIM(persona.cedula), '') = NULLIF(BTRIM(gestion."cedulaGestionado"), '')
            ORDER BY persona.id
            LIMIT 1
          ),
          (
            SELECT persona.id
            FROM clientes AS persona
            WHERE NULLIF(BTRIM(gestion."celularGestionado"), '') IS NOT NULL
              AND NULLIF(BTRIM(persona.telefono), '') = NULLIF(BTRIM(gestion."celularGestionado"), '')
            ORDER BY
              CASE WHEN NULLIF(BTRIM(persona.cedula), '') IS NULL THEN 0 ELSE 1 END,
              persona.id
            LIMIT 1
          )
        ) AS persona_id
      FROM "gestionesComerciales" AS gestion
      WHERE gestion."clienteId" IS NULL
    )
    UPDATE "gestionesComerciales" AS gestion
    SET "clienteId" = relaciones.persona_id,
        "updatedAt" = NOW()
    FROM relaciones
    WHERE gestion.id = relaciones.gestion_id
      AND relaciones.persona_id IS NOT NULL;
  `);
};

const ensureSecretariosEjecutivosPlanesSchema = async (queryInterface, tables) => {
  if (!tables.includes("secretarios_ejecutivos_planes")) return;

  await addColumnIfMissing(
    queryInterface,
    "secretarios_ejecutivos_planes",
    "condicion",
    {
      type: Sequelize.STRING,
      allowNull: false,
      defaultValue: "inexistencia",
    },
  );

  await addColumnIfMissing(
    queryInterface,
    "secretarios_ejecutivos_planes",
    "respuestasFormula",
    {
      type: Sequelize.JSONB,
      allowNull: false,
      defaultValue: {},
    },
  );

  await addColumnIfMissing(
    queryInterface,
    "secretarios_ejecutivos_planes",
    "detalle",
    {
      type: Sequelize.JSONB,
      allowNull: false,
      defaultValue: {},
    },
  );
};

const ensurePlanesBatallaSchema = async (queryInterface, tables) => {
  if (!tables.includes("planes_batalla")) return;

  await addColumnIfMissing(
    queryInterface,
    "planes_batalla",
    "claveIdempotencia",
    {
      type: Sequelize.STRING(64),
      allowNull: true,
    },
  );

  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS planes_batalla_usuario_clave_idempotencia_unique
    ON planes_batalla ("usuarioAgenciaId", "claveIdempotencia")
    WHERE "claveIdempotencia" IS NOT NULL;
  `);
};

const ensureUsuariosLaboralesPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("usuarios")) return;

  const schema = await queryInterface.describeTable("usuarios");
  if (schema.jornadaLaboral && schema.afiliadoIess) return;

  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../migrations/202610080002-add-datos-laborales-usuarios.sql",
    ),
    "utf8",
  );
  await sequelize.query(sql);
};

const ensureUsuariosJornada75PreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("usuarios")) return;

  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../migrations/202611060001-allow-tres-cuartos-jornada-usuarios.sql",
    ),
    "utf8",
  );
  await sequelize.query(sql);
};

const ensureUsuariosActivoNominaPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("usuarios")) return;

  const schema = await queryInterface.describeTable("usuarios");
  const activoNomina = schema.activoNomina;
  const tieneDefaultTrue = String(activoNomina?.defaultValue ?? "")
    .toLowerCase()
    .includes("true");
  if (activoNomina?.allowNull === false && tieneDefaultTrue) return;

  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../migrations/202611060002-add-activo-nomina-usuarios.sql",
    ),
    "utf8",
  );
  await sequelize.query(sql);
};

const ensureUsuariosMetaMinimaPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("usuarios")) return;

  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../migrations/202610200001-add-meta-minima-semanal-usuarios.sql",
    ),
    "utf8",
  );
  await sequelize.query(sql);
};

const ensureComisionesParticularesPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("comisiones_configuracion")) return;

  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../migrations/202611300001-add-usuario-vigencia-comisiones.sql",
    ),
    "utf8",
  );
  await sequelize.query(sql);
};

const ensureSupervisorCallCenterComisionesSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  const requiredTables = [
    "roles_pago",
    "comisiones_configuracion",
    "pagos_comisiones_equipos_semanales",
  ];
  if (!requiredTables.every((table) => tables.includes(table))) return;

  const sql = fs.readFileSync(
    path.join(
      __dirname,
      "../migrations/202610080003-unificar-supervisor-call-center-6-vendedores.sql",
    ),
    "utf8",
  );
  await sequelize.query(sql);
};

const ensureUsuariosSchema = async (queryInterface, tables) => {
  if (!tables.includes("usuarios")) return;

  await addColumnIfMissing(
    queryInterface,
    "usuarios",
    "fechaSalidaRegistradaAt",
    {
      type: Sequelize.DATE,
      allowNull: true,
    },
  );

  await addColumnIfMissing(queryInterface, "usuarios", "usuario", {
    type: Sequelize.STRING(50),
    allowNull: true,
  });

  await addColumnIfMissing(queryInterface, "usuarios", "usuarioUphone", {
    type: Sequelize.STRING(100),
    allowNull: true,
  });

  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS usuarios_usuario_uphone_lower_unique
    ON usuarios (LOWER(BTRIM("usuarioUphone")))
    WHERE NULLIF(BTRIM("usuarioUphone"), '') IS NOT NULL;
  `);

  await sequelize.query(`
    WITH candidatos AS (
      SELECT
        id,
        CASE
          WHEN LENGTH(
            REGEXP_REPLACE(
              LOWER(SPLIT_PART(email, '@', 1)),
              '[^a-z0-9._-]',
              '',
              'g'
            )
          ) >= 3
          THEN LEFT(
            REGEXP_REPLACE(
              LOWER(SPLIT_PART(email, '@', 1)),
              '[^a-z0-9._-]',
              '',
              'g'
            ),
            38
          )
          ELSE 'usuario'
        END AS base
      FROM usuarios
      WHERE usuario IS NULL OR BTRIM(usuario) = ''
    ),
    repetidos AS (
      SELECT
        id,
        base,
        COUNT(*) OVER (PARTITION BY base) AS total
      FROM candidatos
    )
    UPDATE usuarios AS u
    SET usuario = CASE
      WHEN r.total = 1
        AND NOT EXISTS (
          SELECT 1
          FROM usuarios AS existente
          WHERE existente.id <> r.id
            AND LOWER(existente.usuario) = r.base
        )
      THEN r.base
      ELSE LEFT(r.base, 38) || '_' || r.id::text
    END
    FROM repetidos AS r
    WHERE u.id = r.id;
  `);

  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS usuarios_usuario_lower_unique
    ON usuarios (LOWER(usuario))
    WHERE usuario IS NOT NULL;
  `);

  await addColumnIfMissing(queryInterface, "usuarios", "entidadFinanciera", {
    type: Sequelize.STRING,
    allowNull: true,
  });

  if (tables.includes("roles_pago")) {
    await addColumnIfMissing(queryInterface, "usuarios", "rolPagoId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "roles_pago",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS usuarios_rol_pago_id_idx
      ON usuarios ("rolPagoId");
    `);
  }
};

const ensureNominaSchema = async (queryInterface, tables) => {
  if (!tables.includes("nomina_empleados")) return;

  await addColumnIfMissing(queryInterface, "nomina_empleados", "cargo", {
    type: Sequelize.STRING,
    allowNull: true,
  });

  if (tables.includes("roles_pago")) {
    await addColumnIfMissing(queryInterface, "nomina_empleados", "rolPagoId", {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "roles_pago",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    });

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS nomina_empleados_rol_pago_id_idx
      ON nomina_empleados ("rolPagoId");
    `);
  }
};

const ensureRolesPagoSchema = async (tables) => {
  if (!tables.includes("roles_pago")) return;

  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS roles_pago_cargo_unique
    ON roles_pago (cargo);
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS roles_pago_nivel_activo_idx
    ON roles_pago (nivel, activo);
  `);
};

const ensureComisionesConfiguracionSchema = async (queryInterface, tables) => {
  if (!tables.includes("comisiones_configuracion")) return;

  if (tables.includes("roles_pago")) {
    await addColumnIfMissing(
      queryInterface,
      "comisiones_configuracion",
      "rolPagoId",
      {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "roles_pago",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
    );

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS comisiones_configuracion_rol_pago_idx
      ON comisiones_configuracion ("rolPagoId");
    `);
  }

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS comisiones_config_activo_idx
    ON comisiones_configuracion (activo);
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS comisiones_config_grupo_periodo_idx
    ON comisiones_configuracion (grupo, periodo);
  `);
};

const ensurePagosComisionesSchema = async (queryInterface, tables) => {
  if (tables.includes("pagos_comisiones_promedios_supervisores")) {
    await addColumnIfMissing(
      queryInterface,
      "pagos_comisiones_promedios_supervisores",
      "divisorPromedio",
      {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
      },
    );
    await sequelize.query(`
      UPDATE pagos_comisiones_promedios_supervisores
      SET "divisorPromedio" = jsonb_array_length("vendedorIds")
      WHERE "divisorPromedio" IS NULL
        AND jsonb_typeof("vendedorIds") = 'array'
        AND jsonb_array_length("vendedorIds") > 0;
    `);
    await sequelize.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'pagos_comisiones_promedios_supervisor_divisor_check'
            AND conrelid = 'pagos_comisiones_promedios_supervisores'::regclass
        ) THEN
          ALTER TABLE pagos_comisiones_promedios_supervisores
            ADD CONSTRAINT pagos_comisiones_promedios_supervisor_divisor_check
            CHECK ("divisorPromedio" IS NULL OR "divisorPromedio" > 0);
        END IF;
      END $$;
    `);
  }
  if (tables.includes("pagos_comisiones_promedios_jefes")) {
    await addColumnIfMissing(
      queryInterface,
      "pagos_comisiones_promedios_jefes",
      "metaVentas",
      {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
      },
    );
  }
  if (tables.includes("pagos_comisiones_sanciones_observaciones")) {
    await addColumnIfMissing(queryInterface, "pagos_comisiones_sanciones_observaciones", "observacionesVendedores", {
      type: Sequelize.JSONB, allowNull: false, defaultValue: {},
    });
    await addColumnIfMissing(queryInterface, "pagos_comisiones_sanciones_observaciones", "personalNuevoBonoVendedores", {
      type: Sequelize.JSONB, allowNull: false, defaultValue: {},
    });
  }
  if (!tables.includes("pagos_comisiones_multas_ajustes")) return;

  await addColumnIfMissing(
    queryInterface,
    "pagos_comisiones_multas_ajustes",
    "valorDescontar",
    {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
    },
  );
};

const ensureMapaComercialSchema = async (tables) => {
  if (tables.includes("mapa_comercial_zonas")) {
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS mapa_comercial_zonas_agencia_nombre_unique
      ON mapa_comercial_zonas ("agenciaId", nombre);
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS mapa_comercial_zonas_activo_agencia_idx
      ON mapa_comercial_zonas (activo, "agenciaId");
    `);
  }

  if (tables.includes("mapa_ubicaciones_normalizadas")) {
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS mapa_ubicaciones_entidad_unique
      ON mapa_ubicaciones_normalizadas ("entidadTipo", "entidadId");
    `);

    await sequelize.query(`
      CREATE INDEX IF NOT EXISTS mapa_ubicaciones_estado_idx
      ON mapa_ubicaciones_normalizadas ("estadoGeocodificacion");
    `);
  }
};

const ensureRequiredFeatureTables = async (queryInterface) => {
  const tables = new Set(await queryInterface.showAllTables());
  const ejecutarMigraciones = async (migrationNames) => {
    for (const migrationName of migrationNames) {
      const sql = fs.readFileSync(
        path.join(__dirname, "../migrations", migrationName),
        "utf8",
      );
      await sequelize.query(sql);
    }
  };

  if (
    tables.has("agencias")
    && (
      !tables.has("mapa_comercial_zonas")
      || !tables.has("mapa_ubicaciones_normalizadas")
    )
  ) {
    await ejecutarMigraciones(["20260625_create_mapa_comercial.sql"]);
  }

  if (tables.has("roles_pago") && !tables.has("roles_pago_juniors")) {
    await ejecutarMigraciones(["202611060003-create-roles-pago-juniors.sql"]);
  }

  if (
    tables.has("usuarios")
    && (
      !tables.has("ghl_difusion_listas")
      || !tables.has("ghl_difusion_ejecuciones")
      || !tables.has("ghl_difusion_ejecucion_detalles")
      || !tables.has("ghl_difusion_mensajes")
      || !tables.has("ghl_difusion_categorias")
    )
  ) {
    await ejecutarMigraciones([
      "202609280002-create-ghl-difusion-listas.sql",
      "202609280003-create-ghl-difusion-ejecuciones.sql",
      "202609290001-create-ghl-difusion-mensajes-y-variantes.sql",
      "202610210001-add-ghl-difusion-media-categorias.sql",
    ]);
  }

  if (tables.has("usuarios") && !tables.has("uphone_solicitudes")) {
    await ejecutarMigraciones([
      "202609280004-create-uphone-solicitudes.sql",
      "202609280005-allow-uphone-api-key-imports.sql",
      "202609290002-add-uphone-cedula-unique.sql",
      "202609300001-uphone-cedula-unique-por-dia.sql",
    ]);
  }

  if (tables.has("usuarios") && !tables.has("logistica_contifico_cache")) {
    await ejecutarMigraciones([
      "202610060004-create-logistica-contifico-cache.sql",
    ]);
  }
};

const ensureDetalleEntregasUbicacionSchema = async (queryInterface, tables) => {
  if (!tables.includes("detalle_entregas")) return;

  const columns = await queryInterface.describeTable("detalle_entregas");

  if (!columns.identificadorAnuncio) {
    await queryInterface.addColumn("detalle_entregas", "identificadorAnuncio", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  }

  if (columns.ubicacion) {
    await queryInterface.changeColumn("detalle_entregas", "ubicacion", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  }

  if (columns.ubicacionDispositivo) {
    await queryInterface.changeColumn("detalle_entregas", "ubicacionDispositivo", {
      type: Sequelize.TEXT,
      allowNull: true,
    });
  }
}; 

const ensureControlFinancieroPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("control_financiero_cargas")) return;

  const columns = await queryInterface.describeTable("control_financiero_cargas");
  if (!columns.fechaReporte) {
    await queryInterface.addColumn(
      "control_financiero_cargas",
      "fechaReporte",
      {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
    );
  }

  await addColumnIfMissing(queryInterface, "control_financiero_cargas", "estado", {
    type: Sequelize.STRING(20),
    allowNull: false,
    defaultValue: "ACTIVA",
  });
  await addColumnIfMissing(
    queryInterface,
    "control_financiero_cargas",
    "motivoAnulacion",
    {
      type: Sequelize.TEXT,
      allowNull: true,
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "control_financiero_cargas",
    "anuladoPor",
    {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "usuarios",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "control_financiero_cargas",
    "anuladoEn",
    {
      type: Sequelize.DATE,
      allowNull: true,
    },
  );

  await sequelize.query(`
    UPDATE control_financiero_cargas
    SET estado = 'ACTIVA'
    WHERE estado IS NULL;
  `);

  if (!tables.includes("control_financiero_registros")) return;

  const registroColumns = await queryInterface.describeTable(
    "control_financiero_registros",
  );
  if (!registroColumns.archivoHash) {
    await queryInterface.addColumn(
      "control_financiero_registros",
      "archivoHash",
      {
        type: Sequelize.STRING(64),
        allowNull: true,
      },
    );
  }

  await addColumnIfMissing(
    queryInterface,
    "control_financiero_registros",
    "estadoPagoEntrada",
    {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: "PENDIENTE",
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "control_financiero_registros",
    "responsablePagoEntradaId",
    {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: {
        model: "usuarios",
        key: "id",
      },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "control_financiero_registros",
    "observacionPagoEntrada",
    {
      type: Sequelize.TEXT,
      allowNull: true,
    },
  );

  await sequelize.query(`
    UPDATE control_financiero_registros
    SET "estadoPagoEntrada" = 'PENDIENTE'
    WHERE "estadoPagoEntrada" IS NULL;
  `);

  await sequelize.query(`
    UPDATE control_financiero_registros
    SET "archivoOrigen" = regexp_replace(
      "archivoOrigen",
      '^[0-9]{10,}-[a-f0-9]{8}-',
      '',
      'i'
    )
    WHERE "archivoOrigen" ~* '^[0-9]{10,}-[a-f0-9]{8}-';
  `);

  await sequelize.query(`
    WITH candidatas AS (
      SELECT
        "cargaId",
        id,
        substring(fecha FROM '[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}') AS fecha_pdf
      FROM control_financiero_registros
      WHERE "tipoRegistro" = 'CAJA'
        AND fecha ~ '[0-9]{1,2}/[0-9]{1,2}/[0-9]{2}'
    ),
    primeras AS (
      SELECT DISTINCT ON ("cargaId")
        "cargaId",
        fecha_pdf
      FROM candidatas
      WHERE fecha_pdf IS NOT NULL
      ORDER BY "cargaId", id
    ),
    normalizadas AS (
      SELECT
        "cargaId",
        CASE
          WHEN split_part(fecha_pdf, '/', 1)::INTEGER > 12
            THEN to_date(fecha_pdf, 'DD/MM/YY')
          ELSE to_date(fecha_pdf, 'MM/DD/YY')
        END AS fecha_reporte
      FROM primeras
    )
    UPDATE control_financiero_cargas AS carga
    SET "fechaReporte" = normalizadas.fecha_reporte,
        "updatedAt" = NOW()
    FROM normalizadas
    WHERE carga.id = normalizadas."cargaId"
      AND carga."fechaReporte" IS NULL;
  `);
};

const ensureControlFinancieroConciliacionManualCajaSchema = async (tables) => {
  if (
    !tables.includes("control_financiero_conciliaciones_manual") ||
    !tables.includes("control_financiero_conciliaciones_manual_detalle")
  ) {
    return;
  }

  await sequelize.query(`
    ALTER TABLE control_financiero_conciliaciones_manual
    ADD COLUMN IF NOT EXISTS "relacionAnteriorId" BIGINT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'control_financiero_conciliaciones_manual_detalle_lado_chk'
      ) THEN
        ALTER TABLE control_financiero_conciliaciones_manual_detalle
        ADD CONSTRAINT control_financiero_conciliaciones_manual_detalle_lado_chk
        CHECK (
          (
            tipo = 'REPORTE'
            AND "registroReporteId" IS NOT NULL
            AND "movimientoCajaId" IS NULL
          )
          OR
          (
            tipo = 'CIERRE'
            AND "movimientoCajaId" IS NOT NULL
            AND "registroReporteId" IS NULL
          )
        );
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'control_financiero_conciliaciones_manual_detalle_tipo_chk'
      ) THEN
        ALTER TABLE control_financiero_conciliaciones_manual_detalle
        ADD CONSTRAINT control_financiero_conciliaciones_manual_detalle_tipo_chk
        CHECK (tipo IN ('REPORTE', 'CIERRE'));
      END IF;
    END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS cf_conc_manual_detalle_reporte_activo_uq
    ON control_financiero_conciliaciones_manual_detalle ("registroReporteId")
    WHERE activo IS TRUE AND tipo = 'REPORTE';

    CREATE UNIQUE INDEX IF NOT EXISTS cf_conc_manual_detalle_cierre_activo_uq
    ON control_financiero_conciliaciones_manual_detalle ("movimientoCajaId")
    WHERE activo IS TRUE AND tipo = 'CIERRE';
  `);
};

const ensureConsejoEjecutivoPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("consejo_ejecutivo_planes")) return;

  // sequelize.sync() crea los indices declarados por el modelo incluso cuando
  // la tabla ya existe. La columna debe estar presente antes de ese paso.
  await addColumnIfMissing(
    queryInterface,
    "consejo_ejecutivo_planes",
    "salaId",
    {
      type: Sequelize.INTEGER,
      allowNull: true,
    },
  );
};

const ensureReporteCajaUsuarioAgenciaPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("reporte_caja_usuario_agencia")) return;

  await addColumnIfMissing(
    queryInterface,
    "reporte_caja_usuario_agencia",
    "fechaDesde",
    {
      type: Sequelize.DATEONLY,
      allowNull: true,
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "reporte_caja_usuario_agencia",
    "fechaHasta",
    {
      type: Sequelize.DATEONLY,
      allowNull: true,
    },
  );

  await sequelize.query(`
    UPDATE reporte_caja_usuario_agencia
    SET "fechaDesde" = DATE '2000-01-01'
    WHERE "fechaDesde" IS NULL;

    ALTER TABLE reporte_caja_usuario_agencia
      ALTER COLUMN "fechaDesde" SET DEFAULT DATE '2000-01-01',
      ALTER COLUMN "fechaDesde" SET NOT NULL;

    DO $$
    DECLARE
      restriccion RECORD;
      indice RECORD;
    BEGIN
      FOR restriccion IN
        SELECT con.conname
        FROM pg_constraint con
        JOIN pg_class tabla ON tabla.oid = con.conrelid
        WHERE tabla.relname = 'reporte_caja_usuario_agencia'
          AND con.contype = 'u'
          AND pg_get_constraintdef(con.oid) = 'UNIQUE ("codigoUsuario")'
      LOOP
        EXECUTE format(
          'ALTER TABLE reporte_caja_usuario_agencia DROP CONSTRAINT %I',
          restriccion.conname
        );
      END LOOP;

      FOR indice IN
        SELECT indexname
        FROM pg_indexes
        WHERE tablename = 'reporte_caja_usuario_agencia'
          AND (
            (
              indexdef LIKE 'CREATE UNIQUE INDEX%'
              AND indexdef LIKE '%("codigoUsuario")'
            )
            OR indexname LIKE 'reporte_caja_usuario_agencia_codigo_usuario_fecha_desde_fecha%'
          )
      LOOP
        EXECUTE format('DROP INDEX IF EXISTS %I', indice.indexname);
      END LOOP;
    END $$;

    CREATE UNIQUE INDEX IF NOT EXISTS reporte_caja_usuario_agencia_codigo_desde_uidx
    ON reporte_caja_usuario_agencia ("codigoUsuario", "fechaDesde");

    CREATE INDEX IF NOT EXISTS reporte_caja_usuario_agencia_activo_agencia_idx
    ON reporte_caja_usuario_agencia (activo, "agenciaId");

    CREATE INDEX IF NOT EXISTS reporte_caja_usuario_agencia_codigo_vigencia_idx
    ON reporte_caja_usuario_agencia ("codigoUsuario", "fechaDesde", "fechaHasta");
  `);
};

const ensureRolesCreditekResumenSchema = async (queryInterface, tables) => {
  if (!tables.includes("roles_creditek_ajustes")) return;

  const columnasValor = [
    "adelantosTransfer",
    "deudaJimena",
    "atrasos",
    "diasNoLaborables",
    "multasFacturacion",
    "planmovi",
    "prestamo",
    "mecanica",
    "pagosLentes",
    "sueldo",
  ];

  for (const columnName of columnasValor) {
    await addColumnIfMissing(
      queryInterface,
      "roles_creditek_ajustes",
      columnName,
      {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
    );
  }

  const columnasCalculadasManuales = [
    "fondosReservaManual",
    "sueldosExtrasManual",
    "comisionVentaManual",
    "sancionMetaManual",
    "descuentosMetaManual",
    "cajaGeneralManual",
    "entradasManual",
    "transferenciasManual",
    "descuentosManual",
    "jefesManual",
    "multasFacturacionManual",
    "otrosManual",
  ];
  const columnasActuales = await queryInterface.describeTable(
    "roles_creditek_ajustes",
  );
  const debeMigrarMultasFacturacion =
    !columnasActuales.multasFacturacionManual;

  for (const columnName of columnasCalculadasManuales) {
    await addColumnIfMissing(
      queryInterface,
      "roles_creditek_ajustes",
      columnName,
      {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
      },
    );
  }

  await addColumnIfMissing(
    queryInterface,
    "roles_creditek_ajustes",
    "diasTrabajadosManual",
    {
      type: Sequelize.INTEGER,
      allowNull: true,
    },
  );

  await addColumnIfMissing(
    queryInterface,
    "roles_creditek_ajustes",
    "diasFalta",
    {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
  );

  await addColumnIfMissing(
    queryInterface,
    "roles_creditek_ajustes",
    "estadoNomina",
    {
      type: Sequelize.STRING(24),
      allowNull: false,
      defaultValue: "NOMINA",
    },
  );

  await addColumnIfMissing(
    queryInterface,
    "roles_creditek_ajustes",
    "novedadTexto",
    {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: "",
    },
  );

  await sequelize.query(`
    UPDATE roles_creditek_ajustes
    SET "estadoNomina" = 'NOMINA'
    WHERE "estadoNomina" IS NULL
       OR "estadoNomina" NOT IN ('NOMINA', 'PENDIENTE_PAGO', 'OCULTO');
  `);

  await sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'roles_creditek_ajustes_dias_trabajados_manual_rango'
      ) THEN
        ALTER TABLE roles_creditek_ajustes
        ADD CONSTRAINT roles_creditek_ajustes_dias_trabajados_manual_rango
        CHECK ("diasTrabajadosManual" IS NULL OR "diasTrabajadosManual" BETWEEN 0 AND 30);
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'roles_creditek_ajustes_dias_falta_rango'
      ) THEN
        ALTER TABLE roles_creditek_ajustes
        ADD CONSTRAINT roles_creditek_ajustes_dias_falta_rango
        CHECK ("diasFalta" BETWEEN 0 AND 30);
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'roles_creditek_ajustes_estado_nomina_check'
      ) THEN
        ALTER TABLE roles_creditek_ajustes
        ADD CONSTRAINT roles_creditek_ajustes_estado_nomina_check
        CHECK ("estadoNomina" IN ('NOMINA', 'PENDIENTE_PAGO', 'OCULTO'));
      END IF;
    END $$;
  `);

  if (debeMigrarMultasFacturacion) {
    await sequelize.query(`
      UPDATE roles_creditek_ajustes
      SET "multasFacturacionManual" = "multasFacturacion"
      WHERE "multasFacturacionManual" IS NULL
        AND "multasFacturacion" <> 0;
    `);
  }

  await sequelize.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS roles_creditek_ajustes_usuario_periodo_unique
    ON roles_creditek_ajustes ("usuarioId", anio, mes);
  `);

  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS roles_creditek_ajustes_periodo_idx
    ON roles_creditek_ajustes (anio, mes);
  `);
};

const ensureEgresosCreditekEntradasPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("egresos_creditek_entradas")) return;
  await addColumnIfMissing(queryInterface, "egresos_creditek_entradas", "fechaFin", { type: Sequelize.DATEONLY, allowNull: true });
  await addColumnIfMissing(queryInterface, "egresos_creditek_entradas", "montoTotal", { type: Sequelize.DECIMAL(12, 2), allowNull: true });
  await addColumnIfMissing(queryInterface, "egresos_creditek_entradas", "plazoMeses", { type: Sequelize.INTEGER, allowNull: true });
  await addColumnIfMissing(queryInterface, "egresos_creditek_entradas", "prorrogas", { type: Sequelize.JSONB, allowNull: false, defaultValue: [] });
  await sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'egresos_creditek_monto_total_positivo') THEN
        ALTER TABLE egresos_creditek_entradas ADD CONSTRAINT egresos_creditek_monto_total_positivo
        CHECK ("montoTotal" IS NULL OR "montoTotal" > 0);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'egresos_creditek_plazo_meses_rango') THEN
        ALTER TABLE egresos_creditek_entradas ADD CONSTRAINT egresos_creditek_plazo_meses_rango
        CHECK ("plazoMeses" IS NULL OR "plazoMeses" BETWEEN 1 AND 120);
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'egresos_creditek_prorrogas_array') THEN
        ALTER TABLE egresos_creditek_entradas ADD CONSTRAINT egresos_creditek_prorrogas_array
        CHECK (jsonb_typeof(prorrogas) = 'array');
      END IF;
    END $$;
  `);

  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "observacion",
    {
      type: Sequelize.TEXT,
      allowNull: true,
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "fecha",
    {
      type: Sequelize.DATEONLY,
      allowNull: true,
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "seccion",
    {
      type: Sequelize.STRING(30),
      allowNull: false,
      defaultValue: "ANTICIPOS",
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "tipo",
    {
      type: Sequelize.STRING(30),
      allowNull: false,
      defaultValue: "ENTRADAS",
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "activo",
    {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "ultimaAccion",
    {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: "CREADO",
    },
  );
  await addColumnIfMissing(
    queryInterface,
    "egresos_creditek_entradas",
    "actualizadoPorId",
    {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: "usuarios", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
    },
  );
  await sequelize.query(`
    UPDATE egresos_creditek_entradas
    SET tipo = COALESCE(NULLIF(tipo, ''),
          CASE
            WHEN seccion IN ('ENTRADAS', 'CAJAS', 'TRANSFERENCIAS', 'DESCUENTOS', 'JEFES', 'MULTAS_FACTURACION', 'OTROS', 'PLAN_MOVISTAR', 'MECANICA', 'LENTES', 'PRESTAMO_EMPRESARIAL', 'CUOTAS_TELEFONO')
              THEN seccion
            ELSE 'ENTRADAS'
          END
        ),
        seccion = CASE
          WHEN seccion IN ('PRESTAMOS', 'ANTICIPOS') THEN seccion
          ELSE 'ANTICIPOS'
        END,
        activo = COALESCE(activo, TRUE),
        "ultimaAccion" = COALESCE("ultimaAccion", 'CREADO')
    WHERE seccion IS NULL
       OR seccion NOT IN ('PRESTAMOS', 'ANTICIPOS')
       OR tipo IS NULL
       OR tipo = ''
       OR activo IS NULL
       OR "ultimaAccion" IS NULL;
  `);
  await sequelize.query(`
    ALTER TABLE egresos_creditek_entradas
    DROP CONSTRAINT IF EXISTS egresos_creditek_entradas_seccion_check;
  `);
  await sequelize.query(`
    ALTER TABLE egresos_creditek_entradas
    ADD CONSTRAINT egresos_creditek_entradas_seccion_check
    CHECK (seccion IN ('PRESTAMOS', 'ANTICIPOS'));
  `).catch((error) => {
    if (!/already exists/i.test(error.message || "")) throw error;
  });
  await sequelize.query(`
    ALTER TABLE egresos_creditek_entradas
    DROP CONSTRAINT IF EXISTS egresos_creditek_entradas_tipo_check;
  `);
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS egresos_creditek_entradas_seccion_idx
    ON egresos_creditek_entradas (seccion);
  `);
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS egresos_creditek_entradas_tipo_idx
    ON egresos_creditek_entradas (tipo);
  `);
  await sequelize.query(`
    CREATE INDEX IF NOT EXISTS egresos_creditek_entradas_fecha_idx
    ON egresos_creditek_entradas (fecha);
  `);
};

const ensureFacturasFisicasOcrPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("facturas_fisicas")) return;

  // FacturaFisica declara un indice OCR. Sus columnas deben existir antes de
  // sequelize.sync() para que el arranque sea seguro aun si la migracion se
  // aplica durante el despliegue y no antes de iniciar el proceso Node.
  const columns = [
    [
      "ocrEstado",
      {
        type: Sequelize.STRING(40),
        allowNull: false,
        defaultValue: "NO_PROCESADO",
      },
    ],
    ["ocrTexto", { type: Sequelize.TEXT, allowNull: true }],
    ["ocrCampos", { type: Sequelize.JSONB, allowNull: true }],
    [
      "ocrAdvertencias",
      { type: Sequelize.JSONB, allowNull: false, defaultValue: [] },
    ],
    ["ocrMetadata", { type: Sequelize.JSONB, allowNull: true }],
    ["ocrError", { type: Sequelize.TEXT, allowNull: true }],
    ["ocrProcesadoEn", { type: Sequelize.DATE, allowNull: true }],
    [
      "ocrProcesadoPorId",
      {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "usuarios", key: "id" },
      },
    ],
    ["ocrMotor", { type: Sequelize.STRING(80), allowNull: true }],
    ["ocrVersion", { type: Sequelize.STRING(40), allowNull: true }],
    [
      "ocrHistorial",
      { type: Sequelize.JSONB, allowNull: false, defaultValue: [] },
    ],
    ["ocrProcesamientoToken", { type: Sequelize.UUID, allowNull: true }],
  ];

  for (const [columnName, definition] of columns) {
    await addColumnIfMissing(
      queryInterface,
      "facturas_fisicas",
      columnName,
      definition,
    );
  }
};

const ensureFacturasPreSyncSchema = async (queryInterface) => {
  const tables = await queryInterface.showAllTables();
  if (!tables.includes("facturas")) return;

  const columns = await queryInterface.describeTable("facturas");
  if (!columns.departamento) {
    await queryInterface.addColumn("facturas", "departamento", {
      type: Sequelize.STRING(20),
      allowNull: true,
    });
  }
  for (const [columnName, definition] of [
    ["cargadoPorId", { type: Sequelize.INTEGER, allowNull: true }],
    ["categoria", { type: Sequelize.STRING(40), allowNull: true }],
    ["revisada", { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false }],
    ["revisadaAt", { type: Sequelize.DATE, allowNull: true }],
    ["revisadaPorId", { type: Sequelize.INTEGER, allowNull: true }],
  ]) {
    await addColumnIfMissing(queryInterface, "facturas", columnName, definition);
  }
  const optionalColumns = [
    "fechaFactura",
    "proveedor",
    "identificacionProveedor",
    "numeroFactura",
    "subtotal",
    "iva",
    "total",
    "formaPago",
    "estado",
    "enlaceFoto",
    "observaciones",
    "tipo",
    "nombreArchivoJson",
    "payloadOriginal",
    // Puede existir en instalaciones anteriores. Se conserva como dato
    // historico, pero sin una relacion ni obligatoriedad.
    "cargadoPorId",
  ].filter((columnName) => columns[columnName]);

  const nullableChanges = optionalColumns
    .map((columnName) => `ALTER COLUMN "${columnName}" DROP NOT NULL`)
    .join(",\n      ");

  await sequelize.query(`
    ${nullableChanges
      ? `ALTER TABLE public.facturas\n      ${nullableChanges};`
      : ""}

    UPDATE public.facturas
    SET departamento = 'LOGISTICA'
    WHERE departamento IS NULL;

    ALTER TABLE public.facturas
      ALTER COLUMN departamento SET DEFAULT 'LOGISTICA',
      ALTER COLUMN departamento SET NOT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'facturas_departamento_check'
          AND conrelid = 'public.facturas'::regclass
      ) THEN
        ALTER TABLE public.facturas
          ADD CONSTRAINT facturas_departamento_check
          CHECK (departamento IN ('LOGISTICA', 'COMERCIAL', 'SISTEMAS'));
      END IF;
    END $$;

    CREATE INDEX IF NOT EXISTS facturas_departamento_idx
      ON public.facturas (departamento);

    DROP INDEX IF EXISTS public.facturas_numero_factura_unique;

    CREATE INDEX IF NOT EXISTS facturas_numero_factura_idx
      ON public.facturas ("numeroFactura");

    CREATE INDEX IF NOT EXISTS facturas_cargado_por_idx
      ON public.facturas ("cargadoPorId");

    CREATE INDEX IF NOT EXISTS facturas_revisada_idx
      ON public.facturas (revisada);

    CREATE INDEX IF NOT EXISTS facturas_categoria_idx
      ON public.facturas (categoria);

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

    DO $$
    DECLARE
      relacion RECORD;
    BEGIN
      FOR relacion IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'public.facturas'::regclass
          AND contype = 'f'
      LOOP
        EXECUTE format(
          'ALTER TABLE public.facturas DROP CONSTRAINT %I',
          relacion.conname
        );
      END LOOP;
    END $$;
  `);
};

const ensureConsejoEjecutivoSchema = async (tables) => {
  if (
    !tables.includes("consejo_ejecutivo_planes") ||
    !tables.includes("consejo_ejecutivo_salas")
  ) {
    return;
  }

  await sequelize.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint AS constraint_info
        JOIN LATERAL unnest(constraint_info.conkey) AS key_column(attnum)
          ON TRUE
        JOIN pg_attribute AS attribute_info
          ON attribute_info.attrelid = constraint_info.conrelid
         AND attribute_info.attnum = key_column.attnum
        WHERE constraint_info.contype = 'f'
          AND constraint_info.conrelid = 'consejo_ejecutivo_planes'::regclass
          AND attribute_info.attname = 'salaId'
      ) THEN
        ALTER TABLE consejo_ejecutivo_planes
          ADD CONSTRAINT consejo_ejecutivo_planes_sala_id_fkey
          FOREIGN KEY ("salaId") REFERENCES consejo_ejecutivo_salas(id)
          ON UPDATE CASCADE ON DELETE RESTRICT;
      END IF;
    END $$;
  `);
};

const ensureTicketsTiPreSyncSchema = async (queryInterface) => {
  // La secuencia es independiente de sequelize.sync y garantiza códigos
  // concurrentes aun cuando la tabla todavía no haya sido creada.
  await sequelize.query(`
    CREATE SEQUENCE IF NOT EXISTS sistemas_tickets_codigo_seq
      START WITH 1 INCREMENT BY 1;
  `);

  const tables = await queryInterface.showAllTables();
  if (!tables.includes("sistemas_tickets")) return;

  await addColumnIfMissing(queryInterface, "sistemas_tickets", "fechaInicio", {
    type: Sequelize.DATEONLY,
    allowNull: true,
  });
  await addColumnIfMissing(queryInterface, "sistemas_tickets", "fechaEstimada", {
    type: Sequelize.DATEONLY,
    allowNull: true,
  });

  await sequelize.query(`
    UPDATE sistemas_tickets
    SET "fechaInicio" = LEAST(
      ("createdAt" AT TIME ZONE 'America/Guayaquil')::date,
      COALESCE(
        "fechaEstimada",
        ("createdAt" AT TIME ZONE 'America/Guayaquil')::date
      )
    )
    WHERE "fechaInicio" IS NULL;

    UPDATE sistemas_tickets
    SET "fechaEstimada" = "fechaInicio"
    WHERE "fechaEstimada" IS NULL;

    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'sistemas_tickets_estado_chk'
          AND conrelid = 'sistemas_tickets'::regclass
          AND pg_get_constraintdef(oid) NOT LIKE '%Construcción%'
      ) THEN
        ALTER TABLE sistemas_tickets
          DROP CONSTRAINT sistemas_tickets_estado_chk;
      END IF;

      IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'sistemas_tickets_motivo_terminal_chk'
          AND conrelid = 'sistemas_tickets'::regclass
      ) THEN
        ALTER TABLE sistemas_tickets
          DROP CONSTRAINT sistemas_tickets_motivo_terminal_chk;
      END IF;
    END $$;

    UPDATE sistemas_tickets
    SET
      estado = CASE
        WHEN estado IN ('En análisis', 'Aprobado', 'En construcción', 'Construcción')
          THEN 'Construcción'
        WHEN estado IN ('En pruebas', 'Pruebas') THEN 'Pruebas'
        WHEN estado IN ('En producción', 'Cerrado', 'Producción') THEN 'Producción'
        WHEN estado IN ('Rechazado', 'Cancelado') THEN 'Solicitado'
        ELSE estado
      END,
      "fechaFinalizacion" = CASE
        WHEN estado IN ('En producción', 'Cerrado', 'Producción')
          THEN COALESCE("fechaFinalizacion", "updatedAt", NOW())
        ELSE NULL
      END
    WHERE estado NOT IN ('Solicitado', 'Construcción', 'Pruebas', 'Producción')
       OR (estado = 'Producción' AND "fechaFinalizacion" IS NULL);

    ALTER TABLE sistemas_tickets
      ALTER COLUMN "fechaInicio" SET NOT NULL,
      ALTER COLUMN "fechaEstimada" SET NOT NULL;

    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sistemas_tickets_estado_chk'
          AND conrelid = 'sistemas_tickets'::regclass
      ) THEN
        ALTER TABLE sistemas_tickets
          ADD CONSTRAINT sistemas_tickets_estado_chk
          CHECK (estado IN ('Solicitado', 'Construcción', 'Pruebas', 'Producción'));
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sistemas_tickets_fechas_chk'
          AND conrelid = 'sistemas_tickets'::regclass
      ) THEN
        ALTER TABLE sistemas_tickets
          ADD CONSTRAINT sistemas_tickets_fechas_chk
          CHECK ("fechaEstimada" >= "fechaInicio");
      END IF;
    END $$;

    DO $$
    DECLARE
      ultimo_codigo BIGINT;
      valor_secuencia BIGINT;
    BEGIN
      SELECT MAX(NULLIF(REGEXP_REPLACE(codigo, '\\D', '', 'g'), '')::BIGINT)
      INTO ultimo_codigo
      FROM sistemas_tickets;

      IF ultimo_codigo IS NOT NULL THEN
        SELECT last_value INTO valor_secuencia FROM sistemas_tickets_codigo_seq;
        PERFORM setval(
          'sistemas_tickets_codigo_seq',
          GREATEST(ultimo_codigo, valor_secuencia),
          TRUE
        );
      END IF;
    END $$;
  `);
};

const connectDB = async () => {
  try {
    await sequelize.authenticate();
    console.log("Conectado a PostgreSQL exitosamente");

    const queryInterface = sequelize.getQueryInterface();
    await ensureRequiredFeatureTables(queryInterface);
    await ensureGhlRepartoExecutionControlSchema(queryInterface);
    await ensureGhlRepartoCapacitySchema(queryInterface);
    await ensureGhlAdvisorAvailabilitySchema(queryInterface);
    await ensureGhlRefreshExcludedStagesSchema(queryInterface);
    await ensureGhlFlowScheduleSchema(queryInterface);
    await ensureControlFinancieroPreSyncSchema(queryInterface);
    await ensureConsejoEjecutivoPreSyncSchema(queryInterface);
    await ensureFacturasPreSyncSchema(queryInterface);
    await ensureFacturasFisicasOcrPreSyncSchema(queryInterface);
    await ensureReporteCajaUsuarioAgenciaPreSyncSchema(queryInterface);
    await ensureEgresosCreditekEntradasPreSyncSchema(queryInterface);
    await ensureEntregaOperacionSchema(queryInterface);
    await ensureEntregaTipoSchema(queryInterface);
    await ensureTicketsTiPreSyncSchema(queryInterface);
    await ensureUphoneCedulaSchema(queryInterface);
    await ensureUsuariosLaboralesPreSyncSchema(queryInterface);
    await ensureUsuariosJornada75PreSyncSchema(queryInterface);
    await ensureUsuariosActivoNominaPreSyncSchema(queryInterface);
    await ensureUsuariosMetaMinimaPreSyncSchema(queryInterface);
    await ensureComisionesParticularesPreSyncSchema(queryInterface);
    await ensureGhlBroadcastQueueSchema(await queryInterface.showAllTables());
    await sequelize.sync({});
    for (const migration of [
      "202610060001-create-logistica-combustible.sql",
      "202610060002-combustible-vehiculo-sin-consumo.sql",
      "202610060003-combustible-catalogo-vehiculos.sql",
      "202611300002-create-ghl-clientes-piso.sql",
      "202611300003-create-ghl-clientes-piso-mensajes.sql",
      "202612030001-create-tiktok-listas.sql",
      "202612070001-create-ghl-tiktok-configuracion.sql",
      "202612140001-create-gastos-vendedores.sql",
      "202612140002-gastos-vendedores-usuario-directo.sql",
      "202612140003-create-caja-usuario-entregas.sql",
      "202612140004-create-facturas-caja-entregas.sql",
      "202612150001-add-fecha-gastos-vendedores.sql",
      "202612230001-create-fichas-ingreso-usuarios.sql",
    ]) {
      await sequelize.query(
        fs.readFileSync(path.join(__dirname, "../migrations", migration), "utf8"),
      );
    }
    await sequelize.query(require("fs").readFileSync(
      require("path").join(__dirname, "../migrations/202609050004-create-egresos-creditek-tipos.sql"), "utf8",
    ));

    const tables = await queryInterface.showAllTables();
    await ensureGhlBroadcastQueueSchema(tables);
    if (tables.includes("pagos_comisiones_equipos_semanales")) {
      await addColumnIfMissing(queryInterface, "pagos_comisiones_equipos_semanales", "cantidadVendedoresComision", {
        type: Sequelize.INTEGER, allowNull: true,
      });
    }
    await ensureControlFinancieroConciliacionManualCajaSchema(tables);

    await ensureCierreCajaSchema(queryInterface, tables);
    await ensureMovimientoCajaSchema(queryInterface, tables);
    await ensureDenominacionesCajaSchema(tables);
    await ensureMarketingSchema(queryInterface, tables);
    await ensureSistemasTareasSchema(queryInterface, tables);
    await ensureInventarioSistemasSchema(queryInterface, tables);
    await ensurePersonasSchema(queryInterface, tables);
    await ensureSecretariosEjecutivosPlanesSchema(queryInterface, tables);
    await ensurePlanesBatallaSchema(queryInterface, tables);
    await ensureConsejoEjecutivoSchema(tables);
    await ensureUsuariosSchema(queryInterface, tables);
    await ensureRolesPagoSchema(tables);
    await ensureComisionesConfiguracionSchema(queryInterface, tables);
    await ensurePagosComisionesSchema(queryInterface, tables);
    await ensureRolesCreditekResumenSchema(queryInterface, tables);
    await ensureNominaSchema(queryInterface, tables);
    await ensureMapaComercialSchema(tables);
    await ensureDetalleEntregasUbicacionSchema(queryInterface, tables);
    const { seedRolesPago } = require("../seeders/rolesPagoSeeder");
    await seedRolesPago();
    const {
      seedComisionesConfiguracion,
    } = require("../seeders/comisionesConfiguracionSeeder");
    await seedComisionesConfiguracion();
    await ensureSupervisorCallCenterComisionesSchema(queryInterface);
    const { seedSancionesConfiguracion } = require("../seeders/sancionesConfiguracionSeeder");
    await seedSancionesConfiguracion();
    const {
      seedMetaMinimaMultaConfiguracion,
    } = require("../seeders/metaMinimaMultaSeeder");
    await seedMetaMinimaMultaConfiguracion();
    const {
      seedReporteCajaUsuarioAgencia,
    } = require("../services/reporteCajaAgenciasService");
    await seedReporteCajaUsuarioAgencia();

    if (tables.includes("precios_venta")) {
      await addColumnIfMissing(queryInterface, "precios_venta", "modeloId", {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "modelos",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      });
    }

    if (tables.includes("ventas")) {
      await addColumnIfMissing(queryInterface, "ventas", "comentarioAuditoria", {
        type: Sequelize.TEXT,
        allowNull: true,
      });
    }

    if (tables.includes("detalle_ventas")) {
      await addColumnIfMissing(queryInterface, "detalle_ventas", "precioVenta", {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
      });

      await addColumnIfMissing(queryInterface, "detalle_ventas", "identificadorAnuncio", {
        type: Sequelize.TEXT,
        allowNull: true,
      });

      await addColumnIfMissing(queryInterface, "detalle_ventas", "referenciaPdf", {
        type: Sequelize.STRING,
        allowNull: true,
      });

      await addColumnIfMissing(queryInterface, "detalle_ventas", "precioVendedorPdf", {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
      });

      await addColumnIfMissing(queryInterface, "detalle_ventas", "entradaPdf", {
        type: Sequelize.DECIMAL(10, 2),
        allowNull: true,
      });

      const detalleVentaColumns = await queryInterface.describeTable("detalle_ventas");
      const columnasReferenciaAntiguas = ["codigoPdf", "imeiPdf"].filter(
        (column) => detalleVentaColumns[column],
      );

      if (columnasReferenciaAntiguas.length > 0) {
        const valoresReferencia = [
          'NULLIF("referenciaPdf", \'\')',
          ...columnasReferenciaAntiguas.map((column) => `NULLIF("${column}", '')`),
          "NULL",
        ].join(", ");

        await sequelize.query(`
          UPDATE detalle_ventas
          SET "referenciaPdf" = COALESCE(${valoresReferencia})
          WHERE "referenciaPdf" IS NULL OR "referenciaPdf" = '';
        `);
      }
    }

    if (tables.includes("costo_historicos")) {
      const columnasCostoHistorico = {
        precioCarga: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
        precioContado: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
        precioTarjetaCredito: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
        margen: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
        margenPorcentual: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
        utilidadSobreCosto: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
        rentabilidad: {
          type: Sequelize.DECIMAL(10, 2),
          allowNull: true,
        },
      };

      for (const [columnName, definition] of Object.entries(
        columnasCostoHistorico
      )) {
        await addColumnIfMissing(
          queryInterface,
          "costo_historicos",
          columnName,
          definition
        );
      }

      await sequelize.query(`
        UPDATE costo_historicos
        SET "precioTarjetaCredito" = "precioContado",
            "updatedAt" = NOW()
        WHERE "precioTarjetaCredito" IS NULL
          AND "precioContado" IS NOT NULL;
      `);
    }

    if (
      tables.includes("usuarios_agencias_permisos") &&
      tables.includes("usuario_agencia") &&
      tables.includes("usuarios_permisos")
    ) {
      await sequelize.query(`
        INSERT INTO usuarios_permisos (
          usuario_id,
          permiso_id,
          activo,
          fecha_inicio,
          fecha_fin
        )
        SELECT DISTINCT
          ua."usuarioId",
          uap.permiso_id,
          uap.activo,
          uap.fecha_inicio,
          uap.fecha_fin
        FROM usuarios_agencias_permisos uap
        INNER JOIN usuario_agencia ua 
          ON ua.id = uap.usuario_agencia_id
        WHERE uap.activo = true
        ON CONFLICT (usuario_id, permiso_id) DO NOTHING;
      `);
    }

    if (tables.includes("usuarios") && tables.includes("usuarios_roles")) {
      await sequelize.query(`
        INSERT INTO usuarios_roles (
          usuario_id,
          rol_id,
          activo
        )
        SELECT
          id,
          "rolId",
          true
        FROM usuarios
        WHERE "rolId" IS NOT NULL
        ON CONFLICT (usuario_id, rol_id) DO NOTHING;
      `);
    }

    if (tables.includes("usuarios") && tables.includes("usuarios_roles_pago")) {
      await sequelize.query(`
        INSERT INTO usuarios_roles_pago (
          usuario_id,
          rol_pago_id
        )
        SELECT
          id,
          "rolPagoId"
        FROM usuarios
        WHERE "rolPagoId" IS NOT NULL
        ON CONFLICT (usuario_id, rol_pago_id) DO NOTHING;
      `);
    }

    console.log("Tablas sincronizadas correctamente");
  } catch (error) {
    console.error("Error de conexion o sincronizacion:", error);
    process.exit(1);
  }
};

module.exports = {
  sequelize,
  connectDB,
  ensureEntregaOperacionSchema,
  ensureEntregaTipoSchema,
  ensureFacturasPreSyncSchema,
  ensureFacturasFisicasOcrPreSyncSchema,
  ensureGhlAdvisorAvailabilitySchema,
  ensureGhlRepartoCapacitySchema,
  ensureGhlRefreshExcludedStagesSchema,
  ensureGhlRepartoExecutionControlSchema,
  ensureGhlFlowScheduleSchema,
  ensureRequiredFeatureTables,
  ensureTicketsTiPreSyncSchema,
  ensureUphoneCedulaSchema,
};

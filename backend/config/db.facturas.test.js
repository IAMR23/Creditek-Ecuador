const { sequelize, ensureFacturasPreSyncSchema } = require("./db");

describe("pre-sync de facturas", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("permite nulos y elimina relaciones antes del sync", async () => {
    const queryInterface = {
      showAllTables: jest.fn().mockResolvedValue(["facturas"]),
      describeTable: jest.fn().mockResolvedValue({
        fechaFactura: {},
        identificacionProveedor: {},
        proveedor: {},
        numeroFactura: {},
        subtotal: {},
        iva: {},
        total: {},
        formaPago: {},
        estado: {},
        enlaceFoto: {},
        observaciones: {},
        tipo: {},
        nombreArchivoJson: {},
        payloadOriginal: {},
        cargadoPorId: {},
      }),
      addColumn: jest.fn().mockResolvedValue(undefined),
    };
    const query = jest.spyOn(sequelize, "query").mockResolvedValue([]);

    await ensureFacturasPreSyncSchema(queryInterface);

    expect(queryInterface.describeTable).toHaveBeenCalledWith("facturas");
    expect(queryInterface.addColumn).toHaveBeenCalledWith(
      "facturas",
      "departamento",
      expect.objectContaining({ allowNull: true }),
    );
    for (const field of ["revisada", "revisadaAt", "revisadaPorId"]) {
      expect(queryInterface.addColumn).toHaveBeenCalledWith(
        "facturas",
        field,
        expect.any(Object),
      );
    }
    expect(query).toHaveBeenCalledTimes(1);
    const sql = query.mock.calls[0][0];
    for (const field of [
      "fechaFactura",
      "identificacionProveedor",
      "proveedor",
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
      "cargadoPorId",
    ]) {
      expect(sql).toContain(`ALTER COLUMN "${field}" DROP NOT NULL`);
    }
    expect(sql).toMatch(/contype = 'f'/i);
    expect(sql).toMatch(/SET departamento = 'LOGISTICA'/i);
    expect(sql).toMatch(/ALTER COLUMN departamento SET NOT NULL/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS facturas_departamento_idx/i);
    expect(sql).toMatch(/DROP INDEX IF EXISTS public\.facturas_numero_factura_unique/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS facturas_numero_factura_idx/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS facturas_cargado_por_idx/i);
    expect(sql).toMatch(/CREATE INDEX IF NOT EXISTS facturas_revisada_idx/i);
    expect(sql).toMatch(/pg_get_constraintdef/i);
    expect(sql).toContain("'PAPELERIA'");
    expect(sql).toContain("'VARIOS'");
    expect(sql).toMatch(/DROP CONSTRAINT/i);
    expect(sql).not.toMatch(/\bDELETE\b|DROP\s+TABLE/i);
  });

  test("no ejecuta cambios si la tabla todavia no existe", async () => {
    const queryInterface = {
      showAllTables: jest.fn().mockResolvedValue([]),
      describeTable: jest.fn(),
    };
    const query = jest.spyOn(sequelize, "query").mockResolvedValue([]);

    await ensureFacturasPreSyncSchema(queryInterface);

    expect(queryInterface.describeTable).not.toHaveBeenCalled();
    expect(query).not.toHaveBeenCalled();
  });
});

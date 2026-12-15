jest.mock("../config/db", () => ({
  sequelize: {
    col: jest.fn((value) => ({ col: value })),
    define: jest.fn(() => ({})),
    fn: jest.fn((name, ...args) => ({ fn: name, args })),
    transaction: jest.fn((callback) => callback({ id: "test-transaction" })),
  },
}));
jest.mock("../models/FacturaRegistro", () => ({}));
jest.mock("../models/FacturaCajaEntrega", () => ({
  create: jest.fn(),
  findAll: jest.fn(),
}));
jest.mock("../models/Usuario", () => ({ findByPk: jest.fn() }));
jest.mock("fs/promises", () => ({
  mkdir: jest.fn(),
  writeFile: jest.fn(),
  unlink: jest.fn(),
}));

const {
  actualizarFactura,
  actualizarFacturaDesdeJson,
  cargarJsonTexto,
  crearEntregaCaja,
  crearFacturaDesdeFoto,
  eliminarFactura,
  extraerFacturas,
  guardarFotoFactura,
  listar,
  limitesDashboardCategorias,
  marcarRevisada,
  normalizarFactura,
  normalizarDepartamento,
  normalizarFiltros,
  normalizarFechaFoto,
  normalizarFormaPagoFoto,
  normalizarMonto,
  normalizarTotalFoto,
  normalizarCategoriaFactura,
  normalizarTipoDocumentoFoto,
  obtenerDashboardCategorias,
  obtenerControlCaja,
  parsearExcel,
  validarFotoFactura,
} = require("./facturasService");
const FacturaRegistro = require("../models/FacturaRegistro");
const FacturaCajaEntrega = require("../models/FacturaCajaEntrega");
const Usuario = require("../models/Usuario");
const fs = require("fs/promises");
const ExcelJS = require("exceljs");

describe("facturasService", () => {
  test("normaliza encabezados visibles y montos ecuatorianos", () => {
    expect(
      normalizarFactura({
        "Fecha de factura": "19/10/2026",
        Proveedor: "Proveedor Uno",
        "RUC / Cédula": "1790012345001",
        "N.º de factura": "001-001-000123456",
        Subtotal: "$ 1.250,50",
        IVA: "187,58",
        Total: "1.438,08",
        "Forma de pago": "Transferencia",
        Estado: "Pagada",
        "Enlace a la foto": "https://example.com/factura.jpg",
        Observaciones: "Carga inicial",
        TIPO: "Compra",
      }),
    ).toEqual({
      fechaFactura: "2026-10-19",
      proveedor: "Proveedor Uno",
      identificacionProveedor: "1790012345001",
      numeroFactura: "001-001-000123456",
      subtotal: 1250.5,
      iva: 187.58,
      total: 1438.08,
      formaPago: "Transferencia",
      estado: "Pagada",
      enlaceFoto: "https://example.com/factura.jpg",
      observaciones: "Carga inicial",
      tipo: "Compra",
      departamento: "LOGISTICA",
    });
  });

  test("acepta arreglo, objeto facturas y registro individual", () => {
    expect(extraerFacturas([{ a: 1 }])).toHaveLength(1);
    expect(extraerFacturas({ facturas: [{ a: 1 }, { a: 2 }] })).toHaveLength(2);
    expect(extraerFacturas({ a: 1 })).toEqual([{ a: 1 }]);
  });

  test("normaliza los departamentos permitidos y rechaza valores desconocidos", () => {
    expect(normalizarDepartamento("logística")).toBe("LOGISTICA");
    expect(normalizarDepartamento(" comercial ")).toBe("COMERCIAL");
    expect(normalizarDepartamento("Sistemas")).toBe("SISTEMAS");
    expect(() => normalizarDepartamento("Contabilidad")).toThrow(/Departamento no valido/);
  });

  test("asigna Logistica por defecto al importar una factura", () => {
    expect(normalizarFactura({ numeroFactura: "DEP-001" })).toMatchObject({
      departamento: "LOGISTICA",
    });
  });

  test("acepta facturas sin RUC o cedula y deja la identificacion vacia", () => {
    expect(
      normalizarFactura({
        fechaFactura: "2026-10-19",
        proveedor: "Proveedor sin identificacion",
        numeroFactura: "SIN-RUC-001",
        subtotal: 100,
        iva: 15,
        total: 115,
        formaPago: "Efectivo",
        estado: "Pagada",
        tipo: "Compra",
      }),
    ).toMatchObject({
      identificacionProveedor: null,
      numeroFactura: "SIN-RUC-001",
    });
  });

  test("carga un total inconsistente y registra la advertencia en observaciones", () => {
    const base = {
      fechaFactura: "2026-10-19",
      proveedor: "Proveedor",
      ruc: "1790012345001",
      numeroFactura: "001",
      subtotal: 100,
      iva: 15,
      total: 115,
      formaPago: "Efectivo",
      estado: "Pagada",
      tipo: "Compra",
    };

    expect(
      normalizarFactura({
        ...base,
        total: 114,
        observaciones: "Dato recibido del proveedor",
      }),
    ).toMatchObject({
      total: 114,
      observaciones:
        "Advertencia: Subtotal mas IVA no coincide con el total | Dato recibido del proveedor",
    });
  });

  test("carga campos permitidos vacios sin generar advertencias", () => {
    expect(
      normalizarFactura({
        fechaFactura: "2026-10-19",
        total: 115,
        estado: "Pagada",
        tipo: "Compra",
      }),
    ).toMatchObject({
      proveedor: null,
      numeroFactura: null,
      subtotal: null,
      iva: null,
      formaPago: null,
      observaciones: null,
    });
  });

  test("carga enlaces no seguros como vacios y registra la advertencia", () => {
    const base = {
      fechaFactura: "2026-10-19",
      proveedor: "Proveedor",
      ruc: "1790012345001",
      numeroFactura: "001",
      subtotal: 100,
      iva: 15,
      total: 115,
      formaPago: "Efectivo",
      estado: "Pagada",
      tipo: "Compra",
    };
    expect(
      normalizarFactura({ ...base, enlaceFoto: "javascript:alert(1)" }),
    ).toMatchObject({
      enlaceFoto: null,
      observaciones:
        "Advertencia: Enlace a la foto no es una URL http o https valida",
    });
  });

  test("carga una factura sin ningun campo", () => {
    expect(normalizarFactura({})).toMatchObject({
      fechaFactura: null,
      proveedor: null,
      numeroFactura: null,
      subtotal: null,
      iva: null,
      total: null,
      formaPago: null,
      estado: null,
      tipo: null,
      observaciones: null,
    });
  });

  test("rechaza montos negativos", () => {
    expect(normalizarMonto("-1.00")).toBeNull();
  });

  test("acepta una foto WEBP ligera y valida su firma", () => {
    const buffer = Buffer.from("RIFF0000WEBPimagen");
    expect(
      validarFotoFactura({
        buffer,
        size: buffer.length,
        mimetype: "image/webp",
      }),
    ).toBe(".webp");
  });

  test("acepta fotos JPEG y PNG ligeras con firma valida", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    expect(validarFotoFactura({ buffer: jpeg, size: jpeg.length, mimetype: "image/jpeg" }))
      .toBe(".jpg");
    expect(validarFotoFactura({ buffer: png, size: png.length, mimetype: "image/png" }))
      .toBe(".png");
  });

  test.each([
    ["Factura", "Factura"],
    ["nota de venta", "Nota de Venta"],
    ["OTROS", "Otros"],
  ])("normaliza el tipo de documento del repartidor: %s", (entrada, esperado) => {
    expect(normalizarTipoDocumentoFoto(entrada)).toBe(esperado);
  });

  test.each([undefined, "", "Recibo"])(
    "exige un tipo de documento permitido al repartidor",
    (tipo) => {
      expect(() => normalizarTipoDocumentoFoto(tipo)).toThrow(
        /Selecciona el tipo de documento/,
      );
    },
  );

  test.each([
    ["Indrive", "INDRIVE"],
    ["Envío de mercadería", "ENVIO_MERCADERIA"],
    ["peaje", "PEAJE"],
    ["Gasolina", "GASOLINA"],
    ["comida", "COMIDA"],
    ["Mantenimiento y repuestos", "MANTENIMIENTO_REPUESTOS"],
    ["Papelería", "PAPELERIA"],
    ["Varios", "VARIOS"],
  ])("normaliza la categoria de factura: %s", (entrada, esperado) => {
    expect(normalizarCategoriaFactura(entrada)).toBe(esperado);
  });

  test.each([undefined, "", "Hospedaje"])(
    "exige una categoria permitida para la foto",
    (categoria) => {
      expect(() => normalizarCategoriaFactura(categoria)).toThrow(
        /Selecciona una categoria/,
      );
    },
  );

  test("guarda el tipo seleccionado junto con la foto de Gerencia", async () => {
    const factura = {
      id: 7,
      enlaceFoto: null,
      update: jest.fn(async function update(datos) {
        Object.assign(this, datos);
      }),
      toJSON() {
        return { ...this, update: undefined, toJSON: undefined };
      },
    };
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(factura);
    fs.mkdir.mockResolvedValue();
    fs.writeFile.mockResolvedValue();

    const resultado = await guardarFotoFactura({
      id: 7,
      file: {
        buffer: Buffer.from("RIFF0000WEBPimagen"),
        size: 20,
        mimetype: "image/webp",
      },
      userId: 3,
      tipo: "Nota de Venta",
      categoria: "Mantenimiento y repuestos",
      total: "115.58",
      fechaFactura: "2026-12-08",
      formaPago: "Transferencia",
    });

    expect(factura.update).toHaveBeenCalledWith(expect.objectContaining({
      tipo: "Nota de Venta",
      categoria: "MANTENIMIENTO_REPUESTOS",
      total: 115.58,
      fechaFactura: "2026-12-08",
      formaPago: "Transferencia",
      cargadoPorId: 3,
      revisada: false,
    }));
    expect(resultado.tipo).toBe("Nota de Venta");
    expect(resultado.categoria).toBe("MANTENIMIENTO_REPUESTOS");
  });

  test("el repartidor crea la factura con la categoria seleccionada", async () => {
    FacturaRegistro.create = jest.fn(async (datos) => datos);
    fs.mkdir.mockResolvedValue();
    fs.writeFile.mockResolvedValue();

    const resultado = await crearFacturaDesdeFoto({
      file: {
        buffer: Buffer.from("RIFF0000WEBPimagen"),
        size: 20,
        mimetype: "image/webp",
      },
      userId: 9,
      tipo: "Factura",
      categoria: "Envio de mercaderia",
      total: "42,50",
      fechaFactura: "2026-12-09",
      formaPago: "Efectivo",
    });

    expect(FacturaRegistro.create).toHaveBeenCalledWith(expect.objectContaining({
      cargadoPorId: 9,
      tipo: "Factura",
      categoria: "ENVIO_MERCADERIA",
      total: 42.5,
      fechaFactura: "2026-12-09",
      formaPago: "Efectivo",
      departamento: "LOGISTICA",
    }));
    expect(resultado.categoria).toBe("ENVIO_MERCADERIA");
    expect(resultado.total).toBe(42.5);
  });

  test.each([undefined, "", "12.345", "USD 12", "-1"])(
    "rechaza un total de foto invalido: %s",
    (total) => {
      expect(() => normalizarTotalFoto(total)).toThrow(/total|numeros/i);
    },
  );

  test.each([
    ["0", 0],
    ["15", 15],
    ["15.5", 15.5],
    ["15,50", 15.5],
  ])("acepta el total de foto %s", (entrada, esperado) => {
    expect(normalizarTotalFoto(entrada)).toBe(esperado);
  });

  test("valida la fecha seleccionada para la foto", () => {
    expect(normalizarFechaFoto("2026-12-09")).toBe("2026-12-09");
    expect(() => normalizarFechaFoto("2026-13-40")).toThrow(/fecha.*no es valida/i);
  });

  test.each([
    ["efectivo", "Efectivo"],
    ["TRANSFERENCIA", "Transferencia"],
    ["Tarjeta", "Tarjeta"],
  ])("normaliza la forma de pago de foto %s", (entrada, esperado) => {
    expect(normalizarFormaPagoFoto(entrada)).toBe(esperado);
  });

  test("rechaza una forma de pago de foto no permitida", () => {
    expect(() => normalizarFormaPagoFoto("Cheque")).toThrow(/forma de pago/i);
  });

  test("elimina definitivamente el registro y su foto local", async () => {
    const factura = {
      id: 7,
      enlaceFoto: "/uploads/facturas/factura.webp",
      destroy: jest.fn().mockResolvedValue(),
    };
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(factura);
    fs.unlink.mockResolvedValue();

    await expect(eliminarFactura({ id: 7 })).resolves.toEqual({ id: 7 });

    expect(factura.destroy).toHaveBeenCalledTimes(1);
    expect(fs.unlink).toHaveBeenCalledWith(expect.stringMatching(/factura\.webp$/));
  });

  test("no elimina una factura inexistente", async () => {
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(null);

    await expect(eliminarFactura({ id: 999 })).rejects.toMatchObject({ statusCode: 404 });
  });

  test("rechaza una imagen cuya firma no coincide con el formato", () => {
    const buffer = Buffer.from("contenido que no es una imagen");
    expect(() =>
      validarFotoFactura({
        buffer,
        size: buffer.length,
        mimetype: "image/webp",
      }),
    ).toThrow(/WEBP valido/);
  });

  test("elimina el archivo fisico si falla el registro de la factura", async () => {
    const errorDb = new Error("fallo de base de datos");
    FacturaRegistro.create = jest.fn().mockRejectedValue(errorDb);
    fs.mkdir.mockResolvedValue();
    fs.writeFile.mockResolvedValue();
    fs.unlink.mockResolvedValue();

    await expect(crearFacturaDesdeFoto({
      file: {
        buffer: Buffer.from("RIFF0000WEBPimagen"),
        size: 20,
        mimetype: "image/webp",
      },
      userId: 9,
      tipo: "Factura",
      categoria: "COMIDA",
      total: "10.00",
      fechaFactura: "2026-12-15",
      formaPago: "Efectivo",
    })).rejects.toBe(errorDb);

    expect(fs.unlink).toHaveBeenCalledWith(expect.stringMatching(/\.webp$/));
  });

  test("aplica juntos todos los filtros del listado", () => {
    const { Op } = require("sequelize");
    const where = normalizarFiltros({
      busqueda: "Proveedor Uno",
      estado: "Pendiente",
      tipo: "Factura",
      formaPago: "Transferencia",
      departamento: "logistica",
      cargadoPorId: "9",
      fechaInicio: "2026-11-01",
      fechaFin: "2026-11-30",
    });

    expect(where).toMatchObject({
      estado: "Pendiente",
      tipo: "Factura",
      formaPago: "Transferencia",
      departamento: "LOGISTICA",
      cargadoPorId: 9,
    });
    expect(where[Op.or]).toHaveLength(9);
    expect(where.fechaFactura[Op.gte]).toBe("2026-11-01");
    expect(where.fechaFactura[Op.lte]).toBe("2026-11-30");
    expect(where.createdAt).toBeUndefined();
  });

  test.each([
    [{ fechaInicio: "2026-11-30", fechaFin: "2026-11-01" }, /fecha inicial de la factura/],
    [{ fechaInicio: "2026-02-31" }, /fecha inicial de la factura no es valida/],
  ])("rechaza rangos de fecha invalidos", (filtros, mensaje) => {
    expect(() => normalizarFiltros(filtros)).toThrow(mensaje);
  });

  test("rechaza contenido pegado que no sea JSON valido", async () => {
    await expect(
      cargarJsonTexto({ contenido: "{invalido", usuarioId: 9 }),
    ).rejects.toThrow(/no es un JSON valido/);
  });

  test("convierte la primera hoja de Excel en facturas", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Facturas");
    sheet.addRow([
      "Fecha de factura",
      "Proveedor",
      "RUC / Cedula",
      "N. de factura",
      "Subtotal",
      "IVA",
      "Total",
      "Forma de pago",
      "Estado",
      "Enlace a la foto",
      "Observaciones",
      "TIPO",
    ]);
    sheet.addRow([
      new Date("2026-10-19T00:00:00.000Z"),
      "Proveedor Excel",
      "1790012345001",
      "001-001-0003",
      100,
      15,
      115,
      "Transferencia",
      "Pagada",
      "https://example.com/factura.jpg",
      "Desde Excel",
      "Compra",
    ]);
    const rows = await parsearExcel(Buffer.from(await workbook.xlsx.writeBuffer()));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      Proveedor: "Proveedor Excel",
      "N. de factura": "001-001-0003",
      Total: 115,
    });
    expect(normalizarFactura(rows[0])).toMatchObject({
      fechaFactura: "2026-10-19",
      proveedor: "Proveedor Excel",
      identificacionProveedor: "1790012345001",
      numeroFactura: "001-001-0003",
      subtotal: 100,
      iva: 15,
      total: 115,
    });
  });

  test("permite numeros repetidos dentro de la misma carga", async () => {
    FacturaRegistro.bulkCreate = jest.fn(async (registros) => registros);

    const resultado = await cargarJsonTexto({
      contenido: JSON.stringify([
        { numeroFactura: "001-001-0001" },
        { numeroFactura: "001-001-0001" },
      ]),
    });

    expect(resultado).toHaveLength(2);
    expect(FacturaRegistro.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ numeroFactura: "001-001-0001" }),
        expect.objectContaining({ numeroFactura: "001-001-0001" }),
      ]),
      expect.objectContaining({ validate: true, returning: true }),
    );
  });

  test("actualiza los campos editables de una factura", async () => {
    const factura = {
      id: 7,
      numeroFactura: "001-001-0001",
      update: jest.fn(async function update(datos) {
        Object.assign(this, datos);
      }),
      toJSON() {
        return { ...this, update: undefined, toJSON: undefined };
      },
    };
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(factura);
    FacturaRegistro.findOne = jest.fn().mockResolvedValue(null);

    await expect(
      actualizarFactura({
        id: 7,
        payload: {
          proveedor: " Proveedor actualizado ",
          numeroFactura: "001-001-0002",
          subtotal: "100,50",
          iva: "15,08",
          total: "115,58",
          departamento: "comercial",
        },
      }),
    ).resolves.toMatchObject({
      id: 7,
      proveedor: "Proveedor actualizado",
      numeroFactura: "001-001-0002",
      subtotal: 100.5,
      iva: 15.08,
      total: 115.58,
      departamento: "COMERCIAL",
    });
    expect(factura.update).toHaveBeenCalled();
  });

  test("permite editar una factura con un numero ya registrado", async () => {
    const factura = {
      id: 7,
      numeroFactura: "001-001-0001",
      update: jest.fn(async function update(datos) {
        Object.assign(this, datos);
      }),
      toJSON() {
        return { ...this, update: undefined, toJSON: undefined };
      },
    };
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(factura);

    await expect(
      actualizarFactura({ id: 7, payload: { numeroFactura: "001-001-0002" } }),
    ).resolves.toMatchObject({ numeroFactura: "001-001-0002" });
  });

  test("actualiza una factura desde un JSON sin borrar campos ausentes", async () => {
    const factura = {
      id: 7,
      proveedor: "Proveedor anterior",
      categoria: "COMIDA",
      enlaceFoto: "/uploads/facturas/factura.webp",
      update: jest.fn(async function update(datos) {
        Object.assign(this, datos);
      }),
      toJSON() {
        return { ...this, update: undefined, toJSON: undefined };
      },
    };
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(factura);
    const contenido = Buffer.from(JSON.stringify({
      proveedor: "Proveedor JSON",
      total: 42.5,
      categoria: "Gasolina",
    }));

    const resultado = await actualizarFacturaDesdeJson({
      id: 7,
      file: {
        buffer: contenido,
        size: contenido.length,
        originalname: "factura-7.json",
      },
    });

    expect(factura.update).toHaveBeenCalledWith(expect.objectContaining({
      proveedor: "Proveedor JSON",
      total: 42.5,
      categoria: "GASOLINA",
      nombreArchivoJson: "factura-7.json",
    }));
    expect(resultado.enlaceFoto).toBe("/uploads/facturas/factura.webp");
  });

  test("rechaza editar desde un JSON con varias facturas", async () => {
    const contenido = Buffer.from(JSON.stringify([{ total: 10 }, { total: 20 }]));
    await expect(actualizarFacturaDesdeJson({
      id: 7,
      file: {
        buffer: contenido,
        size: contenido.length,
        originalname: "varias.json",
      },
    })).rejects.toThrow(/exactamente una factura/);
  });

  test("alterna una foto entre revisada y pendiente sin impedir volver a consultarla", async () => {
    const factura = {
      id: 7,
      enlaceFoto: "/uploads/facturas/factura.webp",
      revisada: false,
      revisadaAt: null,
      revisadaPorId: null,
      update: jest.fn(async function update(datos) {
        Object.assign(this, datos);
      }),
      toJSON() {
        return { ...this, update: undefined, toJSON: undefined };
      },
    };
    FacturaRegistro.findByPk = jest.fn().mockResolvedValue(factura);

    const resultado = await marcarRevisada({ id: 7, userId: 3 });

    expect(resultado).toMatchObject({ revisada: true, revisadaPorId: 3 });
    expect(resultado.revisadaAt).toBeInstanceOf(Date);
    expect(factura.enlaceFoto).toBe("/uploads/facturas/factura.webp");

    const pendiente = await marcarRevisada({ id: 7, userId: 3 });

    expect(pendiente).toMatchObject({
      revisada: false,
      revisadaAt: null,
      revisadaPorId: null,
    });
  });

  test("filtra facturas por departamento", () => {
    expect(normalizarFiltros({ departamento: "sistemas" }))
      .toMatchObject({ departamento: "SISTEMAS" });
  });

  test("filtra facturas por el usuario que las subio", () => {
    expect(normalizarFiltros({ cargadoPorId: "9" })).toMatchObject({ cargadoPorId: 9 });
  });

  test("ordena el historial por la fecha de carga mas reciente", async () => {
    FacturaRegistro.findAndCountAll = jest.fn().mockResolvedValue({
      rows: [],
      count: 0,
    });
    FacturaRegistro.sum = jest.fn().mockResolvedValue(0);
    FacturaRegistro.findAll = jest.fn().mockResolvedValue([]);

    await listar({ page: 1, limit: 25 });

    expect(FacturaRegistro.findAndCountAll).toHaveBeenCalledWith(
      expect.objectContaining({
        order: [["createdAt", "DESC"], ["id", "DESC"]],
      }),
    );
  });

  test("devuelve el catalogo de usuarios que han subido facturas", async () => {
    FacturaRegistro.findAndCountAll = jest.fn().mockResolvedValue({ rows: [], count: 0 });
    FacturaRegistro.sum = jest.fn().mockResolvedValue(0);
    FacturaRegistro.findAll = jest.fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ cargadoPorId: 9 }]);
    require("../models/Usuario").findAll = jest.fn().mockResolvedValue([
      { id: 9, nombre: "Repartidor Uno", usuario: "repartidor1" },
    ]);

    const resultado = await listar({ page: 1, limit: 25 });

    expect(resultado.catalogos.usuariosCarga).toEqual([
      { id: 9, nombre: "Repartidor Uno", usuario: "repartidor1" },
    ]);
  });

  test.each([
    ["HOY", undefined, "2026-12-02", "2026-12-02"],
    ["SEMANA", undefined, "2026-11-30", "2026-12-06"],
    ["ULTIMOS_7_DIAS", undefined, "2026-11-26", "2026-12-02"],
    ["MES", "2026-10", "2026-10-01", "2026-10-31"],
    ["ANIO", undefined, "2026-01-01", "2026-12-31"],
  ])("calcula el periodo %s en horario de Ecuador", (periodo, mes, inicio, fin) => {
    expect(limitesDashboardCategorias(
      { periodo, mes },
      new Date("2026-12-02T18:00:00.000Z"),
    )).toMatchObject({ fechaInicio: inicio, fechaFin: fin });
  });

  test("calcula un rango personalizado inclusivo en horario de Ecuador", () => {
    expect(limitesDashboardCategorias({
      periodo: "RANGO",
      fechaInicio: "2026-10-05",
      fechaFin: "2026-10-18",
    }, new Date("2026-12-02T18:00:00.000Z"))).toMatchObject({
      fechaInicio: "2026-10-05",
      fechaFin: "2026-10-18",
    });
  });

  test("rechaza un rango personalizado invertido", () => {
    expect(() => limitesDashboardCategorias({
      periodo: "RANGO",
      fechaInicio: "2026-10-18",
      fechaFin: "2026-10-05",
    })).toThrow(/fecha inicial no puede ser posterior/);
  });

  test("resume montos y cantidades por categoria", async () => {
    FacturaRegistro.findAll = jest.fn().mockResolvedValue([
      { categoria: "GASOLINA", cantidad: "2", monto: "45.50" },
      { categoria: "COMIDA", cantidad: "1", monto: "12.25" },
      { categoria: null, cantidad: "3", monto: "0" },
    ]);

    const resultado = await obtenerDashboardCategorias({ periodo: "HOY" });

    expect(resultado).toMatchObject({ totalFacturas: 6, montoTotal: 57.75 });
    expect(resultado.categorias).toEqual(expect.arrayContaining([
      { categoria: "GASOLINA", cantidad: 2, monto: 45.5 },
      { categoria: "COMIDA", cantidad: 1, monto: 12.25 },
      { categoria: "SIN_CATEGORIA", cantidad: 3, monto: 0 },
    ]));
  });

  test("filtra el dashboard por el usuario que subio la factura", async () => {
    FacturaRegistro.findAll = jest.fn().mockResolvedValue([]);

    await obtenerDashboardCategorias({ periodo: "HOY", cargadoPorId: "9" });

    expect(FacturaRegistro.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        cargadoPorId: 9,
        fechaFactura: expect.any(Object),
      }),
    }));
  });

  test("aplica al dashboard los mismos filtros del listado sobre la fecha de factura", async () => {
    const { Op } = require("sequelize");
    FacturaRegistro.findAll = jest.fn().mockResolvedValue([]);

    await obtenerDashboardCategorias({
      periodo: "RANGO",
      fechaInicio: "2026-10-05",
      fechaFin: "2026-10-18",
      estado: "Pendiente",
      tipo: "Factura",
      formaPago: "Efectivo",
      departamento: "logistica",
      cargadoPorId: "9",
    });

    const { where } = FacturaRegistro.findAll.mock.calls[0][0];
    expect(where).toMatchObject({
      estado: "Pendiente",
      tipo: "Factura",
      formaPago: "Efectivo",
      departamento: "LOGISTICA",
      cargadoPorId: 9,
    });
    expect(where.fechaFactura[Op.gte]).toBe("2026-10-05");
    expect(where.fechaFactura[Op.lte]).toBe("2026-10-18");
    expect(where.createdAt).toBeUndefined();
  });

  test("registra caja recibida para el usuario seleccionado", async () => {
    Usuario.findByPk.mockResolvedValue({ id: 8, nombre: "María" });
    FacturaCajaEntrega.create.mockResolvedValue({
      id: 4,
      usuarioId: 8,
      valorInicial: "250.00",
      fechaRecepcion: "2026-12-14",
      creadoPorId: 3,
    });
    const resultado = await crearEntregaCaja({
      userId: 3,
      payload: { usuarioId: 8, valor: "250", fechaRecepcion: "2026-12-14" },
    });
    expect(FacturaCajaEntrega.create).toHaveBeenCalledWith({
      usuarioId: 8,
      valorInicial: 250,
      fechaRecepcion: "2026-12-14",
      creadoPorId: 3,
    });
    expect(resultado).toEqual(expect.objectContaining({ usuario: "María", saldo: 250 }));
  });

  test("descuenta las facturas de la caja vigente segun la fecha de ingreso", async () => {
    FacturaCajaEntrega.findAll.mockResolvedValue([
      { id: 1, usuarioId: 8, valorInicial: "200", fechaRecepcion: "2026-12-01", usuario: { nombre: "María" } },
      { id: 2, usuarioId: 8, valorInicial: "100", fechaRecepcion: "2026-12-10", usuario: { nombre: "María" } },
    ]);
    FacturaRegistro.findAll = jest.fn().mockResolvedValue([
      { id: 10, cargadoPorId: 15, createdAt: "2026-12-05T15:00:00.000Z", numeroFactura: "001", proveedor: "Proveedor A", total: "30" },
      { id: 11, cargadoPorId: 16, createdAt: "2026-12-12T15:00:00.000Z", numeroFactura: "002", proveedor: "Proveedor B", total: "25.50" },
    ]);
    const resultado = await obtenerControlCaja({});
    expect(resultado.entregasCaja).toEqual([
      expect.objectContaining({ id: 2, descontado: 25.5, saldo: 74.5 }),
      expect.objectContaining({ id: 1, descontado: 30, saldo: 170 }),
    ]);
    expect(resultado.resumenCaja).toEqual({ recibido: 300, descontado: 55.5, saldo: 244.5 });
  });

  test("descuenta de Paul una factura subida por otro usuario desde la fecha de entrega", async () => {
    FacturaCajaEntrega.findAll.mockResolvedValue([
      { id: 3, usuarioId: 8, valorInicial: "100", fechaRecepcion: "2026-12-09", usuario: { nombre: "Paul" } },
    ]);
    FacturaRegistro.findAll = jest.fn().mockResolvedValue([
      {
        id: 12,
        cargadoPorId: 25,
        fechaFactura: "2026-12-01",
        createdAt: "2026-12-09T15:00:00.000Z",
        total: "35.50",
      },
    ]);

    const resultado = await obtenerControlCaja({});

    expect(resultado.entregasCaja[0]).toEqual(expect.objectContaining({
      id: 3,
      descontado: 35.5,
      saldo: 64.5,
    }));
    expect(FacturaRegistro.findAll).toHaveBeenCalledWith(expect.objectContaining({
      attributes: ["id", "createdAt", "total"],
      order: [["createdAt", "ASC"], ["id", "ASC"]],
    }));
  });
});

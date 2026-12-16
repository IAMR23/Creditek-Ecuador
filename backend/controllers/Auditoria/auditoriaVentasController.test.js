jest.mock("../../models/ConciliacionModeloTv", () => ({
  findOne: jest.fn(),
}));

jest.mock("../../models/ConciliacionModeloCelular", () => ({
  findOne: jest.fn(),
}));

jest.mock("../../models/DetalleVenta", () => ({
  update: jest.fn(),
  findAndCountAll: jest.fn(),
}));

jest.mock("../../services/auditoriaVentasPdfService", () => ({
  auditarVentasDesdeDirectorio: jest.fn(),
  auditarVentasDesdeRegistros: jest.fn(),
}));

jest.mock("../../services/auditoriaVentasPersistenciaService", () => ({
  actualizarComentarioResultadoAuditoriaVentasPdf: jest.fn(),
  guardarAuditoriaVentasPdf: jest.fn(),
  obtenerAuditoriaVentasPdfPorId: jest.fn(),
  obtenerAuditoriaVentasPdfPrecargada: jest.fn(),
}));

jest.mock("../../services/controlFinancieroAuditoriaService", () => ({
  obtenerRegistrosAuditoriaDesdeControlFinanciero: jest.fn(),
}));

jest.mock("../../services/auditoriaVentasCajaService", () => ({
  auditarVentasContadoContraCaja: jest.fn(),
}));

const ConciliacionModeloTv = require("../../models/ConciliacionModeloTv");
const ConciliacionModeloCelular = require("../../models/ConciliacionModeloCelular");
const CostoHistorico = require("../../models/CostoHistorico");
const DetalleVenta = require("../../models/DetalleVenta");
const Task = require("../../models/Task");
const Usuario = require("../../models/Usuario");
const UsuarioAgencia = require("../../models/UsuarioAgencia");
const Venta = require("../../models/Venta");
const Entrega = require("../../models/Entrega");
const { Op } = require("sequelize");
const {
  auditarVentasDesdeDirectorio,
  auditarVentasDesdeRegistros,
} = require("../../services/auditoriaVentasPdfService");
const {
  actualizarComentarioResultadoAuditoriaVentasPdf,
  guardarAuditoriaVentasPdf,
  obtenerAuditoriaVentasPdfPorId,
  obtenerAuditoriaVentasPdfPrecargada,
} = require("../../services/auditoriaVentasPersistenciaService");
const {
  obtenerRegistrosAuditoriaDesdeControlFinanciero,
} = require("../../services/controlFinancieroAuditoriaService");
const {
  auditarVentasContadoContraCaja,
} = require("../../services/auditoriaVentasCajaService");
const controller = require("./auditoriaVentasController");

describe("buscarVentasAuditoriaPaginadas", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test("pagina los detalles y devuelve las columnas de auditoria", async () => {
    const detalle = {
      id: 501,
      ventaId: 90,
      modeloId: 7,
      contrato: "CTR-90",
      precioVenta: "120.00",
      precioVendedor: "125.00",
      precioUnitario: "120.00",
      costo: 80,
      margen: 40,
      entrada: 10,
      alcance: 2,
      referenciaPdf: "IMEI-1",
      precioVendedorPdf: 125,
      entradaPdf: 10,
      observacionDetalle: "Detalle",
      modelo: { id: 7, nombre: "A1" },
      dispositivoMarca: {
        dispositivo: { id: 1, nombre: "CELULAR" },
        marca: { id: 2, nombre: "MARCA" },
      },
      formaPago: { id: 1, nombre: "CONTADO" },
      venta: {
        id: 90,
        fecha: "2026-12-14",
        activo: true,
        observacion: "Venta",
        cliente: { id: 3, cliente: "Ana", cedula: "123", telefono: "099" },
        origen: { id: 1, nombre: "Local" },
        usuarioAgencia: {
          id: 4,
          usuario: { id: 5, nombre: "Vendedor" },
          agencia: { id: 6, nombre: "Quito" },
        },
      },
    };
    DetalleVenta.findAndCountAll.mockResolvedValue({ count: 31, rows: [detalle] });
    jest.spyOn(CostoHistorico, "findAll").mockResolvedValue([]);
    const req = {
      query: {
        pagina: "2",
        limite: "10",
        nombre: "Ana",
        cedula: "123",
        telefono: "099",
      },
    };
    const res = { json: jest.fn(), status: jest.fn() };
    res.status.mockReturnValue(res);

    await controller.buscarVentasAuditoriaPaginadas(req, res);

    expect(DetalleVenta.findAndCountAll).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 10, offset: 10 }),
    );
    const consulta = DetalleVenta.findAndCountAll.mock.calls[0][0];
    const clienteInclude = consulta.include[0].include.find(
      (include) => include.as === "cliente",
    );
    expect(clienteInclude.required).toBe(true);
    expect(clienteInclude.where[Op.and]).toEqual([
      { cliente: { [Op.iLike]: "%Ana%" } },
      { cedula: { [Op.iLike]: "%123%" } },
      { telefono: { [Op.iLike]: "%099%" } },
    ]);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        ventas: [expect.objectContaining({ id: 90, cedula: "123", contrato: "CTR-90" })],
        paginacion: { pagina: 2, limite: 10, total: 31, totalPaginas: 4 },
      }),
    );
  });
});

describe("precio de carga historico en ventas auditoria", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("usa el precio historico vigente sin modificar la venta almacenada", async () => {
    const detalleAnterior = {
      modeloId: 71,
      formaPagoId: 1,
      formaPago: { id: 1, nombre: "CREDITO" },
      precioVenta: "100.00",
      precioVendedor: "105.00",
    };
    const detallePosterior = {
      modeloId: 71,
      formaPagoId: 1,
      formaPago: { id: 1, nombre: "CREDITO" },
      precioVenta: "110.00",
      precioVendedor: "115.00",
    };
    const ventas = [
      { fecha: "2026-07-15", detalleVenta: [detalleAnterior] },
      { fecha: "2026-08-10", detalleVenta: [detallePosterior] },
    ];

    jest.spyOn(CostoHistorico, "findAll").mockResolvedValue([
      {
        id: 2,
        modeloId: 71,
        fechaCompra: "2026-08-01",
        precioCarga: "140.00",
      },
      {
        id: 1,
        modeloId: 71,
        fechaCompra: "2026-01-01",
        precioCarga: "120.00",
      },
    ]);

    await controller.aplicarPreciosHistoricosAuditoria(ventas);

    expect(detalleAnterior.precioCargaAuditoria).toBe(120);
    expect(detallePosterior.precioCargaAuditoria).toBe(140);
    expect(detalleAnterior.precioVenta).toBe("100.00");
    expect(detallePosterior.precioVenta).toBe("110.00");
  });

  test("formatea el precio historico como Precio Carga y conserva el respaldo anterior", () => {
    const venta = crearVentaTv({ ventaId: 3802, detalleId: 3678 });
    venta.detalleVenta[0].precioCargaAuditoria = 135;

    expect(controller.formatearReporte([venta])[0].precioVenta).toBe(135);

    delete venta.detalleVenta[0].precioCargaAuditoria;
    expect(controller.formatearReporte([venta])[0].precioVenta).toBe(100);
  });
});

describe("obtenerControlCajaVentasContado", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  test("consulta ventas contado y cruza todas las cajas del mismo dia", async () => {
    const ventas = [{ id: 1, detalleVenta: [] }];
    const reporte = [{ id: 1, cierreCaja: "CONTADO", formaPago: "Efectivo" }];
    jest.spyOn(controller, "obtenerReporteAuditoria").mockResolvedValue(ventas);
    jest.spyOn(controller, "formatearReporte").mockReturnValue(reporte);
    auditarVentasContadoContraCaja.mockResolvedValue({
      resumen: { totalVentasContado: 1 },
      resultados: [{ ventaId: 1, estado: "COINCIDE_CAJA" }],
    });
    const req = {
      query: {
        fechaInicio: "2026-09-22",
        fechaFin: "2026-09-22",
        agenciaId: "4",
      },
    };
    const res = { json: jest.fn(), status: jest.fn() };
    res.status.mockReturnValue(res);

    await controller.obtenerControlCajaVentasContado(req, res);

    const filtrosReporte = controller.obtenerReporteAuditoria.mock.calls[0][0];
    expect(filtrosReporte).toEqual(
      expect.objectContaining({
        fechaInicio: "2026-09-22",
        fechaFin: "2026-09-22",
        agenciaId: "4",
      }),
    );
    expect(filtrosReporte).not.toHaveProperty("cierreCaja");
    expect(auditarVentasContadoContraCaja).toHaveBeenCalledWith({ ventas: reporte });
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      resumen: { totalVentasContado: 1 },
      resultados: [{ ventaId: 1, estado: "COINCIDE_CAJA" }],
    });
  });

  test("exige el rango de fechas", async () => {
    const req = { query: { fechaInicio: "2026-09-22" } };
    const res = { json: jest.fn(), status: jest.fn() };
    res.status.mockReturnValue(res);

    await controller.obtenerControlCajaVentasContado(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(auditarVentasContadoContraCaja).not.toHaveBeenCalled();
  });
});

describe("formatearReporteEntregas", () => {
  test("incluye la ubicacion del cliente registrada en el detalle", () => {
    const [fila] = controller.formatearReporteEntregas([
      {
        id: 15,
        fecha: "2026-09-21",
        activo: true,
        estado: "Pendiente",
        cliente: { cedula: "0102030405", cliente: "Cliente prueba" },
        detalleEntregas: [
          {
            id: 30,
            ubicacion: "https://maps.google.com/?q=-0.18,-78.47",
          },
        ],
      },
    ]);

    expect(fila.ubicacion).toBe("https://maps.google.com/?q=-0.18,-78.47");
  });
});

describe("filtros de producto del dashboard", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("filtra las ventas por varios modelos y por marca", async () => {
    const findAll = jest.spyOn(Venta, "findAll").mockResolvedValue([]);

    await controller.obtenerReporteGerencia({
      fechaInicio: "2026-12-01",
      fechaFin: "2026-12-31",
      marcaId: "8",
      modeloId: "4,5",
    });

    const consulta = findAll.mock.calls[0][0];
    const detalle = consulta.include.find((item) => item.as === "detalleVenta");
    const dispositivoMarca = detalle.include.find(
      (item) => item.as === "dispositivoMarca",
    );
    const marca = dispositivoMarca.include.find((item) => item.as === "marca");

    expect(detalle.required).toBe(true);
    expect(detalle.where.modeloId).toEqual({ [Op.in]: [4, 5] });
    expect(dispositivoMarca.required).toBe(true);
    expect(marca.required).toBe(true);
    expect(marca.where.id).toEqual({ [Op.in]: [8] });
  });
});

describe("obtenerEntregasPorVendedorDashboard", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("incluye los procesos completos usando la evidencia existente", async () => {
    const findAll = jest.spyOn(Entrega, "findAll").mockResolvedValue([
      {
        id: 1,
        estado: "Pendiente",
        FechaHoraLlamada: null,
        fotoFechaLlamada: null,
        usuarioAgencia: {
          usuario: { id: 10, nombre: "Ana" },
          agencia: { id: 2, nombre: "Norte" },
        },
      },
      {
        id: 2,
        estado: "Entregado",
        FechaHoraLlamada: "2026-08-24T09:30",
        fotoFechaLlamada: "/uploads/ventas/llamada.jpg",
        usuarioAgencia: {
          usuario: { id: 10, nombre: "Ana" },
          agencia: { id: 2, nombre: "Norte" },
        },
      },
    ]);

    const resultado = await controller.obtenerEntregasPorVendedorDashboard({
      fechaInicio: "2026-08-01",
      fechaFin: "2026-08-25",
      agenciaId: "2",
      vendedorId: "10",
      marcaId: "8",
      modeloId: "4,5",
    });

    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: [
          "id",
          "estado",
          "FechaHoraLlamada",
          "fotoFechaLlamada",
        ],
      }),
    );
    const consulta = findAll.mock.calls[0][0];
    const detalle = consulta.include.find((item) => item.as === "detalleEntregas");
    expect(detalle.required).toBe(true);
    expect(detalle.where.modeloId).toEqual({ [Op.in]: [4, 5] });
    expect(
      detalle.include[0].include[0].where.id,
    ).toEqual({ [Op.in]: [8] });
    expect(resultado).toEqual(
      expect.objectContaining({
        totales: { Ana: 2 },
        procesosCompletos: 1,
      }),
    );
  });
});

describe("obtenerEntregasPorHoraCreacionDashboard", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("agrupa createdAt por las 24 horas de Ecuador y conserva horas vacias", async () => {
    const findAll = jest.spyOn(Entrega, "findAll").mockResolvedValue([
      { id: 1, createdAt: "2026-08-24T14:15:00.000Z" },
      { id: 2, createdAt: "2026-08-24T14:50:00.000Z" },
      { id: 3, createdAt: "2026-08-24T23:10:00.000Z" },
    ]);

    const resultado =
      await controller.obtenerEntregasPorHoraCreacionDashboard({
        fechaInicio: "2026-08-01",
        fechaFin: "2026-08-25",
        agenciaId: "2,3",
        vendedorId: "10",
      });

    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: ["id", "createdAt"],
        where: expect.objectContaining({ activo: true }),
      }),
    );
    expect(resultado).toHaveLength(24);
    expect(resultado[0]).toEqual({
      hora: "00:00",
      cantidad: 0,
      promedioDiario: 0,
    });
    expect(resultado[9]).toEqual({
      hora: "09:00",
      cantidad: 2,
      promedioDiario: 0.08,
    });
    expect(resultado[18]).toEqual({
      hora: "18:00",
      cantidad: 1,
      promedioDiario: 0.04,
    });
  });
});

const crearVentaTv = ({ ventaId, detalleId, contrato = "CONTRATO" }) => ({
  id: ventaId,
  usuarioAgenciaId: 12,
  fecha: "2026-07-16",
  activo: true,
  cliente: {
    cliente: "MISMO CLIENTE",
    cedula: "",
  },
  usuarioAgencia: {
    id: 12,
    agencia: { id: 3, nombre: "AGENCIA" },
    usuario: { id: 5, nombre: "VENDEDOR" },
  },
  origen: { nombre: "ORIGEN" },
  detalleVenta: [
    {
      id: detalleId,
      modeloId: 71,
      modelo: { nombre: "TV 32 PULG" },
      dispositivoMarca: {
        dispositivo: { nombre: "TV" },
        marca: { nombre: "ZITRO" },
      },
      formaPagoId: 1,
      formaPago: { nombre: "CREDITO" },
      precioUnitario: 100,
      precioVenta: 100,
      precioVendedor: 100,
      entrada: 10,
      cierreCaja: "CREDITV",
      contrato,
      referenciaPdf: "",
    },
  ],
});

const crearRegistroPdfTv = ({ factura, fecha }) => ({
  origen: "PDF_CREDITV",
  factura,
  fecha,
  cliente: "MISMO CLIENTE",
  codigo_pdf: "LA32ZEC",
  modelo_normalizado: "ZITRO 32",
  valor_ventas: 100,
  valor_ventas_detectado: true,
  precio_vendedor_detectado: true,
  entrada: 10,
  entrada_detectada: true,
});

const crearVentaCelular = () => ({
  ...crearVentaTv({ ventaId: 3801, detalleId: 3677 }),
  detalleVenta: [
    {
      ...crearVentaTv({ ventaId: 3801, detalleId: 3677 }).detalleVenta[0],
      id: 3677,
      modeloId: 72,
      modelo: { nombre: "CELULAR PRUEBA" },
      dispositivoMarca: {
        dispositivo: { nombre: "CELULAR" },
        marca: { nombre: "MARCA" },
      },
    },
  ],
});

describe("auditarRegistrosPdf", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    ConciliacionModeloTv.findOne.mockResolvedValue({
      modeloRveId: 71,
      modeloRveNombre: "TV 32 PULG",
    });
    ConciliacionModeloCelular.findOne.mockResolvedValue({
      modeloRveId: 72,
      modeloRveNombre: "CELULAR PRUEBA",
    });
    DetalleVenta.update.mockResolvedValue([1]);
  });

  it("asigna dos filas TV equivalentes a dos detalles RVE distintos", async () => {
    const ventas = [
      crearVentaTv({ ventaId: 3799, detalleId: 3675 }),
      crearVentaTv({ ventaId: 3800, detalleId: 3676 }),
    ];
    const registrosPdf = [
      crearRegistroPdfTv({ factura: "PDF-1", fecha: "7/16/26 8:02 PM" }),
      crearRegistroPdfTv({ factura: "PDF-2", fecha: "7/16/26 8:21 PM" }),
    ];

    const auditoria = await controller.auditarRegistrosPdf({
      tipo: "TV",
      registrosPdf,
      ventas,
    });

    expect(auditoria.resultados).toHaveLength(2);
    expect(
      auditoria.resultados.map((fila) => [
        fila.detalleVentaId,
        fila.observacionError,
      ]),
    ).toEqual([
      [3675, "OK"],
      [3676, "OK"],
    ]);
    expect(DetalleVenta.update).toHaveBeenNthCalledWith(
      1,
      {
        referenciaPdf: "LA32ZEC",
        contrato: "PDF-1",
        precioVendedorPdf: 100,
        entradaPdf: 10,
      },
      { where: { id: 3675 } },
    );
    expect(DetalleVenta.update).toHaveBeenNthCalledWith(
      2,
      {
        referenciaPdf: "LA32ZEC",
        contrato: "PDF-2",
        precioVendedorPdf: 100,
        entradaPdf: 10,
      },
      { where: { id: 3676 } },
    );
    expect(auditoria.resultados.map((fila) => fila.contrato)).toEqual([
      "PDF-1",
      "PDF-2",
    ]);
  });

  it("usa el contrato para asociar cada PDF con su detalle correcto", async () => {
    const ventas = [
      crearVentaTv({
        ventaId: 3799,
        detalleId: 3675,
        contrato: "TV-001",
      }),
      crearVentaTv({
        ventaId: 3800,
        detalleId: 3676,
        contrato: "TV-002",
      }),
    ];
    const registrosPdf = [
      crearRegistroPdfTv({ factura: "TV-002", fecha: "7/16/26 8:02 PM" }),
      crearRegistroPdfTv({ factura: "TV-001", fecha: "7/16/26 8:21 PM" }),
    ];

    const auditoria = await controller.auditarRegistrosPdf({
      tipo: "TV",
      registrosPdf,
      ventas,
    });

    expect(DetalleVenta.update).toHaveBeenNthCalledWith(
      1,
      {
        referenciaPdf: "LA32ZEC",
        contrato: "TV-002",
        precioVendedorPdf: 100,
        entradaPdf: 10,
      },
      { where: { id: 3676 } },
    );
    expect(DetalleVenta.update).toHaveBeenNthCalledWith(
      2,
      {
        referenciaPdf: "LA32ZEC",
        contrato: "TV-001",
        precioVendedorPdf: 100,
        entradaPdf: 10,
      },
      { where: { id: 3675 } },
    );
    expect(
      auditoria.resultados.map((fila) => [
        fila.detalleVentaId,
        fila.contrato,
      ]),
    ).toEqual([
      [3675, "TV-001"],
      [3676, "TV-002"],
    ]);
  });

  it("no marca celulares como faltantes al auditar un PDF de TV", async () => {
    const ventas = [
      crearVentaTv({ ventaId: 3799, detalleId: 3675 }),
      crearVentaCelular(),
    ];

    const auditoria = await controller.auditarRegistrosPdf({
      tipo: "TV",
      registrosPdf: [
        crearRegistroPdfTv({ factura: "PDF-1", fecha: "7/16/26 8:02 PM" }),
      ],
      ventas,
    });

    expect(auditoria.resultados).toHaveLength(1);
    expect(auditoria.resultados[0]).toEqual(
      expect.objectContaining({ detalleVentaId: 3675, observacionError: "OK" }),
    );
  });

  it("asocia el contrato y el IMEI del PDF de celular con la venta", async () => {
    const ventaCelular = crearVentaCelular();
    ventaCelular.detalleVenta[0].contrato = "";

    const auditoria = await controller.auditarRegistrosPdf({
      tipo: "CELULAR",
      registrosPdf: [
        {
          factura: "CEL-9001",
          fecha: "7/16/26 8:02 PM",
          cliente: "MISMO CLIENTE",
          codigo_pdf: "CELULAR PRUEBA",
          modelo_normalizado: "CELULAR PRUEBA",
          imei: "123456789012345",
          valor_ventas: 100,
          valor_ventas_detectado: true,
          precio_vendedor_detectado: true,
          entrada: 10,
          entrada_detectada: true,
        },
      ],
      ventas: [ventaCelular],
    });

    expect(DetalleVenta.update).toHaveBeenCalledWith(
      {
        referenciaPdf: "123456789012345",
        contrato: "CEL-9001",
        precioVendedorPdf: 100,
        entradaPdf: 10,
      },
      { where: { id: 3677 } },
    );
    expect(auditoria.resultados[0]).toEqual(
      expect.objectContaining({
        detalleVentaId: 3677,
        contrato: "CEL-9001",
        referenciaPdf: "123456789012345",
      }),
    );
  });

  it("no sobrescribe los valores UPH persistidos cuando el PDF no los detecta", async () => {
    const ventaCelular = crearVentaCelular();
    ventaCelular.detalleVenta[0].precioVendedorPdf = "95.50";
    ventaCelular.detalleVenta[0].entradaPdf = "12.25";

    const auditoria = await controller.auditarRegistrosPdf({
      tipo: "CELULAR",
      registrosPdf: [
        {
          factura: "CEL-9002",
          fecha: "7/16/26 8:02 PM",
          cliente: "MISMO CLIENTE",
          codigo_pdf: "CELULAR PRUEBA",
          modelo_normalizado: "CELULAR PRUEBA",
          imei: "123456789012346",
          valor_ventas_detectado: false,
          precio_vendedor_detectado: false,
          entrada_detectada: false,
        },
      ],
      ventas: [ventaCelular],
    });

    expect(DetalleVenta.update).toHaveBeenCalledWith(
      {
        referenciaPdf: "123456789012346",
        contrato: "CEL-9002",
      },
      { where: { id: 3677 } },
    );
    expect(auditoria.resultados[0]).toEqual(
      expect.objectContaining({
        precioVendedorPdf: null,
        entradaPdf: null,
      }),
    );
  });
});

describe("auditarVentasDesdePdf", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("conserva la respuesta del endpoint manual usando el servicio comun", async () => {
    const resultado = {
      ok: true,
      tipo: "TV",
      resumen: {
        pdfsProcesados: 1,
        registrosPdf: 2,
        registrosPdfValidos: 2,
        dispositivosCreditoPdf: 2,
        dispositivosCreditoRve: 2,
        diferenciaCredito: 0,
        criterioCreditoRve: "formaPago credito",
        ventasComparadas: 2,
        erroresDetectados: 0,
        erroresExtraccion: 0,
      },
      ventas: [],
      errores: [],
    };
    auditarVentasDesdeDirectorio.mockResolvedValue(resultado);
    const req = {
      body: {
        tipo: "tv",
        fechaInicio: "2026-07-25",
        fechaFin: "2026-07-25",
        agenciaId: "4",
      },
      files: [{ originalname: "venta-tv.pdf" }],
      user: { id: 7 },
      app: { get: jest.fn() },
      auditoriaTempRoot: "C:/temp/auditoria-manual-test",
      auditoriaInputDir: "C:/temp/auditoria-manual-test/input",
    };
    const res = {
      json: jest.fn(),
      status: jest.fn(),
    };
    res.status.mockReturnValue(res);

    await controller.auditarVentasDesdePdf(req, res);

    expect(auditarVentasDesdeDirectorio).toHaveBeenCalledWith(
      expect.objectContaining({
        tipo: "TV",
        fechaInicio: "2026-07-25",
        fechaFin: "2026-07-25",
        usuarioId: 7,
        filtros: expect.objectContaining({ agenciaId: "4" }),
        persistirAuditoriaVentasPdf: guardarAuditoriaVentasPdf,
      }),
    );
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(resultado);
  });

  test("devuelve una auditoria automatica precargada sin exponer registros internos", async () => {
    obtenerRegistrosAuditoriaDesdeControlFinanciero.mockResolvedValue({
      tipo: "TV",
      fechaInicio: "2026-07-25",
      fechaFin: "2026-07-25",
      cargaIds: [25],
      registrosPdf: [{ factura: "TV-1" }],
      totalRegistrosPdf: 1,
      pdfsProcesados: 1,
    });
    obtenerAuditoriaVentasPdfPrecargada.mockResolvedValue({
      id: 51,
      tipo: "TV",
      fechaInicio: "2026-07-25",
      fechaFin: "2026-07-25",
      origen: "CAJA",
      estado: "COMPLETADA_CON_INCONSISTENCIAS",
      registrosPdf: [{ factura: "INTERNO" }],
      resultados: [{ detalleVentaId: 10, observacionError: "NO_EN_PDF" }],
      resumen: { erroresDetectados: 1 },
      errores: [],
      updatedAt: "2026-07-25T20:00:00.000Z",
    });
    const req = {
      query: {
        tipo: "TV",
        fechaInicio: "2026-07-25",
        fechaFin: "2026-07-25",
      },
    };
    const res = { json: jest.fn(), status: jest.fn() };
    res.status.mockReturnValue(res);

    await controller.obtenerAuditoriaPdfPrecargada(req, res);

    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      auditoria: expect.objectContaining({
        id: 51,
        origen: "CAJA",
        ventas: [{ detalleVentaId: 10, observacionError: "NO_EN_PDF" }],
        fuenteControlFinanciero: {
          cargaIds: [25],
          registros: 1,
          archivos: 1,
        },
      }),
    });
    expect(res.json.mock.calls[0][0].auditoria).not.toHaveProperty(
      "registrosPdf",
    );
  });

  test("reaudita desde la carga de Control financiero de la fecha seleccionada", async () => {
    const registrosPdf = [{ factura: "TV-DIA-3" }];
    obtenerRegistrosAuditoriaDesdeControlFinanciero.mockResolvedValue({
      tipo: "TV",
      fechaInicio: "2026-08-03",
      fechaFin: "2026-08-03",
      cargaIds: [33],
      registrosPdf,
      totalRegistrosPdf: 1,
      pdfsProcesados: 1,
    });
    obtenerAuditoriaVentasPdfPrecargada.mockResolvedValue({ id: 70 });
    const resultado = {
      ok: true,
      tipo: "TV",
      resumen: { registrosPdf: 1, erroresDetectados: 1 },
      ventas: [{ observacionError: "NO_EN_PDF" }],
      errores: [],
    };
    auditarVentasDesdeRegistros.mockResolvedValue(resultado);
    const req = {
      body: {
        tipo: "TV",
        fechaInicio: "2026-08-03",
        fechaFin: "2026-08-03",
      },
      user: { id: 7 },
      app: { get: jest.fn() },
    };
    const res = { json: jest.fn(), status: jest.fn() };
    res.status.mockReturnValue(res);

    await controller.reauditarVentasDesdeControlFinanciero(req, res);

    expect(
      obtenerRegistrosAuditoriaDesdeControlFinanciero,
    ).toHaveBeenCalledWith({
      tipo: "TV",
      fechaInicio: "2026-08-03",
      fechaFin: "2026-08-03",
    });
    expect(auditarVentasDesdeRegistros).toHaveBeenCalledWith(
      expect.objectContaining({
        auditoriaId: 70,
        registrosPdf,
        fechaInicio: "2026-08-03",
        fechaFin: "2026-08-03",
        controlFinancieroCargaId: 33,
      }),
    );
    expect(res.json).toHaveBeenCalledWith(resultado);
  });

  test("reaudita los registros persistidos sin necesitar archivos PDF", async () => {
    obtenerAuditoriaVentasPdfPorId.mockResolvedValue({
      id: 52,
      tipo: "CELULAR",
      fechaInicio: "2026-07-25",
      fechaFin: "2026-07-25",
      origen: "CAJA",
      controlFinancieroCargaId: 25,
      registrosPdf: [{ imei: "123" }],
      resultados: [],
      resumen: { registrosPdf: 1, pdfsProcesados: 1 },
      errores: [],
    });
    const resultado = {
      ok: true,
      tipo: "CELULAR",
      resumen: { registrosPdf: 1, erroresDetectados: 0 },
      ventas: [],
      errores: [],
    };
    auditarVentasDesdeRegistros.mockResolvedValue(resultado);
    const req = {
      params: { auditoriaId: "52" },
      body: { agenciaId: "4" },
      user: { id: 7 },
      app: { get: jest.fn() },
    };
    const res = { json: jest.fn(), status: jest.fn() };
    res.status.mockReturnValue(res);

    await controller.reauditarVentasDesdePrecarga(req, res);

    expect(auditarVentasDesdeRegistros).toHaveBeenCalledWith(
      expect.objectContaining({
        auditoriaId: 52,
        tipo: "CELULAR",
        registrosPdf: [{ imei: "123" }],
        controlFinancieroCargaId: 25,
        filtros: expect.objectContaining({ agenciaId: "4" }),
        persistirAuditoriaVentasPdf: guardarAuditoriaVentasPdf,
      }),
    );
    expect(res.json).toHaveBeenCalledWith(resultado);
  });
});

describe("notificarDiferenciasPrecioAuditoria", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("no crea tareas duplicadas cuando ya existe la tarea del detalle", async () => {
    jest.spyOn(Usuario, "findAll").mockResolvedValue([
      {
        id: 15,
        rol: { nombre: "ADMINISTRADOR" },
        roles: [],
      },
    ]);
    const tareaExistente = { id: 99, assignedTo: 15 };
    const findOne = jest.spyOn(Task, "findOne").mockResolvedValue(tareaExistente);
    const create = jest.spyOn(Task, "create").mockResolvedValue({ id: 100 });
    const filas = [
      {
        id: 20,
        detalleVentaId: 30,
        activo: true,
        vendedor: "VENDEDOR PRUEBA",
        precioVenta: 120,
        precioVendedor: 100,
      },
    ];

    await controller.notificarDiferenciasPrecioAuditoria(
      { usuarioId: 7, app: { get: jest.fn() } },
      filas,
    );
    await controller.notificarDiferenciasPrecioAuditoria(
      { usuarioId: 7, app: { get: jest.fn() } },
      filas,
    );

    expect(findOne).toHaveBeenCalledTimes(2);
    expect(create).not.toHaveBeenCalled();
  });
});

describe("comentario de auditoria de ventas", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("incluye el comentario persistido al formatear el reporte", () => {
    const venta = crearVentaTv({ ventaId: 3802, detalleId: 3678 });
    venta.comentarioAuditoria = "Validado contra el contrato";

    const [fila] = controller.formatearReporte([venta]);

    expect(fila.comentarioAuditoria).toBe("Validado contra el contrato");
  });

  test("incluye la observacion del detalle al formatear el reporte", () => {
    const venta = crearVentaTv({ ventaId: 3802, detalleId: 3678 });
    venta.detalleVenta[0].observacionDetalle = "Cliente solicita entrega por la tarde";

    const [fila] = controller.formatearReporte([venta]);

    expect(fila.observacionDetalle).toBe(
      "Cliente solicita entrega por la tarde",
    );
  });

  test("incluye los valores UPH persistidos al formatear el reporte", () => {
    const venta = crearVentaCelular();
    venta.detalleVenta[0].precioVendedorPdf = "95.50";
    venta.detalleVenta[0].entradaPdf = "12.25";

    const [fila] = controller.formatearReporte([venta]);

    expect(fila.precioVendedorPdf).toBe("95.50");
    expect(fila.entradaPdf).toBe("12.25");
  });

  test("guarda un comentario normalizado para la venta", async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(Venta, "findByPk").mockResolvedValue({ id: 3802, update });
    const req = {
      params: { ventaId: "3802" },
      body: { comentarioAuditoria: "  Revisado por auditoria  " },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await controller.actualizarComentarioAuditoriaVenta(req, res);

    expect(Venta.findByPk).toHaveBeenCalledWith(3802);
    expect(update).toHaveBeenCalledWith({
      comentarioAuditoria: "Revisado por auditoria",
    });
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        venta: {
          id: 3802,
          comentarioAuditoria: "Revisado por auditoria",
        },
      }),
    );
  });

  test("permite limpiar el comentario persistido", async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(Venta, "findByPk").mockResolvedValue({ id: 3802, update });
    const req = {
      params: { ventaId: "3802" },
      body: { comentarioAuditoria: "   " },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await controller.actualizarComentarioAuditoriaVenta(req, res);

    expect(update).toHaveBeenCalledWith({ comentarioAuditoria: null });
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        venta: { id: 3802, comentarioAuditoria: "" },
      }),
    );
  });

  test("rechaza comentarios mayores a 2000 caracteres", async () => {
    const findByPk = jest.spyOn(Venta, "findByPk");
    const req = {
      params: { ventaId: "3802" },
      body: { comentarioAuditoria: "a".repeat(2001) },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await controller.actualizarComentarioAuditoriaVenta(req, res);

    expect(findByPk).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  test("guarda el comentario de una fila con error sin venta vinculada", async () => {
    actualizarComentarioResultadoAuditoriaVentasPdf.mockResolvedValue({
      auditoriaId: 70,
      resultadoIndex: 3,
      comentarioAuditoria: "Revisar datos del PDF",
    });
    const req = {
      params: { auditoriaId: "70", resultadoIndex: "3" },
      body: { comentarioAuditoria: "  Revisar datos del PDF  " },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await controller.actualizarComentarioAuditoriaResultadoPdf(req, res);

    expect(actualizarComentarioResultadoAuditoriaVentasPdf).toHaveBeenCalledWith({
      auditoriaId: 70,
      resultadoIndex: 3,
      comentarioAuditoria: "Revisar datos del PDF",
    });
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      message: "Comentario de auditoria actualizado",
      resultado: {
        auditoriaId: 70,
        resultadoIndex: 3,
        comentarioAuditoria: "Revisar datos del PDF",
      },
    });
  });
});

describe("relacion usuario-agencia de ventas auditoria", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("incluye los identificadores de la relacion en el reporte", () => {
    const [fila] = controller.formatearReporte([
      crearVentaTv({ ventaId: 3802, detalleId: 3678 }),
    ]);

    expect(fila).toMatchObject({
      id: 3802,
      usuarioAgenciaId: 12,
      usuarioId: 5,
      agenciaId: 3,
      vendedor: "VENDEDOR",
      local: "AGENCIA",
    });
  });

  test("lista solamente relaciones activas como destinos", async () => {
    jest.spyOn(UsuarioAgencia, "findAll").mockResolvedValue([{
      id: 21,
      usuarioId: 8,
      agenciaId: 4,
      usuario: { id: 8, nombre: "NUEVO VENDEDOR" },
      agencia: { id: 4, nombre: "NUEVA AGENCIA" },
    }]);
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await controller.listarRelacionesUsuarioAgenciaAuditoria({}, res);

    expect(UsuarioAgencia.findAll).toHaveBeenCalledWith(expect.objectContaining({
      where: { activo: true },
    }));
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      relaciones: [{
        id: 21,
        usuarioId: 8,
        agenciaId: 4,
        usuario: { id: 8, nombre: "NUEVO VENDEDOR" },
        agencia: { id: 4, nombre: "NUEVA AGENCIA" },
      }],
    });
  });

  test("cambia la venta a una relacion activa", async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(Venta, "findByPk").mockResolvedValue({ id: 3802, update });
    jest.spyOn(UsuarioAgencia, "findByPk").mockResolvedValue({
      id: 21,
      usuarioId: 8,
      agenciaId: 4,
      activo: true,
      usuario: { id: 8, nombre: "NUEVO VENDEDOR", activo: true },
      agencia: { id: 4, nombre: "NUEVA AGENCIA", activo: true },
    });
    const req = {
      params: { ventaId: "3802" },
      body: { usuarioAgenciaId: 21 },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    await controller.actualizarRelacionVentaAuditoria(req, res);

    expect(update).toHaveBeenCalledWith({ usuarioAgenciaId: 21 });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      ok: true,
      venta: expect.objectContaining({
        id: 3802,
        usuarioAgenciaId: 21,
        vendedor: "NUEVO VENDEDOR",
        agencia: "NUEVA AGENCIA",
      }),
    }));
  });

  test("rechaza una relacion inactiva", async () => {
    const update = jest.fn();
    jest.spyOn(Venta, "findByPk").mockResolvedValue({ id: 3802, update });
    jest.spyOn(UsuarioAgencia, "findByPk").mockResolvedValue({
      id: 21,
      activo: false,
      usuario: { activo: true },
      agencia: { activo: true },
    });
    const req = { params: { ventaId: "3802" }, body: { usuarioAgenciaId: 21 } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await controller.actualizarRelacionVentaAuditoria(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(update).not.toHaveBeenCalled();
  });
});

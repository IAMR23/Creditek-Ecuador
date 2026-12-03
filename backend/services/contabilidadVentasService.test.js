jest.mock("../models/AuditoriaVentaPdf", () => ({ findAll: jest.fn() }));
jest.mock("../models/ControlFinancieroCarga", () => ({}));
jest.mock("../models/ControlFinancieroRegistro", () => ({ findAndCountAll: jest.fn() }));

const { Op } = require("sequelize");
const AuditoriaVentaPdf = require("../models/AuditoriaVentaPdf");
const ControlFinancieroRegistro = require("../models/ControlFinancieroRegistro");
const service = require("./contabilidadVentasService");

describe("contabilidadVentasService", () => {
  beforeEach(() => jest.clearAllMocks());

  test("mapea la venta financiera con vendedor, forma de pago y alcance de auditoria", async () => {
    ControlFinancieroRegistro.findAndCountAll.mockResolvedValue({
      count: 1,
      rows: [{
        id: 91,
        cargaId: 25,
        tipoRegistro: "VENTA_CELULAR",
        contrato: "CTR-100",
        fechaNormalizada: "2026-12-01T15:00:00.000Z",
        cliente: "Cliente Uno",
        modelo: "PHONE X",
        imei: "123456789012345",
        entradas: "25.50",
        carga: { id: 25, fechaReporte: "2026-12-01" },
      }],
    });
    AuditoriaVentaPdf.findAll.mockResolvedValue([{
      id: 8,
      tipo: "CELULAR",
      controlFinancieroCargaId: 25,
      resultados: [{
        controlFinancieroRegistroId: 91,
        id: 300,
        detalleVentaId: 301,
        local: "Matriz",
        vendedor: "Ana Vendedora",
        formaPago: "Crédito",
        alcance: "850.25",
        contrato: "CTR-100",
        referenciaPdf: "123456789012345",
        clientePdf: "Cliente Uno",
      }],
    }]);

    const result = await service.listarVentasContabilidad({
      pagina: 1,
      limite: 25,
      fechaInicio: "2026-12-01",
      fechaFin: "2026-12-02",
    });

    expect(result.ventas[0]).toMatchObject({
      id: 91,
      numeroContrato: "CTR-100",
      agencia: "Matriz",
      cliente: "Cliente Uno",
      vendedor: "Ana Vendedora",
      modelo: "PHONE X",
      imei: "123456789012345",
      formaPago: "Crédito",
      entrada: 25.5,
      alcance: 850.25,
      ventaId: 300,
      detalleVentaId: 301,
      vinculadaAuditoria: true,
    });
    const query = ControlFinancieroRegistro.findAndCountAll.mock.calls[0][0];
    expect(query.where.tipoRegistro[Op.in]).toEqual(["VENTA_TV", "VENTA_CELULAR"]);
    expect(query.include[0].where).toMatchObject({ estado: "ACTIVA" });
    expect(query.include[0].where.fechaReporte[Op.gte]).toBe("2026-12-01");
  });

  test("usa IMEI para auditorias historicas y no inventa datos sin relacion", () => {
    const registros = [
      { id: 1, cargaId: 9, tipoRegistro: "VENTA_CELULAR", imei: "111", contrato: "A" },
      { id: 2, cargaId: 9, tipoRegistro: "VENTA_CELULAR", imei: "222", contrato: "B" },
    ];
    const auditorias = [{
      controlFinancieroCargaId: 9,
      tipo: "CELULAR",
      resultados: [{ referenciaPdf: "111", clientePdf: "Cliente", vendedor: "Vendedor" }],
    }];

    const result = service.vincularResultadosAuditoria(registros, auditorias);
    expect(result[0].auditoria).toMatchObject({ vendedor: "Vendedor" });
    expect(result[1].auditoria).toBeNull();
  });
});

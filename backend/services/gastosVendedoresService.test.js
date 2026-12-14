jest.mock("../models/GastoVendedor", () => ({
  create: jest.fn(),
  findByPk: jest.fn(),
  findAll: jest.fn(),
  findAndCountAll: jest.fn(),
}));
jest.mock("../models/CajaUsuarioEntrega", () => ({
  create: jest.fn(),
  findAll: jest.fn(),
}));
jest.mock("../models/Usuario", () => ({
  findByPk: jest.fn(),
}));

const CajaUsuarioEntrega = require("../models/CajaUsuarioEntrega");
const GastoVendedor = require("../models/GastoVendedor");
const Usuario = require("../models/Usuario");
const servicio = require("./gastosVendedoresService");

describe("gastosVendedoresService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    CajaUsuarioEntrega.findAll.mockResolvedValue([]);
  });

  test("normaliza el valor a dos decimales", () => {
    expect(servicio.normalizarValor("12,345")).toBe(12.35);
  });

  test.each(["", "0", "-2", "texto"])("rechaza el valor inválido %s", (valor) => {
    expect(() => servicio.normalizarValor(valor)).toThrow(/mayor a cero/);
  });

  test("crea el gasto asociado directamente al usuario autenticado", async () => {
    GastoVendedor.create.mockResolvedValue({
      id: 1,
      vendedorId: 5,
      producto: "Internet",
      valor: "20.00",
      documento: "Factura",
      evidencia: "/uploads/gastos-vendedores/a.webp",
    });
    const registro = await servicio.crear({
      user: { id: 5 },
      data: { producto: " Internet ", valor: "20", documento: " Factura " },
      evidencia: "/uploads/gastos-vendedores/a.webp",
    });
    expect(GastoVendedor.create).toHaveBeenCalledWith(expect.objectContaining({
      vendedorId: 5,
      producto: "Internet",
      valor: 20,
      documento: "Factura",
    }));
    expect(GastoVendedor.create.mock.calls[0][0]).not.toHaveProperty("agenciaId");
    expect(registro.valor).toBe(20);
  });

  test("actualiza producto, documento y valor sin cambiar el usuario", async () => {
    const update = jest.fn().mockImplementation(async function update(values) {
      Object.assign(this, values);
    });
    GastoVendedor.findByPk.mockResolvedValue({
      id: 1,
      vendedorId: 5,
      producto: "Internet",
      valor: "20.00",
      documento: "Factura",
      update,
    });
    const registro = await servicio.actualizar({
      id: 1,
      data: { producto: "Taxi", valor: "8,50", documento: "Nota de venta" },
    });
    expect(update).toHaveBeenCalledWith({ producto: "Taxi", valor: 8.5, documento: "Nota de venta" });
    expect(registro.valor).toBe(8.5);
  });

  test("registra el valor y la fecha en que el usuario recibe caja", async () => {
    Usuario.findByPk.mockResolvedValue({ id: 5, nombre: "Ana" });
    CajaUsuarioEntrega.create.mockResolvedValue({
      id: 9,
      usuarioId: 5,
      valorInicial: "100.00",
      fechaRecepcion: "2026-12-14",
      creadoPorId: 1,
    });
    const resultado = await servicio.crearEntregaCaja({
      user: { id: 1 },
      data: { usuarioId: "5", valor: "100", fechaRecepcion: "2026-12-14" },
    });
    expect(CajaUsuarioEntrega.create).toHaveBeenCalledWith(expect.objectContaining({
      usuarioId: 5,
      valorInicial: 100,
      fechaRecepcion: "2026-12-14",
      creadoPorId: 1,
    }));
    expect(resultado).toEqual(expect.objectContaining({ usuario: "Ana", saldo: 100 }));
  });

  test("pagina el control administrativo", async () => {
    GastoVendedor.findAndCountAll.mockResolvedValue({ count: 26, rows: [] });
    const resultado = await servicio.listar({
      user: { id: 1 },
      query: { pagina: "2", limite: "10" },
    });
    expect(GastoVendedor.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      limit: 10,
      offset: 10,
    }));
    expect(resultado.paginacion).toEqual({ pagina: 2, limite: 10, total: 26, totalPaginas: 3 });
  });

  test("descuenta cada gasto de la caja vigente según su fecha", async () => {
    CajaUsuarioEntrega.findAll.mockResolvedValue([
      { id: 1, usuarioId: 5, valorInicial: "100", fechaRecepcion: "2026-12-01", usuario: { nombre: "Ana" } },
      { id: 2, usuarioId: 5, valorInicial: "50", fechaRecepcion: "2026-12-10", usuario: { nombre: "Ana" } },
    ]);
    GastoVendedor.findAll.mockResolvedValue([
      { id: 1, vendedorId: 5, valor: "20", createdAt: "2026-12-05T15:00:00.000Z" },
      { id: 2, vendedorId: 5, valor: "15", createdAt: "2026-12-12T15:00:00.000Z" },
    ]);
    GastoVendedor.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
    const resultado = await servicio.listar({ user: { id: 1 }, query: {} });
    expect(resultado.entregasCaja).toEqual([
      expect.objectContaining({ id: 2, descontado: 15, saldo: 35 }),
      expect.objectContaining({ id: 1, descontado: 20, saldo: 80 }),
    ]);
    expect(resultado.resumenCaja).toEqual({ recibido: 150, descontado: 35, saldo: 115 });
  });

  test("filtra por usuario y tipo de documento", async () => {
    GastoVendedor.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
    await servicio.listar({
      user: { id: 1 },
      query: { usuarioId: "5", documento: "Factura" },
    });
    expect(GastoVendedor.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ vendedorId: "5", documento: "Factura" }),
    }));
  });
});

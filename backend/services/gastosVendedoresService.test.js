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
      fechaGasto: "2026-12-15",
      evidencia: "/uploads/gastos-vendedores/a.webp",
    });
    const registro = await servicio.crear({
      user: { id: 5 },
      data: { producto: " Internet ", valor: "20", documento: " Factura ", fechaGasto: "2026-12-15" },
      evidencia: "/uploads/gastos-vendedores/a.webp",
    });
    expect(GastoVendedor.create).toHaveBeenCalledWith(expect.objectContaining({
      vendedorId: 5,
      producto: "Internet",
      valor: 20,
      documento: "Factura",
      fechaGasto: "2026-12-15",
    }));
    expect(GastoVendedor.create.mock.calls[0][0]).not.toHaveProperty("agenciaId");
    expect(registro.valor).toBe(20);
  });

  test("rechaza una fecha de gasto inválida", () => {
    expect(() => servicio.normalizarFechaGasto("2026-02-30")).toThrow(/Fecha del gasto/);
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

  test("elimina definitivamente un gasto y devuelve su evidencia", async () => {
    const destroy = jest.fn().mockResolvedValue(undefined);
    GastoVendedor.findByPk.mockResolvedValue({
      id: 7,
      evidencia: "/uploads/gastos-vendedores/evidencia.webp",
      destroy,
    });

    await expect(servicio.eliminar({ id: 7 })).resolves.toEqual({
      id: 7,
      evidencia: "/uploads/gastos-vendedores/evidencia.webp",
    });
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  test("no intenta eliminar un gasto inexistente", async () => {
    GastoVendedor.findByPk.mockResolvedValue(null);
    await expect(servicio.eliminar({ id: 99 })).rejects.toMatchObject({
      message: "Gasto no encontrado",
      status: 404,
    });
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

  test("descuenta todos los gastos de la caja global vigente sin importar quién los registró", async () => {
    CajaUsuarioEntrega.findAll.mockResolvedValue([
      { id: 1, usuarioId: 5, valorInicial: "100", fechaRecepcion: "2026-12-01", usuario: { nombre: "Diana" } },
      { id: 2, usuarioId: 5, valorInicial: "50", fechaRecepcion: "2026-12-10", usuario: { nombre: "Diana" } },
    ]);
    GastoVendedor.findAll.mockResolvedValue([
      { id: 1, vendedorId: 20, valor: "20", fechaGasto: "2026-12-05" },
      { id: 2, vendedorId: 21, valor: "15", fechaGasto: "2026-12-12" },
    ]);
    GastoVendedor.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });
    const resultado = await servicio.listar({ user: { id: 1 }, query: {} });
    expect(resultado.entregasCaja).toEqual([
      expect.objectContaining({ id: 2, descontado: 15, saldo: 35 }),
      expect.objectContaining({ id: 1, descontado: 20, saldo: 80 }),
    ]);
    expect(resultado.resumenCaja).toEqual({ recibido: 150, descontado: 35, saldo: 115 });
    expect(GastoVendedor.findAll).toHaveBeenCalledWith({
      attributes: ["id", "valor", "fechaGasto"],
      order: [["fechaGasto", "ASC"], ["id", "ASC"]],
      raw: true,
    });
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

  test("filtra el control por la fecha guardada del gasto", async () => {
    const { Op } = require("sequelize");
    GastoVendedor.findAndCountAll.mockResolvedValue({ count: 0, rows: [] });

    await servicio.listar({
      user: { id: 1 },
      query: { fechaInicio: "2026-12-09", fechaFin: "2026-12-15" },
    });

    const { where } = GastoVendedor.findAndCountAll.mock.calls[0][0];
    expect(where.fechaGasto[Op.gte]).toBe("2026-12-09");
    expect(where.fechaGasto[Op.lte]).toBe("2026-12-15");
    expect(where.createdAt).toBeUndefined();
  });
});

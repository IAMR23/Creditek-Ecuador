jest.mock("../models/GastoVendedor", () => ({
  create: jest.fn(),
  findByPk: jest.fn(),
  findAndCountAll: jest.fn(),
}));

const GastoVendedor = require("../models/GastoVendedor");
const servicio = require("./gastosVendedoresService");

describe("gastosVendedoresService", () => {
  beforeEach(() => jest.clearAllMocks());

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

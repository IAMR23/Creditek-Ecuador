jest.mock("../models/ComisionConfiguracion", () => ({
  findAll: jest.fn(),
  create: jest.fn(),
}));
jest.mock("../models/RolPago", () => ({ findOne: jest.fn() }));
jest.mock("../models/Usuario", () => ({ findByPk: jest.fn() }));

const ComisionConfiguracion = require("../models/ComisionConfiguracion");
const RolPago = require("../models/RolPago");
const Usuario = require("../models/Usuario");
const service = require("./comisionesConfiguracionService");

const payload = (overrides = {}) => ({
  rolPagoId: 7,
  usuarioId: 101,
  periodo: "COMISION_SEMANAL",
  unidadesVendidas: "10-12",
  comisionPorEquipo: 3,
  porcentaje: null,
  activo: true,
  ...overrides,
});

describe("configuración particular de comisiones", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    RolPago.findOne.mockResolvedValue({ id: 7, cargo: "VENDEDOR CALL CENTER" });
    Usuario.findByPk.mockResolvedValue({
      id: 101,
      activo: true,
      rolPagoId: 7,
      rolesPago: [],
    });
    ComisionConfiguracion.findAll.mockResolvedValue([]);
    ComisionConfiguracion.create.mockImplementation(async (data) => ({ id: 1, ...data }));
  });

  test("permite varios escalones no solapados para el mismo usuario y cargo", async () => {
    ComisionConfiguracion.findAll.mockResolvedValue([
      { unidadesVendidas: "10-12" },
    ]);
    await expect(service.crearComision(payload({ unidadesVendidas: "13-15", comisionPorEquipo: 4.5 })))
      .resolves.toMatchObject({ usuarioId: 101 });
  });

  test("descarta campos que no aplican a una comisión particular", async () => {
    await service.crearComision(payload({
      subgrupo: "3 vendedores",
      valorAproximado: "$30",
      notas: "condición heredada",
      orden: 5,
    }));

    expect(ComisionConfiguracion.create).toHaveBeenCalledWith(expect.objectContaining({
      subgrupo: null,
      valorAproximado: null,
      notas: null,
      orden: 0,
    }));
  });

  test("rechaza escalones solapados de la misma tabla", async () => {
    ComisionConfiguracion.findAll.mockResolvedValue([
      { unidadesVendidas: "10-12" },
    ]);
    await expect(service.crearComision(payload({ unidadesVendidas: "12-14" })))
      .rejects.toThrow("se solapa");
  });

  test("exige usuario compatible y dólares por equipo", async () => {
    Usuario.findByPk.mockResolvedValueOnce({ id: 101, activo: true, rolPagoId: 8, rolesPago: [] });
    await expect(service.crearComision(payload())).rejects.toThrow("no tiene asignado el cargo");
    await expect(service.crearComision(payload({ porcentaje: 0.01, comisionPorEquipo: null })))
      .rejects.toThrow("dólares por equipo");
  });
});

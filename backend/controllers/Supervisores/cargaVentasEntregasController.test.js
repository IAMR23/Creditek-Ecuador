jest.mock("../../models/UsuarioAgencia", () => ({
  findAll: jest.fn(),
  findOne: jest.fn(),
}));
jest.mock("../../models/Usuario", () => ({}));
jest.mock("../../models/Agencia", () => ({}));
jest.mock("../../models/Entrega", () => ({ findOne: jest.fn() }));
jest.mock("../../models/Venta", () => ({ findOne: jest.fn() }));
jest.mock("../Vendedores/entregaVendedorController", () => ({
  obtenerReporte: jest.fn(),
  formatearReporte: jest.fn(),
}));
jest.mock("../Vendedores/ventaVendedorController", () => ({
  obtenerReporte: jest.fn(),
  formatearReporte: jest.fn(),
}));

const UsuarioAgencia = require("../../models/UsuarioAgencia");
const Entrega = require("../../models/Entrega");
const Venta = require("../../models/Venta");
const entregaVendedorController = require("../Vendedores/entregaVendedorController");
const ventaVendedorController = require("../Vendedores/ventaVendedorController");
const {
  autorizarEntregaActivaAsesor,
  autorizarVentaActivaAsesor,
  listarAsesores,
  listarEntregasAsesor,
  listarVentasAsesor,
  seleccionarAsesorActivo,
} = require("./cargaVentasEntregasController");

const crearRespuesta = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn(),
});

describe("carga de ventas y entregas de supervisores", () => {
  beforeEach(() => jest.clearAllMocks());

  test("lista todas las relaciones UsuarioAgencia activas", async () => {
    UsuarioAgencia.findAll.mockResolvedValue([
      {
        id: 41,
        usuarioId: 8,
        agenciaId: 3,
        usuario: { nombre: "Ana Asesora", email: "ana@example.com" },
        agencia: { nombre: "Agencia Norte" },
      },
    ]);
    const req = { user: { agenciaId: 3 } };
    const res = crearRespuesta();

    await listarAsesores(req, res);

    expect(UsuarioAgencia.findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { activo: true },
      }),
    );
    expect(res.json).toHaveBeenCalledWith({
      asesores: [
        expect.objectContaining({
          usuarioAgenciaId: 41,
          nombre: "Ana Asesora",
          agencia: "Agencia Norte",
        }),
      ],
    });
  });

  test("acepta cualquier relacion UsuarioAgencia activa", async () => {
    UsuarioAgencia.findOne.mockResolvedValue({
      id: 41,
      usuario: { id: 8, nombre: "Ana Asesora" },
    });
    const req = {
      user: { agenciaId: 3 },
      body: {
        data: JSON.stringify({ venta: { usuarioAgenciaId: 41 } }),
      },
    };
    const res = crearRespuesta();
    const next = jest.fn();

    await seleccionarAsesorActivo(req, res, next);

    expect(UsuarioAgencia.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 41, activo: true },
      }),
    );
    expect(req.usuarioAgenciaDestinoId).toBe(41);
    expect(next).toHaveBeenCalledTimes(1);
  });

  test("rechaza una relacion UsuarioAgencia inactiva", async () => {
    UsuarioAgencia.findOne.mockResolvedValue(null);
    const req = {
      user: { agenciaId: 3 },
      body: {
        data: JSON.stringify({ entrega: { usuarioAgenciaId: 99 } }),
      },
    };
    const res = crearRespuesta();
    const next = jest.fn();

    await seleccionarAsesorActivo(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ code: "ASESOR_INACTIVO" }),
    );
    expect(next).not.toHaveBeenCalled();
  });

  test("lista solo entregas activas de la relacion seleccionada", async () => {
    UsuarioAgencia.findOne.mockResolvedValue({
      id: 41,
      usuario: { id: 8, nombre: "Ana Asesora" },
    });
    entregaVendedorController.obtenerReporte.mockResolvedValue({
      count: 1,
      rows: [{ id: 71 }],
    });
    entregaVendedorController.formatearReporte.mockReturnValue([{ id: 71 }]);
    const req = {
      user: { agenciaId: 3 },
      params: { usuarioAgenciaId: "41" },
      query: { page: "1", limit: "10" },
    };
    const res = crearRespuesta();

    await listarEntregasAsesor(req, res);

    expect(entregaVendedorController.obtenerReporte).toHaveBeenCalledWith({
      usuarioAgenciaId: 41,
      soloActivas: true,
      page: 1,
      limit: 10,
    });
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ entrega: [{ id: 71 }], total: 1 }),
    );
  });

  test("no autoriza una entrega eliminada o de otro asesor", async () => {
    UsuarioAgencia.findOne.mockResolvedValue({
      id: 41,
      usuario: { id: 8, nombre: "Ana Asesora" },
    });
    Entrega.findOne.mockResolvedValue(null);
    const req = {
      user: { agenciaId: 3 },
      params: { usuarioAgenciaId: "41", id: "71" },
    };
    const res = crearRespuesta();
    const next = jest.fn();

    await autorizarEntregaActivaAsesor(req, res, next);

    expect(Entrega.findOne).toHaveBeenCalledWith({
      where: { id: 71, usuarioAgenciaId: 41, activo: true },
      attributes: ["id"],
    });
    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });

  test("lista solo ventas activas de la relacion seleccionada", async () => {
    UsuarioAgencia.findOne.mockResolvedValue({
      id: 41,
      usuario: { id: 8, nombre: "Ana Asesora" },
    });
    ventaVendedorController.obtenerReporte.mockResolvedValue({
      count: 1,
      rows: [{ id: 81 }],
    });
    ventaVendedorController.formatearReporte.mockReturnValue([{ id: 81 }]);
    const req = {
      user: { agenciaId: 3 },
      params: { usuarioAgenciaId: "41" },
      query: {
        page: "1",
        limit: "10",
        fechaInicio: "2026-12-01",
        fechaFin: "2026-12-24",
      },
    };
    const res = crearRespuesta();

    await listarVentasAsesor(req, res);

    expect(ventaVendedorController.obtenerReporte).toHaveBeenCalledWith({
      usuarioAgenciaId: 41,
      fechaInicio: "2026-12-01",
      fechaFin: "2026-12-24",
      paginar: true,
      page: 1,
      limit: 10,
    });
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ ventas: [{ id: 81 }], total: 1 }),
    );
  });

  test("no autoriza una venta eliminada o de otro asesor", async () => {
    UsuarioAgencia.findOne.mockResolvedValue({
      id: 41,
      usuario: { id: 8, nombre: "Ana Asesora" },
    });
    Venta.findOne.mockResolvedValue(null);
    const req = {
      user: { agenciaId: 3 },
      params: { usuarioAgenciaId: "41", id: "81" },
    };
    const res = crearRespuesta();
    const next = jest.fn();

    await autorizarVentaActivaAsesor(req, res, next);

    expect(Venta.findOne).toHaveBeenCalledWith({
      where: { id: 81, usuarioAgenciaId: 41, activo: true },
      attributes: ["id"],
    });
    expect(res.status).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });
});

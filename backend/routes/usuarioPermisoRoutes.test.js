const express = require("express");
const request = require("supertest");

const mockAuthenticatedUser = {
  id: 1,
  agenciaId: 7,
  permisos: ["Administracion"],
};

jest.mock("../middleware/authMiddleware", () => ({
  authenticate: (req, _res, next) => {
    req.user = { ...mockAuthenticatedUser };
    next();
  },
  requirePermission: () => (_req, _res, next) => next(),
}));
jest.mock("../models/UsuarioPermiso", () => ({
  destroy: jest.fn().mockResolvedValue(1),
  bulkCreate: jest.fn().mockResolvedValue([]),
  findAll: jest.fn().mockResolvedValue([]),
}));
jest.mock("../models/UsuarioAgencia", () => ({ findAll: jest.fn() }));
jest.mock("../models/Permiso", () => ({
  findAll: jest.fn().mockResolvedValue([{ id: 3 }]),
}));
jest.mock("../models/Usuario", () => ({
  findByPk: jest.fn().mockResolvedValue({ id: 9, nombre: "Usuario" }),
  findAll: jest.fn(),
}));
jest.mock("../models/Agencia", () => ({}));
jest.mock("../models/Rol", () => ({}));

const UsuarioPermiso = require("../models/UsuarioPermiso");
const UsuarioAgencia = require("../models/UsuarioAgencia");
const routes = require("./usuarioPermisoRoutes");

describe("actualizacion de permisos en tiempo real", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthenticatedUser.id = 1;
    mockAuthenticatedUser.agenciaId = 7;
    mockAuthenticatedUser.permisos = ["Administracion"];
  });

  test("notifica solo a la sala del usuario afectado despues de guardar", async () => {
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    const app = express();
    app.set("io", { to });
    app.use(express.json());
    app.use("/api/usuario-permisos", routes);

    await request(app)
      .post("/api/usuario-permisos")
      .send({ usuarioId: 9, permisoIds: [3] })
      .expect(200);

    expect(UsuarioPermiso.destroy).toHaveBeenCalledWith({ where: { usuarioId: 9 } });
    expect(to).toHaveBeenCalledWith("user_9");
    expect(emit).toHaveBeenCalledWith(
      "permisos-actualizados",
      expect.objectContaining({ actualizadoAt: expect.any(String) }),
    );
  });

  test("Logistica obtiene repartidores de todas las agencias", async () => {
    mockAuthenticatedUser.permisos = ["Logistica"];
    UsuarioAgencia.findAll.mockResolvedValue([]);
    const app = express();
    app.use("/api/usuario-permisos", routes);

    await request(app)
      .get("/api/usuario-permisos/usuarios-repartidores")
      .expect(200, []);

    expect(UsuarioAgencia.findAll).toHaveBeenCalledWith(
      expect.objectContaining({ where: { activo: true } }),
    );
    expect(UsuarioAgencia.findAll.mock.calls[0][0].where).not.toHaveProperty(
      "agenciaId",
    );
  });
});

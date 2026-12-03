const express = require("express");
const request = require("supertest");

jest.mock("../../middleware/authMiddleware", () => ({
  authenticate: (req, _res, next) => {
    req.user = {
      permisos: String(req.headers["x-test-permisos"] || "")
        .split(",")
        .map((permiso) => permiso.trim())
        .filter(Boolean),
    };
    next();
  },
  requirePermission: (...permitidos) => (req, res, next) => {
    const autorizado = permitidos.some((permiso) =>
      req.user.permisos.includes(permiso),
    );

    return autorizado ? next() : res.sendStatus(403);
  },
}));

jest.mock("../../controllers/Gerencia/costoVentaMarketingController", () => ({
  obtenerReporteCostoVenta: (_req, res) => res.json({ reporte: "venta" }),
  obtenerReporteCostoEntrega: (_req, res) =>
    res.json({ reporte: "entrega" }),
  obtenerReporteCostoEntregaTotal: (_req, res) =>
    res.json({ reporte: "entrega-total" }),
  crearPresupuesto: (_req, res) => res.sendStatus(201),
  listarPresupuestos: (_req, res) => res.json([]),
  obtenerPresupuesto: (_req, res) => res.json({}),
  actualizarPresupuesto: (_req, res) => res.json({}),
  eliminarPresupuesto: (_req, res) => res.json({}),
  crearGasto: (_req, res) => res.sendStatus(201),
  listarGastos: (_req, res) => res.json([]),
  obtenerGasto: (_req, res) => res.json({}),
  actualizarGasto: (_req, res) => res.json({}),
  eliminarGasto: (_req, res) => res.json({}),
}));

jest.mock("../../models/Marketing/PresupuestoMarketing", () => ({
  findByPk: jest.fn(),
}));

jest.mock("../../models/Marketing/GastoMarketing", () => ({
  findByPk: jest.fn(),
}));

const PresupuestoMarketing = require("../../models/Marketing/PresupuestoMarketing");
const GastoMarketing = require("../../models/Marketing/GastoMarketing");

const router = require("./costoVentaMarketingRoutes");

const app = express();
app.use(express.json());
app.use(router);

describe("rutas de reportes de costo de entrega", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test.each([
    "/reporte-costo-entrega",
    "/reporte-costo-entrega-total",
  ])("permite consultar %s con permiso de Gerencia", async (ruta) => {
    await request(app)
      .get(ruta)
      .set("x-test-permisos", "Gerencia")
      .expect(200);
  });

  test.each([
    "/reporte-costo-entrega",
    "/reporte-costo-entrega-total",
  ])("mantiene acceso a %s con permiso de Logistica", async (ruta) => {
    await request(app)
      .get(ruta)
      .set("x-test-permisos", "Logistica")
      .expect(200);
  });

  test.each([
    "/reporte-costo-entrega",
    "/reporte-costo-entrega-total",
  ])("rechaza consultar %s sin permiso autorizado", async (ruta) => {
    await request(app)
      .get(ruta)
      .set("x-test-permisos", "Supervisores")
      .expect(403);
  });

  test.each([
    "/presupuesto-marketing?tipoModulo=ENTREGAS",
    "/gastos-marketing?tipoModulo=ENTREGAS",
  ])("Logistica puede listar los datos de entrega en %s", async (ruta) => {
    await request(app)
      .get(ruta)
      .set("x-test-permisos", "Logistica")
      .expect(200);
  });

  test.each([
    "/presupuesto-marketing?tipoModulo=MARKETING",
    "/gastos-marketing?tipoModulo=MARKETING",
  ])("Logistica no puede consultar datos de marketing en %s", async (ruta) => {
    await request(app)
      .get(ruta)
      .set("x-test-permisos", "Logistica")
      .expect(403);
  });

  test("Logistica puede actualizar un presupuesto de entregas", async () => {
    PresupuestoMarketing.findByPk.mockResolvedValue({
      id: 9,
      tipoModulo: "ENTREGAS",
    });

    await request(app)
      .put("/presupuesto-marketing/9")
      .set("x-test-permisos", "Logistica")
      .send({ tipoModulo: "ENTREGAS" })
      .expect(200);
  });

  test("Logistica no puede convertir un gasto de Marketing en Entregas", async () => {
    GastoMarketing.findByPk.mockResolvedValue({
      id: 12,
      tipoModulo: "MARKETING",
    });

    await request(app)
      .put("/gastos-marketing/12")
      .set("x-test-permisos", "Logistica")
      .send({ tipoModulo: "ENTREGAS" })
      .expect(403);
  });
});

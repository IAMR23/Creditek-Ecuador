const express = require("express");
const request = require("supertest");

const mockRequirePermission = jest.fn(() => (req, res, next) => (
  req.headers["x-test-permission"] === "Contabilidad" ? next() : res.sendStatus(403)
));

jest.mock("../../middleware/authMiddleware", () => ({
  authenticate: (req, res, next) => (
    req.headers["x-test-auth"] === "1" ? next() : res.sendStatus(401)
  ),
  requirePermission: (...args) => mockRequirePermission(...args),
}));

jest.mock("../../controllers/Contabilidad/ventasController", () => ({
  listar: (_req, res) => res.json({ ok: true, ventas: [] }),
}));

const routes = require("./ventasRoutes");

const app = express();
app.use("/api/contabilidad/ventas", routes);

test("protege la nueva seccion Ventas con permiso de Contabilidad", async () => {
  expect(mockRequirePermission).toHaveBeenCalledWith("Contabilidad");
  await request(app).get("/api/contabilidad/ventas").expect(401);
  await request(app).get("/api/contabilidad/ventas").set("x-test-auth", "1").expect(403);
  const response = await request(app)
    .get("/api/contabilidad/ventas")
    .set("x-test-auth", "1")
    .set("x-test-permission", "Contabilidad")
    .expect(200);
  expect(response.body).toEqual({ ok: true, ventas: [] });
});

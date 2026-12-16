const express = require("express");
const request = require("supertest");

jest.mock("../../middleware/authMiddleware", () => {
  const real = jest.requireActual("../../middleware/authMiddleware");
  return {
    ...real,
    authenticate: (req, res, next) => {
      if (!req.headers["x-test-rol"]) return res.status(401).json({ message: "No token" });
      req.user = {
        id: 8,
        agenciaId: 2,
        rol: req.headers["x-test-rol"],
        permisos: String(req.headers["x-test-permisos"] || "").split(",").filter(Boolean),
      };
      next();
    },
  };
});

jest.mock("../../controllers/DesarrolloOrganizacional/gastosVendedoresController", () => ({
  crear: (_req, res) => res.status(201).json({ ok: true }),
  listarPropios: (_req, res) => res.json({ ok: true, gastos: [] }),
  listarAdministracion: (_req, res) => res.json({ ok: true, gastos: [] }),
  crearEntregaCaja: (_req, res) => res.status(201).json({ ok: true, entrega: {} }),
  actualizar: (_req, res) => res.json({ ok: true, registro: {} }),
  eliminar: (_req, res) => res.json({ ok: true }),
}));

const router = require("./gastosVendedoresRoutes");
const app = express();
app.use("/api/gastos-vendedores", router);

describe("rutas de gastos de vendedores", () => {
  test("todas las rutas requieren autenticación", async () => {
    await request(app).get("/api/gastos-vendedores/mios").expect(401);
    await request(app).get("/api/gastos-vendedores/control-caja").expect(401);
  });

  test("el vendedor registra evidencia WEBP y consulta sus gastos", async () => {
    await request(app)
      .post("/api/gastos-vendedores")
      .set("x-test-rol", "vendedor")
      .field("producto", "Papelería")
      .field("valor", "12.50")
      .field("documento", "Factura")
      .attach("evidencia", Buffer.from("webp"), { filename: "foto.webp", contentType: "image/webp" })
      .expect(201);
    await request(app)
      .get("/api/gastos-vendedores/mios")
      .set("x-test-rol", "vendedor")
      .expect(200);
  });

  test("control de caja exige administrador y permiso de Desarrollo Organizacional", async () => {
    await request(app)
      .get("/api/gastos-vendedores/control-caja")
      .set("x-test-rol", "vendedor")
      .set("x-test-permisos", "Desarrollo Organizacional")
      .expect(403);
    await request(app)
      .get("/api/gastos-vendedores/control-caja")
      .set("x-test-rol", "admin")
      .expect(403);
    await request(app)
      .get("/api/gastos-vendedores/control-caja")
      .set("x-test-rol", "administrador")
      .set("x-test-permisos", "Desarrollo Organizacional")
      .expect(200);
    await request(app)
      .put("/api/gastos-vendedores/control-caja/1")
      .set("x-test-rol", "administrador")
      .set("x-test-permisos", "Desarrollo Organizacional")
      .expect(200);
    await request(app)
      .delete("/api/gastos-vendedores/control-caja/1")
      .set("x-test-rol", "administrador")
      .set("x-test-permisos", "Desarrollo Organizacional")
      .expect(200);
    await request(app)
      .post("/api/gastos-vendedores/control-caja/entregas")
      .set("x-test-rol", "administrador")
      .set("x-test-permisos", "Desarrollo Organizacional")
      .expect(201);
  });

  test("rechaza archivos que no sean WEBP", async () => {
    const response = await request(app)
      .post("/api/gastos-vendedores")
      .set("x-test-rol", "vendedor")
      .attach("evidencia", Buffer.from("jpg"), { filename: "foto.jpg", contentType: "image/jpeg" })
      .expect(400);
    expect(response.body.message).toMatch(/WEBP/);
  });
});

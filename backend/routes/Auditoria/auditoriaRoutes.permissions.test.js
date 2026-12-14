const fs = require("fs");
const path = require("path");

describe("permisos de Power BI", () => {
  test("ventas2 acepta las secciones Gerencia y Supervisores", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "auditoriaRoutes.js"),
      "utf8",
    );

    expect(source).toMatch(
      /const accesoPowerBi\s*=\s*\[\s*authenticate,\s*requirePermission\("Gerencia",\s*"Supervisores"\),?\s*\]/,
    );
    expect(source).toMatch(
      /router\.get\("\/ventas2",\s*accesoPowerBi,\s*async\s*\(req,\s*res\)/,
    );
  });
});

describe("permisos del buscador de ventas", () => {
  test("protege la consulta paginada con el permiso Auditoria", () => {
    const source = fs.readFileSync(
      path.join(__dirname, "auditoriaRoutes.js"),
      "utf8",
    );

    expect(source).toMatch(
      /router\.get\(\s*"\/ventas\/buscar",\s*accesoAuditoria,\s*auditoriaVentasController\.buscarVentasAuditoriaPaginadas,?\s*\)/,
    );
  });
});

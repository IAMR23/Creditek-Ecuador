const fs = require("fs");
const path = require("path");

describe("migracion de categorias de facturas", () => {
  test("agrega una categoria compatible con historicos y restringe sus valores", () => {
    const sql = fs.readFileSync(
      path.join(__dirname, "202612020002-add-categoria-facturas.sql"),
      "utf8",
    );
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS categoria VARCHAR(40)");
    expect(sql).toContain("categoria IS NULL OR categoria IN");
    expect(sql).toContain("'MANTENIMIENTO_REPUESTOS'");
    expect(sql).toContain("'PAPELERIA'");
    expect(sql).toContain("'VARIOS'");
    expect(sql).toContain("facturas_categoria_idx");
  });

  test("amplia de forma segura el constraint instalado", () => {
    const sql = fs.readFileSync(
      path.join(__dirname, "202612100001-extend-categoria-facturas.sql"),
      "utf8",
    );
    expect(sql).toContain("BEGIN;");
    expect(sql).toContain("pg_get_constraintdef");
    expect(sql).toContain("DROP CONSTRAINT facturas_categoria_check");
    expect(sql).toContain("'PAPELERIA'");
    expect(sql).toContain("'VARIOS'");
    expect(sql).toContain("COMMIT;");
    expect(sql).not.toMatch(/DROP\s+TABLE|DELETE\s+FROM/i);
  });
});

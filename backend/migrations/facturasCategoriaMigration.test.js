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
    expect(sql).toContain("facturas_categoria_idx");
  });
});

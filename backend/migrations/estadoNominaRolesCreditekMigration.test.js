const fs = require("fs");
const path = require("path");

describe("migracion de estados de nomina", () => {
  test("agrega el estado con valor seguro y restringe sus opciones", () => {
    const sql = fs.readFileSync(
      path.join(__dirname, "202612020001-add-estado-nomina-roles-creditek.sql"),
      "utf8",
    );
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "estadoNomina" VARCHAR(24)');
    expect(sql).toContain("NOT NULL DEFAULT 'NOMINA'");
    expect(sql).toContain("'NOMINA', 'PENDIENTE_PAGO', 'OCULTO'");
  });
});

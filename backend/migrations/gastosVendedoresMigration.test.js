const fs = require("fs");
const path = require("path");

describe("migración de gastos de vendedores", () => {
  const sql = fs.readFileSync(
    path.join(__dirname, "202612140001-create-gastos-vendedores.sql"),
    "utf8",
  );
  const usuarioDirectoSql = fs.readFileSync(
    path.join(__dirname, "202612140002-gastos-vendedores-usuario-directo.sql"),
    "utf8",
  );

  test("es idempotente y protege los valores", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS gastos_vendedores");
    expect(sql).toContain("gastos_vendedores_valor_chk");
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS gastos_vendedores_vendedor_created_at_idx");
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
  });

  test("permite conservar la agencia histórica sin exigirla en gastos nuevos", () => {
    expect(usuarioDirectoSql).toContain('ALTER COLUMN "agenciaId" DROP NOT NULL');
    expect(usuarioDirectoSql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
  });
});

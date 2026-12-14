const fs = require("fs");
const path = require("path");

describe("migraciones de control de caja", () => {
  const sql = fs.readFileSync(
    path.join(__dirname, "202612140001-create-gastos-vendedores.sql"),
    "utf8",
  );
  const usuarioDirectoSql = fs.readFileSync(
    path.join(__dirname, "202612140002-gastos-vendedores-usuario-directo.sql"),
    "utf8",
  );
  const cajaUsuarioSql = fs.readFileSync(
    path.join(__dirname, "202612140003-create-caja-usuario-entregas.sql"),
    "utf8",
  );

  test("crea gastos de forma idempotente y protege los valores", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS gastos_vendedores");
    expect(sql).toContain("gastos_vendedores_valor_chk");
    expect(sql).toContain("CREATE INDEX IF NOT EXISTS gastos_vendedores_vendedor_created_at_idx");
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
  });

  test("conserva la agencia histórica sin exigirla en gastos nuevos", () => {
    expect(usuarioDirectoSql).toContain('ALTER COLUMN "agenciaId" DROP NOT NULL');
    expect(usuarioDirectoSql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
  });

  test("crea de forma segura las entregas de caja por usuario y fecha", () => {
    expect(cajaUsuarioSql).toContain("CREATE TABLE IF NOT EXISTS public.caja_usuario_entregas");
    expect(cajaUsuarioSql).toContain('"fechaRecepcion" DATE NOT NULL');
    expect(cajaUsuarioSql).toContain("caja_usuario_entregas_valor_chk");
    expect(cajaUsuarioSql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
  });
});

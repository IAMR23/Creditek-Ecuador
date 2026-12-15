const fs = require("fs");
const path = require("path");

describe("migraciones de control de caja", () => {
  const dbConfig = fs.readFileSync(path.join(__dirname, "../config/db.js"), "utf8");
  const gastoModel = fs.readFileSync(path.join(__dirname, "../models/GastoVendedor.js"), "utf8");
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
  const fechaGastoSql = fs.readFileSync(
    path.join(__dirname, "202612150001-add-fecha-gastos-vendedores.sql"),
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

  test("agrega la fecha del gasto y conserva los registros existentes", () => {
    expect(fechaGastoSql).toContain('ADD COLUMN IF NOT EXISTS "fechaGasto" DATE');
    expect(fechaGastoSql).toContain("AT TIME ZONE 'America/Guayaquil'");
    expect(fechaGastoSql).toContain('ALTER COLUMN "fechaGasto" SET NOT NULL');
    expect(fechaGastoSql).toContain("gastos_vendedores_fecha_gasto_idx");
    expect(fechaGastoSql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
    expect(dbConfig).toContain('"202612150001-add-fecha-gastos-vendedores.sql"');
    expect(gastoModel).not.toContain('name: "gastos_vendedores_fecha_gasto_idx"');
  });
});

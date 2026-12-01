const fs = require("fs");
const path = require("path");

describe("migración de clientes piso", () => {
  test("crea mensajes, configuración, lotes y detalles de forma idempotente", () => {
    const sql = fs.readFileSync(path.join(__dirname, "202611300002-create-ghl-clientes-piso.sql"), "utf8");
    const messagesSql = fs.readFileSync(path.join(__dirname, "202611300003-create-ghl-clientes-piso-mensajes.sql"), "utf8");
    expect(messagesSql).toContain("CREATE TABLE IF NOT EXISTS ghl_clientes_piso_mensajes");
    expect(messagesSql).toContain("ghl_clientes_piso_mensajes_nombre_unique");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS ghl_clientes_piso_configuracion");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS ghl_clientes_piso_lotes");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS ghl_clientes_piso_detalles");
    expect(sql).toContain('UNIQUE ("loteId", "dedupeKey")');
    expect(sql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
    expect(messagesSql).not.toMatch(/DROP\s+(TABLE|COLUMN)/i);
  });
});

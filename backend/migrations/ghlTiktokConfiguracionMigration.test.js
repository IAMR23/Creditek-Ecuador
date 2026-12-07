const fs = require("fs");
const path = require("path");

describe("migracion de configuracion automatica TikTok", () => {
  test("crea una configuracion unica, inactiva y con cadencia segura", () => {
    const sql = fs.readFileSync(path.join(__dirname, "202612070001-create-ghl-tiktok-configuracion.sql"), "utf8");
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS ghl_tiktok_configuracion/i);
    expect(sql).toMatch(/activo BOOLEAN NOT NULL DEFAULT FALSE/i);
    expect(sql).toMatch(/CHECK \(id = 1\)/i);
    expect(sql).toMatch(/"mensajeIds" INTEGER\[\]/i);
    expect(sql).toMatch(/"instanceIndexes" INTEGER\[\]/i);
    expect(sql).toMatch(/ALTER COLUMN "createdAt" SET DEFAULT NOW\(\)/i);
    expect(sql).toMatch(/INSERT INTO ghl_tiktok_configuracion \(id, "createdAt", "updatedAt"\)/i);
    expect(sql).toMatch(/ON CONFLICT \(id\) DO NOTHING/i);
  });
});

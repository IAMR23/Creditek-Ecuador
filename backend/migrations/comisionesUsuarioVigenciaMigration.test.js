const fs = require("fs");
const path = require("path");

describe("migracion de comisiones particulares por usuario", () => {
  test("agrega asignación por usuario, conserva históricos y separa índices", () => {
    const sql = fs.readFileSync(
      path.join(__dirname, "202611300001-add-usuario-vigencia-comisiones.sql"),
      "utf8",
    );

    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "usuarioId" INTEGER NULL');
    expect(sql).toContain("comisiones_config_general_unique");
    expect(sql).toContain("comisiones_config_particular_active_idx");
    expect(sql).toContain("comisiones_config_usuario_idx");
    expect(sql).toContain("DROP CONSTRAINT IF EXISTS comisiones_configuracion_vigencia_valida");
    expect(sql).toContain('WHERE "usuarioId" IS NULL');
    expect(sql).toContain('WHERE "usuarioId" IS NOT NULL');
    expect(sql).not.toMatch(/DROP\s+(COLUMN|TABLE)/i);
  });

  test("se ejecuta antes de sequelize.sync para evitar índices sobre columnas ausentes", () => {
    const dbSource = fs.readFileSync(
      path.join(__dirname, "../config/db.js"),
      "utf8",
    );
    const ensurePosition = dbSource.indexOf(
      "await ensureComisionesParticularesPreSyncSchema(queryInterface)",
    );
    const syncPosition = dbSource.indexOf("await sequelize.sync({})");

    expect(ensurePosition).toBeGreaterThan(-1);
    expect(syncPosition).toBeGreaterThan(ensurePosition);
  });
});

const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const FichaIngresoUsuario = sequelize.define("FichaIngresoUsuario", {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  usuarioId: {
    type: DataTypes.INTEGER,
    allowNull: false,
    unique: true,
    references: { model: "usuarios", key: "id" },
    onUpdate: "CASCADE",
    onDelete: "CASCADE",
  },
  datos: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
  fotoCroquis: { type: DataTypes.STRING(500), allowNull: false },
}, {
  tableName: "fichas_ingreso_usuarios",
  timestamps: true,
});

module.exports = FichaIngresoUsuario;

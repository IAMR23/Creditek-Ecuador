const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const TiktokLista = sequelize.define("TiktokLista", {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(120), allowNull: false },
  creadoPorId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "usuarios", key: "id" } },
  usuarioAgenciaId: { type: DataTypes.INTEGER, allowNull: false, references: { model: "usuario_agencia", key: "id" } },
}, {
  tableName: "tiktok_listas",
  timestamps: true,
});

module.exports = TiktokLista;

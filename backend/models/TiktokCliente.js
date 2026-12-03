const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const TiktokCliente = sequelize.define("TiktokCliente", {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  listaId: { type: DataTypes.BIGINT, allowNull: false, references: { model: "tiktok_listas", key: "id" }, onDelete: "CASCADE" },
  telefono: { type: DataTypes.STRING(10), allowNull: false, validate: { is: /^09\d{8}$/ } },
  cedula: { type: DataTypes.STRING(10), allowNull: true },
}, {
  tableName: "tiktok_clientes",
  timestamps: true,
});

module.exports = TiktokCliente;

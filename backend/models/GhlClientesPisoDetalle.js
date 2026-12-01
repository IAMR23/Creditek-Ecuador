const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const GhlClientesPisoDetalle = sequelize.define("GhlClientesPisoDetalle", {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  loteId: { type: DataTypes.BIGINT, allowNull: false },
  solicitudId: { type: DataTypes.BIGINT, allowNull: true },
  dedupeKey: { type: DataTypes.STRING(180), allowNull: false },
  cedula: { type: DataTypes.STRING(30), allowNull: true },
  agencia: { type: DataTypes.STRING(180), allowNull: true },
  cliente: { type: DataTypes.STRING(220), allowNull: true },
  telefono: { type: DataTypes.STRING(20), allowNull: true },
  contactId: { type: DataTypes.STRING(100), allowNull: true },
  instanceIndex: { type: DataTypes.INTEGER, allowNull: true },
  syncStatus: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "pending" },
  estado: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "pending" },
  motivo: { type: DataTypes.TEXT, allowNull: true },
}, {
  tableName: "ghl_clientes_piso_detalles",
  timestamps: true,
  indexes: [
    { unique: true, fields: ["loteId", "dedupeKey"] },
    { fields: ["loteId", "estado"] },
    { fields: ["contactId"] },
  ],
});

module.exports = GhlClientesPisoDetalle;

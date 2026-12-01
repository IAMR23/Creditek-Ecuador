const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const GhlClientesPisoLote = sequelize.define("GhlClientesPisoLote", {
  id: { type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true },
  fechaOrigen: { type: DataTypes.DATEONLY, allowNull: false, unique: true },
  estado: { type: DataTypes.STRING(30), allowNull: false, defaultValue: "preparing" },
  ejecucionId: { type: DataTypes.BIGINT, allowNull: true },
  total: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  pendientes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  excluidos: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  errores: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  error: { type: DataTypes.TEXT, allowNull: true },
  preparadoAt: { type: DataTypes.DATE, allowNull: true },
}, {
  tableName: "ghl_clientes_piso_lotes",
  timestamps: true,
  indexes: [{ fields: ["estado", "fechaOrigen"] }],
});

module.exports = GhlClientesPisoLote;

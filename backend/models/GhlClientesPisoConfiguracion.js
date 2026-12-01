const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const GhlClientesPisoConfiguracion = sequelize.define("GhlClientesPisoConfiguracion", {
  id: { type: DataTypes.INTEGER, primaryKey: true, defaultValue: 1 },
  activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  horaEnvio: { type: DataTypes.STRING(5), allowNull: false, defaultValue: "09:00" },
  mensajeIds: { type: DataTypes.ARRAY(DataTypes.INTEGER), allowNull: false, defaultValue: [] },
  instanceIndexes: { type: DataTypes.ARRAY(DataTypes.INTEGER), allowNull: false, defaultValue: [] },
  batchSize: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 3 },
  intervalMinutes: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 5 },
  actualizadoPorId: { type: DataTypes.INTEGER, allowNull: true },
}, {
  tableName: "ghl_clientes_piso_configuracion",
  timestamps: true,
});

module.exports = GhlClientesPisoConfiguracion;

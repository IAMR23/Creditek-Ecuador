const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const GhlClientesPisoMensaje = sequelize.define("GhlClientesPisoMensaje", {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  nombre: { type: DataTypes.STRING(120), allowNull: false },
  contenido: { type: DataTypes.TEXT, allowNull: false },
  creadoPorId: { type: DataTypes.INTEGER, allowNull: false },
  actualizadoPorId: { type: DataTypes.INTEGER, allowNull: false },
}, {
  tableName: "ghl_clientes_piso_mensajes",
  timestamps: true,
});

module.exports = GhlClientesPisoMensaje;

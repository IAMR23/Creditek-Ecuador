const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

const UphoneUsuarioAsignacion = sequelize.define("UphoneUsuarioAsignacion", {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  usuarioUphone: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  usuarioId: { type: DataTypes.INTEGER, allowNull: true, references: { model: "usuarios", key: "id" } },
  agenciaUphone: { type: DataTypes.STRING(80), allowNull: false },
  canal: { type: DataTypes.STRING(30), allowNull: false },
}, {
  tableName: "uphone_usuario_asignaciones",
  timestamps: true,
  indexes: [
    { unique: true, fields: ["usuarioUphone"] },
    { fields: ["usuarioId"] },
    { fields: ["agenciaUphone", "canal"] },
  ],
});

module.exports = UphoneUsuarioAsignacion;

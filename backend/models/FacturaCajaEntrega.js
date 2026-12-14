const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

module.exports = sequelize.define(
  "FacturaCajaEntrega",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    usuarioId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "usuarios", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "RESTRICT",
    },
    valorInicial: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      validate: { min: 0.01, max: 9999999999.99 },
    },
    fechaRecepcion: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    creadoPorId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "usuarios", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "RESTRICT",
    },
  },
  {
    tableName: "facturas_caja_entregas",
    timestamps: true,
    indexes: [
      {
        name: "facturas_caja_entregas_usuario_fecha_idx",
        fields: ["usuarioId", "fechaRecepcion"],
      },
      { name: "facturas_caja_entregas_fecha_idx", fields: ["fechaRecepcion"] },
    ],
  },
);

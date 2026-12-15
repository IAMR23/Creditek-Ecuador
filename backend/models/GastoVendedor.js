const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/db");

module.exports = sequelize.define(
  "GastoVendedor",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    vendedorId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "usuarios", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "RESTRICT",
    },
    agenciaId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: { model: "agencias", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "RESTRICT",
    },
    producto: {
      type: DataTypes.STRING(200),
      allowNull: false,
      validate: { notEmpty: true, len: [1, 200] },
    },
    valor: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      validate: { min: 0.01, max: 9999999999.99 },
    },
    evidencia: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    documento: {
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: { notEmpty: true, len: [1, 100] },
    },
    fechaGasto: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
  },
  {
    tableName: "gastos_vendedores",
    timestamps: true,
    indexes: [
      { name: "gastos_vendedores_created_at_idx", fields: ["createdAt"] },
      {
        name: "gastos_vendedores_vendedor_created_at_idx",
        fields: ["vendedorId", "createdAt"],
      },
      { name: "gastos_vendedores_agencia_idx", fields: ["agenciaId"] },
    ],
  },
);

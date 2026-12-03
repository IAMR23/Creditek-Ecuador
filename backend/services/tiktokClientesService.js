const { Op } = require("sequelize");
const { sequelize } = require("../config/db");
const TiktokLista = require("../models/TiktokLista");
const TiktokCliente = require("../models/TiktokCliente");
const Usuario = require("../models/Usuario");
const UsuarioAgencia = require("../models/UsuarioAgencia");
const Agencia = require("../models/Agencia");
const GhlDifusionMensaje = require("../models/GhlDifusionMensaje");
const queueService = require("./ghlBroadcastQueueService");
const broadcastScheduler = require("./ghlBroadcastScheduler");

const MAX_CLIENTES = 100;

const serviceError = (message, code, statusCode = 400) => {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
};

const normalizeId = (value, label = "Identificador") => {
  const id = Number.parseInt(value, 10);
  if (!Number.isInteger(id) || id <= 0) throw serviceError(`${label} no valido`, "TIKTOK_ID_INVALID");
  return id;
};

const normalizePhone = (value) => {
  const phone = String(value || "").replace(/\D/g, "");
  if (!/^09\d{8}$/.test(phone)) {
    throw serviceError("El telefono debe tener 10 digitos y comenzar con 09", "TIKTOK_PHONE_INVALID");
  }
  return phone;
};

const normalizeCedula = (value) => {
  const cedula = String(value || "").replace(/\D/g, "");
  if (!cedula) return null;
  if (!/^\d{10}$/.test(cedula)) {
    throw serviceError("La cedula debe tener 10 digitos o quedar vacia", "TIKTOK_CEDULA_INVALID");
  }
  return cedula;
};

const includeRelations = [
  { model: TiktokCliente, as: "clientes", attributes: ["id", "telefono", "cedula", "createdAt"] },
  { model: Usuario, as: "creadoPor", attributes: ["id", "nombre", "email"] },
  {
    model: UsuarioAgencia,
    as: "usuarioAgencia",
    attributes: ["id", "agenciaId"],
    include: [{ model: Agencia, as: "agencia", attributes: ["id", "nombre"] }],
  },
];

const serialize = (row) => {
  const value = row?.toJSON ? row.toJSON() : row;
  return {
    id: String(value.id),
    nombre: value.nombre,
    creadoPor: value.creadoPor || null,
    agencia: value.usuarioAgencia?.agencia || null,
    clientes: (value.clientes || []).map((cliente) => ({ ...cliente, id: String(cliente.id) })),
    totalClientes: (value.clientes || []).length,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

const normalizeClients = (clientes) => {
  if (!Array.isArray(clientes) || !clientes.length) {
    throw serviceError("Agregue al menos un telefono", "TIKTOK_CLIENTS_REQUIRED");
  }
  if (clientes.length > MAX_CLIENTES) {
    throw serviceError(`Cada lista admite hasta ${MAX_CLIENTES} telefonos`, "TIKTOK_CLIENT_LIMIT");
  }
  const unique = new Map();
  clientes.forEach((cliente) => {
    const telefono = normalizePhone(cliente?.telefono);
    unique.set(telefono, { telefono, cedula: normalizeCedula(cliente?.cedula) });
  });
  return [...unique.values()];
};

async function createList(input, user) {
  const nombre = String(input?.nombre || "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (nombre.length < 3) throw serviceError("El nombre de la lista debe tener al menos 3 caracteres", "TIKTOK_LIST_NAME_INVALID");
  if (!user?.usuarioAgenciaId) throw serviceError("Usuario sin agencia activa", "TIKTOK_USER_AGENCY_REQUIRED", 403);
  const clientes = normalizeClients(input?.clientes);
  const row = await sequelize.transaction(async (transaction) => {
    const lista = await TiktokLista.create({
      nombre,
      creadoPorId: user.id,
      usuarioAgenciaId: user.usuarioAgenciaId,
    }, { transaction });
    await TiktokCliente.bulkCreate(clientes.map((cliente) => ({ ...cliente, listaId: lista.id })), { transaction });
    return lista;
  });
  return getList(row.id, { ownerId: user.id });
}

async function listLists({ ownerId = null } = {}) {
  const rows = await TiktokLista.findAll({
    where: ownerId ? { creadoPorId: ownerId } : undefined,
    include: includeRelations,
    order: [["createdAt", "DESC"], [{ model: TiktokCliente, as: "clientes" }, "id", "ASC"]],
  });
  return rows.map(serialize);
}

async function getList(id, { ownerId = null } = {}) {
  const row = await TiktokLista.findOne({
    where: { id: normalizeId(id, "Lista"), ...(ownerId ? { creadoPorId: ownerId } : {}) },
    include: includeRelations,
    order: [[{ model: TiktokCliente, as: "clientes" }, "id", "ASC"]],
  });
  if (!row) throw serviceError("Lista TikTok no encontrada", "TIKTOK_LIST_NOT_FOUND", 404);
  return serialize(row);
}

async function send(input, userId) {
  const ids = [...new Set((Array.isArray(input?.clienteIds) ? input.clienteIds : []).map((id) => normalizeId(id, "Cliente")))];
  if (!ids.length) throw serviceError("Seleccione al menos un cliente TikTok", "TIKTOK_CLIENTS_REQUIRED");
  if (ids.length > MAX_CLIENTES) throw serviceError(`Seleccione hasta ${MAX_CLIENTES} clientes`, "TIKTOK_CLIENT_LIMIT");
  const mensajeId = normalizeId(input?.mensajeId, "Mensaje");
  const [clientes, mensaje] = await Promise.all([
    TiktokCliente.findAll({ where: { id: { [Op.in]: ids } }, order: [["id", "ASC"]] }),
    GhlDifusionMensaje.findByPk(mensajeId),
  ]);
  if (clientes.length !== ids.length) throw serviceError("Uno o mas clientes TikTok ya no existen", "TIKTOK_CLIENT_NOT_FOUND", 404);
  if (!mensaje) throw serviceError("Mensaje guardado no encontrado", "TIKTOK_MESSAGE_NOT_FOUND", 404);
  const instanceIndexes = Array.isArray(input?.instanceIndexes) ? input.instanceIndexes : [];
  const execution = await queueService.createExecution({
    confirmation: input?.confirmation,
    phoneNumbers: clientes.map((cliente) => cliente.telefono),
    messages: [mensaje.contenido],
    instanceIndexes,
    batchSize: Math.max(1, Math.min(20, instanceIndexes.length || 1)),
    intervalMinutes: 1,
  }, userId, { tagName: "tiktok" });
  setImmediate(() => broadcastScheduler.tick().catch((error) => {
    console.error("Error iniciando difusion TikTok:", { executionId: execution.id, code: error.code, message: error.message });
  }));
  return execution;
}

module.exports = { MAX_CLIENTES, createList, getList, listLists, normalizeCedula, normalizePhone, send };

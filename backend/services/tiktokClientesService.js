const { Op } = require("sequelize");
const { sequelize } = require("../config/db");
const TiktokLista = require("../models/TiktokLista");
const TiktokCliente = require("../models/TiktokCliente");
const Usuario = require("../models/Usuario");
const UsuarioAgencia = require("../models/UsuarioAgencia");
const Agencia = require("../models/Agencia");
const GhlDifusionMensaje = require("../models/GhlDifusionMensaje");
const GhlTiktokConfiguracion = require("../models/GhlTiktokConfiguracion");
const queueService = require("./ghlBroadcastQueueService");
const broadcastScheduler = require("./ghlBroadcastScheduler");
const { normalizeInstanceIndexes } = require("./ghlBroadcastService");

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

const getCurrentDateEcuador = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const normalizeListDate = (value) => {
  const fecha = String(value || getCurrentDateEcuador()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw serviceError("La fecha de la lista no es valida", "TIKTOK_LIST_DATE_INVALID");
  }
  const parsed = new Date(`${fecha}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== fecha) {
    throw serviceError("La fecha de la lista no es valida", "TIKTOK_LIST_DATE_INVALID");
  }
  return fecha;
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
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(value.nombre) ? value.nombre : null,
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

const normalizeAutomationConfig = (input = {}) => {
  const mensajeIds = [...new Set((Array.isArray(input.mensajeIds) ? input.mensajeIds : [])
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0))];
  const instanceIndexes = Array.isArray(input.instanceIndexes) && input.instanceIndexes.length
    ? normalizeInstanceIndexes(input.instanceIndexes)
    : [];
  const batchSize = Number(input.batchSize || 3);
  const intervalMinutes = Number(input.intervalMinutes || 5);
  if (mensajeIds.length > 10) {
    throw serviceError("Seleccione hasta 10 mensajes", "TIKTOK_AUTOMATION_MESSAGE_LIMIT");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 20) {
    throw serviceError("La cantidad por lote debe estar entre 1 y 20", "TIKTOK_AUTOMATION_RATE_INVALID");
  }
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) {
    throw serviceError("El intervalo debe estar entre 1 y 1440 minutos", "TIKTOK_AUTOMATION_RATE_INVALID");
  }
  return {
    activo: Boolean(input.activo),
    mensajeIds,
    instanceIndexes,
    batchSize,
    intervalMinutes,
  };
};

async function getAutomationConfiguration() {
  const [row] = await GhlTiktokConfiguracion.findOrCreate({
    where: { id: 1 },
    defaults: { id: 1 },
  });
  return row.toJSON();
}

async function saveAutomationConfiguration(input, userId) {
  const values = normalizeAutomationConfig(input);
  if (values.activo && !values.mensajeIds.length) {
    throw serviceError("Seleccione al menos un mensaje guardado", "TIKTOK_AUTOMATION_MESSAGES_REQUIRED");
  }
  if (values.activo && !values.instanceIndexes.length) {
    throw serviceError("Seleccione al menos una instancia de salida", "TIKTOK_AUTOMATION_INSTANCES_REQUIRED");
  }
  const messageCount = values.mensajeIds.length
    ? await GhlDifusionMensaje.count({ where: { id: { [Op.in]: values.mensajeIds } } })
    : 0;
  if (messageCount !== values.mensajeIds.length) {
    throw serviceError("Uno de los mensajes seleccionados ya no existe", "TIKTOK_MESSAGE_NOT_FOUND", 404);
  }
  const [row] = await GhlTiktokConfiguracion.findOrCreate({
    where: { id: 1 },
    defaults: { id: 1 },
  });
  await row.update({ ...values, actualizadoPorId: userId });
  return row.toJSON();
}

async function triggerAutomation(listaId, fallbackUserId) {
  const config = await getAutomationConfiguration();
  if (!config.activo) return { estado: "inactiva" };
  const [clientes, messageRows] = await Promise.all([
    TiktokCliente.findAll({ where: { listaId }, order: [["id", "ASC"]] }),
    GhlDifusionMensaje.findAll({ where: { id: { [Op.in]: config.mensajeIds } } }),
  ]);
  const messagesById = new Map(messageRows.map((message) => [Number(message.id), message]));
  const messages = config.mensajeIds.map((id) => messagesById.get(Number(id))?.contenido).filter(Boolean);
  if (messages.length !== config.mensajeIds.length) {
    throw serviceError("Uno de los mensajes configurados ya no existe", "TIKTOK_MESSAGE_NOT_FOUND", 404);
  }
  if (!clientes.length) return { estado: "sin_destinatarios" };
  const execution = await queueService.createExecution({
    confirmation: "ENVIAR",
    phoneNumbers: clientes.map((cliente) => cliente.telefono),
    messages,
    instanceIndexes: config.instanceIndexes,
    batchSize: config.batchSize,
    intervalMinutes: config.intervalMinutes,
  }, config.actualizadoPorId || fallbackUserId, { tagName: "tiktok" });
  setImmediate(() => broadcastScheduler.tick().catch((error) => {
    console.error("Error iniciando automatizacion TikTok:", {
      executionId: execution.id,
      code: error.code,
      message: error.message,
    });
  }));
  return { estado: "encolada", ejecucionId: execution.id };
}

async function createList(input, user) {
  const fecha = normalizeListDate(input?.fecha ?? input?.nombre);
  if (!user?.usuarioAgenciaId) throw serviceError("Usuario sin agencia activa", "TIKTOK_USER_AGENCY_REQUIRED", 403);
  const clientes = normalizeClients(input?.clientes);
  const row = await sequelize.transaction(async (transaction) => {
    const lista = await TiktokLista.create({
      nombre: fecha,
      creadoPorId: user.id,
      usuarioAgenciaId: user.usuarioAgenciaId,
    }, { transaction });
    await TiktokCliente.bulkCreate(clientes.map((cliente) => ({ ...cliente, listaId: lista.id })), { transaction });
    return lista;
  });
  const lista = await getList(row.id, { ownerId: user.id });
  try {
    lista.automatizacion = await triggerAutomation(row.id, user.id);
  } catch (error) {
    console.error("No se pudo encolar la automatizacion TikTok:", {
      listaId: row.id,
      code: error.code,
      message: error.message,
    });
    lista.automatizacion = {
      estado: "error",
      mensaje: error.message || "No se pudo iniciar la automatizacion",
    };
  }
  return lista;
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

module.exports = {
  MAX_CLIENTES,
  createList,
  getAutomationConfiguration,
  getList,
  listLists,
  normalizeCedula,
  normalizeListDate,
  normalizePhone,
  normalizeAutomationConfig,
  saveAutomationConfiguration,
  send,
  triggerAutomation,
};

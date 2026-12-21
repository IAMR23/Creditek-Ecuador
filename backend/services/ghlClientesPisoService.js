const { Op, QueryTypes, fn, col, where } = require("sequelize");
const { sequelize } = require("../config/db");
const Configuracion = require("../models/GhlClientesPisoConfiguracion");
const Lote = require("../models/GhlClientesPisoLote");
const Detalle = require("../models/GhlClientesPisoDetalle");
const EjecucionDetalle = require("../models/GhlDifusionEjecucionDetalle");
const Ejecucion = require("../models/GhlDifusionEjecucion");
const Mensaje = require("../models/GhlClientesPisoMensaje");
const queueService = require("./ghlBroadcastQueueService");
const {
  normalizeEcuadorMobilePhone,
  normalizeInstanceIndexes,
  validateMessage,
} = require("./ghlBroadcastService");
const { getGhlConfig, createGhlClient, requestGhl, toId } = require("./ghlService");
const {
  SOLICITUDES_VIGENTES_CTE,
  clasificarResultado,
  normalizarCedula,
  normalizarEncabezado,
} = require("./uphoneSolicitudesService");

const TAG_NAME = "clientes piso";
const CONTACTS_VERSION = process.env.GHL_CONTACTS_API_VERSION || "2021-07-28";
const TARGET_AGENCIES = ["MATRIZ", "SANGOLQUI", "CAUPICHO"];
const MANUAL_MAX_RECIPIENTS = 100;
const MANUAL_APPROVED_STATES = ["SOLICITUD_APROBADA", "SOLICITUD_APROBADA_AUTOMATICO"];

const serviceError = (message, code, statusCode = 400) => {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
};

const serializeMessage = (row) => {
  const value = row?.toJSON ? row.toJSON() : row;
  return {
    id: value.id,
    nombre: value.nombre,
    contenido: value.contenido,
    creadoPorId: value.creadoPorId,
    actualizadoPorId: value.actualizadoPorId,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

const normalizeMessagePayload = (input = {}) => {
  const nombre = String(input.nombre || "").trim().replace(/\s+/g, " ").slice(0, 120);
  if (nombre.length < 3) {
    throw serviceError("El nombre del mensaje debe tener al menos 3 caracteres", "GHL_FLOOR_MESSAGE_NAME_INVALID");
  }
  return { nombre, contenido: validateMessage(input.contenido) };
};

async function ensureUniqueMessageName(nombre, excludedId = null) {
  const duplicate = await Mensaje.findOne({
    where: {
      ...(excludedId ? { id: { [Op.ne]: excludedId } } : {}),
      [Op.and]: where(fn("LOWER", fn("TRIM", col("nombre"))), nombre.toLowerCase()),
    },
  });
  if (duplicate) {
    throw serviceError("Ya existe un mensaje de clientes piso con ese nombre", "GHL_FLOOR_MESSAGE_NAME_DUPLICATE", 409);
  }
}

async function findMessage(id) {
  const parsedId = Number.parseInt(id, 10);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    throw serviceError("Mensaje de clientes piso no válido", "GHL_FLOOR_MESSAGE_ID_INVALID");
  }
  const row = await Mensaje.findByPk(parsedId);
  if (!row) throw serviceError("Mensaje de clientes piso no encontrado", "GHL_FLOOR_MESSAGE_NOT_FOUND", 404);
  return row;
}

async function listMessages() {
  const rows = await Mensaje.findAll({ order: [["nombre", "ASC"]] });
  return rows.map(serializeMessage);
}

async function createMessage(input, userId) {
  const payload = normalizeMessagePayload(input);
  await ensureUniqueMessageName(payload.nombre);
  return serializeMessage(await Mensaje.create({
    ...payload,
    creadoPorId: userId,
    actualizadoPorId: userId,
  }));
}

async function updateMessage(id, input, userId) {
  const row = await findMessage(id);
  const payload = normalizeMessagePayload(input);
  await ensureUniqueMessageName(payload.nombre, row.id);
  await row.update({ ...payload, actualizadoPorId: userId });
  return serializeMessage(row);
}

async function deleteMessage(id) {
  const row = await findMessage(id);
  const config = await Configuracion.findByPk(1);
  if ((config?.mensajeIds || []).map(Number).includes(Number(row.id))) {
    throw serviceError(
      "Quite el mensaje de la configuración diaria antes de eliminarlo",
      "GHL_FLOOR_MESSAGE_IN_USE",
      409,
    );
  }
  await row.destroy();
  return { id: row.id };
}

const ecuadorDateParts = (value = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  return Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
};

const dateInEcuador = (value = new Date()) => {
  const parts = ecuadorDateParts(value);
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const previousEcuadorDate = (value = new Date()) => {
  const current = dateInEcuador(value);
  const date = new Date(`${current}T12:00:00-05:00`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

const agencyKind = (value) => {
  const normalized = normalizarEncabezado(value);
  if (normalized === "MATRIZ" || normalized.endsWith(" MATRIZ")) return "MATRIZ";
  if (normalized.includes("SANGOLQUI")) return "SANGOLQUI";
  if (normalized.includes("CAUPICHO")) return "CAUPICHO";
  return null;
};

const normalizeConfig = (input = {}) => {
  const horaEnvio = String(input.horaEnvio || "").trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(horaEnvio)) {
    throw serviceError("La hora diaria no es válida", "GHL_FLOOR_TIME_INVALID");
  }
  const mensajeIds = [...new Set((input.mensajeIds || []).map(Number).filter(Number.isInteger))];
  const instanceIndexes = Array.isArray(input.instanceIndexes) && input.instanceIndexes.length
    ? normalizeInstanceIndexes(input.instanceIndexes)
    : [];
  const batchSize = Number(input.batchSize || 3);
  const intervalMinutes = Number(input.intervalMinutes || 5);
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 20) {
    throw serviceError("La cantidad por lote debe estar entre 1 y 20", "GHL_FLOOR_RATE_INVALID");
  }
  if (!Number.isInteger(intervalMinutes) || intervalMinutes < 1 || intervalMinutes > 1440) {
    throw serviceError("El intervalo debe estar entre 1 y 1440 minutos", "GHL_FLOOR_RATE_INVALID");
  }
  return {
    activo: Boolean(input.activo),
    horaEnvio,
    mensajeIds,
    instanceIndexes,
    batchSize,
    intervalMinutes,
  };
};

async function getConfiguration() {
  const [row] = await Configuracion.findOrCreate({
    where: { id: 1 },
    defaults: { id: 1 },
  });
  return row.toJSON();
}

async function saveConfiguration(input, userId) {
  const values = normalizeConfig(input);
  if (values.activo && !values.mensajeIds.length) {
    throw serviceError("Seleccione al menos un mensaje guardado", "GHL_FLOOR_MESSAGES_REQUIRED");
  }
  if (values.activo && !values.instanceIndexes.length) {
    throw serviceError("Seleccione al menos una instancia de salida", "GHL_FLOOR_INSTANCES_REQUIRED");
  }
  const messages = values.mensajeIds.length
    ? await Mensaje.count({ where: { id: { [Op.in]: values.mensajeIds } } })
    : 0;
  if (messages !== values.mensajeIds.length) {
    throw serviceError("Uno de los mensajes seleccionados ya no existe", "GHL_FLOOR_MESSAGE_NOT_FOUND", 404);
  }
  const [row] = await Configuracion.findOrCreate({ where: { id: 1 }, defaults: { id: 1 } });
  await row.update({ ...values, actualizadoPorId: userId });
  if (!values.activo) {
    const activeExecutions = await queueService.getActiveExecutions();
    const floorExecutions = activeExecutions.filter((execution) => execution.tagName === TAG_NAME);
    await Promise.all(floorExecutions.map((execution) => queueService.cancelExecution(execution.id)));
  }
  return row.toJSON();
}

const sourceRowsSql = `
  SELECT
    id, cedula, "cedulaNormalizada", cliente, "telefonoSolicitud", "telefonoContrato",
    estado, "estadoContrato", "fechaSolicitud",
    COALESCE("fechaSolicitudDia", ("fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date) AS "fechaOrigen",
    COALESCE(NULLIF(BTRIM(distribuidor), ''), NULLIF(BTRIM(matriz), '')) AS agencia,
    EXISTS (
      SELECT 1 FROM uphone_solicitudes historial
      WHERE COALESCE(NULLIF(historial."cedulaNormalizada", ''), REGEXP_REPLACE(COALESCE(historial.cedula, ''), '[^0-9]', '', 'g'))
        = COALESCE(NULLIF(s."cedulaNormalizada", ''), REGEXP_REPLACE(COALESCE(s.cedula, ''), '[^0-9]', '', 'g'))
        AND LENGTH(COALESCE(NULLIF(s."cedulaNormalizada", ''), REGEXP_REPLACE(COALESCE(s.cedula, ''), '[^0-9]', '', 'g'))) >= 6
        AND REGEXP_REPLACE(UPPER(BTRIM(COALESCE(historial."estadoContrato", ''))), '[[:space:]_-]+', '_', 'g') = 'CONTRATO_APROBADO'
    ) AS "contratoHistorico"
  FROM uphone_solicitudes s
  WHERE COALESCE("fechaSolicitudDia", ("fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date) = :fechaOrigen
  ORDER BY "fechaSolicitud" DESC NULLS LAST, id DESC
`;

async function loadSourceRows(fechaOrigen, dependencies = {}) {
  const query = dependencies.query || ((sql, options) => sequelize.query(sql, options));
  const rows = await query(sourceRowsSql, {
    replacements: { fechaOrigen },
    type: QueryTypes.SELECT,
  });
  return rows.filter((row) => agencyKind(row.agencia));
}

const manualCandidatesSql = `
  SELECT
    s.id, s.cedula, s."cedulaNormalizada", s.cliente,
    s."telefonoSolicitud", s."telefonoContrato", s.estado, s.estado AS "estadoSolicitud", s."estadoContrato",
    s."fechaSolicitud",
    COALESCE(s."fechaSolicitudDia", (s."fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date) AS "fechaOrigen",
    COALESCE(NULLIF(BTRIM(s.distribuidor), ''), NULLIF(BTRIM(s.matriz), '')) AS agencia,
    FALSE AS "contratoHistorico"
  FROM uphone_solicitudes s
  WHERE REGEXP_REPLACE(
    TRANSLATE(
      UPPER(BTRIM(COALESCE(NULLIF(s."estadoContrato", ''), s.estado, ''))),
      'ÁÉÍÓÚÜÑ', 'AEIOUUN'
    ),
    '[[:space:]_-]+', '_', 'g'
  ) IN ('SOLICITUD_APROBADA', 'SOLICITUD_APROBADA_AUTOMATICO')
    AND NOT EXISTS (
      SELECT 1
      FROM uphone_solicitudes historial
      WHERE COALESCE(
        NULLIF(historial."cedulaNormalizada", ''),
        REGEXP_REPLACE(COALESCE(historial.cedula, ''), '[^0-9]', '', 'g')
      ) = COALESCE(
        NULLIF(s."cedulaNormalizada", ''),
        REGEXP_REPLACE(COALESCE(s.cedula, ''), '[^0-9]', '', 'g')
      )
        AND LENGTH(COALESCE(
          NULLIF(s."cedulaNormalizada", ''),
          REGEXP_REPLACE(COALESCE(s.cedula, ''), '[^0-9]', '', 'g')
        )) >= 6
        AND REGEXP_REPLACE(
          TRANSLATE(UPPER(BTRIM(COALESCE(historial."estadoContrato", ''))), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'),
          '[[:space:]_-]+', '_', 'g'
        ) = 'CONTRATO_APROBADO'
    )
  ORDER BY s."fechaSolicitud" DESC NULLS LAST, s.id DESC
`;

async function loadManualCandidates(dependencies = {}) {
  const query = dependencies.query || ((sql, options) => sequelize.query(sql, options));
  const rows = await query(manualCandidatesSql, { type: QueryTypes.SELECT });
  const seenCedulas = new Set();
  const seenPhones = new Set();
  const candidates = [];
  for (const row of rows) {
    const estadoElegibilidad = normalizarEncabezado(
      row.estadoContrato || row.estadoSolicitud || row.estado,
    )
      .replace(/[\s_-]+/g, "_");
    if (!MANUAL_APPROVED_STATES.includes(estadoElegibilidad) || row.contratoHistorico) continue;
    const cedula = normalizarCedula(row.cedulaNormalizada || row.cedula);
    const telefono = normalizeEcuadorMobilePhone(row.telefonoSolicitud)
      || normalizeEcuadorMobilePhone(row.telefonoContrato);
    if (!telefono) continue;
    if ((cedula && seenCedulas.has(cedula)) || seenPhones.has(telefono)) continue;
    if (cedula) seenCedulas.add(cedula);
    seenPhones.add(telefono);
    candidates.push({
      ...row,
      cedula,
      telefono,
      estadoSolicitud: row.estadoSolicitud || row.estado || null,
      estado: "pending",
      dedupeKey: cedula ? `CEDULA:${cedula}` : `TELEFONO:${telefono}`,
    });
  }
  return candidates;
}

async function listManualCandidates({
  search = "", desde, hasta, estado = "todos", contrato = "todos", page = 1, pageSize = 25,
} = {}, dependencies = {}) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeSize = Math.min(100, Math.max(1, Number.parseInt(pageSize, 10) || 25));
  const term = normalizarEncabezado(search);
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(String(desde || "")) ? String(desde) : null;
  const endDate = /^\d{4}-\d{2}-\d{2}$/.test(String(hasta || "")) ? String(hasta) : null;
  if (startDate && endDate && startDate > endDate) {
    throw serviceError("La fecha inicial no puede ser posterior a la fecha final", "GHL_FLOOR_MANUAL_RANGE_INVALID");
  }
  const normalizedState = normalizarEncabezado(estado === "todos" ? "" : estado);
  const normalizedContract = normalizarEncabezado(contrato === "todos" ? "" : contrato);
  const candidates = await loadManualCandidates(dependencies);
  const estados = [...new Set(candidates.map((candidate) => candidate.estadoSolicitud).filter(Boolean))].sort();
  const contratos = [...new Set(candidates
    .map((candidate) => candidate.estadoContrato || candidate.estadoSolicitud)
    .filter(Boolean))].sort();
  const filtered = candidates.filter((candidate) => {
    const candidateDate = String(candidate.fechaOrigen || "").slice(0, 10);
    const candidateState = normalizarEncabezado(candidate.estadoSolicitud);
    const candidateContract = normalizarEncabezado(candidate.estadoContrato || candidate.estadoSolicitud);
    if ((startDate || endDate) && !candidateDate) return false;
    if (startDate && candidateDate < startDate) return false;
    if (endDate && candidateDate > endDate) return false;
    if (normalizedState && candidateState !== normalizedState) return false;
    if (normalizedContract && candidateContract !== normalizedContract) return false;
    if (term && !normalizarEncabezado([
      candidate.cliente,
      candidate.cedula,
      candidate.telefono,
      candidate.agencia,
      candidate.estado,
      candidate.estadoContrato,
      candidate.estadoSolicitud,
    ].filter(Boolean).join(" ")).includes(term)) return false;
    return true;
  });
  const offset = (safePage - 1) * safeSize;
  return {
    clientes: filtered.slice(offset, offset + safeSize).map((candidate) => ({
      id: String(candidate.id),
      cliente: candidate.cliente || null,
      cedula: candidate.cedula || null,
      telefono: candidate.telefono,
      agencia: candidate.agencia || null,
      estadoSolicitud: candidate.estadoSolicitud || null,
      contrato: candidate.estadoContrato || candidate.estadoSolicitud || null,
      fechaOrigen: candidate.fechaOrigen || null,
    })),
    pagination: {
      page: safePage,
      pageSize: safeSize,
      total: filtered.length,
      totalPages: Math.max(1, Math.ceil(filtered.length / safeSize)),
    },
    filtros: { estados, contratos },
  };
}

const normalizeManualIds = (values) => {
  const ids = [...new Set((Array.isArray(values) ? values : [])
    .map((value) => Number.parseInt(value, 10))
    .filter((value) => Number.isInteger(value) && value > 0))];
  if (!ids.length) {
    throw serviceError("Seleccione al menos un cliente", "GHL_FLOOR_MANUAL_CLIENTS_REQUIRED");
  }
  if (ids.length > MANUAL_MAX_RECIPIENTS) {
    throw serviceError(
      `La prueba manual admite hasta ${MANUAL_MAX_RECIPIENTS} clientes`,
      "GHL_FLOOR_MANUAL_CLIENT_LIMIT",
    );
  }
  return ids;
};

async function createManualBroadcast(input = {}, userId, dependencies = {}) {
  if (input.confirmation !== "ENVIAR") {
    throw serviceError("La difusión manual requiere confirmación", "GHL_BROADCAST_CONFIRMATION_REQUIRED");
  }
  const ids = normalizeManualIds(input.solicitudIds);
  const messageIds = [...new Set((input.mensajeIds || []).map(Number).filter(Number.isInteger))];
  if (!messageIds.length) {
    throw serviceError("Seleccione al menos un mensaje guardado", "GHL_FLOOR_MESSAGES_REQUIRED");
  }
  const instanceIndexes = normalizeInstanceIndexes(input.instanceIndexes);
  const messages = await Mensaje.findAll({ where: { id: { [Op.in]: messageIds } } });
  const byMessageId = new Map(messages.map((message) => [Number(message.id), message]));
  const selectedMessages = messageIds.map((id) => byMessageId.get(id)).filter(Boolean);
  if (selectedMessages.length !== messageIds.length) {
    throw serviceError("Uno de los mensajes seleccionados ya no existe", "GHL_FLOOR_MESSAGE_NOT_FOUND", 404);
  }

  const currentCandidates = await loadManualCandidates(dependencies);
  const byId = new Map(currentCandidates.map((candidate) => [Number(candidate.id), candidate]));
  const invalidIds = ids.filter((id) => !byId.has(id));
  if (invalidIds.length) {
    throw serviceError(
      "Uno o más clientes ya no cumplen las condiciones de solicitud aprobada",
      "GHL_FLOOR_MANUAL_CLIENT_NOT_ELIGIBLE",
      409,
    );
  }

  const eligible = [];
  const syncErrors = [];
  for (const id of ids) {
    const candidate = byId.get(id);
    try {
      const contact = await syncContact(candidate, dependencies);
      eligible.push({ candidate, contact });
    } catch (error) {
      syncErrors.push({ solicitudId: String(id), cliente: candidate.cliente || null, motivo: error.message });
    }
  }
  if (!eligible.length) {
    throw serviceError("No se pudo preparar ningún cliente seleccionado en GHL", "GHL_FLOOR_MANUAL_SYNC_FAILED", 502);
  }

  const preloadedContacts = new Map(eligible.map(({ contact }) => [contact.id, contact]));
  const createExecution = dependencies.createExecution || queueService.createExecution;
  const execution = await createExecution({
    confirmation: "ENVIAR",
    contactIds: eligible.map(({ contact }) => contact.id),
    preloadedContacts,
    instanceIndexes,
    messages: selectedMessages.map((message) => message.contenido),
    imageUrls: selectedMessages.map((message) => message.imagenUrl || null),
    imageNames: selectedMessages.map((message) => message.imagenNombre || null),
    batchSize: input.batchSize,
    intervalMinutes: input.intervalMinutes,
  }, userId, {
    tagName: "clientes piso manual",
    resolveExternalRecipients: async (value) => value,
  });

  return {
    execution,
    preparados: eligible.length,
    omitidos: syncErrors.length,
    errores: syncErrors,
  };
}

async function listDetectedAgencies(dependencies = {}) {
  const query = dependencies.query || ((sql, options) => sequelize.query(sql, options));
  const rows = await query(`
    SELECT DISTINCT COALESCE(NULLIF(BTRIM(distribuidor), ''), NULLIF(BTRIM(matriz), '')) AS agencia
    FROM uphone_solicitudes
    WHERE COALESCE(NULLIF(BTRIM(distribuidor), ''), NULLIF(BTRIM(matriz), '')) IS NOT NULL
    ORDER BY agencia
  `, { type: QueryTypes.SELECT });
  return rows.map((row) => row.agencia).filter((agency) => agencyKind(agency));
}

const prepareCandidates = (rows = []) => {
  const seenCedulas = new Set();
  const seenPhones = new Set();
  return rows.map((row) => {
    const cedula = normalizarCedula(row.cedulaNormalizada || row.cedula);
    const telefono = normalizeEcuadorMobilePhone(row.telefonoSolicitud)
      || normalizeEcuadorMobilePhone(row.telefonoContrato);
    const dedupeKey = cedula ? `CEDULA:${cedula}` : telefono ? `TELEFONO:${telefono}` : `SOLICITUD:${row.id}`;
    let estado = "pending";
    let motivo = null;
    if (clasificarResultado(row.estadoContrato, row.estado) !== "aprobadas") {
      estado = "excluded";
      motivo = "La solicitud no está clasificada como aprobada";
    } else if (row.contratoHistorico) {
      estado = "excluded";
      motivo = "La cédula registra CONTRATO_APROBADO en el histórico";
    } else if ((cedula && seenCedulas.has(cedula)) || (telefono && seenPhones.has(telefono))) {
      estado = "excluded";
      motivo = "Cliente duplicado dentro del lote";
    } else if (!telefono) {
      estado = "error";
      motivo = "Teléfono móvil de Ecuador inválido";
    }
    if (cedula) seenCedulas.add(cedula);
    if (telefono) seenPhones.add(telefono);
    const storedDedupeKey = estado === "excluded" && motivo === "Cliente duplicado dentro del lote"
      ? `${dedupeKey}|SOLICITUD:${row.id}`
      : dedupeKey;
    return { ...row, cedula, telefono, dedupeKey: storedDedupeKey, estado, motivo };
  });
};

const extractContact = (payload, phone, name) => {
  const contact = payload?.contact || payload?.data?.contact || payload?.newContact || payload?.data;
  const contactId = toId(contact?.id || contact?._id || payload?.contactId);
  if (!contactId) throw serviceError("GHL no devolvió el contacto sincronizado", "GHL_FLOOR_CONTACT_SYNC_FAILED", 502);
  return {
    id: contactId,
    name: String(contact?.name || name || "Cliente piso").trim(),
    phone: contact?.phone || phone,
    tags: Array.isArray(contact?.tags) ? contact.tags : [],
    canSend: true,
    blockedReason: null,
    source: "Uphone · Clientes piso",
  };
};

async function syncContact(candidate, dependencies = {}) {
  const configFactory = dependencies.getGhlConfig || getGhlConfig;
  const clientFactory = dependencies.createGhlClient || createGhlClient;
  const executeRequest = dependencies.requestGhl || requestGhl;
  const config = configFactory({ requirePipelineId: false });
  const client = dependencies.client || clientFactory(config);
  const name = String(candidate.cliente || "").trim();
  const payload = await executeRequest(client, {
    method: "POST",
    url: "/contacts/upsert",
    headers: { Version: CONTACTS_VERSION, "Content-Type": "application/json" },
    data: {
      locationId: config.locationId,
      phone: candidate.telefono,
      country: "EC",
      createNewIfDuplicateAllowed: false,
      ...(name ? { name } : {}),
    },
    maxRetries: 2,
  });
  const contact = extractContact(payload, candidate.telefono, name);
  await executeRequest(client, {
    method: "POST",
    url: `/contacts/${encodeURIComponent(contact.id)}/tags`,
    headers: { Version: "v3", "Content-Type": "application/json" },
    data: { tags: [TAG_NAME] },
    maxRetries: 2,
  });
  return contact;
}

async function revalidateBeforeSend(executionId, contactId, dependencies = {}) {
  const detail = await Detalle.findOne({
    include: [{ model: Lote, as: "lote", where: { ejecucionId: executionId }, required: true }],
    where: { contactId },
  });
  if (!detail) return { allowed: false, reason: "No existe trazabilidad del cliente piso" };
  if (!detail.cedula) return { allowed: true };
  const query = dependencies.query || ((sql, options) => sequelize.query(sql, options));
  const [row] = await query(`
    SELECT EXISTS (
      SELECT 1 FROM uphone_solicitudes
      WHERE COALESCE(NULLIF("cedulaNormalizada", ''), REGEXP_REPLACE(COALESCE(cedula, ''), '[^0-9]', '', 'g')) = :cedula
        AND REGEXP_REPLACE(UPPER(BTRIM(COALESCE("estadoContrato", ''))), '[[:space:]_-]+', '_', 'g') = 'CONTRATO_APROBADO'
    ) AS aprobado
  `, { replacements: { cedula: detail.cedula }, type: QueryTypes.SELECT });
  return row?.aprobado
    ? { allowed: false, reason: "Excluido antes del envío: registra CONTRATO_APROBADO" }
    : { allowed: true };
}

async function createDailyBatch(fechaOrigen, config, dependencies = {}) {
  const rows = await loadSourceRows(fechaOrigen, dependencies);
  const candidates = prepareCandidates(rows);
  const messages = await Mensaje.findAll({ where: { id: { [Op.in]: config.mensajeIds } } });
  const byId = new Map(messages.map((message) => [Number(message.id), message]));
  const selected = config.mensajeIds.map((id) => byId.get(Number(id))).filter(Boolean);
  if (selected.length !== config.mensajeIds.length || !selected.length) {
    throw serviceError("No existen todos los mensajes configurados", "GHL_FLOOR_MESSAGES_REQUIRED");
  }
  const [lot, created] = await Lote.findOrCreate({
    where: { fechaOrigen },
    defaults: { fechaOrigen, estado: "preparing", total: candidates.length },
  });
  if (!created) return lot;

  const eligible = [];
  try {
    for (const candidate of candidates) {
      const detail = await Detalle.create({
        loteId: lot.id,
        solicitudId: candidate.id,
        dedupeKey: candidate.dedupeKey,
        cedula: candidate.cedula || null,
        agencia: candidate.agencia || null,
        cliente: candidate.cliente || null,
        telefono: candidate.telefono || null,
        estado: candidate.estado,
        syncStatus: candidate.estado === "pending" ? "pending" : "skipped",
        motivo: candidate.motivo,
      });
      if (candidate.estado !== "pending") continue;
      try {
        const contact = await syncContact(candidate, dependencies);
        await detail.update({ contactId: contact.id, syncStatus: "synced" });
        eligible.push({ detail, contact });
      } catch (error) {
        await detail.update({ syncStatus: "error", estado: "error", motivo: error.message });
      }
    }
  } catch (error) {
    await Detalle.destroy({ where: { loteId: lot.id } });
    await lot.destroy();
    throw error;
  }

  if (!eligible.length) {
    const excluded = candidates.filter((item) => item.estado === "excluded").length;
    const errors = candidates.length - excluded;
    await lot.update({ estado: errors ? "partial" : "completed", excluidos: excluded, errores: errors, preparadoAt: new Date() });
    return lot;
  }

  const preloadedContacts = new Map(eligible.map(({ contact }) => [contact.id, contact]));
  let execution;
  try {
    execution = await queueService.createExecution({
      confirmation: "ENVIAR",
      contactIds: eligible.map(({ contact }) => contact.id),
      preloadedContacts,
      instanceIndexes: config.instanceIndexes,
      messages: selected.map((message) => message.contenido),
      imageUrls: selected.map((message) => message.imagenUrl || null),
      imageNames: selected.map((message) => message.imagenNombre || null),
      batchSize: config.batchSize,
      intervalMinutes: config.intervalMinutes,
    }, config.actualizadoPorId, {
      tagName: TAG_NAME,
      resolveExternalRecipients: async (input) => input,
    });
  } catch (error) {
    await Detalle.destroy({ where: { loteId: lot.id } });
    await lot.destroy();
    throw error;
  }
  const excluded = candidates.filter((item) => item.estado === "excluded").length;
  const errors = candidates.length - excluded - eligible.length;
  await lot.update({
    estado: "pending",
    ejecucionId: execution.id,
    pendientes: eligible.length,
    excluidos: excluded,
    errores: errors,
    preparadoAt: new Date(),
  });
  try {
    const queueDetails = await EjecucionDetalle.findAll({ where: { ejecucionId: execution.id } });
    for (const item of eligible) {
      const queueDetail = queueDetails.find((detail) => detail.contactId === item.contact.id);
      await item.detail.update({ instanceIndex: queueDetail?.instanceIndex || null });
    }
  } catch (error) {
    console.error("[GHL_CLIENTES_PISO] INSTANCE_TRACE_ERROR", { loteId: String(lot.id), message: error.message });
  }
  return lot;
}

async function tick(now = new Date(), dependencies = {}) {
  const config = await getConfiguration();
  if (!config.activo || !config.mensajeIds?.length || !config.instanceIndexes?.length) return null;
  const parts = ecuadorDateParts(now);
  const currentTime = `${parts.hour}:${parts.minute}`;
  if (currentTime < config.horaEnvio) return null;
  const fechaOrigen = previousEcuadorDate(now);
  if (await Lote.findOne({ where: { fechaOrigen } })) return null;
  return createDailyBatch(fechaOrigen, config, dependencies);
}

async function listBatches({ page = 1, pageSize = 10 } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeSize = Math.min(50, Math.max(1, Number(pageSize) || 10));
  const result = await Lote.findAndCountAll({
    order: [["fechaOrigen", "DESC"]],
    limit: safeSize,
    offset: (safePage - 1) * safeSize,
  });
  const executionIds = result.rows.map((row) => row.ejecucionId).filter(Boolean);
  const executions = executionIds.length ? await Ejecucion.findAll({ where: { id: { [Op.in]: executionIds } } }) : [];
  const executionStates = new Map(executions.map((row) => [String(row.id), row.estado]));
  return {
    lotes: result.rows.map((row) => ({ ...row.toJSON(), estado: executionStates.get(String(row.ejecucionId)) || row.estado })),
    pagination: { page: safePage, pageSize: safeSize, total: result.count, totalPages: Math.max(1, Math.ceil(result.count / safeSize)) },
  };
}

const normalizeHistoryDate = (value, label) => {
  if (!value) return null;
  const date = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw serviceError(`${label} no es valida`, "GHL_FLOOR_HISTORY_DATE_INVALID");
  }
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw serviceError(`${label} no es valida`, "GHL_FLOOR_HISTORY_DATE_INVALID");
  }
  return date;
};

async function listSentBase({ desde, hasta, estadoEnvio = "todos", page = 1, pageSize = 10 } = {}, dependencies = {}) {
  const startDate = normalizeHistoryDate(desde, "La fecha inicial");
  const endDate = normalizeHistoryDate(hasta, "La fecha final");
  if (startDate && endDate && startDate > endDate) {
    throw serviceError("La fecha inicial no puede ser posterior a la fecha final", "GHL_FLOOR_HISTORY_RANGE_INVALID");
  }
  const safePage = Math.max(1, Number(page) || 1);
  const requestedSize = Number(pageSize) || 10;
  const safeSize = [10, 20, 50, 100].includes(requestedSize) ? requestedSize : 10;
  const normalizedStatus = String(estadoEnvio || "todos").trim().toLowerCase();
  if (!["todos", "enviado", "no_enviado"].includes(normalizedStatus)) {
    throw serviceError("El estado de envio no es valido", "GHL_FLOOR_HISTORY_STATUS_INVALID");
  }
  const conditions = [];
  const replacements = {
    limit: safeSize,
    offset: (safePage - 1) * safeSize,
  };
  if (startDate) {
    conditions.push('s."fechaOrigen" >= :desde');
    replacements.desde = startDate;
  }
  if (endDate) {
    conditions.push('s."fechaOrigen" <= :hasta');
    replacements.hasta = endDate;
  }
  if (normalizedStatus === "enviado") conditions.push("q.estado = 'sent'");
  if (normalizedStatus === "no_enviado") conditions.push("COALESCE(q.estado, d.estado, 'not_processed') <> 'sent'");
  const whereSql = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const query = dependencies.query || ((sql, options) => sequelize.query(sql, options));
  const sourceCte = `
    ${SOLICITUDES_VIGENTES_CTE}, clientes_reporte AS (
      SELECT
        s.*,
        COALESCE(
          s."fechaSolicitudDia",
          (s."fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date
        ) AS "fechaOrigen",
        COALESCE(NULLIF(BTRIM(s.distribuidor), ''), NULLIF(BTRIM(s.matriz), '')) AS "agenciaOrigen",
        TRANSLATE(
          UPPER(COALESCE(NULLIF(BTRIM(s.distribuidor), ''), NULLIF(BTRIM(s.matriz), ''))),
          'ÁÉÍÓÚÜÑ',
          'AEIOUUN'
        ) AS "agenciaNormalizada"
      FROM solicitudes_vigentes s
    ), clientes_agencias AS (
      SELECT
        s.*,
        CASE
          WHEN s."agenciaNormalizada" LIKE '%MATRIZ%' THEN 'Matriz'
          WHEN s."agenciaNormalizada" LIKE '%CAUPICHO%' THEN 'Caupicho'
          WHEN s."agenciaNormalizada" LIKE '%SANGOLQUI%' THEN 'Sangolquí'
          ELSE s."agenciaOrigen"
        END AS "agenciaReporte"
      FROM clientes_reporte s
      WHERE (
        s."agenciaNormalizada" LIKE '%MATRIZ%'
        OR s."agenciaNormalizada" LIKE '%CAUPICHO%'
        OR s."agenciaNormalizada" LIKE '%SANGOLQUI%'
      )
        AND REGEXP_REPLACE(
          COALESCE(NULLIF(BTRIM(s."telefonoSolicitud"), ''), NULLIF(BTRIM(s."telefonoContrato"), ''), ''),
          '[^0-9]',
          '',
          'g'
        ) NOT IN ('0999999999', '9999999999', '593999999999')
    )
  `;
  const fromSql = `
    FROM clientes_agencias s
    LEFT JOIN ghl_clientes_piso_detalles d ON d."solicitudId" = s.id
    LEFT JOIN ghl_clientes_piso_lotes l ON l.id = d."loteId"
    LEFT JOIN ghl_difusion_ejecucion_detalles q
      ON q."ejecucionId" = l."ejecucionId" AND q."contactId" = d."contactId"
    ${whereSql}
  `;
  const [countRows, rows] = await Promise.all([
    query(`${sourceCte} SELECT COUNT(*)::integer AS total ${fromSql}`, {
      replacements,
      type: QueryTypes.SELECT,
    }),
    query(`${sourceCte}
      SELECT
        s.id, s."fechaOrigen", s.cliente, s.cedula, s."estadoContrato" AS contrato,
        COALESCE(NULLIF(BTRIM(s."telefonoSolicitud"), ''), NULLIF(BTRIM(s."telefonoContrato"), '')) AS telefono,
        s."agenciaReporte" AS agencia,
        COALESCE(q."instanceIndex", d."instanceIndex") AS "instanceIndex",
        COALESCE(d."syncStatus", 'pending') AS "syncStatus",
        COALESCE(q.estado, d.estado, 'not_processed') AS "estadoEnvio",
        COALESCE(q."sendError", d.motivo) AS "errorEnvio",
        s."createdAt", q."processedAt"
      ${fromSql}
      ORDER BY s."fechaOrigen" DESC NULLS LAST, s.id DESC
      LIMIT :limit OFFSET :offset
    `, { replacements, type: QueryTypes.SELECT }),
  ]);
  const registros = rows.map((detail) => ({
    ...detail,
    id: String(detail.id),
    yaEnviado: detail.estadoEnvio === "sent",
  }));
  const total = Number(countRows[0]?.total) || 0;
  return {
    registros,
    pagination: {
      page: safePage,
      pageSize: safeSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeSize)),
    },
  };
}

async function getBatch(id, dependencies = {}) {
  const lot = await Lote.findByPk(id, { include: [{ model: Detalle, as: "detalles", required: false }] });
  if (!lot) throw serviceError("Lote de clientes piso no encontrado", "GHL_FLOOR_BATCH_NOT_FOUND", 404);
  const value = lot.toJSON();
  if (value.ejecucionId) {
    const execution = await Ejecucion.findByPk(value.ejecucionId);
    if (execution) value.estado = execution.estado;
  }
  const queueDetails = value.ejecucionId
    ? await EjecucionDetalle.findAll({ where: { ejecucionId: value.ejecucionId } })
    : [];
  const byContact = new Map(queueDetails.map((detail) => [detail.contactId, detail.toJSON()]));
  const solicitudIds = value.detalles.map((detail) => detail.solicitudId).filter(Boolean);
  const query = dependencies.query || ((sql, options) => sequelize.query(sql, options));
  const contratos = solicitudIds.length ? await query(`
    SELECT id, "estadoContrato" AS contrato
    FROM uphone_solicitudes
    WHERE id IN (:solicitudIds)
  `, { replacements: { solicitudIds }, type: QueryTypes.SELECT }) : [];
  const contratoPorSolicitud = new Map(contratos.map((row) => [String(row.id), row.contrato || null]));
  value.detalles = value.detalles.map((detail) => {
    const queue = byContact.get(detail.contactId);
    return {
      ...detail,
      contrato: contratoPorSolicitud.get(String(detail.solicitudId)) || null,
      estadoEnvio: queue?.estado || detail.estado,
      errorEnvio: queue?.sendError || detail.motivo,
      tagStatus: queue?.tagStatus || (detail.syncStatus === "synced" ? "tagged" : "skipped"),
    };
  });
  value.resumen = {
    pendientes: value.detalles.filter((item) => ["pending", "processing"].includes(item.estadoEnvio)).length,
    enviados: value.detalles.filter((item) => item.estadoEnvio === "sent").length,
    excluidos: value.detalles.filter((item) => item.estado === "excluded" || String(item.errorEnvio || "").startsWith("Excluido")).length,
    errores: value.detalles.filter((item) => item.estado === "error" || (item.estadoEnvio === "failed" && !String(item.errorEnvio || "").startsWith("Excluido"))).length,
  };
  return value;
}

module.exports = {
  MANUAL_APPROVED_STATES,
  MANUAL_MAX_RECIPIENTS,
  TAG_NAME,
  TARGET_AGENCIES,
  agencyKind,
  createDailyBatch,
  createManualBroadcast,
  createMessage,
  dateInEcuador,
  getBatch,
  getConfiguration,
  deleteMessage,
  listBatches,
  listDetectedAgencies,
  listMessages,
  listManualCandidates,
  listSentBase,
  loadSourceRows,
  loadManualCandidates,
  normalizeConfig,
  prepareCandidates,
  previousEcuadorDate,
  revalidateBeforeSend,
  saveConfiguration,
  syncContact,
  tick,
  updateMessage,
};

const { Op } = require("sequelize");
const { sequelize } = require("../config/db");
const Ejecucion = require("../models/GhlDifusionEjecucion");
const Detalle = require("../models/GhlDifusionEjecucionDetalle");
const {
  getMessageHubProvider,
  markBroadcastConversationUnread,
  normalizeInstanceIndexes,
  normalizeMessageImages,
  normalizeMessages,
  previewBroadcast,
  resolveBroadcastOpportunityTarget,
  resolveExternalRecipients,
  upsertBroadcastOpportunity,
} = require("./ghlBroadcastService");
const { requestGhl, toId } = require("./ghlService");
const { publicImageUrl } = require("./ghlBroadcastMediaService");

const MESSAGE_HUB_VERSION = "v3";
const ACTIVE_STATES = ["pending", "running"];
const FINAL_STATES = ["completed", "partial", "cancelled"];
const DEFAULT_BATCH_SIZE = 3;
const DEFAULT_INTERVAL_MINUTES = 5;
const STALE_AFTER_MS = 10 * 60 * 1000;

const serviceError = (message, code, statusCode = 400) => {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  return error;
};

const integerInRange = (value, fallback, minimum, maximum, label) => {
  const parsed = value === undefined || value === null || value === ""
    ? fallback
    : Number(value);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) {
    throw serviceError(
      `${label} debe estar entre ${minimum} y ${maximum}`,
      "GHL_BROADCAST_RATE_INVALID",
    );
  }
  return parsed;
};

const normalizeRate = (input = {}) => ({
  batchSize: integerInRange(input.batchSize, DEFAULT_BATCH_SIZE, 1, 20, "La cantidad por lote"),
  intervalMinutes: integerInRange(
    input.intervalMinutes,
    DEFAULT_INTERVAL_MINUTES,
    1,
    1440,
    "El intervalo en minutos",
  ),
});

const normalizeScheduledAt = (value, now = new Date()) => {
  const current = new Date(now);
  if (Number.isNaN(current.getTime())) {
    throw serviceError("No se pudo determinar la fecha actual", "GHL_BROADCAST_SCHEDULE_INVALID");
  }
  if (value === undefined || value === null || value === "") return current;

  const scheduledAt = new Date(value);
  if (Number.isNaN(scheduledAt.getTime())) {
    throw serviceError("La fecha y hora programada no es valida", "GHL_BROADCAST_SCHEDULE_INVALID");
  }
  if (scheduledAt.getTime() < current.getTime() - 60 * 1000) {
    throw serviceError("La fecha y hora programada debe ser actual o futura", "GHL_BROADCAST_SCHEDULE_PAST");
  }
  return scheduledAt < current ? current : scheduledAt;
};

const selectBalancedBatchDetails = (details = [], instanceIndexes = [], batchSize = DEFAULT_BATCH_SIZE) => {
  const configuredIndexes = [...new Set(
    instanceIndexes
      .map((value) => Number.parseInt(value, 10))
      .filter((value) => Number.isInteger(value)),
  )];
  const pendingByInstance = new Map();
  const processedByInstance = new Map();

  for (const detail of details) {
    const instanceIndex = Number.parseInt(detail?.instanceIndex, 10);
    if (!Number.isInteger(instanceIndex)) continue;
    if (!configuredIndexes.includes(instanceIndex)) configuredIndexes.push(instanceIndex);

    if (detail.estado === "pending") {
      const pending = pendingByInstance.get(instanceIndex) || [];
      pending.push(detail);
      pendingByInstance.set(instanceIndex, pending);
    } else if (["processing", "sent", "failed"].includes(detail.estado)) {
      processedByInstance.set(instanceIndex, (processedByInstance.get(instanceIndex) || 0) + 1);
    }
  }

  const configuredOrder = new Map(configuredIndexes.map((instanceIndex, position) => [instanceIndex, position]));
  const availableIndexes = configuredIndexes
    .filter((instanceIndex) => pendingByInstance.get(instanceIndex)?.length)
    .sort((left, right) => {
      const processedDifference = (processedByInstance.get(left) || 0) - (processedByInstance.get(right) || 0);
      return processedDifference || configuredOrder.get(left) - configuredOrder.get(right);
    });
  const limit = Number.isInteger(Number(batchSize)) && Number(batchSize) > 0
    ? Number(batchSize)
    : DEFAULT_BATCH_SIZE;

  // Una extension participa como maximo una vez por intervalo. Si el lote
  // solicitado supera las extensiones disponibles, prima la proteccion anti-spam.
  return availableIndexes
    .slice(0, limit)
    .map((instanceIndex) => pendingByInstance.get(instanceIndex)[0]);
};

const serializeExecution = (row, { includeDetails = false } = {}) => {
  const value = row?.toJSON ? row.toJSON() : row;
  const result = {
    id: String(value.id),
    estado: value.estado,
    batchSize: value.batchSize,
    intervalMinutes: value.intervalMinutes,
    tagName: value.tagName,
    messageCount: Array.isArray(value.mensajes) && value.mensajes.length ? value.mensajes.length : 1,
    total: value.total,
    processed: value.processed,
    sent: value.sent,
    failed: value.failed,
    tagged: value.tagged,
    tagFailed: value.tagFailed,
    excluded: value.excluded || [],
    instanceIndexes: value.instanceIndexes || [],
    scheduledAt: value.scheduledAt || value.createdAt,
    startedAt: value.startedAt,
    finishedAt: value.finishedAt,
    nextBatchAt: value.nextBatchAt,
    createdAt: value.createdAt,
    creadoPor: value.creadoPor ? {
      id: value.creadoPor.id,
      nombre: value.creadoPor.nombre,
    } : null,
  };
  if (includeDetails) {
    result.details = (value.detalles || []).map((detail) => ({
      id: String(detail.id),
      contactId: detail.contactId,
      contactName: detail.contactName,
      instanceIndex: detail.instanceIndex,
      imagenUrl: detail.imagenUrl || null,
      imagenNombre: detail.imagenNombre || null,
      estado: detail.estado,
      sendError: detail.sendError,
      tagStatus: detail.tagStatus,
      tagError: detail.tagError,
      processedAt: detail.processedAt,
    }));
  }
  return result;
};

async function createExecution(input, userId, dependencies = {}) {
  if (input?.confirmation !== "ENVIAR") {
    throw serviceError(
      "La difusion requiere confirmacion explicita",
      "GHL_BROADCAST_CONFIRMATION_REQUIRED",
    );
  }
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const detailModel = dependencies.Detalle || Detalle;
  const previewer = dependencies.previewBroadcast || previewBroadcast;
  const recipientResolver = dependencies.resolveExternalRecipients || resolveExternalRecipients;
  const rate = normalizeRate(input);
  const currentTime = typeof dependencies.now === "function"
    ? dependencies.now()
    : dependencies.now || new Date();
  const scheduledAt = normalizeScheduledAt(input?.scheduledAt, currentTime);
  const messages = normalizeMessages(input);
  const images = normalizeMessageImages(input, messages.length);
  const tagName = String(dependencies.tagName || "regestion").trim() || "regestion";
  const imageNames = Array.from({ length: messages.length }, (_, index) =>
    String(input?.imageNames?.[index] || "").trim().slice(0, 255) || null);
  normalizeInstanceIndexes(input?.instanceIndexes);
  const resolvedInput = await recipientResolver(input, dependencies);
  const preview = await previewer(resolvedInput, dependencies);

  const transactionRunner = dependencies.transaction
    || ((callback) => sequelize.transaction(callback));
  const execution = await transactionRunner(async (transaction) => {
    const created = await executionModel.create({
      estado: "pending",
      mensaje: messages[0],
      mensajes: messages,
      imagenes: images,
      instanceIndexes: preview.distribution.map((group) => group.instanceIndex),
      ...rate,
      tagName,
      total: preview.totalEligible,
      excluded: preview.excluded,
      creadoPorId: userId,
      scheduledAt,
      nextBatchAt: scheduledAt,
    }, { transaction });
    const totalInstances = preview.distribution.length;
    const details = preview.distribution.flatMap((group, instancePosition) =>
      group.contacts.map((contact, contactPosition) => {
        const variantIndex = (contactPosition * totalInstances + instancePosition) % messages.length;
        return {
          ejecucionId: created.id,
          contactId: contact.id,
          contactName: contact.name,
          instanceIndex: group.instanceIndex,
          mensaje: messages[variantIndex],
          imagenUrl: images[variantIndex],
          imagenNombre: imageNames[variantIndex],
          estado: "pending",
          tagStatus: "pending",
        };
      }));
    await detailModel.bulkCreate(details, { transaction });
    return created;
  });

  return serializeExecution(execution);
}

async function claimBatch(executionId, now = new Date(), dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const detailModel = dependencies.Detalle || Detalle;
  const transactionRunner = dependencies.transaction
    || ((callback) => sequelize.transaction(callback));
  return transactionRunner(async (transaction) => {
    const execution = await executionModel.findByPk(executionId, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    if (!execution || !ACTIVE_STATES.includes(execution.estado)) return null;
    if (execution.nextBatchAt && new Date(execution.nextBatchAt) > now) return null;
    const executionDetails = await detailModel.findAll({
      where: { ejecucionId: execution.id },
      order: [["id", "ASC"]],
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    const details = selectBalancedBatchDetails(
      executionDetails,
      execution.instanceIndexes,
      execution.batchSize,
    );
    if (!details.length) return { execution, details: [] };

    await detailModel.update(
      { estado: "processing" },
      { where: { id: { [Op.in]: details.map((detail) => detail.id) } }, transaction },
    );
    await execution.update({
      estado: "running",
      startedAt: execution.startedAt || now,
      heartbeatAt: now,
      nextBatchAt: new Date(now.getTime() + execution.intervalMinutes * 60 * 1000),
    }, { transaction });
    return { execution, details };
  });
}

async function refreshExecution(executionId, now = new Date(), dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const detailModel = dependencies.Detalle || Detalle;
  const [current, sent, failed, pending, processing, tagged, tagFailed] = await Promise.all([
    executionModel.findByPk(executionId),
    detailModel.count({ where: { ejecucionId: executionId, estado: "sent" } }),
    detailModel.count({ where: { ejecucionId: executionId, estado: "failed" } }),
    detailModel.count({ where: { ejecucionId: executionId, estado: "pending" } }),
    detailModel.count({ where: { ejecucionId: executionId, estado: "processing" } }),
    detailModel.count({ where: { ejecucionId: executionId, tagStatus: "tagged" } }),
    detailModel.count({ where: { ejecucionId: executionId, tagStatus: "failed" } }),
  ]);
  const done = pending + processing === 0;
  const changes = {
    processed: sent + failed,
    sent,
    failed,
    tagged,
    tagFailed,
    heartbeatAt: now,
  };
  if (done && current?.estado !== "cancelled") {
    changes.estado = failed || tagFailed ? "partial" : "completed";
    changes.finishedAt = now;
  }
  await executionModel.update(changes, { where: { id: executionId } });
  return executionModel.findByPk(executionId);
}

async function processBatch(executionId, now = new Date(), dependencies = {}) {
  const executeRequest = dependencies.requestGhl || requestGhl;
  const providerLoader = dependencies.getMessageHubProvider || getMessageHubProvider;
  const markUnread = dependencies.markBroadcastConversationUnread || markBroadcastConversationUnread;
  const resolveOpportunityTarget = dependencies.resolveBroadcastOpportunityTarget
    || resolveBroadcastOpportunityTarget;
  const upsertOpportunity = dependencies.upsertBroadcastOpportunity || upsertBroadcastOpportunity;
  const detailModel = dependencies.Detalle || Detalle;
  const claimed = await claimBatch(executionId, now, dependencies);
  if (!claimed) return null;
  if (!claimed.details.length) return refreshExecution(executionId, now, dependencies);

  let hub;
  let hubError;
  try {
    hub = await providerLoader(dependencies);
  } catch (error) {
    hubError = error;
  }
  const providerId = hub ? toId(hub.provider?._id || hub.provider?.id) : "";
  let opportunityTargetPromise = null;
  const loadOpportunityTarget = () => {
    if (!opportunityTargetPromise) {
      opportunityTargetPromise = resolveOpportunityTarget({
        client: hub.client,
        config: hub.config,
      });
    }
    return opportunityTargetPromise;
  };

  for (const detail of claimed.details) {
    if (claimed.execution.tagName === "clientes piso") {
      let validation;
      try {
        validation = await require("./ghlClientesPisoService")
          .revalidateBeforeSend(claimed.execution.id, detail.contactId, dependencies);
      } catch (error) {
        validation = { allowed: false, reason: `No se pudo revalidar CONTRATO_APROBADO: ${error.message}` };
      }
      if (!validation.allowed) {
        await detailModel.update({
          estado: "failed",
          sendError: validation.reason,
          tagStatus: "skipped",
          tagError: "No se envió por exclusión histórica",
          processedAt: new Date(),
        }, { where: { id: detail.id, estado: "processing" } });
        continue;
      }
    }
    let sendResult = { estado: "failed", sendError: hubError?.message || "Message Hub no disponible" };
    let tagResult = {
      tagStatus: "skipped",
      tagError: hubError?.message || "No se agrego la etiqueta porque el mensaje no fue enviado",
    };

    if (hub) {
      try {
        const payload = await executeRequest(hub.client, {
          method: "POST",
          url: "/conversations/messages",
          headers: { Version: MESSAGE_HUB_VERSION, "Content-Type": "application/json" },
          data: {
            type: "SMS",
            contactId: detail.contactId,
            conversationProviderId: providerId,
            message: `${detail.mensaje || claimed.execution.mensaje}\n\n{ WA#${detail.instanceIndex} }`,
            ...(detail.imagenUrl ? { attachments: [publicImageUrl(detail.imagenUrl)] } : {}),
          },
          maxRetries: 0,
        });
        sendResult = {
          estado: "sent",
          messageId: toId(payload?.messageId || payload?.data?.messageId) || null,
          sendError: null,
        };
        try {
          await markUnread({
            client: hub.client,
            config: hub.config,
            conversationId: payload?.conversationId || payload?.data?.conversationId,
            contactId: detail.contactId,
            executeRequest,
          });
        } catch (error) {
          console.error("[GHL_BROADCAST] UNREAD_ERROR", {
            executionId: String(claimed.execution.id),
            contactId: detail.contactId,
            code: error.code || "GHL_BROADCAST_UNREAD_ERROR",
            message: error.message || "No se pudo marcar la conversacion como no leida",
          });
        }
        try {
          const target = await loadOpportunityTarget();
          await upsertOpportunity({
            client: hub.client,
            config: hub.config,
            target,
            contactId: detail.contactId,
            contactName: detail.contactName,
            executeRequest,
          });
        } catch (error) {
          console.error("[GHL_BROADCAST] OPPORTUNITY_ERROR", {
            executionId: String(claimed.execution.id),
            contactId: detail.contactId,
            code: error.code || "GHL_BROADCAST_OPPORTUNITY_ERROR",
            message: error.message || "No se pudo ubicar el contacto en Proceso de ventas / Whatsapp",
          });
        }
      } catch (error) {
        sendResult = { estado: "failed", sendError: error.message || "No se pudo enviar" };
      }

      if (sendResult.estado === "sent") {
        try {
          await executeRequest(hub.client, {
            method: "POST",
            url: `/contacts/${encodeURIComponent(detail.contactId)}/tags`,
            headers: { Version: MESSAGE_HUB_VERSION, "Content-Type": "application/json" },
            data: { tags: [claimed.execution.tagName] },
            maxRetries: 2,
          });
          tagResult = { tagStatus: "tagged", tagError: null };
        } catch (error) {
          tagResult = { tagStatus: "failed", tagError: error.message || "No se pudo agregar la etiqueta" };
        }
      }
    }

    await detailModel.update({
      ...sendResult,
      ...tagResult,
      processedAt: new Date(),
    }, { where: { id: detail.id, estado: "processing" } });
  }

  return refreshExecution(executionId, new Date(), dependencies);
}

async function processDueExecutions(now = new Date(), dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const batchProcessor = dependencies.processBatch || processBatch;
  const reportError = dependencies.onExecutionError || ((error, row) => {
    console.error("[GHL_BROADCAST] EXECUTION_ERROR", {
      executionId: String(row.id),
      code: error.code || "GHL_BROADCAST_EXECUTION_ERROR",
      message: error.message,
    });
  });
  const rows = await executionModel.findAll({
    where: {
      estado: { [Op.in]: ACTIVE_STATES },
      nextBatchAt: { [Op.lte]: now },
    },
    order: [["nextBatchAt", "ASC"]],
    limit: 10,
  });
  const results = [];
  for (const row of rows) {
    try {
      results.push(await batchProcessor(row.id, now, dependencies));
    } catch (error) {
      reportError(error, row);
    }
  }
  return results.filter(Boolean);
}

async function recoverStaleExecutions(now = new Date(), dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const detailModel = dependencies.Detalle || Detalle;
  const cutoff = new Date(now.getTime() - STALE_AFTER_MS);
  const rows = await executionModel.findAll({
    where: {
      estado: "running",
      [Op.or]: [{ heartbeatAt: null }, { heartbeatAt: { [Op.lt]: cutoff } }],
    },
  });
  for (const row of rows) {
    await detailModel.update({
      estado: "failed",
      sendError: "Resultado ambiguo tras reinicio; no se reintento para evitar duplicados",
      tagStatus: "failed",
      tagError: "Resultado ambiguo tras reinicio",
      processedAt: now,
    }, { where: { ejecucionId: row.id, estado: "processing" } });
    await row.update({ nextBatchAt: now, heartbeatAt: now });
    await refreshExecution(row.id, now, dependencies);
  }
  return rows.length;
}

async function getExecution(id, dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const row = await executionModel.findByPk(id, {
    include: [{ association: "detalles", required: false }],
    order: [[{ model: Detalle, as: "detalles" }, "id", "ASC"]],
  });
  if (!row) throw serviceError("Difusion no encontrada", "GHL_BROADCAST_EXECUTION_NOT_FOUND", 404);
  return serializeExecution(row, { includeDetails: true });
}

async function getActiveExecution(dependencies = {}) {
  const rows = await getActiveExecutions(dependencies);
  return rows[0] || null;
}

async function getActiveExecutions(dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const rows = await executionModel.findAll({
    where: { estado: { [Op.in]: ACTIVE_STATES } },
    order: [["nextBatchAt", "ASC"], ["createdAt", "ASC"]],
  });
  return rows.map((row) => serializeExecution(row));
}

async function listExecutions(query = {}, dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const page = integerInRange(query.page, 1, 1, 1000000, "La pagina");
  const pageSize = integerInRange(query.pageSize, 10, 1, 50, "El tamano de pagina");
  const result = await executionModel.findAndCountAll({
    where: query.tagName ? { tagName: String(query.tagName).trim() } : undefined,
    include: [{
      association: "creadoPor",
      attributes: ["id", "nombre"],
      required: false,
    }],
    order: [["createdAt", "DESC"]],
    limit: pageSize,
    offset: (page - 1) * pageSize,
    distinct: true,
  });
  const total = Number(result.count) || 0;
  return {
    executions: result.rows.map((row) => serializeExecution(row)),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

async function cancelExecution(id, dependencies = {}) {
  const executionModel = dependencies.Ejecucion || Ejecucion;
  const detailModel = dependencies.Detalle || Detalle;
  const row = await executionModel.findByPk(id);
  if (!row) throw serviceError("Difusion no encontrada", "GHL_BROADCAST_EXECUTION_NOT_FOUND", 404);
  if (FINAL_STATES.includes(row.estado)) return serializeExecution(row);
  await detailModel.update(
    { estado: "cancelled", tagStatus: "cancelled", processedAt: new Date() },
    { where: { ejecucionId: row.id, estado: "pending" } },
  );
  await row.update({ estado: "cancelled", finishedAt: new Date(), heartbeatAt: new Date() });
  return serializeExecution(row);
}

module.exports = {
  ACTIVE_STATES,
  DEFAULT_BATCH_SIZE,
  DEFAULT_INTERVAL_MINUTES,
  STALE_AFTER_MS,
  cancelExecution,
  claimBatch,
  createExecution,
  getActiveExecution,
  getActiveExecutions,
  getExecution,
  listExecutions,
  normalizeRate,
  normalizeScheduledAt,
  processBatch,
  processDueExecutions,
  recoverStaleExecutions,
  refreshExecution,
  selectBalancedBatchDetails,
  serializeExecution,
};

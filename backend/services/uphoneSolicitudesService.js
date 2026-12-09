const ExcelJS = require("exceljs");
const { literal, Op, QueryTypes } = require("sequelize");

const UphoneSolicitud = require("../models/UphoneSolicitud");

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_ROWS_PER_FILE = 25000;
const MAX_EXPORT_ROWS = 25000;
const MAX_PAGE_SIZE = 100;
const INSERT_CHUNK_SIZE = 500;

const COLUMNAS = [
  { key: "distribuidor", label: "DISTRIBUIDOR" },
  { key: "matriz", label: "MATRIZ" },
  { key: "vendedor", label: "VENDEDOR" },
  {
    key: "numeroSolicitud",
    label: "NUMERO DE SOLICITUD",
    aliases: ["NUMERO DE SOLICTUD"],
  },
  { key: "usuario", label: "USUARIO" },
  { key: "cedula", label: "CEDULA" },
  { key: "cliente", label: "CLIENTE" },
  { key: "telefonoSolicitud", label: "TELEFONO SOLICITUD" },
  { key: "telefonoContrato", label: "TELEFONO CONTRATO" },
  { key: "fechaSolicitud", label: "FECHA SOLICITUD" },
  { key: "fechaContrato", label: "FECHA CONTRATO" },
  { key: "grupoArrendamiento", label: "GRUPO ARRENDAMIENTO" },
  { key: "estado", label: "ESTADO" },
  { key: "estadoContrato", label: "ESTADO CONTRATO" },
];

const crearError = (message, statusCode = 400, code) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (code) error.code = code;
  return error;
};

const normalizarEncabezado = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

const valorCelda = (cell) => {
  const value = cell?.value;
  if (value && typeof value === "object" && !(value instanceof Date)) {
    if (Object.hasOwn(value, "result")) return value.result;
    if (Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || "").join("");
    }
    if (Object.hasOwn(value, "text")) return value.text;
  }
  return value;
};

const normalizarTexto = (value, maxLength) => {
  if (value === undefined || value === null) return null;
  const text = String(value).replaceAll("\u0000", "").trim();
  return text ? text.slice(0, maxLength) : null;
};

const normalizarNumeroSolicitud = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) && Number.isInteger(value)
      ? String(value)
      : null;
  }
  const text = normalizarTexto(value, 40);
  if (!text) return null;
  return /^\d+\.0+$/.test(text) ? text.replace(/\.0+$/, "") : text;
};

const normalizarCedula = (value) => {
  const text = normalizarTexto(value, 30);
  if (!text) return null;
  const digits = text.replace(/\D/g, "");
  return digits.length >= 6 ? digits : null;
};

const normalizarFechaSolicitud = (value) => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // Excel no guarda zona horaria. ExcelJS entrega sus componentes como UTC;
    // se reinterpretan como hora local de Ecuador para no restar cinco horas
    // al mostrar el reporte.
    const pad = (part) => String(part).padStart(2, "0");
    return new Date(
      `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`
      + `T${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}:${pad(value.getUTCSeconds())}-05:00`,
    );
  }

  const text = normalizarTexto(value, 40);
  if (!text) return null;

  let match = text.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (!match) {
    const latin = text.match(
      /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
    );
    if (latin) {
      match = [latin[0], latin[3], latin[2], latin[1], latin[4], latin[5], latin[6]];
    }
  }
  if (!match) return null;

  const [, year, month, day, hour = "0", minute = "0", second = "0"] = match;
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const validationDate = new Date(`${isoDate}T00:00:00.000Z`);
  if (
    Number.isNaN(validationDate.getTime()) ||
    validationDate.toISOString().slice(0, 10) !== isoDate
  ) {
    return null;
  }

  const parsed = new Date(
    `${isoDate}T${String(hour).padStart(2, "0")}:${minute}:${second}-05:00`,
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const obtenerDiaSolicitudEcuador = (value) => {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const valueByType = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${valueByType.year}-${valueByType.month}-${valueByType.day}`;
};

const obtenerMapaColumnas = (row) => {
  const encabezados = new Map();
  row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
    const header = normalizarEncabezado(valorCelda(cell));
    if (header) encabezados.set(header, columnNumber);
  });

  const columns = {};
  for (const definition of COLUMNAS) {
    const aliases = [definition.label, ...(definition.aliases || [])].map(
      normalizarEncabezado,
    );
    const alias = aliases.find((candidate) => encabezados.has(candidate));
    if (alias) columns[definition.key] = encabezados.get(alias);
  }
  return columns;
};

const buscarEncabezados = (workbook) => {
  for (const worksheet of workbook.worksheets) {
    const rowsToInspect = Math.min(15, worksheet.actualRowCount || 0);
    for (let rowNumber = 1; rowNumber <= rowsToInspect; rowNumber += 1) {
      const columns = obtenerMapaColumnas(worksheet.getRow(rowNumber));
      if (columns.numeroSolicitud) return { worksheet, rowNumber, columns };
    }
  }
  return null;
};

const parsearExcel = async (buffer) => {
  if (!Buffer.isBuffer(buffer) || !buffer.length) {
    throw crearError("Debes adjuntar un archivo Excel no vacio", 400, "ARCHIVO_REQUERIDO");
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw crearError("El archivo no es un Excel .xlsx valido", 400, "EXCEL_INVALIDO");
  }

  const header = buscarEncabezados(workbook);
  if (!header) {
    throw crearError(
      "No se encontro la fila de encabezados del reporte Uphone",
      400,
      "ENCABEZADOS_NO_ENCONTRADOS",
    );
  }

  const missing = COLUMNAS.filter(({ key }) => !header.columns[key]).map(
    ({ label }) => label,
  );
  if (missing.length) {
    throw crearError(
      `Faltan columnas requeridas: ${missing.join(", ")}`,
      400,
      "COLUMNAS_FALTANTES",
    );
  }

  const dataRowCount = Math.max(0, header.worksheet.actualRowCount - header.rowNumber);
  if (dataRowCount > MAX_ROWS_PER_FILE) {
    throw crearError(
      `El archivo supera el limite de ${MAX_ROWS_PER_FILE} filas`,
      400,
      "DEMASIADAS_FILAS",
    );
  }

  const records = [];
  const invalidRows = [];
  let emptyRows = 0;

  for (
    let rowNumber = header.rowNumber + 1;
    rowNumber <= header.worksheet.actualRowCount;
    rowNumber += 1
  ) {
    const row = header.worksheet.getRow(rowNumber);
    const get = (key) => valorCelda(row.getCell(header.columns[key]));
    const rawValues = COLUMNAS.map(({ key }) => get(key));
    const hasData = rawValues.some((value) => normalizarTexto(value, 10));
    if (!hasData) {
      emptyRows += 1;
      continue;
    }

    const numeroSolicitud = normalizarNumeroSolicitud(get("numeroSolicitud"));
    if (!numeroSolicitud) {
      invalidRows.push({ fila: rowNumber, motivo: "Numero de solicitud vacio o invalido" });
      continue;
    }

    const cedula = normalizarTexto(get("cedula"), 30);
    const fechaSolicitud = normalizarFechaSolicitud(get("fechaSolicitud"));
    records.push({
      filaExcel: rowNumber,
      numeroSolicitud,
      distribuidor: normalizarTexto(get("distribuidor"), 180),
      matriz: normalizarTexto(get("matriz"), 180),
      vendedor: normalizarTexto(get("vendedor"), 220),
      usuario: normalizarTexto(get("usuario"), 100),
      cedula,
      cedulaNormalizada: normalizarCedula(cedula),
      fechaSolicitudDia: obtenerDiaSolicitudEcuador(fechaSolicitud),
      cliente: normalizarTexto(get("cliente"), 220),
      telefonoSolicitud: normalizarTexto(get("telefonoSolicitud"), 30),
      telefonoContrato: normalizarTexto(get("telefonoContrato"), 30),
      fechaSolicitud,
      fechaContrato: normalizarTexto(get("fechaContrato"), 40),
      grupoArrendamiento: normalizarTexto(get("grupoArrendamiento"), 160),
      estado: normalizarTexto(get("estado"), 80),
      estadoContrato: normalizarTexto(get("estadoContrato"), 120),
    });
  }

  return {
    records,
    invalidRows,
    emptyRows,
    sheetName: header.worksheet.name,
  };
};

const tieneContratoAprobado = (record) =>
  normalizarEncabezado(record.estadoContrato).replace(/[\s_-]+/g, "_")
    === "CONTRATO_APROBADO";

const claveCedulaDia = (record) => {
  const cedula = normalizarCedula(record.cedula);
  return cedula ? `${cedula}|${record.fechaSolicitudDia || "SIN_FECHA"}` : null;
};

// La prioridad se resuelve con todo el historico antes de aplicar filtros.
// Sin cedula utilizable, cada solicitud conserva su identidad independiente.
const SOLICITUDES_VIGENTES_CTE = `
  WITH solicitudes_clasificadas AS (
    SELECT
      s.*,
      CASE
        WHEN LENGTH(REGEXP_REPLACE(COALESCE(cedula, ''), '[^0-9]', '', 'g')) >= 6
          THEN 'CEDULA:' || REGEXP_REPLACE(cedula, '[^0-9]', '', 'g')
        ELSE 'SOLICITUD:' || id::text
      END AS cliente_clave,
      REGEXP_REPLACE(
        UPPER(BTRIM(COALESCE("estadoContrato", ''))), '[[:space:]_-]+', '_', 'g'
      ) = 'CONTRATO_APROBADO' AS contrato_aprobado
    FROM uphone_solicitudes s
  ), solicitudes_priorizadas AS (
    SELECT
      *,
      COUNT(*) FILTER (WHERE contrato_aprobado) OVER (
        PARTITION BY cliente_clave
      ) AS contratos_aprobados_cliente,
      ROW_NUMBER() OVER (
        PARTITION BY cliente_clave
        ORDER BY contrato_aprobado DESC, "fechaSolicitud" DESC NULLS LAST, id DESC
      ) AS prioridad_contrato
    FROM solicitudes_clasificadas
  ), solicitudes_vigentes AS (
    SELECT *
    FROM solicitudes_priorizadas
    WHERE contratos_aprobados_cliente = 0
      OR (contrato_aprobado AND prioridad_contrato = 1)
  )
`;

const actualizarContratosAprobados = async (records, transaction) => {
  if (!records.length) return 0;
  const [actualizadas] = await UphoneSolicitud.sequelize.query(
    `
      UPDATE uphone_solicitudes AS solicitud
      SET
        "numeroSolicitud" = carga."numeroSolicitud",
        distribuidor = carga.distribuidor,
        matriz = carga.matriz,
        vendedor = carga.vendedor,
        usuario = carga.usuario,
        cedula = carga.cedula,
        "cedulaNormalizada" = carga."cedulaNormalizada",
        "fechaSolicitudDia" = carga."fechaSolicitudDia",
        cliente = carga.cliente,
        "telefonoSolicitud" = carga."telefonoSolicitud",
        "telefonoContrato" = carga."telefonoContrato",
        "fechaSolicitud" = carga."fechaSolicitud",
        "fechaContrato" = carga."fechaContrato",
        "grupoArrendamiento" = carga."grupoArrendamiento",
        estado = carga.estado,
        "estadoContrato" = carga."estadoContrato",
        "archivoOrigen" = carga."archivoOrigen",
        "importadoPorId" = carga."importadoPorId",
        "updatedAt" = NOW()
      FROM JSONB_TO_RECORDSET(CAST(:records AS jsonb)) AS carga (
        id bigint, "numeroSolicitud" text, distribuidor text, matriz text,
        vendedor text, usuario text, cedula text, "cedulaNormalizada" text,
        "fechaSolicitudDia" date, cliente text, "telefonoSolicitud" text,
        "telefonoContrato" text, "fechaSolicitud" timestamptz,
        "fechaContrato" text, "grupoArrendamiento" text, estado text,
        "estadoContrato" text, "archivoOrigen" text, "importadoPorId" integer
      )
      WHERE solicitud.id = carga.id
      RETURNING solicitud.id
    `,
    { replacements: { records: JSON.stringify(records) }, transaction },
  );
  return actualizadas.length;
};

const importarExcel = async ({ file, usuarioId, requestId }) => {
  if (!file?.buffer) {
    throw crearError("Debes adjuntar el Excel en el campo archivo", 400, "ARCHIVO_REQUERIDO");
  }

  let parsed;
  try {
    parsed = await parsearExcel(file.buffer);
  } catch (error) {
    error.uphoneStage = "analizar_excel";
    throw error;
  }
  const seenNumbers = new Set();
  const seenCedulasPorDia = new Set();
  const uniqueRecords = [];
  // El contrato cerrado gana aunque su fila aparezca despues de una aprobacion
  // de solicitud. Las otras solicitudes mantienen su orden de importacion.
  const prioritizedRecords = [...parsed.records].sort((a, b) => {
    const prioridad = Number(tieneContratoAprobado(b)) - Number(tieneContratoAprobado(a));
    if (prioridad || !tieneContratoAprobado(a)) return prioridad;
    return (b.fechaSolicitud?.getTime() || 0) - (a.fechaSolicitud?.getTime() || 0)
      || b.filaExcel - a.filaExcel;
  });
  for (const record of prioritizedRecords) {
    if (seenNumbers.has(record.numeroSolicitud)) continue;
    const clave = claveCedulaDia(record);
    if (clave && seenCedulasPorDia.has(clave)) continue;
    seenNumbers.add(record.numeroSolicitud);
    if (clave) seenCedulasPorDia.add(clave);
    uniqueRecords.push(record);
  }

  const candidates = uniqueRecords.map(({ filaExcel, ...record }) => ({
    ...record,
    archivoOrigen: normalizarTexto(file.originalname, 255) || "reporte-uphone.xlsx",
    importadoPorId: usuarioId || null,
  }));

  const { insertadas, actualizadas } = await UphoneSolicitud.sequelize.transaction(
    async (transaction) => {
      // API y carga manual comparten el bloqueo: un reporte antiguo no puede
      // adelantarse a un contrato aprobado durante dos cargas simultaneas.
      await UphoneSolicitud.sequelize.query(
        "SELECT pg_advisory_xact_lock(hashtext('uphone_solicitudes_importar'))",
        { transaction },
      );
      let insertadas = 0;
      let actualizadas = 0;
      const idsActualizados = new Set();
      for (let index = 0; index < candidates.length; index += INSERT_CHUNK_SIZE) {
        const chunk = candidates.slice(index, index + INSERT_CHUNK_SIZE);
        try {
          const aprobadas = chunk.filter(tieneContratoAprobado);
          const existentes = aprobadas.length
            ? await UphoneSolicitud.sequelize.query(
              `
                SELECT id, "numeroSolicitud", cedula, "cedulaNormalizada", "estadoContrato",
                  ("fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date
                    AS "fechaSolicitudDia"
                FROM uphone_solicitudes
                WHERE "numeroSolicitud" IN (:numeros)
                  OR REGEXP_REPLACE(COALESCE(cedula, ''), '[^0-9]', '', 'g')
                    IN (:cedulas)
                ORDER BY id
                FOR UPDATE
              `,
              {
                replacements: {
                  numeros: aprobadas.map((record) => record.numeroSolicitud),
                  cedulas: aprobadas.map((record) => record.cedulaNormalizada).filter(Boolean)
                    .concat([null]),
                },
                type: QueryTypes.SELECT,
                transaction,
              },
            ) : [];
          const porNumero = new Map(existentes.map((record) => [record.numeroSolicitud, record]));
          const porCedulaDia = new Map();
          const llavesNormalizadas = new Map();
          for (const record of existentes) {
            const clave = claveCedulaDia(record);
            if (!clave) continue;
            if (record.cedulaNormalizada) llavesNormalizadas.set(clave, record.id);
            const anterior = porCedulaDia.get(clave);
            if (!anterior || tieneContratoAprobado(record)
              || (!tieneContratoAprobado(anterior) && record.cedulaNormalizada)) {
              porCedulaDia.set(clave, record);
            }
          }
          const updates = [];
          const nuevas = [];
          for (const record of chunk) {
            const porDia = porCedulaDia.get(claveCedulaDia(record));
            const existente = porNumero.get(record.numeroSolicitud) || porDia;
            if (!tieneContratoAprobado(record) || !existente) {
              nuevas.push(record);
              continue;
            }
            if (tieneContratoAprobado(existente) || tieneContratoAprobado(porDia || {})) continue;
            if (idsActualizados.has(existente.id)) continue;
            idsActualizados.add(existente.id);
            const idLlave = llavesNormalizadas.get(claveCedulaDia(record));
            updates.push({
              ...record,
              id: existente.id,
              // El historico puede contener dos filas del mismo cliente/dia.
              // Su llave unica sigue perteneciendo a la otra fila.
              cedulaNormalizada: idLlave && idLlave !== existente.id
                ? null : record.cedulaNormalizada,
            });
          }
          actualizadas += await actualizarContratosAprobados(updates, transaction);
          if (nuevas.length) {
            const created = await UphoneSolicitud.bulkCreate(nuevas, {
              ignoreDuplicates: true,
              returning: ["id", "numeroSolicitud"],
              transaction,
            });
            insertadas += created.filter((item) => item?.id).length;
          }
        } catch (error) {
          error.uphoneStage = "insertar_postgresql";
          error.uphoneChunk = {
            index: Math.floor(index / INSERT_CHUNK_SIZE) + 1,
            rows: chunk.length,
            requestId,
          };
          throw error;
        }
      }
      return { insertadas, actualizadas };
    },
  );

  return {
    archivo: normalizarTexto(file.originalname, 255),
    hoja: parsed.sheetName,
    filasLeidas: parsed.records.length + parsed.invalidRows.length,
    solicitudesValidas: parsed.records.length,
    insertadas,
    actualizadas,
    omitidasDuplicadas: parsed.records.length - insertadas - actualizadas,
    omitidasInvalidas: parsed.invalidRows.length,
    omitidasVacias: parsed.emptyRows,
    errores: parsed.invalidRows.slice(0, 20),
  };
};

const normalizarEntero = (value, fallback, min, max) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

const parseDateBoundary = (value, endOfDay = false) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return null;
  const suffix = endOfDay ? "T23:59:59.999-05:00" : "T00:00:00.000-05:00";
  const date = new Date(`${value}${suffix}`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const obtenerFechaActualEcuador = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const valueByType = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${valueByType.year}-${valueByType.month}-${valueByType.day}`;
};

const normalizarListaFiltro = (value, maxLength = 100, maxItems = 100) => {
  const values = Array.isArray(value) ? value : String(value || "").split(",");
  return [...new Set(
    values
      .map((item) => normalizarTexto(item, maxLength))
      .filter(Boolean),
  )].slice(0, maxItems);
};

const CANALES_COMERCIALES = Object.freeze({
  Piso: ["MATRIZ", "CAUPICHO", "SANGOLQUI"],
  "Call Center": ["CHILLOGALLO"],
});

const normalizarCanalComercial = (value) => {
  const canal = normalizarEncabezado(value).replace(/[\s_-]+/g, "_");
  if (canal === "PISO") return "Piso";
  if (canal === "CALL_CENTER") return "Call Center";
  return null;
};

const condicionesAgencia = (clave) => ({
  [Op.or]: [
    { distribuidor: { [Op.iLike]: `%${clave}%` } },
    {
      [Op.and]: [
        { [Op.or]: [{ distribuidor: null }, { distribuidor: "" }] },
        { matriz: { [Op.iLike]: `%${clave}%` } },
      ],
    },
  ],
});

const condicionCanalComercial = (canal) => {
  const claves = CANALES_COMERCIALES[canal] || [];
  return claves.length ? { [Op.or]: claves.map(condicionesAgencia) } : null;
};

const crearWhereSolicitudes = (query = {}) => {
  const where = {
    id: { [Op.in]: literal(`(${SOLICITUDES_VIGENTES_CTE} SELECT id FROM solicitudes_vigentes)`) },
  };
  const condicionesAnd = [];
  const q = normalizarTexto(query.q, 120);
  const estado = normalizarTexto(query.estado, 80);
  const usuariosUphone = normalizarListaFiltro(
    query.usuariosUphone ?? query.usuarioUphone,
    100,
  );
  const agencia = normalizarTexto(query.agencia, 180);
  const canal = normalizarCanalComercial(query.canal);
  const desde = parseDateBoundary(query.fechaDesde);
  const hasta = parseDateBoundary(query.fechaHasta, true);

  if (desde && hasta && desde > hasta) {
    throw crearError(
      "La fecha inicial no puede ser posterior a la fecha final",
      400,
      "RANGO_FECHAS_INVALIDO",
    );
  }

  if (q) {
    where[Op.or] = [
      "numeroSolicitud",
      "distribuidor",
      "matriz",
      "vendedor",
      "usuario",
      "cedula",
      "cliente",
    ].map((field) => ({ [field]: { [Op.iLike]: `%${q}%` } }));
  }
  if (estado) where.estado = { [Op.iLike]: estado };
  if (usuariosUphone.length) {
    condicionesAnd.push({
      [Op.or]: usuariosUphone.map((usuario) => ({
        usuario: { [Op.iLike]: usuario },
      })),
    });
  }
  if (agencia) {
    condicionesAnd.push({
      [Op.or]: [
        { distribuidor: { [Op.iLike]: agencia } },
        {
          [Op.and]: [
            { [Op.or]: [{ distribuidor: null }, { distribuidor: "" }] },
            { matriz: { [Op.iLike]: agencia } },
          ],
        },
      ],
    });
  }
  const condicionCanal = condicionCanalComercial(canal);
  if (condicionCanal) condicionesAnd.push(condicionCanal);
  if (desde || hasta) {
    where.fechaSolicitud = {
      ...(desde ? { [Op.gte]: desde } : {}),
      ...(hasta ? { [Op.lte]: hasta } : {}),
    };
  }
  if (condicionesAnd.length) where[Op.and] = condicionesAnd;

  return where;
};

const normalizarEtiqueta = (value, fallback) =>
  normalizarTexto(value, 180)?.replace(/\s+/g, " ").toUpperCase() || fallback;

const clasificarValorResultado = (value) => {
  const normalized = normalizarEncabezado(value);
  if (normalized.includes("INVALIDAD")) return "invalidadas";
  if (normalized.includes("APROBAD")) return "aprobadas";
  if (normalized.includes("DENEG") || normalized.includes("RECHAZ")) {
    return "denegadas";
  }
  return "otros";
};

const clasificarResultado = (estadoContrato, estado) => {
  const resultadoContrato = clasificarValorResultado(estadoContrato);
  return resultadoContrato === "otros"
    ? clasificarValorResultado(estado)
    : resultadoContrato;
};

const AGENCIAS_REPORTE_COMERCIAL = Object.freeze([
  {
    agencia: "Matriz",
    clave: "MATRIZ",
    agenciaRve: "Nueva Aurora",
    claveAgenciaRve: "NUEVA AURORA",
    canal: "Piso",
  },
  {
    agencia: "Caupicho",
    clave: "CAUPICHO",
    agenciaRve: "Caupicho",
    claveAgenciaRve: "CAUPICHO",
    canal: "Piso",
  },
  {
    agencia: "Sangolquí",
    clave: "SANGOLQUI",
    agenciaRve: "Sangolqui",
    claveAgenciaRve: "SANGOLQUI",
    canal: "Piso",
  },
  {
    agencia: "Chillogallo",
    clave: "CHILLOGALLO",
    agenciaRve: "Martha Bucaram",
    claveAgenciaRve: "MARTHA BUCARAM",
    canal: "Call Center",
  },
]);

const crearFilaReporteComercial = (identidad, valores = {}) => {
  const totalSolicitudesAprobadas = Number(valores.aprobadas) || 0;
  const ventas = Number(valores.ventas ?? valores.concretadas) || 0;
  const denegadas = Number(valores.denegadas) || 0;

  return {
    ...identidad,
    aprobadasSinVenta: Math.max(0, totalSolicitudesAprobadas - ventas),
    denegadas,
    ventas,
    totalSolicitudesAprobadas,
    totalSolicitudes: totalSolicitudesAprobadas + denegadas,
    porcentajeCierre: totalSolicitudesAprobadas
      ? Number(((ventas / totalSolicitudesAprobadas) * 100).toFixed(2))
      : 0,
  };
};

const sumarFilasReporteComercial = (filas = []) => filas.reduce(
  (acumulado, fila) => ({
    aprobadas: acumulado.aprobadas + (Number(fila.totalSolicitudesAprobadas) || 0),
    concretadas: acumulado.concretadas + (Number(fila.ventas) || 0),
    denegadas: acumulado.denegadas + (Number(fila.denegadas) || 0),
  }),
  { aprobadas: 0, concretadas: 0, denegadas: 0 },
);

const crearReporteComercial = (detalleAgencias = [], ventasRvePorAgencia = []) => {
  const porAgencia = AGENCIAS_REPORTE_COMERCIAL.map((configuracion) => {
    const coincidencias = detalleAgencias.filter((item) =>
      normalizarEncabezado(item.agencia).includes(configuracion.clave),
    );
    const ventas = ventasRvePorAgencia
      .filter((item) => normalizarEncabezado(item.agencia)
        .includes(configuracion.claveAgenciaRve))
      .reduce((total, item) => total + (Number(item.ventas) || 0), 0);
    return crearFilaReporteComercial(
      {
        agencia: configuracion.agencia,
        agenciaRve: configuracion.agenciaRve,
        canal: configuracion.canal,
      },
      {
        ...sumarFilasReporteComercial(coincidencias.map((item) => ({
          totalSolicitudesAprobadas: Number(item.aprobadas) || 0,
          denegadas: Number(item.denegadas) || 0,
        }))),
        ventas,
      },
    );
  });

  const porCanal = ["Piso", "Call Center"].map((canal) =>
    crearFilaReporteComercial(
      { canal },
      sumarFilasReporteComercial(
        porAgencia.filter((item) => item.canal === canal),
      ),
    ),
  );

  return {
    porAgencia,
    porCanal,
    total: crearFilaReporteComercial(
      {},
      sumarFilasReporteComercial(porAgencia),
    ),
  };
};

const crearDashboard = (rows = [], totalSolicitudes = 0, ventasRvePorAgencia = []) => {
  const estados = new Map();
  const agencias = new Map();

  rows.forEach((row) => {
    const cantidad = Number(row.cantidad) || 0;
    const concretadas = Number(row.concretadas) || 0;
    const estado = normalizarEtiqueta(row.estado, "SIN ESTADO");
    const agencia = normalizarEtiqueta(
      row.distribuidor || row.matriz,
      "SIN AGENCIA",
    );
    const resultado = clasificarResultado(row.estadoContrato, row.estado);

    estados.set(estado, (estados.get(estado) || 0) + cantidad);
    const acumulado = agencias.get(agencia) || {
      agencia,
      total: 0,
      aprobadas: 0,
      concretadas: 0,
      denegadas: 0,
      invalidadas: 0,
      otros: 0,
    };
    acumulado.total += cantidad;
    acumulado.concretadas += concretadas;
    acumulado[resultado] += cantidad;
    agencias.set(agencia, acumulado);
  });

  const detalleAgencias = [...agencias.values()].sort(
    (a, b) => b.total - a.total || a.agencia.localeCompare(b.agencia),
  );
  const detalleEstados = [...estados.entries()]
    .map(([estado, cantidad]) => ({ estado, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad || a.estado.localeCompare(b.estado));
  const totales = detalleAgencias.reduce(
    (acc, item) => ({
      aprobadas: acc.aprobadas + item.aprobadas,
      concretadas: acc.concretadas + item.concretadas,
      denegadas: acc.denegadas + item.denegadas,
      invalidadas: acc.invalidadas + item.invalidadas,
      otros: acc.otros + item.otros,
    }),
    { aprobadas: 0, concretadas: 0, denegadas: 0, invalidadas: 0, otros: 0 },
  );

  return {
    totalSolicitudes: Number(totalSolicitudes) || 0,
    totalAprobadas: totales.aprobadas,
    totalConcretadas: totales.concretadas,
    totalDenegadas: totales.denegadas,
    totalInvalidadas: totales.invalidadas,
    totalOtros: totales.otros,
    estados: detalleEstados,
    agencias: detalleAgencias,
    agenciaLider: detalleAgencias[0] || null,
    reporteComercial: crearReporteComercial(detalleAgencias, ventasRvePorAgencia),
  };
};

const FILTRO_CANAL_SQL = `
  AND (
    :canal IS NULL
    OR (
      :canal = 'Piso'
      AND TRANSLATE(
        UPPER(COALESCE(agencia_efectiva, '')),
        'ÁÉÍÓÚÜÑ', 'AEIOUUN'
      ) SIMILAR TO '%(MATRIZ|CAUPICHO|SANGOLQUI)%'
    )
    OR (
      :canal = 'Call Center'
      AND TRANSLATE(
        UPPER(COALESCE(agencia_efectiva, '')),
        'ÁÉÍÓÚÜÑ', 'AEIOUUN'
      ) LIKE '%CHILLOGALLO%'
    )
  )
`;

const crearReemplazosDashboard = ({ desde, hasta, usuariosUphone, agencia, canal }) => ({
  desde,
  hasta,
  filtrarUsuarios: usuariosUphone.length > 0,
  usuariosUphone: usuariosUphone.length
    ? usuariosUphone.map((usuario) => usuario.toLowerCase())
    : [null],
  agencia: agencia || null,
  canal: normalizarCanalComercial(canal),
});

const obtenerResumenDashboard = async ({ desde, hasta, usuariosUphone, agencia, canal }) =>
  UphoneSolicitud.sequelize.query(
    `
      ${SOLICITUDES_VIGENTES_CTE}, solicitudes_configuradas AS (
        SELECT
          s.*,
          COALESCE(
            NULLIF(BTRIM(asignacion_agencia."agenciaUphone"), ''),
            NULLIF(BTRIM(s.distribuidor), ''),
            NULLIF(BTRIM(s.matriz), '')
          ) AS agencia_efectiva
        FROM solicitudes_vigentes s
        LEFT JOIN uphone_usuario_asignaciones asignacion_agencia
          ON LOWER(BTRIM(asignacion_agencia."usuarioUphone"))
            = LOWER(BTRIM(s.usuario))
      ), solicitudes_periodo AS (
        SELECT
          *,
          contrato_aprobado
            AND NULLIF(BTRIM("fechaContrato"), '') IS NOT NULL
            AND UPPER(BTRIM("fechaContrato")) NOT IN (
              'NO APLICA', 'N/A', 'NA', 'S/N', 'SIN FECHA', 'PENDIENTE', '-'
            ) AS concretada
        FROM solicitudes_configuradas
        WHERE "fechaSolicitud" BETWEEN :desde AND :hasta
          AND (
            :filtrarUsuarios = FALSE
            OR LOWER(BTRIM(usuario)) IN (:usuariosUphone)
          )
          AND (
            :agencia IS NULL
            OR LOWER(agencia_efectiva) = LOWER(:agencia)
          )
          ${FILTRO_CANAL_SQL}
      )
      SELECT
        agencia_efectiva AS distribuidor,
        NULL::text AS matriz,
        estado,
        "estadoContrato",
        COUNT(*)::integer AS cantidad,
        COUNT(*) FILTER (WHERE concretada)::integer AS concretadas
      FROM solicitudes_periodo
      GROUP BY agencia_efectiva, estado, "estadoContrato"
    `,
    {
      replacements: crearReemplazosDashboard({
        desde,
        hasta,
        usuariosUphone,
        agencia,
        canal,
      }),
      type: QueryTypes.SELECT,
    },
  );

const obtenerAgenciaRveParaFiltro = (agenciaUphone) => {
  if (!agenciaUphone) return null;
  const agenciaNormalizada = normalizarEncabezado(agenciaUphone);
  const configuracion = AGENCIAS_REPORTE_COMERCIAL.find(({ clave }) =>
    agenciaNormalizada.includes(clave));
  return configuracion?.agenciaRve || "__SIN_EQUIVALENCIA_RVE__";
};

const obtenerVentasRvePorAgencia = async ({
  fechaDesde,
  fechaHasta,
  usuariosUphone,
  agencia,
  canal,
}) => UphoneSolicitud.sequelize.query(
  `
    SELECT
      a.nombre AS agencia,
      COUNT(dv.id)::integer AS ventas
    FROM ventas v
    INNER JOIN detalle_ventas dv ON dv."ventaId" = v.id
    INNER JOIN usuario_agencia ua ON ua.id = v."usuarioAgenciaId"
    INNER JOIN agencias a ON a.id = ua."agenciaId"
    LEFT JOIN usuarios u ON u.id = ua."usuarioId"
    WHERE v.activo IS TRUE
      AND v.fecha BETWEEN CAST(:fechaDesde AS DATE) AND CAST(:fechaHasta AS DATE)
      AND (
        :filtrarUsuarios = FALSE
        OR LOWER(BTRIM(u."usuarioUphone")) IN (:usuariosUphone)
        OR u.id IN (
          SELECT asignacion."usuarioId"
          FROM uphone_usuario_asignaciones asignacion
          WHERE LOWER(BTRIM(asignacion."usuarioUphone")) IN (:usuariosUphone)
        )
      )
      AND (
        :agenciaRve IS NULL
        OR LOWER(BTRIM(a.nombre)) = LOWER(:agenciaRve)
      )
      AND (
        :canal IS NULL
        OR (
          :canal = 'Piso'
          AND TRANSLATE(UPPER(BTRIM(a.nombre)), 'ÁÉÍÓÚÜÑ', 'AEIOUUN')
            SIMILAR TO '%(NUEVA AURORA|CAUPICHO|SANGOLQUI)%'
        )
        OR (
          :canal = 'Call Center'
          AND TRANSLATE(UPPER(BTRIM(a.nombre)), 'ÁÉÍÓÚÜÑ', 'AEIOUUN')
            LIKE '%MARTHA BUCARAM%'
        )
      )
    GROUP BY a.id, a.nombre
  `,
  {
    replacements: {
      fechaDesde,
      fechaHasta,
      filtrarUsuarios: usuariosUphone.length > 0,
      usuariosUphone: usuariosUphone.length
        ? usuariosUphone.map((usuario) => usuario.toLowerCase())
        : [null],
      agenciaRve: obtenerAgenciaRveParaFiltro(agencia),
      canal: normalizarCanalComercial(canal),
    },
    type: QueryTypes.SELECT,
  },
);

const obtenerClientesPorVendedor = async ({ desde, hasta, usuariosUphone, agencia, canal }) =>
  UphoneSolicitud.sequelize.query(
    `
      ${SOLICITUDES_VIGENTES_CTE}, solicitudes_configuradas AS (
        SELECT
          s.*,
          COALESCE(
            NULLIF(BTRIM(asignacion_agencia."agenciaUphone"), ''),
            NULLIF(BTRIM(s.distribuidor), ''),
            NULLIF(BTRIM(s.matriz), '')
          ) AS agencia_efectiva
        FROM solicitudes_vigentes s
        LEFT JOIN uphone_usuario_asignaciones asignacion_agencia
          ON LOWER(BTRIM(asignacion_agencia."usuarioUphone"))
            = LOWER(BTRIM(s.usuario))
      ), solicitudes_periodo AS (
        SELECT
          id,
          "fechaSolicitud",
          UPPER(NULLIF(BTRIM(usuario), '')) AS usuario_uphone_clave,
          CASE
            WHEN UPPER(COALESCE("estadoContrato", '')) LIKE '%APROBAD%'
              THEN 'aprobadas'
            WHEN UPPER(COALESCE("estadoContrato", '')) LIKE '%DENEG%'
              OR UPPER(COALESCE("estadoContrato", '')) LIKE '%RECHAZ%'
              THEN 'denegadas'
            WHEN UPPER(COALESCE(estado, '')) LIKE '%APROBAD%'
              THEN 'aprobadas'
            WHEN UPPER(COALESCE(estado, '')) LIKE '%DENEG%'
              OR UPPER(COALESCE(estado, '')) LIKE '%RECHAZ%'
              THEN 'denegadas'
            ELSE 'otros'
          END AS resultado,
          CASE
            WHEN contrato_aprobado
              AND NULLIF(BTRIM("fechaContrato"), '') IS NOT NULL
              AND UPPER(BTRIM("fechaContrato")) NOT IN (
                'NO APLICA', 'N/A', 'NA', 'S/N', 'SIN FECHA', 'PENDIENTE', '-'
              )
              THEN TRUE
            ELSE FALSE
          END AS concretada,
          cliente_clave
        FROM solicitudes_configuradas
        WHERE "fechaSolicitud" BETWEEN :desde AND :hasta
          AND (
            :filtrarUsuarios = FALSE
            OR LOWER(BTRIM(usuario)) IN (:usuariosUphone)
          )
          AND (
            :agencia IS NULL
            OR LOWER(agencia_efectiva) = LOWER(:agencia)
          )
          ${FILTRO_CANAL_SQL}
      ), clientes_priorizados AS (
        SELECT
          *,
          ROW_NUMBER() OVER (
            PARTITION BY
              cliente_clave,
              ("fechaSolicitud" AT TIME ZONE 'America/Guayaquil')::date
            ORDER BY
              (resultado = 'aprobadas') DESC,
              "fechaSolicitud" DESC NULLS LAST,
              id DESC
          ) AS prioridad_cliente
        FROM solicitudes_periodo
      )
      SELECT
        COALESCE(
          NULLIF(BTRIM(u.nombre), ''),
          s.usuario_uphone_clave,
          'SIN USUARIO UPHONE'
        ) AS vendedor,
        COALESCE(NULLIF(BTRIM(u."usuarioUphone"), ''), s.usuario_uphone_clave) AS "usuarioUphone",
        u.id AS "usuarioId",
        (u.id IS NOT NULL) AS vinculado,
        COUNT(*)::integer AS clientes,
        COUNT(*) FILTER (WHERE s.resultado = 'aprobadas')::integer AS aprobadas,
        COUNT(*) FILTER (
          WHERE s.resultado = 'aprobadas' AND s.concretada
        )::integer AS concretadas,
        COUNT(*) FILTER (WHERE s.resultado = 'denegadas')::integer AS denegadas,
        COUNT(*) FILTER (WHERE s.resultado = 'otros')::integer AS otros
      FROM clientes_priorizados s
      LEFT JOIN uphone_usuario_asignaciones asignacion
        ON LOWER(BTRIM(asignacion."usuarioUphone")) = LOWER(s.usuario_uphone_clave)
      LEFT JOIN usuarios u
        ON u.id = asignacion."usuarioId"
        OR (
          asignacion.id IS NULL
          AND LOWER(BTRIM(u."usuarioUphone")) = LOWER(s.usuario_uphone_clave)
        )
      WHERE s.prioridad_cliente = 1
      GROUP BY
        u.id,
        u.nombre,
        u."usuarioUphone",
        s.usuario_uphone_clave
      ORDER BY clientes DESC, vendedor ASC
    `,
    {
      replacements: crearReemplazosDashboard({
        desde,
        hasta,
        usuariosUphone,
        agencia,
        canal,
      }),
      type: QueryTypes.SELECT,
    },
  );

const crearResumenVendedores = (rows = []) => rows.map((row) => ({
  usuarioId: row.usuarioId ? Number(row.usuarioId) : null,
  vendedor: normalizarTexto(row.vendedor, 180) || "SIN USUARIO UPHONE",
  usuarioUphone: normalizarTexto(row.usuarioUphone, 100),
  vinculado: row.vinculado === true,
  clientes: Number(row.clientes) || 0,
  aprobadas: Number(row.aprobadas) || 0,
  concretadas: Number(row.concretadas) || 0,
  denegadas: Number(row.denegadas) || 0,
  otros: Number(row.otros) || 0,
}));

const crearResumenTelefonos099999 = (rows = [], totalSolicitudes = 0) => {
  const convertirFila = (row) => {
    const total = Number(row.total) || 0;
    const cantidad = Number(row.cantidad) || 0;
    return {
      nombre: normalizarTexto(row.nombre, 220) || "SIN IDENTIFICAR",
      usuarioUphone: normalizarTexto(row.usuarioUphone, 100),
      usuarioId: row.usuarioId ? Number(row.usuarioId) : null,
      vinculado: row.vinculado === true,
      total,
      cantidad,
      porcentaje: total ? Number(((cantidad / total) * 100).toFixed(2)) : 0,
    };
  };

  const ordenar = (items) => items.sort(
    (a, b) => b.porcentaje - a.porcentaje
      || b.cantidad - a.cantidad
      || a.nombre.localeCompare(b.nombre),
  );
  const agencias = ordenar(
    rows
      .filter((row) => row.dimension === "agencia")
      .map(convertirFila)
      .map((item) => ({ ...item, nombre: normalizarEtiqueta(item.nombre, "SIN AGENCIA") })),
  );
  const vendedores = ordenar(
    rows.filter((row) => row.dimension === "vendedor").map(convertirFila),
  );
  const cantidad = agencias.reduce((total, item) => total + item.cantidad, 0);
  const total = Number(totalSolicitudes) || 0;

  return {
    patron: "099999*",
    cantidad,
    total,
    porcentaje: total ? Number(((cantidad / total) * 100).toFixed(2)) : 0,
    agencias,
    vendedores,
  };
};

const obtenerResumenTelefonos099999 = async ({
  desde,
  hasta,
  usuariosUphone,
  agencia,
  canal,
}) => UphoneSolicitud.sequelize.query(
  `
    ${SOLICITUDES_VIGENTES_CTE}, solicitudes_configuradas AS (
      SELECT
        s.*,
        COALESCE(
          NULLIF(BTRIM(asignacion_agencia."agenciaUphone"), ''),
          NULLIF(BTRIM(s.distribuidor), ''),
          NULLIF(BTRIM(s.matriz), '')
        ) AS agencia_efectiva
      FROM solicitudes_vigentes s
      LEFT JOIN uphone_usuario_asignaciones asignacion_agencia
        ON LOWER(BTRIM(asignacion_agencia."usuarioUphone"))
          = LOWER(BTRIM(s.usuario))
    ), solicitudes_periodo AS (
      SELECT
        COALESCE(agencia_efectiva, 'SIN AGENCIA') AS agencia,
        UPPER(NULLIF(BTRIM(usuario), '')) AS usuario_uphone_clave,
        vendedor,
        REGEXP_REPLACE(
          COALESCE("telefonoSolicitud", ''),
          '[^0-9]',
          '',
          'g'
        ) LIKE '099999%' AS telefono_099999
      FROM solicitudes_configuradas
      WHERE "fechaSolicitud" BETWEEN :desde AND :hasta
        AND (
          :filtrarUsuarios = FALSE
          OR LOWER(BTRIM(usuario)) IN (:usuariosUphone)
        )
        AND (
          :agencia IS NULL
          OR LOWER(agencia_efectiva) = LOWER(:agencia)
        )
        ${FILTRO_CANAL_SQL}
    ), solicitudes_normalizadas AS (
      SELECT
        solicitudes_periodo.*,
        u.id AS usuario_id,
        u.nombre AS usuario_nombre,
        u."usuarioUphone" AS usuario_uphone_rve
      FROM solicitudes_periodo
      LEFT JOIN uphone_usuario_asignaciones asignacion
        ON LOWER(BTRIM(asignacion."usuarioUphone"))
          = LOWER(solicitudes_periodo.usuario_uphone_clave)
      LEFT JOIN usuarios u
        ON u.id = asignacion."usuarioId"
        OR (
          asignacion.id IS NULL
          AND LOWER(BTRIM(u."usuarioUphone"))
            = LOWER(solicitudes_periodo.usuario_uphone_clave)
        )
    ), solicitudes_etiquetadas AS (
      SELECT
        solicitudes_normalizadas.*,
        COALESCE(
          NULLIF(BTRIM(usuario_nombre), ''),
          NULLIF(BTRIM(vendedor), ''),
          usuario_uphone_clave,
          'SIN VENDEDOR'
        ) AS vendedor_normalizado,
        COALESCE(
          NULLIF(BTRIM(usuario_uphone_rve), ''),
          usuario_uphone_clave
        ) AS usuario_uphone_normalizado
      FROM solicitudes_normalizadas
    )
    SELECT
      'agencia' AS dimension,
      agencia AS nombre,
      NULL::text AS "usuarioUphone",
      NULL::integer AS "usuarioId",
      FALSE AS vinculado,
      COUNT(*)::integer AS total,
      COUNT(*) FILTER (WHERE telefono_099999)::integer AS cantidad
    FROM solicitudes_etiquetadas
    GROUP BY agencia

    UNION ALL

    SELECT
      'vendedor' AS dimension,
      vendedor_normalizado AS nombre,
      usuario_uphone_normalizado AS "usuarioUphone",
      usuario_id AS "usuarioId",
      (usuario_id IS NOT NULL) AS vinculado,
      COUNT(*)::integer AS total,
      COUNT(*) FILTER (WHERE telefono_099999)::integer AS cantidad
    FROM solicitudes_etiquetadas
    GROUP BY
      usuario_id,
      vendedor_normalizado,
      usuario_uphone_normalizado
  `,
  {
    replacements: crearReemplazosDashboard({
      desde,
      hasta,
      usuariosUphone,
      agencia,
      canal,
    }),
    type: QueryTypes.SELECT,
  },
);

const obtenerUsuariosUphone = async () =>
  UphoneSolicitud.sequelize.query(
    `
      SELECT
        asignacion."usuarioId" AS id,
        COALESCE(usuario.nombre, asignacion."usuarioUphone") AS nombre,
        BTRIM(asignacion."usuarioUphone") AS "usuarioUphone"
      FROM uphone_usuario_asignaciones asignacion
      LEFT JOIN usuarios usuario ON usuario.id = asignacion."usuarioId"
      UNION
      SELECT
        usuario.id,
        usuario.nombre,
        BTRIM(usuario."usuarioUphone") AS "usuarioUphone"
      FROM usuarios usuario
      WHERE NULLIF(BTRIM(usuario."usuarioUphone"), '') IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM uphone_usuario_asignaciones asignacion
          WHERE LOWER(BTRIM(asignacion."usuarioUphone")) = LOWER(BTRIM(usuario."usuarioUphone"))
        )
      ORDER BY nombre ASC, "usuarioUphone" ASC
    `,
    { type: QueryTypes.SELECT },
  );

const crearCatalogoUsuariosUphone = (rows = []) => rows.map((row) => ({
  id: Number(row.id),
  nombre: normalizarTexto(row.nombre, 180) || row.usuarioUphone,
  usuarioUphone: normalizarTexto(row.usuarioUphone, 100),
})).filter((row) => row.usuarioUphone);

const obtenerAgenciasUphone = async () =>
  UphoneSolicitud.sequelize.query(
    `
      WITH solicitudes_configuradas AS (
        SELECT
          COALESCE(
            NULLIF(BTRIM(asignacion_agencia."agenciaUphone"), ''),
            NULLIF(BTRIM(s.distribuidor), ''),
            NULLIF(BTRIM(s.matriz), '')
          ) AS agencia
        FROM uphone_solicitudes s
        LEFT JOIN uphone_usuario_asignaciones asignacion_agencia
          ON LOWER(BTRIM(asignacion_agencia."usuarioUphone"))
            = LOWER(BTRIM(s.usuario))
      )
      SELECT DISTINCT agencia
      FROM solicitudes_configuradas
      WHERE agencia IS NOT NULL
      ORDER BY agencia ASC
    `,
    { type: QueryTypes.SELECT },
  );

const crearCatalogoAgenciasUphone = (rows = []) => rows
  .map((row) => normalizarTexto(row.agencia, 180))
  .filter(Boolean);

const listar = async (query = {}) => {
  const page = normalizarEntero(query.page, 1, 1, Number.MAX_SAFE_INTEGER);
  const pageSize = normalizarEntero(query.pageSize, 25, 1, MAX_PAGE_SIZE);
  const where = crearWhereSolicitudes(query);
  const fechaActual = obtenerFechaActualEcuador();
  const dashboardFechaDesde = parseDateBoundary(query.dashboardFechaDesde)
    ? query.dashboardFechaDesde
    : fechaActual;
  const dashboardFechaHasta = parseDateBoundary(query.dashboardFechaHasta, true)
    ? query.dashboardFechaHasta
    : fechaActual;
  const dashboardDesde = parseDateBoundary(dashboardFechaDesde);
  const dashboardHasta = parseDateBoundary(dashboardFechaHasta, true);
  const dashboardUsuariosUphone = normalizarListaFiltro(
    query.dashboardUsuariosUphone ?? query.dashboardUsuarioUphone,
    100,
  );
  const dashboardAgencia = normalizarTexto(query.dashboardAgencia, 180);
  const dashboardCanal = normalizarCanalComercial(query.dashboardCanal);

  if (dashboardDesde > dashboardHasta) {
    throw crearError(
      "La fecha inicial del dashboard no puede ser posterior a la fecha final",
      400,
      "RANGO_FECHAS_INVALIDO",
    );
  }

  const [
    result,
    totalRegistradas,
    resumenAgrupado,
    clientesPorVendedor,
    telefonos099999,
    ventasRvePorAgencia,
    usuariosUphone,
    agenciasUphone,
  ] = await Promise.all([
    UphoneSolicitud.findAndCountAll({
      where,
      attributes: { exclude: ["cedulaNormalizada", "fechaSolicitudDia"] },
      limit: pageSize,
      offset: (page - 1) * pageSize,
      order: [
        ["fechaSolicitud", "DESC NULLS LAST"],
        ["id", "DESC"],
      ],
    }),
    UphoneSolicitud.count({ where: crearWhereSolicitudes() }),
    obtenerResumenDashboard({
      desde: dashboardDesde,
      hasta: dashboardHasta,
      usuariosUphone: dashboardUsuariosUphone,
      agencia: dashboardAgencia,
      canal: dashboardCanal,
    }),
    obtenerClientesPorVendedor({
      desde: dashboardDesde,
      hasta: dashboardHasta,
      usuariosUphone: dashboardUsuariosUphone,
      agencia: dashboardAgencia,
      canal: dashboardCanal,
    }),
    obtenerResumenTelefonos099999({
      desde: dashboardDesde,
      hasta: dashboardHasta,
      usuariosUphone: dashboardUsuariosUphone,
      agencia: dashboardAgencia,
      canal: dashboardCanal,
    }),
    obtenerVentasRvePorAgencia({
      fechaDesde: dashboardFechaDesde,
      fechaHasta: dashboardFechaHasta,
      usuariosUphone: dashboardUsuariosUphone,
      agencia: dashboardAgencia,
      canal: dashboardCanal,
    }),
    obtenerUsuariosUphone(),
    obtenerAgenciasUphone(),
  ]);

  const totalPages = Math.max(1, Math.ceil(result.count / pageSize));
  const dashboardTotal = resumenAgrupado.reduce(
    (total, item) => total + (Number(item.cantidad) || 0),
    0,
  );
  return {
    ok: true,
    solicitudes: result.rows,
    resumen: {
      totalRegistradas,
      totalFiltradas: result.count,
    },
    dashboard: {
      ...crearDashboard(resumenAgrupado, dashboardTotal, ventasRvePorAgencia),
      vendedores: crearResumenVendedores(clientesPorVendedor),
      telefonos099999: crearResumenTelefonos099999(
        telefonos099999,
        dashboardTotal,
      ),
      usuarios: crearCatalogoUsuariosUphone(usuariosUphone),
      agenciasDisponibles: crearCatalogoAgenciasUphone(agenciasUphone),
      periodo: {
        fechaDesde: dashboardFechaDesde,
        fechaHasta: dashboardFechaHasta,
        usuariosUphone: dashboardUsuariosUphone,
        agencia: dashboardAgencia,
        canal: dashboardCanal,
      },
    },
    paginacion: {
      page,
      pageSize,
      total: result.count,
      totalPages,
    },
  };
};

const exportarExcel = async (query = {}) => {
  const solicitudes = await UphoneSolicitud.findAll({
    where: crearWhereSolicitudes(query),
    attributes: { exclude: ["cedulaNormalizada", "fechaSolicitudDia"] },
    order: [
      ["fechaSolicitud", "DESC NULLS LAST"],
      ["id", "DESC"],
    ],
    limit: MAX_EXPORT_ROWS + 1,
    raw: true,
  });

  if (solicitudes.length > MAX_EXPORT_ROWS) {
    throw crearError(
      `La exportacion supera ${MAX_EXPORT_ROWS} registros. Refina los filtros e intenta nuevamente`,
      413,
      "EXPORTACION_DEMASIADO_GRANDE",
    );
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "RVE";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("Solicitudes Uphone", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = [
    { header: "NUMERO DE SOLICITUD", key: "numeroSolicitud", width: 22 },
    { header: "DISTRIBUIDOR", key: "distribuidor", width: 28 },
    { header: "MATRIZ", key: "matriz", width: 28 },
    { header: "VENDEDOR", key: "vendedor", width: 28 },
    { header: "USUARIO UPHONE", key: "usuario", width: 20 },
    { header: "CEDULA", key: "cedula", width: 18 },
    { header: "CLIENTE", key: "cliente", width: 32 },
    { header: "TELEFONO SOLICITUD", key: "telefonoSolicitud", width: 20 },
    { header: "TELEFONO CONTRATO", key: "telefonoContrato", width: 20 },
    { header: "FECHA SOLICITUD", key: "fechaSolicitud", width: 22 },
    { header: "FECHA CONTRATO", key: "fechaContrato", width: 20 },
    { header: "GRUPO ARRENDAMIENTO", key: "grupoArrendamiento", width: 28 },
    { header: "ESTADO", key: "estado", width: 24 },
    { header: "ESTADO CONTRATO", key: "estadoContrato", width: 34 },
    { header: "ARCHIVO ORIGEN", key: "archivoOrigen", width: 30 },
  ];
  sheet.addRows(solicitudes.map((solicitud) => ({
    numeroSolicitud: solicitud.numeroSolicitud,
    distribuidor: solicitud.distribuidor,
    matriz: solicitud.matriz,
    vendedor: solicitud.vendedor,
    usuario: solicitud.usuario,
    cedula: solicitud.cedula,
    cliente: solicitud.cliente,
    telefonoSolicitud: solicitud.telefonoSolicitud,
    telefonoContrato: solicitud.telefonoContrato,
    fechaSolicitud: solicitud.fechaSolicitud,
    fechaContrato: solicitud.fechaContrato,
    grupoArrendamiento: solicitud.grupoArrendamiento,
    estado: solicitud.estado,
    estadoContrato: solicitud.estadoContrato,
    archivoOrigen: solicitud.archivoOrigen,
  })));

  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  header.alignment = { vertical: "middle", horizontal: "center" };
  header.height = 24;
  sheet.autoFilter = { from: "A1", to: `O${Math.max(1, solicitudes.length + 1)}` };
  sheet.getColumn("fechaSolicitud").numFmt = "dd/mm/yyyy hh:mm";

  return {
    buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    filename: `solicitudes-uphone-${obtenerFechaActualEcuador()}.xlsx`,
    total: solicitudes.length,
  };
};

const eliminarSolicitud = async (id) => {
  const solicitudId = Number.parseInt(id, 10);
  if (!Number.isInteger(solicitudId) || solicitudId <= 0) {
    throw crearError(
      "El identificador de la solicitud no es valido",
      400,
      "SOLICITUD_ID_INVALIDO",
    );
  }

  const solicitud = await UphoneSolicitud.findByPk(solicitudId);
  if (!solicitud) {
    throw crearError(
      "La solicitud Uphone no existe o ya fue eliminada",
      404,
      "SOLICITUD_NO_ENCONTRADA",
    );
  }

  const resultado = {
    id: solicitud.id,
    numeroSolicitud: solicitud.numeroSolicitud,
    cliente: solicitud.cliente,
  };
  await solicitud.destroy();
  return resultado;
};

module.exports = {
  MAX_FILE_SIZE_BYTES,
  MAX_EXPORT_ROWS,
  MAX_ROWS_PER_FILE,
  SOLICITUDES_VIGENTES_CTE,
  crearWhereSolicitudes,
  eliminarSolicitud,
  exportarExcel,
  importarExcel,
  listar,
  crearDashboard,
  crearReporteComercial,
  crearCatalogoAgenciasUphone,
  crearCatalogoUsuariosUphone,
  crearResumenVendedores,
  crearResumenTelefonos099999,
  clasificarResultado,
  normalizarCedula,
  normalizarEncabezado,
  parsearExcel,
};

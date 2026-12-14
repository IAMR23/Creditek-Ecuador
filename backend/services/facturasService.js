const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const { TextDecoder } = require("util");
const { Op } = require("sequelize");
const ExcelJS = require("exceljs");

const { sequelize } = require("../config/db");
const FacturaCajaEntrega = require("../models/FacturaCajaEntrega");
const FacturaRegistro = require("../models/FacturaRegistro");
const Usuario = require("../models/Usuario");

const MAX_JSON_BYTES = 5 * 1024 * 1024;
const MAX_FACTURA_IMAGE_BYTES = 600 * 1024;
const MAX_FACTURAS_POR_ARCHIVO = 1000;
const MAX_LIMIT = 100;
const CAMPOS_MONETARIOS = ["subtotal", "iva", "total"];
const DEPARTAMENTOS = ["LOGISTICA", "COMERCIAL", "SISTEMAS"];
const FORMAS_PAGO_FOTO = ["Efectivo", "Transferencia", "Tarjeta"];
const TIPOS_DOCUMENTO_REPARTIDOR = {
  factura: "Factura",
  "nota de venta": "Nota de Venta",
  otros: "Otros",
};
const CATEGORIAS_FACTURA = [
  "INDRIVE",
  "ENVIO_MERCADERIA",
  "PEAJE",
  "GASOLINA",
  "COMIDA",
  "MANTENIMIENTO_REPUESTOS",
  "PAPELERIA",
  "VARIOS",
];
const CATEGORIAS_FACTURA_POR_CLAVE = {
  indrive: "INDRIVE",
  enviomercaderia: "ENVIO_MERCADERIA",
  enviodemercaderia: "ENVIO_MERCADERIA",
  peaje: "PEAJE",
  gasolina: "GASOLINA",
  comida: "COMIDA",
  mantenimientoyrepuestos: "MANTENIMIENTO_REPUESTOS",
  mantenimientorepuestos: "MANTENIMIENTO_REPUESTOS",
  papeleria: "PAPELERIA",
  varios: "VARIOS",
};
const FACTURAS_UPLOAD_DIR = path.resolve(__dirname, "..", "uploads", "facturas");
const FACTURA_IMAGE_EXTENSIONS = {
  "image/webp": ".webp",
  "image/jpeg": ".jpg",
  "image/png": ".png",
};

const crearError = (message, statusCode = 400, extra = {}) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  Object.assign(error, extra);
  return error;
};

const normalizarClave = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();

const indexarObjeto = (value) =>
  Object.entries(value || {}).reduce((result, [key, item]) => {
    result[normalizarClave(key)] = item;
    return result;
  }, {});

const primerValor = (index, aliases) => {
  for (const alias of aliases) {
    const value = index[normalizarClave(alias)];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return null;
};

const normalizarTexto = (value, maxLength) => {
  if (value === undefined || value === null) return null;
  const text = String(value).replaceAll("\u0000", "").trim();
  return text ? text.slice(0, maxLength) : null;
};

const normalizarNumeroFactura = (value) =>
  normalizarTexto(value, 100)?.replace(/\s+/g, "").toUpperCase() || null;

const normalizarDepartamento = (value, valorPorDefecto = null) => {
  const departamento = normalizarTexto(value, 30)
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
  if (!departamento) return valorPorDefecto;
  if (!DEPARTAMENTOS.includes(departamento)) {
    throw crearError(`Departamento no valido. Usa: ${DEPARTAMENTOS.join(", ")}`);
  }
  return departamento;
};

const normalizarTipoDocumentoFoto = (value) => {
  const tipo = normalizarTexto(value, 100)
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const tipoNormalizado = TIPOS_DOCUMENTO_REPARTIDOR[tipo];
  if (!tipoNormalizado) {
    throw crearError("Selecciona el tipo de documento: Factura, Nota de Venta u Otros");
  }
  return tipoNormalizado;
};

const normalizarCategoriaFactura = (value) => {
  const clave = normalizarClave(value);
  const categoria = CATEGORIAS_FACTURA_POR_CLAVE[clave] ||
    CATEGORIAS_FACTURA.find((item) => normalizarClave(item) === clave);
  if (!categoria) {
    throw crearError(
      "Selecciona una categoria: Indrive, Envio de mercaderia, Peaje, Gasolina, Comida, Mantenimiento y repuestos, Papeleria o Varios",
    );
  }
  return categoria;
};

const normalizarId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw crearError("La factura no es valida");
  return id;
};

const normalizarFecha = (value) => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const text = normalizarTexto(value, 40);
  if (!text) return null;

  let parts = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!parts) {
    const latin = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (latin) parts = [latin[0], latin[3], latin[2], latin[1]];
  }
  if (!parts) return null;

  const iso = `${parts[1]}-${parts[2].padStart(2, "0")}-${parts[3].padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso
    ? iso
    : null;
};

const fechaActualEcuador = () =>
  new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);

const normalizarFechaFoto = (value, valorPorDefecto = fechaActualEcuador()) => {
  if (value === undefined || value === null || value === "") return valorPorDefecto;
  const fecha = normalizarFecha(value);
  if (!fecha) throw crearError("La fecha de la factura no es valida");
  return fecha;
};

const normalizarMonto = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? Number(value.toFixed(2)) : null;
  }
  let text = normalizarTexto(value, 60)?.replace(/[^0-9,.-]/g, "");
  if (!text || text.includes("-")) return null;

  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const decimal = comma > dot ? "," : ".";
    text = text.replaceAll(decimal === "," ? "." : ",", "").replace(decimal, ".");
  } else if (comma >= 0) {
    text = text.replaceAll(".", "").replace(",", ".");
  } else if ((text.match(/\./g) || []).length > 1) {
    const pieces = text.split(".");
    const decimals = pieces.pop();
    text = `${pieces.join("")}.${decimals}`;
  }

  const number = Number(text);
  return Number.isFinite(number) && number >= 0 && number <= 999999999999.99
    ? Number(number.toFixed(2))
    : null;
};

const normalizarTotalFoto = (value) => {
  const texto = normalizarTexto(value, 60)?.replace(",", ".");
  if (!texto || !/^\d{1,12}(?:\.\d{1,2})?$/.test(texto)) {
    throw crearError("Ingresa el total con solo numeros y maximo dos decimales");
  }
  const total = normalizarMonto(texto);
  if (total === null) {
    throw crearError("El total de la factura no es valido");
  }
  return total;
};

const normalizarFormaPagoFoto = (value) => {
  const clave = normalizarClave(value);
  const formaPago = FORMAS_PAGO_FOTO.find((item) => normalizarClave(item) === clave);
  if (!formaPago) {
    throw crearError("Selecciona la forma de pago: Efectivo, Transferencia o Tarjeta");
  }
  return formaPago;
};

const normalizarEnlace = (value) => {
  const text = normalizarTexto(value, 2048);
  if (!text) return null;
  try {
    const url = new URL(text);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
};

const normalizarFactura = (payload, index = 0) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw crearError(`Factura ${index + 1}: cada registro debe ser un objeto`);
  }

  const values = indexarObjeto(payload);
  const enlaceOriginal = primerValor(values, [
    "enlaceFoto",
    "enlace a la foto",
    "foto",
    "urlFoto",
    "linkFoto",
  ]);
  const factura = {
    fechaFactura: normalizarFecha(
      primerValor(values, ["fechaFactura", "fecha de factura", "fecha", "fechaEmision"]),
    ),
    proveedor: normalizarTexto(
      primerValor(values, ["proveedor", "nombreProveedor", "razonSocial"]),
      255,
    ),
    identificacionProveedor: normalizarTexto(
      primerValor(values, [
        "rucCedula",
        "RUC / Cedula",
        "ruc",
        "cedula",
        "identificacionProveedor",
        "identificacion",
      ]),
      30,
    ),
    numeroFactura: normalizarNumeroFactura(
      primerValor(values, ["numeroFactura", "N. de factura", "N.º de factura", "factura"]),
    ),
    subtotal: normalizarMonto(primerValor(values, ["subtotal"])),
    iva: normalizarMonto(primerValor(values, ["iva", "impuesto", "impuestos"])),
    total: normalizarMonto(primerValor(values, ["total"])),
    formaPago: normalizarTexto(
      primerValor(values, ["formaPago", "forma de pago", "metodoPago"]),
      120,
    ),
    estado: normalizarTexto(primerValor(values, ["estado"]), 80),
    enlaceFoto: normalizarEnlace(enlaceOriginal),
    observaciones: normalizarTexto(
      primerValor(values, ["observaciones", "observacion", "notas"]),
      5000,
    ),
    tipo: normalizarTexto(primerValor(values, ["tipo", "TIPO"]), 100),
    departamento: normalizarDepartamento(
      primerValor(values, ["departamento", "area", "departamento correspondiente"]),
      "LOGISTICA",
    ),
  };

  const advertencias = [];
  if (enlaceOriginal && !factura.enlaceFoto) {
    advertencias.push("Enlace a la foto no es una URL http o https valida");
  }
  if (
    factura.subtotal !== null &&
    factura.iva !== null &&
    factura.total !== null &&
    Math.abs(factura.subtotal + factura.iva - factura.total) > 0.02
  ) {
    advertencias.push("Subtotal mas IVA no coincide con el total");
  }
  if (advertencias.length) {
    const advertencia = `Advertencia: ${advertencias.join("; ")}`;
    factura.observaciones = normalizarTexto(
      [advertencia, factura.observaciones]
        .filter(Boolean)
        .filter((value, position, values) => values.indexOf(value) === position)
        .join(" | "),
      5000,
    );
  }
  return factura;
};

const extraerFacturas = (payload) => {
  const values = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.facturas)
      ? payload.facturas
      : [payload];
  if (!values.length) throw crearError("El JSON no contiene facturas");
  if (values.length > MAX_FACTURAS_POR_ARCHIVO) {
    throw crearError(
      `Cada archivo puede contener maximo ${MAX_FACTURAS_POR_ARCHIVO} facturas`,
    );
  }
  return values;
};

const validarArchivo = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw crearError("Selecciona un archivo JSON");
  }
  if (!file.size) throw crearError("El archivo JSON esta vacio");
  if (file.size > MAX_JSON_BYTES) {
    throw crearError("El archivo JSON supera el limite de 5 MB");
  }
  if (path.extname(file.originalname || "").toLowerCase() !== ".json") {
    throw crearError("Solo se permiten archivos con extension .json");
  }
};

const validarArchivoExcel = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw crearError("Selecciona un archivo Excel");
  }
  if (!file.size) throw crearError("El archivo Excel esta vacio");
  if (file.size > MAX_JSON_BYTES) {
    throw crearError("El archivo Excel supera el limite de 5 MB");
  }
  if (path.extname(file.originalname || "").toLowerCase() !== ".xlsx") {
    throw crearError("Solo se permiten archivos Excel con extension .xlsx");
  }
};

const parsearJson = (buffer) => {
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw crearError("El archivo debe estar codificado en UTF-8");
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw crearError("El archivo no contiene un JSON valido");
  }
};

const firmaImagenValida = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer)) return false;
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
};

const validarFotoFactura = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || !file.size) {
    throw crearError("Selecciona una foto de la factura o nota de venta");
  }
  if (file.size > MAX_FACTURA_IMAGE_BYTES) {
    throw crearError("La imagen procesada no puede superar los 600 KB");
  }
  const extension = FACTURA_IMAGE_EXTENSIONS[file.mimetype];
  if (!extension || !firmaImagenValida(file.buffer, file.mimetype)) {
    throw crearError("La imagen procesada debe ser un JPG, PNG o WEBP valido");
  }
  return extension;
};

const serializar = (value) => {
  const result = typeof value?.toJSON === "function" ? value.toJSON() : { ...value };
  for (const field of CAMPOS_MONETARIOS) {
    result[field] = [null, undefined, ""].includes(result[field])
      ? null
      : Number(result[field]);
  }
  return { ...result, fechaCarga: result.createdAt };
};

const guardarPayload = async ({ payload, nombreArchivoJson }) => {
  const invoices = extraerFacturas(payload);
  const normalized = invoices.map((invoice, index) => normalizarFactura(invoice, index));
  const filename = path.basename(nombreArchivoJson || "facturas.json").slice(0, 255);

  const created = await sequelize.transaction(async (transaction) =>
    FacturaRegistro.bulkCreate(
      normalized.map((invoice, index) => ({
        ...invoice,
        nombreArchivoJson: filename,
        payloadOriginal: invoices[index],
      })),
      { transaction, validate: true, returning: true },
    ),
  );
  return created.map(serializar);
};

const cargarJson = async ({ file }) => {
  validarArchivo(file);
  return guardarPayload({
    payload: parsearJson(file.buffer),
    nombreArchivoJson: file.originalname || "facturas.json",
  });
};

const cargarJsonTexto = async ({ contenido }) => {
  if (typeof contenido !== "string" || !contenido.trim()) {
    throw crearError("Pega el contenido JSON que deseas procesar");
  }
  if (Buffer.byteLength(contenido, "utf8") > MAX_JSON_BYTES) {
    throw crearError("El contenido JSON supera el limite de 5 MB");
  }

  let payload;
  try {
    payload = JSON.parse(contenido.replace(/^\uFEFF/, ""));
  } catch {
    throw crearError("El contenido pegado no es un JSON valido");
  }

  return guardarPayload({
    payload,
    nombreArchivoJson: "contenido-pegado.json",
  });
};

const obtenerValorCeldaExcel = (cell) => {
  const value = cell?.value;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  if (value.hyperlink) return value.hyperlink;
  if (value.result !== undefined) return value.result;
  if (Array.isArray(value.richText)) {
    return value.richText.map((item) => item.text || "").join("");
  }
  return value.text ?? value;
};

const parsearExcel = async (buffer) => {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw crearError("El archivo no contiene un Excel .xlsx valido");
  }

  const worksheet = workbook.worksheets.find((sheet) => sheet.actualRowCount > 0);
  if (!worksheet) throw crearError("El archivo Excel no contiene filas");

  let headerRowNumber = null;
  let headers = [];
  worksheet.eachRow((row, rowNumber) => {
    if (headerRowNumber !== null) return;
    const values = Array.from({ length: row.cellCount }, (_, index) =>
      normalizarTexto(obtenerValorCeldaExcel(row.getCell(index + 1)), 255),
    );
    if (values.some(Boolean)) {
      headerRowNumber = rowNumber;
      headers = values;
    }
  });

  if (headerRowNumber === null || !headers.some(Boolean)) {
    throw crearError("No se encontraron encabezados en el archivo Excel");
  }

  const invoices = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;
    const invoice = {};
    let hasValues = false;
    headers.forEach((header, index) => {
      if (!header) return;
      const value = obtenerValorCeldaExcel(row.getCell(index + 1));
      if (value !== null && value !== undefined && value !== "") hasValues = true;
      invoice[header] = value;
    });
    if (hasValues) invoices.push(invoice);
  });

  if (!invoices.length) throw crearError("El archivo Excel no contiene facturas");
  if (invoices.length > MAX_FACTURAS_POR_ARCHIVO) {
    throw crearError(
      `Cada archivo puede contener maximo ${MAX_FACTURAS_POR_ARCHIVO} facturas`,
    );
  }
  return invoices;
};

const cargarExcel = async ({ file }) => {
  validarArchivoExcel(file);
  return guardarPayload({
    payload: await parsearExcel(file.buffer),
    nombreArchivoJson: file.originalname || "facturas.xlsx",
  });
};

const eliminarFotoLocal = async (enlaceFoto) => {
  if (!String(enlaceFoto || "").startsWith("/uploads/facturas/")) return;
  const filePath = path.resolve(FACTURAS_UPLOAD_DIR, path.basename(enlaceFoto));
  if (path.dirname(filePath) !== FACTURAS_UPLOAD_DIR) return;
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
};

const guardarFotoFactura = async ({
  id,
  file,
  userId = null,
  tipo,
  categoria,
  total,
  fechaFactura,
  formaPago,
}) => {
  const facturaId = normalizarId(id);
  const tipoDocumento = normalizarTipoDocumentoFoto(tipo);
  const categoriaFactura = normalizarCategoriaFactura(categoria);
  const extension = validarFotoFactura(file);
  const factura = await FacturaRegistro.findByPk(facturaId);
  if (!factura) throw crearError("Factura no encontrada", 404);
  const totalFactura = normalizarTotalFoto(total ?? factura.total);
  const fecha = normalizarFechaFoto(fechaFactura, factura.fechaFactura || fechaActualEcuador());
  const formaPagoFactura = normalizarFormaPagoFoto(formaPago ?? factura.formaPago);

  await fs.mkdir(FACTURAS_UPLOAD_DIR, { recursive: true });
  const filename = `${crypto.randomUUID()}${extension}`;
  const filePath = path.join(FACTURAS_UPLOAD_DIR, filename);
  const enlaceFoto = `/uploads/facturas/${filename}`;
  const enlaceAnterior = factura.enlaceFoto;

  try {
    await fs.writeFile(filePath, file.buffer, { flag: "wx" });
    await factura.update({
      enlaceFoto,
      tipo: tipoDocumento,
      categoria: categoriaFactura,
      total: totalFactura,
      fechaFactura: fecha,
      formaPago: formaPagoFactura,
      ...(userId ? { cargadoPorId: userId } : {}),
      revisada: false,
      revisadaAt: null,
      revisadaPorId: null,
    });
  } catch (error) {
    await fs.unlink(filePath).catch(() => undefined);
    throw error;
  }

  await eliminarFotoLocal(enlaceAnterior);
  return serializar(factura);
};

const eliminarFactura = async ({ id }) => {
  const facturaId = normalizarId(id);
  const factura = await FacturaRegistro.findByPk(facturaId);
  if (!factura) throw crearError("Factura no encontrada", 404);

  const enlaceFoto = factura.enlaceFoto;
  await factura.destroy();
  await eliminarFotoLocal(enlaceFoto).catch(() => undefined);

  return { id: facturaId };
};

const crearFacturaDesdeFoto = async ({
  file,
  userId,
  tipo,
  categoria,
  total,
  fechaFactura,
  formaPago,
}) => {
  const cargadoPorId = Number(userId);
  if (!Number.isInteger(cargadoPorId) || cargadoPorId < 1) {
    throw crearError("El usuario que carga la foto no es valido", 400);
  }
  const tipoDocumento = normalizarTipoDocumentoFoto(tipo);
  const categoriaFactura = normalizarCategoriaFactura(categoria);
  const totalFactura = normalizarTotalFoto(total);
  const fecha = normalizarFechaFoto(fechaFactura);
  const formaPagoFactura = normalizarFormaPagoFoto(formaPago);
  const extension = validarFotoFactura(file);
  await fs.mkdir(FACTURAS_UPLOAD_DIR, { recursive: true });
  const filename = `${crypto.randomUUID()}${extension}`;
  const filePath = path.join(FACTURAS_UPLOAD_DIR, filename);
  const enlaceFoto = `/uploads/facturas/${filename}`;

  try {
    await fs.writeFile(filePath, file.buffer, { flag: "wx" });
    const factura = await FacturaRegistro.create({
      enlaceFoto,
      cargadoPorId,
      tipo: tipoDocumento,
      categoria: categoriaFactura,
      total: totalFactura,
      fechaFactura: fecha,
      formaPago: formaPagoFactura,
      departamento: "LOGISTICA",
      revisada: false,
    });
    return serializar(factura);
  } catch (error) {
    await fs.unlink(filePath).catch(() => undefined);
    throw error;
  }
};

const marcarRevisada = async ({ id, userId }) => {
  const facturaId = normalizarId(id);
  const factura = await FacturaRegistro.findByPk(facturaId);
  if (!factura) throw crearError("Factura no encontrada", 404);
  if (!factura.enlaceFoto) throw crearError("La factura no tiene una foto para revisar");

  const revisada = !factura.revisada;
  await factura.update({
    revisada,
    revisadaAt: revisada ? new Date() : null,
    revisadaPorId: revisada ? Number(userId) || null : null,
  });
  return serializar(factura);
};

const normalizarDatosEdicion = (payload) => {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw crearError("Los datos de la factura no son validos");
  }

  const datos = {};
  const tieneCampo = (campo) => Object.prototype.hasOwnProperty.call(payload, campo);

  if (tieneCampo("fechaFactura")) {
    datos.fechaFactura = normalizarFecha(payload.fechaFactura);
    if (payload.fechaFactura && !datos.fechaFactura) {
      throw crearError("La fecha de la factura no es valida");
    }
  }

  for (const [campo, maxLength, normalizador] of [
    ["proveedor", 255, normalizarTexto],
    ["identificacionProveedor", 30, normalizarTexto],
    ["numeroFactura", 100, normalizarNumeroFactura],
    ["formaPago", 120, normalizarTexto],
    ["estado", 80, normalizarTexto],
    ["observaciones", 5000, normalizarTexto],
    ["tipo", 100, normalizarTexto],
  ]) {
    if (tieneCampo(campo)) datos[campo] = normalizador(payload[campo], maxLength);
  }

  if (tieneCampo("departamento")) {
    datos.departamento = normalizarDepartamento(payload.departamento);
    if (!datos.departamento) throw crearError("El departamento es obligatorio");
  }

  if (tieneCampo("categoria")) {
    datos.categoria = normalizarCategoriaFactura(payload.categoria);
  }

  for (const campo of CAMPOS_MONETARIOS) {
    if (!tieneCampo(campo)) continue;
    datos[campo] = normalizarMonto(payload[campo]);
    if (payload[campo] !== "" && payload[campo] !== null && payload[campo] !== undefined && datos[campo] === null) {
      throw crearError(`${campo} debe ser un valor numerico mayor o igual a cero`);
    }
  }

  if (!Object.keys(datos).length) {
    throw crearError("No se enviaron campos editables");
  }
  return datos;
};

const actualizarFactura = async ({ id, payload }) => {
  const facturaId = normalizarId(id);
  const datos = normalizarDatosEdicion(payload);
  const factura = await FacturaRegistro.findByPk(facturaId);
  if (!factura) throw crearError("Factura no encontrada", 404);

  await factura.update(datos);
  return serializar(factura);
};

const actualizarFacturaDesdeJson = async ({ id, file }) => {
  const facturaId = normalizarId(id);
  validarArchivo(file);

  const payload = parsearJson(file.buffer);
  const facturas = extraerFacturas(payload);
  if (facturas.length !== 1) {
    throw crearError("El JSON de edicion debe contener exactamente una factura");
  }

  const payloadFactura = facturas[0];
  const normalizada = normalizarFactura(payloadFactura);
  const datos = Object.fromEntries(
    Object.entries(normalizada).filter(([, value]) => value !== null),
  );
  const valoresOriginales = indexarObjeto(payloadFactura);
  const departamentoOriginal = primerValor(valoresOriginales, [
    "departamento",
    "area",
    "departamento correspondiente",
  ]);
  if (departamentoOriginal === null) delete datos.departamento;

  const categoriaOriginal = primerValor(valoresOriginales, ["categoria", "categoria factura"]);
  if (categoriaOriginal !== null) {
    datos.categoria = normalizarCategoriaFactura(categoriaOriginal);
  }

  if (!Object.keys(datos).length) {
    throw crearError("El JSON no contiene datos reconocidos para actualizar la factura");
  }

  const factura = await FacturaRegistro.findByPk(facturaId);
  if (!factura) throw crearError("Factura no encontrada", 404);

  await factura.update({
    ...datos,
    nombreArchivoJson: path.basename(file.originalname || "factura.json").slice(0, 255),
    payloadOriginal: payloadFactura,
  });
  return serializar(factura);
};

const normalizarFiltros = (query = {}) => {
  const where = {};
  const search = normalizarTexto(query.busqueda, 120);
  if (search) {
    where[Op.or] = [
      "proveedor",
      "identificacionProveedor",
      "numeroFactura",
      "formaPago",
      "estado",
      "tipo",
      "departamento",
      "categoria",
      "observaciones",
    ].map((field) => ({ [field]: { [Op.iLike]: `%${search}%` } }));
  }
  for (const [queryKey, field, max] of [
    ["estado", "estado", 80],
    ["tipo", "tipo", 100],
    ["formaPago", "formaPago", 120],
  ]) {
    const value = normalizarTexto(query[queryKey], max);
    if (value) where[field] = value;
  }
  const departamento = normalizarDepartamento(query.departamento);
  if (departamento) where.departamento = departamento;
  if (query.cargadoPorId !== undefined && query.cargadoPorId !== null && query.cargadoPorId !== "") {
    where.cargadoPorId = normalizarId(query.cargadoPorId);
  }
  const start = normalizarFecha(query.fechaInicio);
  const end = normalizarFecha(query.fechaFin);
  if (query.fechaInicio && !start) throw crearError("La fecha inicial de la factura no es valida");
  if (query.fechaFin && !end) throw crearError("La fecha final de la factura no es valida");
  if (start && end && start > end) {
    throw crearError("La fecha inicial de la factura no puede ser posterior a la fecha final");
  }
  if (start || end) {
    where.fechaFactura = {};
    if (start) where.fechaFactura[Op.gte] = start;
    if (end) where.fechaFactura[Op.lte] = end;
  }
  return where;
};

const listar = async (query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, Number(query.limit) || 25));
  const where = normalizarFiltros(query);
  const { rows, count } = await FacturaRegistro.findAndCountAll({
    where,
    attributes: { exclude: ["payloadOriginal"] },
    order: [["createdAt", "DESC"], ["id", "DESC"]],
    limit,
    offset: (page - 1) * limit,
  });
  const [sumaSubtotal, sumaIva, sumaTotal] = await Promise.all([
    FacturaRegistro.sum("subtotal", { where }),
    FacturaRegistro.sum("iva", { where }),
    FacturaRegistro.sum("total", { where }),
  ]);
  const [catalogRows, cargadoresRows] = await Promise.all([
    FacturaRegistro.findAll({
      attributes: ["estado", "tipo", "formaPago"],
      group: ["estado", "tipo", "formaPago"],
      raw: true,
    }),
    FacturaRegistro.findAll({
      attributes: ["cargadoPorId"],
      where: { cargadoPorId: { [Op.ne]: null } },
      group: ["cargadoPorId"],
      raw: true,
    }),
  ]);
  const cargadoresIds = cargadoresRows
    .map((row) => Number(row.cargadoPorId))
    .filter((id) => Number.isInteger(id) && id > 0);
  const usuariosIds = [
    ...new Set(
      [...rows.flatMap((row) => [row.cargadoPorId, row.revisadaPorId]), ...cargadoresIds]
        .map(Number)
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  const usuarios = usuariosIds.length
    ? await Usuario.findAll({
        where: { id: { [Op.in]: usuariosIds } },
        attributes: ["id", "nombre", "usuario"],
        raw: true,
      })
    : [];
  const usuariosPorId = new Map(usuarios.map((usuario) => [Number(usuario.id), usuario]));
  return {
    ok: true,
    facturas: rows.map((row) => {
      const factura = serializar(row);
      return {
        ...factura,
        cargadoPor: usuariosPorId.get(Number(factura.cargadoPorId)) || null,
        revisadaPor: usuariosPorId.get(Number(factura.revisadaPorId)) || null,
      };
    }),
    resumen: {
      cantidad: count,
      subtotal: Number(sumaSubtotal || 0),
      iva: Number(sumaIva || 0),
      total: Number(sumaTotal || 0),
    },
    catalogos: {
      estados: [...new Set(catalogRows.map((row) => row.estado).filter(Boolean))].sort(),
      tipos: [...new Set(catalogRows.map((row) => row.tipo).filter(Boolean))].sort(),
      formasPago: [...new Set(catalogRows.map((row) => row.formaPago).filter(Boolean))].sort(),
      departamentos: DEPARTAMENTOS,
      usuariosCarga: cargadoresIds
        .map((id) => usuariosPorId.get(id))
        .filter(Boolean)
        .sort((a, b) => String(a.nombre || a.usuario).localeCompare(String(b.nombre || b.usuario), "es")),
    },
    paginacion: {
      page,
      limit,
      total: count,
      totalPaginas: Math.max(1, Math.ceil(count / limit)),
    },
  };
};

const normalizarValorCaja = (value) => {
  const valor = Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(valor) || valor <= 0 || valor >= 10000000000) {
    throw crearError("Valor recibido debe ser un número mayor a cero");
  }
  return Number(valor.toFixed(2));
};

const crearEntregaCaja = async ({ userId, payload = {} }) => {
  const usuarioId = Number(payload.usuarioId);
  if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
    throw crearError("Usuario es obligatorio");
  }
  const fechaRecepcion = normalizarFecha(payload.fechaRecepcion);
  if (!fechaRecepcion) throw crearError("Fecha de recepción no es válida");
  const usuario = await Usuario.findByPk(usuarioId, { attributes: ["id", "nombre", "usuario"] });
  if (!usuario) throw crearError("Usuario no encontrado", 404);
  const entrega = await FacturaCajaEntrega.create({
    usuarioId,
    valorInicial: normalizarValorCaja(payload.valor),
    fechaRecepcion,
    creadoPorId: normalizarId(userId),
  });
  const plain = entrega?.get ? entrega.get({ plain: true }) : entrega;
  return {
    ...plain,
    valorInicial: Number(plain.valorInicial),
    descontado: 0,
    saldo: Number(plain.valorInicial),
    usuario: usuario.nombre || usuario.usuario || "",
  };
};

const obtenerControlCaja = async (query = {}) => {
  const whereEntregas = {};
  if (query.cargadoPorId !== undefined && query.cargadoPorId !== null && query.cargadoPorId !== "") {
    whereEntregas.usuarioId = normalizarId(query.cargadoPorId);
  }
  const entregas = await FacturaCajaEntrega.findAll({
    where: whereEntregas,
    include: [{ model: Usuario, as: "usuario", attributes: ["id", "nombre", "usuario"] }],
    order: [["usuarioId", "ASC"], ["fechaRecepcion", "ASC"], ["id", "ASC"]],
  });
  const registros = (entregas || []).map((entrega) => {
    const plain = entrega?.get ? entrega.get({ plain: true }) : entrega;
    return {
      ...plain,
      valorInicial: Number(plain.valorInicial),
      descontado: 0,
      saldo: Number(plain.valorInicial),
      usuario: plain.usuario?.nombre || plain.usuario?.usuario || "",
    };
  });
  const usuarioIds = [...new Set(registros.map((item) => Number(item.usuarioId)))];
  if (usuarioIds.length) {
    const facturas = await FacturaRegistro.findAll({
      where: { cargadoPorId: { [Op.in]: usuarioIds } },
      attributes: ["id", "cargadoPorId", "fechaFactura", "total"],
      order: [["fechaFactura", "ASC"], ["id", "ASC"]],
      raw: true,
    });
    const porUsuario = new Map();
    for (const entrega of registros) {
      const lista = porUsuario.get(Number(entrega.usuarioId)) || [];
      lista.push(entrega);
      porUsuario.set(Number(entrega.usuarioId), lista);
    }
    for (const factura of facturas || []) {
      if (!factura.fechaFactura) continue;
      const fechaFactura = String(factura.fechaFactura).slice(0, 10);
      const candidatas = porUsuario.get(Number(factura.cargadoPorId)) || [];
      let vigente = null;
      for (const entrega of candidatas) {
        if (entrega.fechaRecepcion <= fechaFactura) vigente = entrega;
        else break;
      }
      if (vigente) vigente.descontado += Number(factura.total || 0);
    }
  }
  const fechaInicio = query.fechaInicio ? normalizarFecha(query.fechaInicio) : null;
  const fechaFin = query.fechaFin ? normalizarFecha(query.fechaFin) : null;
  const entregasCaja = registros
    .filter((item) => !fechaInicio || item.fechaRecepcion >= fechaInicio)
    .filter((item) => !fechaFin || item.fechaRecepcion <= fechaFin)
    .map((item) => ({
      ...item,
      descontado: Number(item.descontado.toFixed(2)),
      saldo: Number((item.valorInicial - item.descontado).toFixed(2)),
    }))
    .reverse();
  return {
    ok: true,
    entregasCaja,
    resumenCaja: entregasCaja.reduce((resumen, item) => ({
      recibido: Number((resumen.recibido + item.valorInicial).toFixed(2)),
      descontado: Number((resumen.descontado + item.descontado).toFixed(2)),
      saldo: Number((resumen.saldo + item.saldo).toFixed(2)),
    }), { recibido: 0, descontado: 0, saldo: 0 }),
  };
};

const limitesDashboardCategorias = (query = {}, ahoraValue = new Date()) => {
  const periodo = String(query.periodo || "HOY").trim().toUpperCase();
  const permitidos = ["HOY", "SEMANA", "ULTIMOS_7_DIAS", "MES", "ANIO", "RANGO"];
  if (!permitidos.includes(periodo)) {
    throw crearError("El periodo del dashboard no es valido");
  }

  const ahora = ahoraValue instanceof Date ? ahoraValue : new Date(ahoraValue);
  if (Number.isNaN(ahora.getTime())) throw crearError("La fecha actual no es valida");
  const ecuador = new Date(ahora.getTime() - 5 * 60 * 60 * 1000);
  let anio = ecuador.getUTCFullYear();
  let mes = ecuador.getUTCMonth();
  let dia = ecuador.getUTCDate();
  let inicio;
  let fin;
  const fechaEcuadorUtc = (year, month, day) => new Date(Date.UTC(year, month, day, 5));

  if (periodo === "RANGO") {
    const fechaInicio = normalizarFecha(query.fechaInicio);
    const fechaFin = normalizarFecha(query.fechaFin);
    if (!fechaInicio || !fechaFin) {
      throw crearError("Selecciona una fecha inicial y final validas");
    }
    if (fechaInicio > fechaFin) {
      throw crearError("La fecha inicial no puede ser posterior a la fecha final");
    }
    const [inicioAnio, inicioMes, inicioDia] = fechaInicio.split("-").map(Number);
    const [finAnio, finMes, finDia] = fechaFin.split("-").map(Number);
    inicio = fechaEcuadorUtc(inicioAnio, inicioMes - 1, inicioDia);
    fin = fechaEcuadorUtc(finAnio, finMes - 1, finDia + 1);
  } else if (periodo === "MES") {
    const match = String(query.mes || "").match(/^(\d{4})-(\d{2})$/);
    if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
      throw crearError("Selecciona un mes valido para el dashboard");
    }
    anio = Number(match[1]);
    mes = Number(match[2]) - 1;
    if (anio < 2000 || anio > 2100) throw crearError("El anio del mes no es valido");
    inicio = fechaEcuadorUtc(anio, mes, 1);
    fin = fechaEcuadorUtc(anio, mes + 1, 1);
  } else if (periodo === "ANIO") {
    inicio = fechaEcuadorUtc(anio, 0, 1);
    fin = fechaEcuadorUtc(anio + 1, 0, 1);
  } else if (periodo === "SEMANA") {
    const diaSemana = ecuador.getUTCDay();
    const diasDesdeLunes = (diaSemana + 6) % 7;
    inicio = fechaEcuadorUtc(anio, mes, dia - diasDesdeLunes);
    fin = fechaEcuadorUtc(anio, mes, dia - diasDesdeLunes + 7);
  } else if (periodo === "ULTIMOS_7_DIAS") {
    inicio = fechaEcuadorUtc(anio, mes, dia - 6);
    fin = fechaEcuadorUtc(anio, mes, dia + 1);
  } else {
    inicio = fechaEcuadorUtc(anio, mes, dia);
    fin = fechaEcuadorUtc(anio, mes, dia + 1);
  }

  const aFechaLocal = (date) => new Date(date.getTime() - 5 * 60 * 60 * 1000)
    .toISOString().slice(0, 10);
  return {
    periodo,
    inicio,
    fin,
    fechaInicio: aFechaLocal(inicio),
    fechaFin: aFechaLocal(new Date(fin.getTime() - 1)),
  };
};

const obtenerDashboardCategorias = async (query = {}) => {
  const limites = limitesDashboardCategorias(query);
  const where = normalizarFiltros({
    estado: query.estado,
    tipo: query.tipo,
    formaPago: query.formaPago,
    departamento: query.departamento,
    cargadoPorId: query.cargadoPorId,
    fechaInicio: limites.fechaInicio,
    fechaFin: limites.fechaFin,
  });
  const rows = await FacturaRegistro.findAll({
    attributes: [
      "categoria",
      [sequelize.fn("COUNT", sequelize.col("id")), "cantidad"],
      [sequelize.fn("COALESCE", sequelize.fn("SUM", sequelize.col("total")), 0), "monto"],
    ],
    where,
    group: ["categoria"],
    raw: true,
  });

  const acumulados = new Map(CATEGORIAS_FACTURA.map((categoria) => [
    categoria,
    { categoria, cantidad: 0, monto: 0 },
  ]));
  acumulados.set("SIN_CATEGORIA", {
    categoria: "SIN_CATEGORIA",
    cantidad: 0,
    monto: 0,
  });
  rows.forEach((row) => {
    const clave = CATEGORIAS_FACTURA.includes(row.categoria)
      ? row.categoria
      : "SIN_CATEGORIA";
    const actual = acumulados.get(clave);
    actual.cantidad += Number(row.cantidad || 0);
    actual.monto = Number((actual.monto + Number(row.monto || 0)).toFixed(2));
  });
  const categorias = [...acumulados.values()];

  return {
    ok: true,
    periodo: limites.periodo,
    fechaInicio: limites.fechaInicio,
    fechaFin: limites.fechaFin,
    categorias,
    totalFacturas: categorias.reduce((total, item) => total + item.cantidad, 0),
    montoTotal: Number(categorias.reduce((total, item) => total + item.monto, 0).toFixed(2)),
  };
};

module.exports = {
  FACTURA_IMAGE_EXTENSIONS,
  CATEGORIAS_FACTURA,
  DEPARTAMENTOS,
  FORMAS_PAGO_FOTO,
  MAX_FACTURA_IMAGE_BYTES,
  MAX_JSON_BYTES,
  actualizarFactura,
  actualizarFacturaDesdeJson,
  cargarExcel,
  cargarJson,
  cargarJsonTexto,
  crearFacturaDesdeFoto,
  crearEntregaCaja,
  eliminarFactura,
  extraerFacturas,
  guardarFotoFactura,
  listar,
  limitesDashboardCategorias,
  marcarRevisada,
  normalizarFecha,
  normalizarFechaFoto,
  normalizarFormaPagoFoto,
  normalizarFactura,
  normalizarDepartamento,
  normalizarFiltros,
  normalizarMonto,
  normalizarTotalFoto,
  normalizarCategoriaFactura,
  normalizarTipoDocumentoFoto,
  obtenerDashboardCategorias,
  obtenerControlCaja,
  parsearExcel,
  validarFotoFactura,
};

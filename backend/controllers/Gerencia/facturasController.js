const facturasService = require("../../services/facturasService");

const responderError = (res, error) =>
  res.status(error.statusCode || 500).json({
    ok: false,
    message: error.message || "No se pudieron procesar las facturas.",
    ...(Number.isInteger(error.indice) ? { indice: error.indice } : {}),
    ...(Array.isArray(error.errores) ? { errores: error.errores } : {}),
    ...(Array.isArray(error.duplicados) ? { duplicados: error.duplicados } : {}),
  });

const cargarJson = async (req, res) => {
  try {
    const facturas = await facturasService.cargarJson({
      file: req.file,
    });
    return res.status(201).json({
      ok: true,
      message: `${facturas.length} factura(s) cargada(s) correctamente.`,
      facturas,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const cargarJsonTexto = async (req, res) => {
  try {
    const facturas = await facturasService.cargarJsonTexto({
      contenido: req.body?.contenido,
    });
    return res.status(201).json({
      ok: true,
      message: `${facturas.length} factura(s) procesada(s) correctamente.`,
      facturas,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const cargarExcel = async (req, res) => {
  try {
    const facturas = await facturasService.cargarExcel({
      file: req.file,
    });
    return res.status(201).json({
      ok: true,
      message: `${facturas.length} factura(s) cargada(s) desde Excel correctamente.`,
      facturas,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const cargarFoto = async (req, res) => {
  try {
    const factura = await facturasService.guardarFotoFactura({
      id: req.params.id,
      file: req.file,
      userId: req.user.id,
      tipo: req.body?.tipo,
      categoria: req.body?.categoria,
      total: req.body?.total,
      fechaFactura: req.body?.fechaFactura,
      formaPago: req.body?.formaPago,
    });
    return res.json({
      ok: true,
      message: "Foto procesada y guardada correctamente.",
      factura,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const marcarRevisada = async (req, res) => {
  try {
    const factura = await facturasService.marcarRevisada({
      id: req.params.id,
      userId: req.user.id,
    });
    return res.json({
      ok: true,
      message: factura.revisada
        ? "Foto marcada como revisada."
        : "Foto marcada como pendiente.",
      factura,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const listar = async (req, res) => {
  try {
    return res.json(await facturasService.listar(req.query));
  } catch (error) {
    return responderError(res, error);
  }
};

const crearEntregaCaja = async (req, res) => {
  try {
    const entrega = await facturasService.crearEntregaCaja({
      userId: req.user.id,
      payload: req.body,
    });
    return res.status(201).json({
      ok: true,
      message: "Caja recibida registrada correctamente.",
      entrega,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const obtenerControlCaja = async (req, res) => {
  try {
    return res.json(await facturasService.obtenerControlCaja(req.query));
  } catch (error) {
    return responderError(res, error);
  }
};

const obtenerDashboardCategorias = async (req, res) => {
  try {
    return res.json(await facturasService.obtenerDashboardCategorias(req.query));
  } catch (error) {
    return responderError(res, error);
  }
};

const actualizar = async (req, res) => {
  try {
    const factura = await facturasService.actualizarFactura({
      id: req.params.id,
      payload: req.body,
    });
    return res.json({
      ok: true,
      message: "Factura actualizada correctamente.",
      factura,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const actualizarDesdeJson = async (req, res) => {
  try {
    const factura = await facturasService.actualizarFacturaDesdeJson({
      id: req.params.id,
      file: req.file,
    });
    return res.json({
      ok: true,
      message: "Factura actualizada desde el JSON correctamente.",
      factura,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

const eliminar = async (req, res) => {
  try {
    await facturasService.eliminarFactura({ id: req.params.id });
    return res.json({
      ok: true,
      message: "Registro de factura eliminado definitivamente.",
    });
  } catch (error) {
    return responderError(res, error);
  }
};

module.exports = {
  actualizar,
  actualizarDesdeJson,
  cargarExcel,
  cargarFoto,
  cargarJson,
  cargarJsonTexto,
  crearEntregaCaja,
  eliminar,
  listar,
  marcarRevisada,
  obtenerControlCaja,
  obtenerDashboardCategorias,
};

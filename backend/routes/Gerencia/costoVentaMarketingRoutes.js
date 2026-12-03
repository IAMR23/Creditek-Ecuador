const express = require("express");
const router = express.Router();
const {
  authenticate,
  requirePermission,
} = require("../../middleware/authMiddleware");
const controller = require("../../controllers/Gerencia/costoVentaMarketingController");
const PresupuestoMarketing = require("../../models/Marketing/PresupuestoMarketing");
const GastoMarketing = require("../../models/Marketing/GastoMarketing");

const TIPO_MODULO_MARKETING = "MARKETING";
const TIPO_MODULO_ENTREGAS = "ENTREGAS";
const PERMISOS_POR_TIPO_MODULO = {
  [TIPO_MODULO_MARKETING]: ["Gerencia"],
  [TIPO_MODULO_ENTREGAS]: ["Gerencia", "Logistica"],
};

const normalizar = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const verificarAccesoTiposModulo = (req, res, tiposModulo) => {
  const permisosUsuario = (req.user?.permisos || []).map(normalizar);
  const tiposNormalizados = [...new Set(tiposModulo.map((tipo) =>
    String(tipo || TIPO_MODULO_MARKETING).trim().toUpperCase(),
  ))];

  for (const tipoModulo of tiposNormalizados) {
    const permisosPermitidos = PERMISOS_POR_TIPO_MODULO[tipoModulo];
    if (!permisosPermitidos) {
      res.status(400).json({ message: "tipoModulo invalido" });
      return false;
    }

    const autorizado = permisosPermitidos.some((permiso) =>
      permisosUsuario.includes(normalizar(permiso)),
    );
    if (!autorizado) {
      res.status(403).json({ message: "No tienes permisos para esta accion" });
      return false;
    }
  }

  return true;
};

const autorizarTipoModuloSolicitud = (origen) => (req, res, next) => {
  const tipoModulo = req[origen]?.tipoModulo || TIPO_MODULO_MARKETING;
  if (verificarAccesoTiposModulo(req, res, [tipoModulo])) next();
};

const autorizarRecurso = (Model, { validarBody = false } = {}) =>
  async (req, res, next) => {
    try {
      const recurso = await Model.findByPk(req.params.id, {
        attributes: ["id", "tipoModulo"],
      });

      if (!recurso) return next();

      const tiposModulo = [recurso.tipoModulo];
      if (validarBody && req.body?.tipoModulo) {
        tiposModulo.push(req.body.tipoModulo);
      }

      if (verificarAccesoTiposModulo(req, res, tiposModulo)) next();
    } catch (error) {
      console.error("Error validando acceso al modulo de costos:", error);
      res.status(500).json({ message: "Error interno del servidor" });
    }
  };

router.use(authenticate);

router.get(
  "/reporte-costo-venta",
  requirePermission("Gerencia"),
  controller.obtenerReporteCostoVenta,
);
router.get(
  "/reporte-costo-entrega",
  requirePermission("Gerencia", "Logistica"),
  controller.obtenerReporteCostoEntrega,
);
router.get(
  "/reporte-costo-entrega-total",
  requirePermission("Gerencia", "Logistica"),
  controller.obtenerReporteCostoEntregaTotal,
);

router.post(
  "/presupuesto-marketing",
  autorizarTipoModuloSolicitud("body"),
  controller.crearPresupuesto,
);
router.get(
  "/presupuesto-marketing",
  autorizarTipoModuloSolicitud("query"),
  controller.listarPresupuestos,
);
router.get(
  "/presupuesto-marketing/:id",
  autorizarRecurso(PresupuestoMarketing),
  controller.obtenerPresupuesto,
);
router.put(
  "/presupuesto-marketing/:id",
  autorizarRecurso(PresupuestoMarketing, { validarBody: true }),
  controller.actualizarPresupuesto,
);
router.delete(
  "/presupuesto-marketing/:id",
  autorizarRecurso(PresupuestoMarketing),
  controller.eliminarPresupuesto,
);

router.post(
  "/gastos-marketing",
  autorizarTipoModuloSolicitud("body"),
  controller.crearGasto,
);
router.get(
  "/gastos-marketing",
  autorizarTipoModuloSolicitud("query"),
  controller.listarGastos,
);
router.get(
  "/gastos-marketing/:id",
  autorizarRecurso(GastoMarketing),
  controller.obtenerGasto,
);
router.put(
  "/gastos-marketing/:id",
  autorizarRecurso(GastoMarketing, { validarBody: true }),
  controller.actualizarGasto,
);
router.delete(
  "/gastos-marketing/:id",
  autorizarRecurso(GastoMarketing),
  controller.eliminarGasto,
);

module.exports = router;

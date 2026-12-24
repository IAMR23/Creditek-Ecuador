const express = require("express");
const { default: upload } = require("../../middleware/multer");
const {
  authenticate,
  requirePermission,
} = require("../../middleware/authMiddleware");
const {
  listarAsesores,
  listarEntregasAsesor,
  listarVentasAsesor,
  autorizarEntregaActivaAsesor,
  autorizarVentaActivaAsesor,
  seleccionarAsesorActivo,
} = require("../../controllers/Supervisores/cargaVentasEntregasController");
const {
  crearVentaCompleta,
} = require("../../controllers/Vendedores/crearVentaCompleta");
const {
  crearEntregaCompleta,
} = require("../../controllers/Logistica/crearEntregaCompleta");
const {
  obtenerEntregaCompleta,
} = require("../../controllers/Vendedores/editarEntregaCompleta");
const ventaVendedorController = require("../../controllers/Vendedores/ventaVendedorController");

const router = express.Router();
const accesoSupervisores = [authenticate, requirePermission("Supervisores")];

router.get("/asesores", ...accesoSupervisores, listarAsesores);
router.get(
  "/ventas/:usuarioAgenciaId/:id",
  ...accesoSupervisores,
  autorizarVentaActivaAsesor,
  ventaVendedorController.obtenerVentaPorId,
);
router.get(
  "/ventas/:usuarioAgenciaId",
  ...accesoSupervisores,
  listarVentasAsesor,
);
router.get(
  "/entregas/:usuarioAgenciaId/:id",
  ...accesoSupervisores,
  autorizarEntregaActivaAsesor,
  obtenerEntregaCompleta,
);
router.get(
  "/entregas/:usuarioAgenciaId",
  ...accesoSupervisores,
  listarEntregasAsesor,
);

router.post(
  "/ventas-completas",
  ...accesoSupervisores,
  upload.single("foto"),
  seleccionarAsesorActivo,
  crearVentaCompleta,
);

router.post(
  "/entregas-completas",
  ...accesoSupervisores,
  upload.single("foto"),
  seleccionarAsesorActivo,
  crearEntregaCompleta,
);

module.exports = router;

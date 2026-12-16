const express = require("express");
const multer = require("multer");
const {
  authenticate,
  requireAdminRole,
  requirePermission,
} = require("../../middleware/authMiddleware");
const controller = require("../../controllers/DesarrolloOrganizacional/gastosVendedoresController");

const router = express.Router();
const MAX_EVIDENCIA_BYTES = 600 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fileSize: MAX_EVIDENCIA_BYTES },
  fileFilter: (_req, file, callback) =>
    file.mimetype === "image/webp"
      ? callback(null, true)
      : callback(new Error("La evidencia procesada debe estar en formato WEBP")),
});

const recibirEvidencia = (req, res, next) => {
  upload.single("evidencia")(req, res, (error) => {
    if (!error) return next();
    return res.status(400).json({
      ok: false,
      message:
        error.code === "LIMIT_FILE_SIZE"
          ? "La evidencia no puede superar los 600 KB"
          : error.message || "No se pudo recibir la evidencia",
    });
  });
};

const soloVendedor = (req, res, next) =>
  String(req.user?.rol || "").trim().toLowerCase() === "vendedor"
    ? next()
    : res.status(403).json({ ok: false, message: "Esta acción requiere rol de vendedor" });

router.use(authenticate);
router.post("/", soloVendedor, recibirEvidencia, controller.crear);
router.get("/mios", soloVendedor, controller.listarPropios);
router.get(
  "/control-caja",
  requirePermission("Desarrollo Organizacional"),
  requireAdminRole,
  controller.listarAdministracion,
);
router.post(
  "/control-caja/entregas",
  requirePermission("Desarrollo Organizacional"),
  requireAdminRole,
  controller.crearEntregaCaja,
);
router.put(
  "/control-caja/:id",
  requirePermission("Desarrollo Organizacional"),
  requireAdminRole,
  controller.actualizar,
);
router.delete(
  "/control-caja/:id",
  requirePermission("Desarrollo Organizacional"),
  requireAdminRole,
  controller.eliminar,
);

module.exports = router;

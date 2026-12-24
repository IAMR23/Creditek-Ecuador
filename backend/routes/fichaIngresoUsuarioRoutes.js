const express = require("express");
const multer = require("multer");
const { authenticateIdentity } = require("../middleware/authMiddleware");
const controller = require("../controllers/fichaIngresoUsuarioController");

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)),
});

router.use(authenticateIdentity);
router.get("/", controller.obtener);
router.put("/", upload.single("fotoCroquis"), controller.guardar);
module.exports = router;

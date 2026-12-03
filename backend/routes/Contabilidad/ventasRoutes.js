const express = require("express");
const { authenticate, requirePermission } = require("../../middleware/authMiddleware");
const controller = require("../../controllers/Contabilidad/ventasController");

const router = express.Router();

router.use(authenticate, requirePermission("Contabilidad"));
router.get("/", controller.listar);

module.exports = router;

const express = require("express");
const controller = require("../../controllers/Vendedores/tiktokController");
const { authenticate } = require("../../middleware/authMiddleware");

const router = express.Router();

const requireSellerRole = (req, res, next) => {
  const role = String(req.user?.rol || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  if (role !== "vendedor") {
    return res.status(403).json({ code: "SELLER_ROLE_REQUIRED", message: "Esta opcion corresponde al rol vendedor" });
  }
  return next();
};

router.use(authenticate, requireSellerRole);
router.get("/listas", controller.list);
router.get("/listas/:id", controller.detail);
router.post("/listas", controller.create);

module.exports = router;

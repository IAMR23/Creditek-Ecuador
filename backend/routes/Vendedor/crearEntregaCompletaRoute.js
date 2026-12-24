const express = require("express");
const { default: upload } = require("../../middleware/multer.js");
const { editarVentaCompleta, obtenerVentaCompleta } = require("../../controllers/Vendedores/editarVentaCompleta.js");
const { crearEntregaCompleta } = require("../../controllers/Logistica/crearEntregaCompleta.js");
const { obtenerEntregaCompleta, editarEntregaCompleta } = require("../../controllers/Vendedores/editarEntregaCompleta.js");
const { authenticate } = require("../../middleware/authMiddleware.js");

const router = express.Router();
 
router.post(
  "/entrega-completa",
  authenticate,
  upload.single("foto"),
  crearEntregaCompleta
);

router.get("/entrega-completa/:id", authenticate, obtenerEntregaCompleta) ;

router.put(
  "/entrega-completa/:id",
  authenticate,
  upload.single("foto"),
  editarEntregaCompleta
);
module.exports = router;

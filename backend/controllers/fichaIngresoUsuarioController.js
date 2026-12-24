const fs = require("fs");
const path = require("path");
const Usuario = require("../models/Usuario");
const FichaIngresoUsuario = require("../models/FichaIngresoUsuario");
const { validarFicha } = require("../services/fichaIngresoUsuarioService");

const uploadsDir = path.resolve(__dirname, "../uploads/fichas-ingreso");
fs.mkdirSync(uploadsDir, { recursive: true });

const eliminarFoto = async (ruta) => {
  if (!ruta) return;
  const archivo = path.resolve(uploadsDir, path.basename(ruta));
  if (!archivo.startsWith(`${uploadsDir}${path.sep}`)) return;
  await fs.promises.unlink(archivo).catch((error) => {
    if (error.code !== "ENOENT") console.error("No se pudo eliminar croquis:", error);
  });
};

exports.obtener = async (req, res) => {
  const [usuario, ficha] = await Promise.all([
    Usuario.findByPk(req.user.id, { attributes: ["id", "nombre", "cedula", "email", "telefono", "direccion"] }),
    FichaIngresoUsuario.findOne({ where: { usuarioId: req.user.id } }),
  ]);
  if (!usuario) return res.status(404).json({ message: "Usuario no encontrado" });
  return res.json({ ok: true, usuario, ficha });
};

exports.guardar = async (req, res) => {
  let entrada;
  try { entrada = JSON.parse(req.body.datos || "{}"); } catch { return res.status(400).json({ message: "Datos no validos" }); }
  const validacion = validarFicha(entrada);
  if (validacion.errores.length) return res.status(400).json({ message: validacion.errores[0], errores: validacion.errores });

  const existente = await FichaIngresoUsuario.findOne({ where: { usuarioId: req.user.id } });
  if (!req.file && !existente?.fotoCroquis) return res.status(400).json({ message: "La foto del croquis es obligatoria" });

  let nuevaRuta = existente?.fotoCroquis || null;
  if (req.file) {
    const extension = req.file.mimetype === "image/png" ? ".png" : req.file.mimetype === "image/webp" ? ".webp" : ".jpg";
    const nombre = `croquis-${req.user.id}-${Date.now()}${extension}`;
    await fs.promises.writeFile(path.join(uploadsDir, nombre), req.file.buffer);
    nuevaRuta = `/uploads/fichas-ingreso/${nombre}`;
  }

  const [ficha] = await FichaIngresoUsuario.upsert({
    usuarioId: req.user.id,
    datos: validacion.datos,
    fotoCroquis: nuevaRuta,
  }, { returning: true });
  if (req.file && existente?.fotoCroquis && existente.fotoCroquis !== nuevaRuta) await eliminarFoto(existente.fotoCroquis);
  return res.json({ ok: true, message: "Ficha guardada correctamente", ficha });
};

exports.uploadsDir = uploadsDir;

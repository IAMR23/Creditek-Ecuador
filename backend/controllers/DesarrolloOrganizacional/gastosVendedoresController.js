const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
const servicio = require("../../services/gastosVendedoresService");

const uploadsDir = path.join(__dirname, "../../uploads/gastos-vendedores");

const responderError = (res, error) => {
  const status = error.status || (error.name === "SequelizeValidationError" ? 400 : 500);
  if (status >= 500) {
    console.error("Error en gastos de vendedores:", error.message);
  }
  return res.status(status).json({
    ok: false,
    message: status >= 500 ? "No se pudo completar la operación" : error.message,
  });
};

exports.crear = async (req, res) => {
  let archivoCreado = null;
  try {
    if (!req.file) {
      return res.status(400).json({ ok: false, message: "Evidencia es obligatoria" });
    }
    await fs.mkdir(uploadsDir, { recursive: true });
    const nombre = `${Date.now()}-${crypto.randomUUID()}.webp`;
    archivoCreado = path.join(uploadsDir, nombre);
    await fs.writeFile(archivoCreado, req.file.buffer, { flag: "wx" });
    const registro = await servicio.crear({
      user: req.user,
      data: req.body,
      evidencia: `/uploads/gastos-vendedores/${nombre}`,
    });
    return res.status(201).json({ ok: true, registro });
  } catch (error) {
    if (archivoCreado) await fs.unlink(archivoCreado).catch(() => {});
    return responderError(res, error);
  }
};

exports.listarPropios = async (req, res) => {
  try {
    return res.json({ ok: true, ...(await servicio.listar({ user: req.user, query: req.query, soloPropios: true })) });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.listarAdministracion = async (req, res) => {
  try {
    return res.json({ ok: true, ...(await servicio.listar({ user: req.user, query: req.query })) });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.crearEntregaCaja = async (req, res) => {
  try {
    const entrega = await servicio.crearEntregaCaja({ user: req.user, data: req.body });
    return res.status(201).json({
      ok: true,
      message: "Caja recibida registrada correctamente",
      entrega,
    });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.actualizar = async (req, res) => {
  try {
    const registro = await servicio.actualizar({ id: req.params.id, data: req.body });
    return res.json({ ok: true, registro });
  } catch (error) {
    return responderError(res, error);
  }
};

exports.eliminar = async (req, res) => {
  try {
    const registro = await servicio.eliminar({ id: req.params.id });
    if (registro.evidencia) {
      const nombreArchivo = path.basename(registro.evidencia);
      const archivoEvidencia = path.join(uploadsDir, nombreArchivo);
      await fs.unlink(archivoEvidencia).catch((error) => {
        if (error.code !== "ENOENT") {
          console.error("No se pudo eliminar la evidencia del gasto:", error.message);
        }
      });
    }
    return res.json({
      ok: true,
      message: "Gasto y evidencia eliminados definitivamente",
    });
  } catch (error) {
    return responderError(res, error);
  }
};

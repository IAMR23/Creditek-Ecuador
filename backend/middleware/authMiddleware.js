const jwt = require("jsonwebtoken");
const { Op } = require("sequelize");
const UsuarioAgencia = require("../models/UsuarioAgencia");
const UsuarioPermiso = require("../models/UsuarioPermiso");
const Permiso = require("../models/Permiso");
const { JWT_SECRET } = require("../utils/tokenConfig");

const normalize = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const getPermisosVigentes = async (usuarioId) => {
  const ahora = new Date();
  const asignaciones = await UsuarioPermiso.findAll({
    where: {
      usuarioId,
      activo: true,
      [Op.and]: [
        {
          [Op.or]: [
            { fechaInicio: null },
            { fechaInicio: { [Op.lte]: ahora } },
          ],
        },
        {
          [Op.or]: [{ fechaFin: null }, { fechaFin: { [Op.gt]: ahora } }],
        },
      ],
    },
    include: [
      {
        model: Permiso,
        as: "permiso",
        attributes: ["nombre"],
      },
    ],
  });

  return asignaciones
    .map((asignacion) => asignacion.permiso?.nombre)
    .filter(Boolean);
};

const authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;

    if (!token) {
      return res.status(401).json({
        code: "TOKEN_MISSING",
        message: "No token",
      });
    }

    const decoded = jwt.verify(token, JWT_SECRET);

    const agenciaPrincipal = decoded.usuario.agenciaPrincipal || {};
    const agencias = Array.isArray(decoded.usuario.agencias)
      ? decoded.usuario.agencias
      : [];
    let agenciaId =
      agenciaPrincipal.agenciaId ||
      agenciaPrincipal.id ||
      agencias[0]?.agenciaId ||
      agencias[0]?.id;
    let usuarioAgenciaId =
      agenciaPrincipal.usuarioAgenciaId ||
      agenciaPrincipal.idUsuarioAgencia ||
      agencias.find((agencia) => String(agencia.agenciaId) === String(agenciaId))
        ?.usuarioAgenciaId ||
      agencias[0]?.usuarioAgenciaId;

    // El token puede conservar una relacion usuario-agencia que fue
    // desactivada despues de emitirse. Siempre se revalida contra la base.
    if (usuarioAgenciaId) {
      const relacion = await UsuarioAgencia.findOne({
        where: {
          id: usuarioAgenciaId,
          usuarioId: decoded.usuario.id,
          activo: true,
          ...(agenciaId ? { agenciaId } : {}),
        },
        attributes: ["id", "agenciaId"],
      });

      usuarioAgenciaId = relacion?.id || null;
      agenciaId = relacion?.agenciaId || agenciaId;
    }

    if (!usuarioAgenciaId && agenciaId) {
      const relacion = await UsuarioAgencia.findOne({
        where: {
          usuarioId: decoded.usuario.id,
          agenciaId,
          activo: true,
        },
        attributes: ["id", "agenciaId"],
      });

      usuarioAgenciaId = relacion?.id;
      agenciaId = relacion?.agenciaId || agenciaId;
    }

    if (!usuarioAgenciaId) {
      const relacion = await UsuarioAgencia.findOne({
        where: { usuarioId: decoded.usuario.id, activo: true },
        attributes: ["id", "agenciaId"],
        order: [["id", "ASC"]],
      });
      usuarioAgenciaId = relacion?.id;
      agenciaId = relacion?.agenciaId || agenciaId;
    }

    const permisosVigentes = await getPermisosVigentes(decoded.usuario.id);

    req.user = {
      id: decoded.usuario.id,
      agenciaId,
      usuarioAgenciaId,
      rol: decoded.usuario.rol?.nombre,
      permisos: permisosVigentes,
    };

    if (!req.user.agenciaId || !req.user.usuarioAgenciaId) {
      return res.status(400).json({
        code: "USUARIO_AGENCIA_INACTIVA",
        message: "Usuario sin relacion usuario-agencia activa",
      });
    }

    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({
        code: "TOKEN_EXPIRED",
        message: "Token expirado",
      });
    }

    return res.status(401).json({
      code: "TOKEN_INVALID",
      message: "Token invalido",
    });
  }
};

// Autenticacion para recursos ligados directamente al usuario, sin exigir
// una relacion usuario-agencia activa.
const authenticateIdentity = (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) return res.status(401).json({ code: "TOKEN_MISSING", message: "No token" });

    const decoded = jwt.verify(token, JWT_SECRET);
    const usuario = decoded?.usuario;
    if (!usuario?.id) {
      return res.status(401).json({ code: "TOKEN_INVALID", message: "Token invalido" });
    }

    req.user = { id: usuario.id, rol: usuario.rol?.nombre || null };
    next();
  } catch (error) {
    return res.status(401).json({
      code: error.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "TOKEN_INVALID",
      message: error.name === "TokenExpiredError" ? "Token expirado" : "Token invalido",
    });
  }
};

const requirePermission = (...permisosPermitidos) => (req, res, next) => {
  const permisosUsuario = (req.user?.permisos || []).map(normalize);
  const permisosRequeridos = permisosPermitidos.flat().map(normalize);
  const tienePermiso = permisosRequeridos.some((permiso) =>
    permisosUsuario.includes(permiso),
  );

  if (!tienePermiso) {
    return res
      .status(403)
      .json({ message: "No tienes permisos para esta accion" });
  }

  next();
};

const requireAdminRole = (req, res, next) => {
  const rol = normalize(req.user?.rol);
  if (!["admin", "administrador"].includes(rol)) {
    return res.status(403).json({
      code: "ADMIN_ROLE_REQUIRED",
      message: "Esta accion requiere rol de administrador",
    });
  }

  next();
};

module.exports = { authenticate, authenticateIdentity, requirePermission, requireAdminRole };

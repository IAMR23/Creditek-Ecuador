const UsuarioAgencia = require("../../models/UsuarioAgencia");
const Usuario = require("../../models/Usuario");
const Agencia = require("../../models/Agencia");
const Entrega = require("../../models/Entrega");
const Venta = require("../../models/Venta");
const entregaVendedorController = require("../Vendedores/entregaVendedorController");
const ventaVendedorController = require("../Vendedores/ventaVendedorController");

const obtenerDataFormulario = (req) => {
  if (!req.body?.data) return null;

  try {
    return JSON.parse(req.body.data);
  } catch {
    return null;
  }
};

const listarAsesores = async (req, res) => {
  try {
    const relaciones = await UsuarioAgencia.findAll({
      where: {
        activo: true,
      },
      attributes: ["id", "usuarioId", "agenciaId"],
      include: [
        {
          model: Usuario,
          as: "usuario",
          where: { activo: true },
          attributes: ["id", "nombre", "email"],
          required: true,
        },
        {
          model: Agencia,
          as: "agencia",
          attributes: ["id", "nombre"],
          required: true,
        },
      ],
      order: [[{ model: Usuario, as: "usuario" }, "nombre", "ASC"]],
    });

    return res.json({
      asesores: relaciones.map((relacion) => ({
        usuarioAgenciaId: relacion.id,
        usuarioId: relacion.usuarioId,
        nombre: relacion.usuario.nombre,
        email: relacion.usuario.email,
        agenciaId: relacion.agenciaId,
        agencia: relacion.agencia.nombre,
      })),
    });
  } catch (error) {
    console.error("Error listando asesores para carga de supervisores:", error);
    return res.status(500).json({
      code: "ASESORES_LIST_ERROR",
      message: "No se pudieron cargar los asesores de la agencia",
    });
  }
};

const seleccionarAsesorActivo = async (req, res, next) => {
  const data = obtenerDataFormulario(req);
  const usuarioAgenciaId = Number(
    data?.venta?.usuarioAgenciaId ?? data?.entrega?.usuarioAgenciaId,
  );

  if (!Number.isInteger(usuarioAgenciaId) || usuarioAgenciaId <= 0) {
    return res.status(400).json({
      code: "ASESOR_REQUIRED",
      message: "Selecciona un asesor valido",
    });
  }

  try {
    const relacion = await UsuarioAgencia.findOne({
      where: {
        id: usuarioAgenciaId,
        activo: true,
      },
      include: [
        {
          model: Usuario,
          as: "usuario",
          where: { activo: true },
          attributes: ["id", "nombre"],
          required: true,
        },
      ],
    });

    if (!relacion) {
      return res.status(403).json({
        code: "ASESOR_INACTIVO",
        message: "La relacion UsuarioAgencia del asesor ya no esta activa",
      });
    }

    req.usuarioAgenciaDestinoId = relacion.id;
    req.asesorDestino = {
      id: relacion.usuario.id,
      nombre: relacion.usuario.nombre,
    };
    return next();
  } catch (error) {
    console.error("Error validando asesor para carga de supervisores:", error);
    return res.status(500).json({
      code: "ASESOR_VALIDATION_ERROR",
      message: "No se pudo validar el asesor seleccionado",
    });
  }
};

const obtenerRelacionActiva = (usuarioAgenciaId) =>
  UsuarioAgencia.findOne({
    where: {
      id: usuarioAgenciaId,
      activo: true,
    },
    include: [
      {
        model: Usuario,
        as: "usuario",
        where: { activo: true },
        attributes: ["id", "nombre"],
        required: true,
      },
    ],
  });

const listarEntregasAsesor = async (req, res) => {
  const usuarioAgenciaId = Number(req.params.usuarioAgenciaId);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

  if (!Number.isInteger(usuarioAgenciaId) || usuarioAgenciaId <= 0) {
    return res.status(400).json({
      code: "ASESOR_REQUIRED",
      message: "Selecciona un asesor valido",
    });
  }

  try {
    const relacion = await obtenerRelacionActiva(usuarioAgenciaId);
    if (!relacion) {
      return res.status(403).json({
        code: "ASESOR_INACTIVO",
        message: "La relacion UsuarioAgencia del asesor ya no esta activa",
      });
    }

    const entregas = await entregaVendedorController.obtenerReporte({
      usuarioAgenciaId,
      soloActivas: true,
      page,
      limit,
    });
    const reporte = await entregaVendedorController.formatearReporte(entregas);

    return res.json({
      ok: true,
      page,
      limit,
      total: entregas.count,
      totalPages: Math.max(1, Math.ceil(entregas.count / limit)),
      entrega: reporte,
    });
  } catch (error) {
    console.error("Error listando entregas activas del asesor:", error);
    return res.status(500).json({
      code: "ENTREGAS_ASESOR_LIST_ERROR",
      message: "No se pudieron cargar las entregas del asesor",
    });
  }
};

const listarVentasAsesor = async (req, res) => {
  const usuarioAgenciaId = Number(req.params.usuarioAgenciaId);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));

  if (!Number.isInteger(usuarioAgenciaId) || usuarioAgenciaId <= 0) {
    return res.status(400).json({
      code: "ASESOR_REQUIRED",
      message: "Selecciona un asesor valido",
    });
  }

  try {
    const relacion = await obtenerRelacionActiva(usuarioAgenciaId);
    if (!relacion) {
      return res.status(403).json({
        code: "ASESOR_INACTIVO",
        message: "La relacion UsuarioAgencia del asesor ya no esta activa",
      });
    }

    const resultado = await ventaVendedorController.obtenerReporte({
      usuarioAgenciaId,
      fechaInicio: req.query.fechaInicio || null,
      fechaFin: req.query.fechaFin || null,
      paginar: true,
      page,
      limit,
    });
    const reporte = ventaVendedorController.formatearReporte(resultado.rows);

    return res.json({
      ok: true,
      page,
      limit,
      total: resultado.count,
      totalPages: Math.max(1, Math.ceil(resultado.count / limit)),
      ventas: reporte,
    });
  } catch (error) {
    console.error("Error listando ventas activas del asesor:", error);
    return res.status(500).json({
      code: "VENTAS_ASESOR_LIST_ERROR",
      message: "No se pudieron cargar las ventas del asesor",
    });
  }
};

const autorizarEntregaActivaAsesor = async (req, res, next) => {
  const usuarioAgenciaId = Number(req.params.usuarioAgenciaId);
  const entregaId = Number(req.params.id);

  if (
    !Number.isInteger(usuarioAgenciaId) ||
    usuarioAgenciaId <= 0 ||
    !Number.isInteger(entregaId) ||
    entregaId <= 0
  ) {
    return res.status(400).json({
      code: "ENTREGA_INVALIDA",
      message: "La entrega seleccionada no es valida",
    });
  }

  try {
    const relacion = await obtenerRelacionActiva(usuarioAgenciaId);
    if (!relacion) {
      return res.status(403).json({
        code: "ASESOR_INACTIVO",
        message: "La relacion UsuarioAgencia del asesor ya no esta activa",
      });
    }

    const entrega = await Entrega.findOne({
      where: {
        id: entregaId,
        usuarioAgenciaId,
        activo: true,
      },
      attributes: ["id"],
    });
    if (!entrega) {
      return res.status(404).json({
        code: "ENTREGA_NO_DISPONIBLE",
        message: "La entrega no pertenece al asesor o fue eliminada",
      });
    }

    req.accesoSupervisorCarga = true;
    return next();
  } catch (error) {
    console.error("Error autorizando entrega del asesor:", error);
    return res.status(500).json({
      code: "ENTREGA_ASESOR_VALIDATION_ERROR",
      message: "No se pudo validar la entrega seleccionada",
    });
  }
};

const autorizarVentaActivaAsesor = async (req, res, next) => {
  const usuarioAgenciaId = Number(req.params.usuarioAgenciaId);
  const ventaId = Number(req.params.id);

  if (
    !Number.isInteger(usuarioAgenciaId) ||
    usuarioAgenciaId <= 0 ||
    !Number.isInteger(ventaId) ||
    ventaId <= 0
  ) {
    return res.status(400).json({
      code: "VENTA_INVALIDA",
      message: "La venta seleccionada no es valida",
    });
  }

  try {
    const relacion = await obtenerRelacionActiva(usuarioAgenciaId);
    if (!relacion) {
      return res.status(403).json({
        code: "ASESOR_INACTIVO",
        message: "La relacion UsuarioAgencia del asesor ya no esta activa",
      });
    }

    const venta = await Venta.findOne({
      where: { id: ventaId, usuarioAgenciaId, activo: true },
      attributes: ["id"],
    });
    if (!venta) {
      return res.status(404).json({
        code: "VENTA_NO_DISPONIBLE",
        message: "La venta no pertenece al asesor o fue eliminada",
      });
    }

    return next();
  } catch (error) {
    console.error("Error autorizando venta del asesor:", error);
    return res.status(500).json({
      code: "VENTA_ASESOR_VALIDATION_ERROR",
      message: "No se pudo validar la venta seleccionada",
    });
  }
};

module.exports = {
  autorizarEntregaActivaAsesor,
  autorizarVentaActivaAsesor,
  listarAsesores,
  listarEntregasAsesor,
  listarVentasAsesor,
  seleccionarAsesorActivo,
};

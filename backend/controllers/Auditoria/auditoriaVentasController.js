const Agencia = require("../../models/Agencia");
const fs = require("fs/promises");
const path = require("path");
const Cliente = require("../../models/Cliente");
const ConciliacionModeloCelular = require("../../models/ConciliacionModeloCelular");
const ConciliacionModeloTv = require("../../models/ConciliacionModeloTv");
const CostoHistorico = require("../../models/CostoHistorico");
const Dispositivo = require("../../models/Dispositivo");
const DispositivoMarca = require("../../models/DispositivoMarca");
const FormaPago = require("../../models/FormaPago");
const Marca = require("../../models/Marca");
const Modelo = require("../../models/Modelo");
const Obsequio = require("../../models/Obsequio");
const Origen = require("../../models/Origen");
const Rol = require("../../models/Rol");
const Task = require("../../models/Task");
const Usuario = require("../../models/Usuario");
const UsuarioAgencia = require("../../models/UsuarioAgencia");
require("../../models/UsuarioRol");
const Venta = require("../../models/Venta");
const Entrega = require("../../models/Entrega");
const DetalleEntrega = require("../../models/DetalleEntrega");

const { Op } = require("sequelize");
const DetalleVenta = require("../../models/DetalleVenta");
const { sequelize } = require("../../config/db");
const VentaObsequio = require("../../models/VentaObsequio");
const {
  seleccionarCostoHistorico,
} = require("../../utils/seleccionarCostoHistorico");
const {
  calcularIndicadoresCostoHistorico,
} = require("../../utils/calcularIndicadoresCostoHistorico");
const {
  obtenerEtiquetaTipoPrecio,
  seleccionarPrecioCostoHistorico,
} = require("../../utils/seleccionarPrecioCostoHistorico");
const {
  auditarVentasDesdeDirectorio,
  auditarVentasDesdeRegistros,
} = require("../../services/auditoriaVentasPdfService");
const {
  actualizarComentarioResultadoAuditoriaVentasPdf,
  guardarAuditoriaVentasPdf,
  obtenerAuditoriaVentasPdfPorId,
  obtenerAuditoriaVentasPdfPrecargada,
} = require("../../services/auditoriaVentasPersistenciaService");
const {
  obtenerRegistrosAuditoriaDesdeControlFinanciero,
} = require("../../services/controlFinancieroAuditoriaService");
const {
  auditarVentasContadoContraCaja,
} = require("../../services/auditoriaVentasCajaService");
const {
  esProcesoCompletoRegistrado,
} = require("../../utils/procesoLlamadaEntrega");

const construirRangoFechaAuditoria = (fechaInicio, fechaFin) => {
  if (fechaInicio && fechaFin) {
    return {
      [Op.between]: [
        new Date(`${fechaInicio}T00:00:00`),
        new Date(`${fechaFin}T23:59:59`),
      ],
    };
  }
  if (fechaInicio) return { [Op.gte]: new Date(`${fechaInicio}T00:00:00`) };
  if (fechaFin) return { [Op.lte]: new Date(`${fechaFin}T23:59:59`) };
  return null;
};

exports.buscarVentasAuditoriaPaginadas = async (req, res) => {
  try {
    const {
      fechaInicio,
      fechaFin,
      agenciaId,
      vendedorId,
      modeloId,
      cierreCaja,
      origenId,
      dispositivoId,
      estado,
    } = req.query;
    const pagina = Math.max(Number.parseInt(req.query.pagina, 10) || 1, 1);
    const limite = Math.min(
      Math.max(Number.parseInt(req.query.limite, 10) || 25, 10),
      100,
    );
    const busqueda = String(req.query.busqueda || "").trim().slice(0, 100);
    const nombre = String(req.query.nombre || "").trim().slice(0, 100);
    const cedula = String(req.query.cedula || "").trim().slice(0, 30);
    const telefono = String(req.query.telefono || "").trim().slice(0, 30);

    if (fechaInicio && fechaFin && fechaInicio > fechaFin) {
      return res.status(400).json({
        ok: false,
        message: "fechaInicio no puede ser mayor que fechaFin",
      });
    }

    const whereVenta = {};
    const rangoFecha = construirRangoFechaAuditoria(fechaInicio, fechaFin);
    if (rangoFecha) whereVenta.fecha = rangoFecha;

    const estadoActivo = normalizarEstadoActivo(estado);
    if (estadoActivo !== null) whereVenta.activo = estadoActivo;
    if (origenId && origenId !== "todos") whereVenta.origenId = origenId;

    const whereDetalle = {};
    if (cierreCaja && cierreCaja !== "todos") whereDetalle.cierreCaja = cierreCaja;
    if (modeloId && modeloId !== "todos") whereDetalle.modeloId = modeloId;

    const filtrosCliente = [];
    if (nombre) filtrosCliente.push({ cliente: { [Op.iLike]: `%${nombre}%` } });
    if (cedula) filtrosCliente.push({ cedula: { [Op.iLike]: `%${cedula}%` } });
    if (telefono) {
      filtrosCliente.push({ telefono: { [Op.iLike]: `%${telefono}%` } });
    }
    if (busqueda) {
      filtrosCliente.push({
        [Op.or]: [
            { cliente: { [Op.iLike]: `%${busqueda}%` } },
            { cedula: { [Op.iLike]: `%${busqueda}%` } },
            { telefono: { [Op.iLike]: `%${busqueda}%` } },
        ],
      });
    }
    const whereCliente = filtrosCliente.length
      ? { [Op.and]: filtrosCliente }
      : undefined;

    const { count, rows } = await DetalleVenta.findAndCountAll({
      where: whereDetalle,
      attributes: [
        "id",
        "ventaId",
        "modeloId",
        "precioUnitario",
        "precioVenta",
        "precioVendedor",
        "entrada",
        "margen",
        "costo",
        "alcance",
        "contrato",
        "cierreCaja",
        "formaPagoId",
        "observacionDetalle",
        "referenciaPdf",
        "precioVendedorPdf",
        "entradaPdf",
      ],
      include: [
        {
          model: Venta,
          as: "venta",
          required: true,
          where: whereVenta,
          attributes: [
            "id",
            "usuarioAgenciaId",
            "clienteId",
            "fecha",
            "validada",
            "observacion",
            "comentarioAuditoria",
            "activo",
            "semana",
            "createdAt",
          ],
          include: [
            {
              model: Cliente,
              as: "cliente",
              required: Boolean(whereCliente),
              where: whereCliente,
              attributes: ["id", "cedula", "cliente", "telefono"],
            },
            {
              model: Origen,
              as: "origen",
              attributes: ["id", "nombre"],
            },
            {
              model: UsuarioAgencia,
              as: "usuarioAgencia",
              required:
                (agenciaId && agenciaId !== "todas") ||
                (vendedorId && vendedorId !== "todos"),
              attributes: ["id"],
              include: [
                {
                  model: Usuario,
                  as: "usuario",
                  required: Boolean(vendedorId && vendedorId !== "todos"),
                  where:
                    vendedorId && vendedorId !== "todos"
                      ? { id: vendedorId }
                      : undefined,
                  attributes: ["id", "nombre"],
                },
                {
                  model: Agencia,
                  as: "agencia",
                  required: Boolean(agenciaId && agenciaId !== "todas"),
                  where:
                    agenciaId && agenciaId !== "todas"
                      ? { id: agenciaId }
                      : undefined,
                  attributes: ["id", "nombre"],
                },
              ],
            },
          ],
        },
        { model: Modelo, as: "modelo", attributes: ["id", "nombre"] },
        {
          model: DispositivoMarca,
          as: "dispositivoMarca",
          required: Boolean(dispositivoId && dispositivoId !== "todos"),
          attributes: ["id"],
          include: [
            {
              model: Dispositivo,
              as: "dispositivo",
              required: Boolean(dispositivoId && dispositivoId !== "todos"),
              where:
                dispositivoId && dispositivoId !== "todos"
                  ? { id: dispositivoId }
                  : undefined,
              attributes: ["id", "nombre"],
            },
            { model: Marca, as: "marca", attributes: ["id", "nombre"] },
          ],
        },
        { model: FormaPago, as: "formaPago", attributes: ["id", "nombre"] },
      ],
      order: [
        [{ model: Venta, as: "venta" }, "fecha", "DESC"],
        ["id", "DESC"],
      ],
      limit: limite,
      offset: (pagina - 1) * limite,
    });

    await exports.aplicarPreciosHistoricosAuditoria(
      rows.map((detalle) => ({
        fecha: detalle.venta?.fecha,
        detalleVenta: [detalle],
      })),
    );

    const ventas = rows.flatMap((detalle) => {
      const venta = detalle.venta?.toJSON
        ? detalle.venta.toJSON()
        : { ...(detalle.venta || {}) };
      const detallePlano = detalle.toJSON ? detalle.toJSON() : { ...detalle };
      detallePlano.precioCargaAuditoria = detalle.precioCargaAuditoria;
      delete detallePlano.venta;
      return exports.formatearReporte([{ ...venta, detalleVenta: [detallePlano] }]);
    });
    const total = Number(count) || 0;

    return res.json({
      ok: true,
      ventas,
      paginacion: {
        pagina,
        limite,
        total,
        totalPaginas: Math.max(Math.ceil(total / limite), 1),
      },
    });
  } catch (error) {
    console.error("Error buscando ventas paginadas para auditoria:", error);
    return res.status(500).json({
      ok: false,
      message: "No se pudieron consultar las ventas",
    });
  }
};

exports.obtenerReporteAuditoria = async ({
  fechaInicio,
  fechaFin,
  agenciaId,
  vendedorId,
  modeloId,
  cierreCaja,
  origenId,
  dispositivoId,
  estado,
}) => {
  const whereVenta = {};

  // 🔹 Filtro por fecha
  if (fechaInicio && fechaFin) {
    whereVenta.fecha = {
      [Op.between]: [
        new Date(`${fechaInicio}T00:00:00`),
        new Date(`${fechaFin}T23:59:59`),
      ],
    };
  } else if (fechaInicio) {
    whereVenta.fecha = { [Op.gte]: new Date(`${fechaInicio}T00:00:00`) };
  } else if (fechaFin) {
    whereVenta.fecha = { [Op.lte]: new Date(`${fechaFin}T23:59:59`) };
  }

  const estadoActivo = normalizarEstadoActivo(estado);
  if (estadoActivo !== null) {
    whereVenta.activo = estadoActivo;
  }

  const whereDetalleVenta = {};
  if (cierreCaja && cierreCaja !== "todos") {
    whereDetalleVenta.cierreCaja = cierreCaja;
  }

  if (modeloId && modeloId !== "todos") {
    whereDetalleVenta.modeloId = modeloId;
  }

  const includeUsuarioAgencia = {
    model: UsuarioAgencia,
    as: "usuarioAgencia",
    attributes: ["id"],
    required: !!agenciaId || !!vendedorId, // INNER JOIN si hay filtro
    include: [
      {
        model: Usuario,
        as: "usuario",
        attributes: ["id", "nombre"],
        ...(vendedorId &&
          vendedorId !== "todos" && {
            where: { id: vendedorId },
          }),
      },
      {
        model: Agencia,
        as: "agencia",
        attributes: ["id", "nombre"],
        ...(agenciaId &&
          agenciaId !== "todas" && {
            where: { id: agenciaId },
          }),
      },
    ],
  };

  const ventas = await Venta.findAll({
    where: whereVenta,
    attributes: [
      "id",
      "usuarioAgenciaId",
      "clienteId",
      "fecha",
      "validada",
      "observacion",
      "comentarioAuditoria",
      "activo",
    ],
    order: [["fecha", "ASC"]],
    include: [
      includeUsuarioAgencia,
      {
        model: Cliente,
        as: "cliente",
        attributes: ["cedula", "cliente"],
      },
      {
        model: Origen,
        as: "origen",
        attributes: ["nombre"],
        required: !!origenId && origenId !== "todos",
        ...(origenId &&
          origenId !== "todos" && {
            where: { id: origenId },
          }),
      },
      {
        model: DetalleVenta,
        as: "detalleVenta",
        attributes: [
          "id",
          "modeloId",
          "precioUnitario",
          "precioVenta",
          "precioVendedor",
          "entrada",
          "margen",
          "costo",
          "alcance",
          "contrato",
          "cierreCaja",
          "formaPagoId",
          "observacionDetalle",
          "referenciaPdf",
          "precioVendedorPdf",
          "entradaPdf",
        ],
        ...((Object.keys(whereDetalleVenta).length > 0 ||
          (dispositivoId && dispositivoId !== "todos")) && {
          where: whereDetalleVenta,
          required: true,
        }),
        include: [
          { model: Modelo, as: "modelo", attributes: ["nombre"] },
          {
            model: DispositivoMarca,
            as: "dispositivoMarca",
            attributes: ["id"],
            required: !!dispositivoId && dispositivoId !== "todos",
            include: [
              {
                model: Dispositivo,
                as: "dispositivo",
                attributes: ["nombre"],
                required: !!dispositivoId && dispositivoId !== "todos",
                ...(dispositivoId &&
                  dispositivoId !== "todos" && {
                    where: { id: dispositivoId },
                  }),
              },
              { model: Marca, as: "marca", attributes: ["nombre"] },
            ],
          },
          { model: FormaPago, as: "formaPago", attributes: ["nombre"] },
        ],
      },
      {
        model: VentaObsequio,
        as: "obsequiosVenta",
        attributes: ["id"],
        include: [{ model: Obsequio, as: "obsequio", attributes: ["nombre"] }],
      },
    ],
  });

  await exports.aplicarPreciosHistoricosAuditoria(ventas);
  return ventas;
};

exports.aplicarPreciosHistoricosAuditoria = async (ventas = []) => {
  const detalles = ventas.flatMap((venta) =>
    (venta.detalleVenta || []).map((detalle) => ({ venta, detalle })),
  );
  const modeloIds = [
    ...new Set(
      detalles
        .map(({ detalle }) => Number(detalle.modeloId))
        .filter(Number.isInteger),
    ),
  ];

  if (!modeloIds.length) return ventas;

  const costosHistoricos = await CostoHistorico.findAll({
    where: { modeloId: { [Op.in]: modeloIds } },
    attributes: [
      "id",
      "modeloId",
      "fechaCompra",
      "precioCarga",
      "precioContado",
      "precioTarjetaCredito",
    ],
    order: [
      ["modeloId", "ASC"],
      ["fechaCompra", "DESC"],
      ["id", "DESC"],
    ],
  });

  const historicosPorModelo = new Map();
  costosHistoricos.forEach((historico) => {
    const modeloId = Number(historico.modeloId);
    const historicos = historicosPorModelo.get(modeloId) || [];
    historicos.push(historico);
    historicosPorModelo.set(modeloId, historicos);
  });

  detalles.forEach(({ venta, detalle }) => {
    const historico = seleccionarCostoHistorico(
      historicosPorModelo.get(Number(detalle.modeloId)) || [],
      venta.fecha,
    );
    if (!historico) return;

    const { precio } = seleccionarPrecioCostoHistorico(
      historico,
      detalle.formaPago || { formaPagoId: detalle.formaPagoId },
    );
    if (!Number.isFinite(precio)) return;

    if (typeof detalle.setDataValue === "function") {
      detalle.setDataValue("precioCargaAuditoria", precio);
    }
    detalle.precioCargaAuditoria = precio;
  });

  return ventas;
};

exports.obtenerControlCajaVentasContado = async (req, res) => {
  try {
    const {
      fechaInicio,
      fechaFin,
      agenciaId,
      vendedorId,
      modeloId,
      origenId,
      dispositivoId,
      estado,
    } = req.query;

    if (!fechaInicio || !fechaFin) {
      return res.status(400).json({
        ok: false,
        message: "fechaInicio y fechaFin son obligatorias",
      });
    }

    if (fechaInicio > fechaFin) {
      return res.status(400).json({
        ok: false,
        message: "fechaInicio no puede ser mayor que fechaFin",
      });
    }

    const ventas = await exports.obtenerReporteAuditoria({
      fechaInicio,
      fechaFin,
      agenciaId,
      vendedorId,
      modeloId,
      origenId,
      dispositivoId,
      estado,
    });
    const reporte = exports.formatearReporte(ventas);
    const auditoria = await auditarVentasContadoContraCaja({ ventas: reporte });

    return res.json({ ok: true, ...auditoria });
  } catch (error) {
    console.error("Error auditando ventas al contado contra caja:", error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      message: error.message || "No se pudo auditar las ventas contra caja",
    });
  }
};

exports.obtenerReporte = async ({
  fechaInicio,
  fechaFin,
  agenciaId,
  vendedorId,
  observacion,
}) => {
  /* ===============================
     WHERE VENTA
  =============================== */
  const whereVenta = {
    activo: true,
  };

  // 🔹 Filtro por fecha
  if (fechaInicio && fechaFin) {
    whereVenta.fecha = {
      [Op.between]: [
        new Date(`${fechaInicio}T00:00:00`),
        new Date(`${fechaFin}T23:59:59`),
      ],
    };
  } else if (fechaInicio) {
    whereVenta.fecha = {
      [Op.gte]: new Date(`${fechaInicio}T00:00:00`),
    };
  } else if (fechaFin) {
    whereVenta.fecha = {
      [Op.lte]: new Date(`${fechaFin}T23:59:59`),
    };
  }

  // 🔹 Filtro por observación (búsqueda parcial, compatible con datalist)
  if (observacion && observacion !== "todas") {
    whereVenta.observacion = {
      [Op.iLike]: `%${observacion}%`, // PostgreSQL
    };
  }

  /* ===============================
     INCLUDE USUARIO-AGENCIA
  =============================== */
  const includeUsuarioAgencia = {
    model: UsuarioAgencia,
    as: "usuarioAgencia",
    attributes: ["id"],
    required: !!agenciaId || !!vendedorId,
    include: [
      {
        model: Usuario,
        as: "usuario",
        attributes: ["id", "nombre"],
        ...(vendedorId &&
          vendedorId !== "todos" && {
            where: { id: vendedorId },
          }),
      },
      {
        model: Agencia,
        as: "agencia",
        attributes: ["id", "nombre"],
        ...(agenciaId &&
          agenciaId !== "todas" && {
            where: { id: agenciaId },
          }),
      },
    ],
  };

  /* ===============================
     QUERY FINAL
  =============================== */
  return await Venta.findAll({
    where: whereVenta,
    attributes: [
      "id",
      "fecha",
      "validada",
      "observacion",
      "comentarioAuditoria",
      "activo",
    ],
    order: [["fecha", "ASC"]],
    include: [
      includeUsuarioAgencia,
      {
        model: Cliente,
        as: "cliente",
        attributes: ["cliente"],
      },
      {
        model: Origen,
        as: "origen",
        attributes: ["nombre"],
      },
      {
        model: DetalleVenta,
        as: "detalleVenta",
        attributes: [
          "modeloId",
          "precioUnitario",
          "precioVenta",
          "precioVendedor",
          "entrada",
          "margen",
          "costo" ,
          "alcance",
          "contrato",
          "cierreCaja",
        ],
        include: [
          {
            model: Modelo,
            as: "modelo",
            attributes: ["nombre"],
          },
          {
            model: DispositivoMarca,
            as: "dispositivoMarca",
            attributes: ["id"],
            include: [
              {
                model: Dispositivo,
                as: "dispositivo",
                attributes: ["nombre"],
              },
              {
                model: Marca,
                as: "marca",
                attributes: ["nombre"],
              },
            ],
          },
          {
            model: FormaPago,
            as: "formaPago",
            attributes: ["nombre"],
          },
        ],
      },
      {
        model: VentaObsequio,
        as: "obsequiosVenta",
        attributes: ["id"],
        include: [
          {
            model: Obsequio,
            as: "obsequio",
            attributes: ["nombre"],
          },
        ],
      },
    ],
  });
};

exports.obtenerCostosHistoricosPorTipoModelo = async (
  ventas = [],
  fechaHasta = null,
) => {
  const modelosPorClave = new Map();

  ventas.forEach((venta) => {
    const modeloId = Number(venta.modeloId);
    const tipo = String(venta.tipo || "").trim();
    const modelo = String(venta.modelo || "").trim();

    if (!Number.isInteger(modeloId) || !tipo || !modelo) return;
    modelosPorClave.set(`${tipo}||${modelo}`, modeloId);
  });

  const modeloIds = [...new Set(modelosPorClave.values())];
  if (!modeloIds.length) return {};

  const costosHistoricos = await CostoHistorico.findAll({
    where: {
      modeloId: { [Op.in]: modeloIds },
      ...(fechaHasta && { fechaCompra: { [Op.lte]: fechaHasta } }),
    },
    attributes: ["id", "modeloId", "fechaCompra", "precioCarga", "costo"],
    order: [
      ["modeloId", "ASC"],
      ["fechaCompra", "DESC"],
      ["id", "DESC"],
    ],
    raw: true,
  });

  const costosPorModelo = new Map();
  costosHistoricos.forEach((costoHistorico) => {
    const modeloId = Number(costoHistorico.modeloId);
    const costos = costosPorModelo.get(modeloId) || [];
    costos.push(costoHistorico);
    costosPorModelo.set(modeloId, costos);
  });

  return Object.fromEntries(
    [...modelosPorClave.entries()].map(([clave, modeloId]) => {
      const historico = seleccionarCostoHistorico(
        costosPorModelo.get(modeloId) || [],
        fechaHasta,
      );

      const indicadores = historico
        ? calcularIndicadoresCostoHistorico(
            historico.precioCarga,
            historico.costo,
          )
        : {};

      return [
        clave,
        historico
          ? {
              costo: historico.costo,
              margenPorcentual: indicadores.margenPorcentual,
              utilidadSobreCosto: indicadores.utilidadSobreCosto,
              rentabilidad: indicadores.rentabilidad,
            }
          : null,
      ];
    }),
  );
};

exports.obtenerReporteGerencia = async ({
  fechaInicio,
  fechaFin,
  agenciaId,
  vendedorId,
  marcaId,
  modeloId,
  cierreCaja,
  observacion,
}) => {
  const whereVenta = {
    activo: true,
  };

  if (fechaInicio && fechaFin) {
    whereVenta.fecha = {
      [Op.between]: [
        new Date(`${fechaInicio}T00:00:00`),
        new Date(`${fechaFin}T23:59:59`),
      ],
    };
  } else if (fechaInicio) {
    whereVenta.fecha = { [Op.gte]: new Date(`${fechaInicio}T00:00:00`) };
  } else if (fechaFin) {
    whereVenta.fecha = { [Op.lte]: new Date(`${fechaFin}T23:59:59`) };
  }

  if (observacion && observacion !== "todas") {
    whereVenta.observacion = {
      [Op.iLike]: `%${observacion}%`,
    };
  }

  const whereDetalleVenta = {};

  if (cierreCaja && cierreCaja !== "todos") {
    whereDetalleVenta.cierreCaja = cierreCaja;
  }

  const agenciasIds = normalizarIds(agenciaId);
  const vendedoresIds = normalizarIds(vendedorId);
  const marcasIds = normalizarIds(marcaId);
  const modelosIds = normalizarIds(modeloId);

  if (modelosIds) {
    whereDetalleVenta.modeloId = { [Op.in]: modelosIds };
  }

  const includeUsuarioAgencia = {
    model: UsuarioAgencia,
    as: "usuarioAgencia",
    attributes: ["id"],
    required: !!agenciasIds || !!vendedoresIds,
    include: [
      {
        model: Usuario,
        as: "usuario",
        attributes: ["id", "nombre"],
        ...(vendedoresIds && {
          where: {
            id: {
              [Op.in]: vendedoresIds,
            },
          },
        }),
      },
      {
        model: Agencia,
        as: "agencia",
        attributes: ["id", "nombre"],
        ...(agenciasIds && {
          where: {
            id: {
              [Op.in]: agenciasIds,
            },
          },
        }),
      },
    ],
  };

  return await Venta.findAll({
    where: whereVenta,
    attributes: [
      "id",
      "fecha",
      "validada",
      "observacion",
      "comentarioAuditoria",
      "activo",
      "semana",
      "createdAt",
    ],
    order: [["fecha", "ASC"]],
    include: [
      includeUsuarioAgencia,
      {
        model: Cliente,
        as: "cliente",
        attributes: ["cliente"],
      },
      {
        model: Origen,
        as: "origen",
        attributes: ["nombre"],
      },
      {
        model: DetalleVenta,
        as: "detalleVenta",
        attributes: [
          "modeloId",
          "precioUnitario",
          "precioVenta",
          "precioVendedor",
          "entrada",
          "alcance",
          "contrato",
          "cierreCaja",
          "margen",
          "costo",
        ],
        ...(Object.keys(whereDetalleVenta).length > 0 || marcasIds ? {
          where: whereDetalleVenta,
          required: true,
        } : {}),
        include: [
          { model: Modelo, as: "modelo", attributes: ["id", "nombre"] },
          {
            model: DispositivoMarca,
            as: "dispositivoMarca",
            attributes: ["id"],
            required: Boolean(marcasIds),
            include: [
              { model: Dispositivo, as: "dispositivo", attributes: ["nombre"] },
              {
                model: Marca,
                as: "marca",
                attributes: ["id", "nombre"],
                required: Boolean(marcasIds),
                ...(marcasIds && { where: { id: { [Op.in]: marcasIds } } }),
              },
            ],
          },
          { model: FormaPago, as: "formaPago", attributes: ["nombre"] },
        ],
      },
      {
        model: VentaObsequio,
        as: "obsequiosVenta",
        attributes: ["id"],
        include: [{ model: Obsequio, as: "obsequio", attributes: ["nombre"] }],
      },
    ],
  });
};

const normalizarIds = (valor) => {
  if (!valor || valor === "todas" || valor === "todos") return null;

  if (Array.isArray(valor)) {
    return valor.map(Number).filter(Boolean);
  }

  return String(valor)
    .split(",")
    .map(Number)
    .filter(Boolean);
};

const getCierreCajaDesdeDetalle = (detalle) => {
  const formaPagoCredito = esFormaPagoCredito({
    formaPagoId: detalle.formaPagoId,
    formaPago: detalle.formaPago?.nombre,
  });

  if (!formaPagoCredito) return "CONTADO";

  const dispositivoId = Number(detalle.dispositivoMarca?.dispositivo?.id);
  if (dispositivoId === 1) return "CREDITV";
  if (dispositivoId === 2) return "UPHONE";

  return "CONTADO";
};

exports.obtenerReporteEntregasAuditoria = async ({
  fechaInicio,
  fechaFin,
  agenciaId,
  vendedorId,
  modeloId,
  cierreCaja,
  dispositivoId,
  estado,
}) => {
  const whereEntrega = {};

  if (fechaInicio && fechaFin) {
    whereEntrega.fecha = { [Op.between]: [fechaInicio, fechaFin] };
  } else if (fechaInicio) {
    whereEntrega.fecha = { [Op.gte]: fechaInicio };
  } else if (fechaFin) {
    whereEntrega.fecha = { [Op.lte]: fechaFin };
  }

  const estadoActivo = normalizarEstadoActivo(estado);
  if (estadoActivo !== null) {
    whereEntrega.activo = estadoActivo;
  } else if (estado && estado !== "todos") {
    whereEntrega.estado = { [Op.iLike]: estado };
  }

  const whereDetalleEntrega = {};
  if (modeloId && modeloId !== "todos") {
    whereDetalleEntrega.modeloId = modeloId;
  }

  const includeUsuarioAgencia = {
    model: UsuarioAgencia,
    as: "usuarioAgencia",
    attributes: ["id"],
    required: !!agenciaId || !!vendedorId,
    include: [
      {
        model: Usuario,
        as: "usuario",
        attributes: ["id", "nombre"],
        ...(vendedorId &&
          vendedorId !== "todos" && {
            where: { id: vendedorId },
          }),
      },
      {
        model: Agencia,
        as: "agencia",
        attributes: ["id", "nombre"],
        ...(agenciaId &&
          agenciaId !== "todas" && {
            where: { id: agenciaId },
          }),
      },
    ],
  };

  const entregas = await Entrega.findAll({
    where: whereEntrega,
    attributes: ["id", "fecha", "estado", "activo"],
    order: [["fecha", "ASC"], ["id", "ASC"]],
    include: [
      includeUsuarioAgencia,
      {
        model: Cliente,
        as: "cliente",
        attributes: ["cedula", "cliente"],
      },
      {
        model: DetalleEntrega,
        as: "detalleEntregas",
        attributes: [
          "id",
          "modeloId",
          "precioVendedor",
          "formaPagoId",
          "entrada",
          "alcance",
          "ubicacion",
        ],
        required:
          Object.keys(whereDetalleEntrega).length > 0 ||
          (dispositivoId && dispositivoId !== "todos"),
        ...(Object.keys(whereDetalleEntrega).length > 0 && {
          where: whereDetalleEntrega,
        }),
        include: [
          { model: Modelo, as: "modelo", attributes: ["id", "nombre"] },
          {
            model: DispositivoMarca,
            as: "dispositivoMarca",
            attributes: ["id"],
            required: !!dispositivoId && dispositivoId !== "todos",
            include: [
              {
                model: Dispositivo,
                as: "dispositivo",
                attributes: ["id", "nombre"],
                required: !!dispositivoId && dispositivoId !== "todos",
                ...(dispositivoId &&
                  dispositivoId !== "todos" && {
                    where: { id: dispositivoId },
                  }),
              },
              { model: Marca, as: "marca", attributes: ["id", "nombre"] },
            ],
          },
          { model: FormaPago, as: "formaPago", attributes: ["id", "nombre"] },
        ],
      },
    ],
  });

  const reporte = exports.formatearReporteEntregas(entregas);

  return cierreCaja && cierreCaja !== "todos"
    ? reporte.filter((fila) => fila.cierreCaja === cierreCaja)
    : reporte;
};

exports.formatearReporteEntregas = (entregas = []) => {
  const filas = [];

  entregas.forEach((entrega) => {
    (entrega.detalleEntregas || []).forEach((detalle) => {
      filas.push({
        id: entrega.id,
        detalleEntregaId: detalle.id,
        fecha: normalizarFecha(entrega.fecha),
        cedula: entrega.cliente?.cedula || "",
        cliente: entrega.cliente?.cliente || "",
        agencia: entrega.usuarioAgencia?.agencia?.nombre || "",
        vendedor: entrega.usuarioAgencia?.usuario?.nombre || "",
        dispositivo: detalle.dispositivoMarca?.dispositivo?.nombre || "",
        marca: detalle.dispositivoMarca?.marca?.nombre || "",
        modeloId: detalle.modeloId || null,
        modelo: detalle.modelo?.nombre || "",
        precioVendedor: detalle.precioVendedor || "",
        formaPago: detalle.formaPago?.nombre || "",
        formaPagoId: detalle.formaPagoId || null,
        entrada: detalle.entrada || "0",
        alcance: detalle.alcance || "0",
        ubicacion: detalle.ubicacion || "",
        activo: entrega.activo,
        estado: entrega.estado || "",
        cierreCaja: getCierreCajaDesdeDetalle(detalle),
      });
    });
  });

  return filas;
};

exports.desactivarEntregaAuditoria = async (req, res) => {
  const { id } = req.params;

  try {
    const entrega = await Entrega.findByPk(id);

    if (!entrega) {
      return res.status(404).json({
        ok: false,
        message: "Entrega no encontrada",
      });
    }

    await entrega.update({
      activo: false,
      estado: "Eliminado",
    });

    return res.json({
      ok: true,
      message: "Entrega desactivada correctamente",
      entrega: {
        id: entrega.id,
        activo: entrega.activo,
        estado: entrega.estado,
      },
    });
  } catch (error) {
    console.error("Error desactivando entrega desde auditoria:", error);
    return res.status(500).json({
      ok: false,
      message: error.message || "No se pudo desactivar la entrega",
    });
  }
};

exports.activarEntregaAuditoria = async (req, res) => {
  const { id } = req.params;
  const estadoSolicitado = String(req.body?.estado || "").trim();

  try {
    const entrega = await Entrega.findByPk(id);

    if (!entrega) {
      return res.status(404).json({
        ok: false,
        message: "Entrega no encontrada",
      });
    }

    const estadoActual = String(entrega.estado || "").trim();
    const estadoRestaurado =
      estadoSolicitado ||
      (!estadoActual || estadoActual.toLowerCase() === "eliminado"
        ? "Pendiente"
        : estadoActual);

    await entrega.update({
      activo: true,
      estado: estadoRestaurado,
    });

    return res.json({
      ok: true,
      message: "Entrega activada correctamente",
      entrega: {
        id: entrega.id,
        activo: entrega.activo,
        estado: entrega.estado,
      },
    });
  } catch (error) {
    console.error("Error activando entrega desde auditoria:", error);
    return res.status(500).json({
      ok: false,
      message: error.message || "No se pudo activar la entrega",
    });
  }
};

const crearResumenEstadoEntregaVendedor = (vendedor) => ({
  vendedor,
  total: 0,
  entregado: 0,
  pendiente: 0,
  noEntregado: 0,
  transito: 0,
});

const getClaveEstadoEntregaDashboard = (estado) => {
  const valor = normalizarTexto(estado);

  if (["entrega", "entregado", "entregada"].includes(valor)) {
    return "entregado";
  }

  if (valor === "pendiente") return "pendiente";

  if (["no entregado", "no entregada"].includes(valor)) {
    return "noEntregado";
  }

  return "transito";
};

exports.obtenerEntregasPorVendedorDashboard = async ({
  fechaInicio,
  fechaFin,
  agenciaId,
  vendedorId,
  marcaId,
  modeloId,
}) => {
  const whereEntrega = {
    activo: true,
  };

  if (fechaInicio && fechaFin) {
    whereEntrega.fecha = {
      [Op.between]: [fechaInicio, fechaFin],
    };
  } else if (fechaInicio) {
    whereEntrega.fecha = { [Op.gte]: fechaInicio };
  } else if (fechaFin) {
    whereEntrega.fecha = { [Op.lte]: fechaFin };
  }

  const agenciasIds = normalizarIds(agenciaId);
  const vendedoresIds = normalizarIds(vendedorId);
  const marcasIds = normalizarIds(marcaId);
  const modelosIds = normalizarIds(modeloId);

  const entregas = await Entrega.findAll({
    where: whereEntrega,
    attributes: ["id", "estado", "FechaHoraLlamada", "fotoFechaLlamada"],
    include: [
      {
        model: UsuarioAgencia,
        as: "usuarioAgencia",
        attributes: ["id"],
        required: true,
        include: [
          {
            model: Usuario,
            as: "usuario",
            attributes: ["id", "nombre"],
            required: true,
            ...(vendedoresIds && {
              where: {
                id: {
                  [Op.in]: vendedoresIds,
                },
              },
            }),
          },
          {
            model: Agencia,
            as: "agencia",
            attributes: ["id", "nombre"],
            required: true,
            ...(agenciasIds && {
              where: {
                id: {
                  [Op.in]: agenciasIds,
                },
              },
            }),
          },
        ],
      },
      ...((marcasIds || modelosIds) ? [{
        model: DetalleEntrega,
        as: "detalleEntregas",
        attributes: ["id"],
        required: true,
        ...(modelosIds && { where: { modeloId: { [Op.in]: modelosIds } } }),
        include: [{
          model: DispositivoMarca,
          as: "dispositivoMarca",
          attributes: ["id"],
          required: Boolean(marcasIds),
          include: [{
            model: Marca,
            as: "marca",
            attributes: ["id"],
            required: Boolean(marcasIds),
            ...(marcasIds && { where: { id: { [Op.in]: marcasIds } } }),
          }],
        }],
      }] : []),
    ],
  });

  const resumen = entregas.reduce((acc, entrega) => {
    const vendedor = entrega.usuarioAgencia?.usuario?.nombre || "Sin vendedor";

    if (!acc[vendedor]) {
      acc[vendedor] = crearResumenEstadoEntregaVendedor(vendedor);
    }

    const claveEstado = getClaveEstadoEntregaDashboard(entrega.estado);
    acc[vendedor].total += 1;
    acc[vendedor][claveEstado] += 1;

    return acc;
  }, {});

  const porEstado = Object.values(resumen).sort((a, b) => b.total - a.total);
  const totales = porEstado.reduce((acc, item) => {
    acc[item.vendedor] = item.total;
    return acc;
  }, {});
  const procesosCompletos = entregas.reduce(
    (total, entrega) =>
      total + (esProcesoCompletoRegistrado(entrega) ? 1 : 0),
    0,
  );

  return {
    totales,
    porEstado,
    procesosCompletos,
  };
};

const formateadorHoraEcuador = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Guayaquil",
  hour: "2-digit",
  hourCycle: "h23",
});

const obtenerCantidadDiasRango = (fechaInicio, fechaFin) => {
  if (!fechaInicio || !fechaFin) return 1;

  const inicio = Date.parse(`${fechaInicio}T00:00:00Z`);
  const fin = Date.parse(`${fechaFin}T00:00:00Z`);
  if (!Number.isFinite(inicio) || !Number.isFinite(fin) || fin < inicio) return 1;

  return Math.floor((fin - inicio) / 86400000) + 1;
};

exports.obtenerEntregasPorHoraCreacionDashboard = async ({
  fechaInicio,
  fechaFin,
  agenciaId,
  vendedorId,
  marcaId,
  modeloId,
}) => {
  const whereEntrega = { activo: true };

  if (fechaInicio && fechaFin) {
    whereEntrega.createdAt = {
      [Op.between]: [
        new Date(`${fechaInicio}T00:00:00-05:00`),
        new Date(`${fechaFin}T23:59:59.999-05:00`),
      ],
    };
  } else if (fechaInicio) {
    whereEntrega.createdAt = {
      [Op.gte]: new Date(`${fechaInicio}T00:00:00-05:00`),
    };
  } else if (fechaFin) {
    whereEntrega.createdAt = {
      [Op.lte]: new Date(`${fechaFin}T23:59:59.999-05:00`),
    };
  }

  const agenciasIds = normalizarIds(agenciaId);
  const vendedoresIds = normalizarIds(vendedorId);
  const marcasIds = normalizarIds(marcaId);
  const modelosIds = normalizarIds(modeloId);
  const entregas = await Entrega.findAll({
    where: whereEntrega,
    attributes: ["id", "createdAt"],
    include: [
      {
        model: UsuarioAgencia,
        as: "usuarioAgencia",
        attributes: ["id"],
        required: true,
        include: [
          {
            model: Usuario,
            as: "usuario",
            attributes: ["id"],
            required: true,
            ...(vendedoresIds && {
              where: { id: { [Op.in]: vendedoresIds } },
            }),
          },
          {
            model: Agencia,
            as: "agencia",
            attributes: ["id"],
            required: true,
            ...(agenciasIds && {
              where: { id: { [Op.in]: agenciasIds } },
            }),
          },
        ],
      },
      ...((marcasIds || modelosIds) ? [{
        model: DetalleEntrega,
        as: "detalleEntregas",
        attributes: ["id"],
        required: true,
        ...(modelosIds && { where: { modeloId: { [Op.in]: modelosIds } } }),
        include: [{
          model: DispositivoMarca,
          as: "dispositivoMarca",
          attributes: ["id"],
          required: Boolean(marcasIds),
          include: [{
            model: Marca,
            as: "marca",
            attributes: ["id"],
            required: Boolean(marcasIds),
            ...(marcasIds && { where: { id: { [Op.in]: marcasIds } } }),
          }],
        }],
      }] : []),
    ],
  });

  const cantidades = Array.from({ length: 24 }, () => 0);
  entregas.forEach((entrega) => {
    if (!entrega.createdAt) return;

    const hora = Number(formateadorHoraEcuador.format(new Date(entrega.createdAt)));
    if (Number.isInteger(hora) && hora >= 0 && hora <= 23) cantidades[hora] += 1;
  });

  const diasRango = obtenerCantidadDiasRango(fechaInicio, fechaFin);

  return cantidades.map((cantidad, hora) => ({
    hora: `${String(hora).padStart(2, "0")}:00`,
    cantidad,
    promedioDiario: Number((cantidad / diasRango).toFixed(2)),
  }));
};

const normalizarEstadoActivo = (estado) => {
  if (!estado || estado === "todos") return null;

  const valor = String(estado).toLowerCase();

  if (["activo", "activa", "true", "1"].includes(valor)) return true;
  if (["desactivada", "desactivado", "inactivo", "inactiva", "false", "0"].includes(valor)) {
    return false;
  }

  return null;
};

const normalizarTexto = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const esFormaPagoCredito = (fila) =>
  Number(fila.formaPagoId) === 1 || normalizarTexto(fila.formaPago).includes("credito");

const esDispositivoDelTipoPdf = (fila, tipo) => {
  const dispositivo = normalizarTexto(fila.tipo);

  if (tipo === "TV") {
    return (
      dispositivo === "tv" ||
      dispositivo.includes("televisor") ||
      dispositivo.includes("television")
    );
  }

  if (tipo === "CELULAR") {
    return (
      dispositivo.includes("celular") ||
      dispositivo.includes("telefono") ||
      dispositivo.includes("smartphone")
    );
  }

  return true;
};

const contarDispositivosCreditoRve = ({ tipo, ventas }) =>
  exports
    .formatearReporte(ventas)
    .filter((fila) => esFormaPagoCredito(fila) && esDispositivoDelTipoPdf(fila, tipo))
    .length;

exports.contarDispositivosCreditoRve = contarDispositivosCreditoRve;

const normalizarCodigoPdf = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

const normalizarContrato = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();

const toNumero = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(String(value).replace(",", "."));
  return Number.isFinite(number) ? Number(number.toFixed(2)) : null;
};

const esRolAdministrador = (rol) => {
  const nombre = normalizarTexto(rol?.nombre || rol);
  return nombre === "admin" || nombre === "administrador";
};

const obtenerRolesUsuario = (usuario) => {
  const roles = [];

  if (usuario?.rol) roles.push(usuario.rol);
  if (Array.isArray(usuario?.roles)) roles.push(...usuario.roles);

  return roles;
};

const obtenerAdministradoresActivos = async () => {
  const usuarios = await Usuario.findAll({
    where: { activo: true },
    attributes: ["id", "nombre", "email", "rolId"],
    include: [
      {
        model: Rol,
        as: "rol",
        attributes: ["id", "nombre"],
        required: false,
      },
      {
        model: Rol,
        as: "roles",
        attributes: ["id", "nombre"],
        through: {
          attributes: [],
          where: { activo: true },
        },
        required: false,
      },
    ],
  });

  return usuarios.filter((usuario) =>
    obtenerRolesUsuario(usuario).some(esRolAdministrador),
  );
};

const obtenerDiferenciaPrecioVenta = (fila) => {
  if (!fila || fila.activo === false) return null;

  const precioVenta = toNumero(fila.precioVenta);
  const precioVendedor = toNumero(fila.precioVendedor);

  if (precioVenta === null || precioVendedor === null) return null;

  const diferencia = Number((precioVenta - precioVendedor).toFixed(2));

  if (Math.abs(diferencia) < 0.01) return null;

  return { precioVenta, precioVendedor, diferencia };
};

const obtenerDiferenciaPrecioAuditoria = (fila) => {
  if (!fila) return null;

  const precioVenta = toNumero(fila.precioVenta);
  const precioVendedor = toNumero(fila.precioVendedor);

  if (precioVenta === null || precioVendedor === null) return null;

  const diferencia = Number((precioVenta - precioVendedor).toFixed(2));

  if (Math.abs(diferencia) < 0.01) return null;

  return { precioVenta, precioVendedor, diferencia };
};

const construirObservacionDiferenciaPrecioAuditoria = (fila) => {
  const precios = obtenerDiferenciaPrecioAuditoria(fila);

  if (!precios) return null;

  return `DIFERENCIA_PRECIO_CARGA_VENDEDOR CARGA:${precios.precioVenta} VENDEDOR:${precios.precioVendedor} DIFERENCIA:${precios.diferencia}`;
};

const agregarObservacionDiferenciaPrecioAuditoria = (fila) => {
  const observacionDiferencia = construirObservacionDiferenciaPrecioAuditoria(fila);

  if (!observacionDiferencia) return fila;

  const observacionActual = String(fila?.observacionError || "").trim();

  if (
    observacionActual
      .toUpperCase()
      .includes("DIFERENCIA_PRECIO_CARGA_VENDEDOR")
  ) {
    return fila;
  }

  return {
    ...fila,
    observacionError:
      !observacionActual || observacionActual.toUpperCase() === "OK"
        ? observacionDiferencia
        : `${observacionActual}; ${observacionDiferencia}`,
  };
};

const agruparDiferenciasPrecioPorVendedor = (filas = []) => {
  const grupos = new Map();

  filas.forEach((fila) => {
    const precios = obtenerDiferenciaPrecioVenta(fila);

    if (!precios) return;

    const vendedor = String(fila.vendedor || "Sin vendedor").trim() || "Sin vendedor";

    if (!grupos.has(vendedor)) {
      grupos.set(vendedor, {
        vendedor,
        filas: [],
      });
    }

    grupos.get(vendedor).filas.push({
      id: fila.id,
      detalleVentaId: fila.detalleVentaId,
      contrato: fila.contrato,
      cliente: fila.nombre,
      modelo: fila.modelo,
      fecha: fila.fecha,
      ...precios,
    });
  });

  return [...grupos.values()];
};

const esFilaConIncidenciaAuditoriaPdf = (fila) => {
  const observacion = String(fila?.observacionError || "").trim().toUpperCase();

  return Boolean(
    (observacion && observacion !== "OK") || obtenerDiferenciaPrecioAuditoria(fila),
  );
};

exports.esFilaConIncidenciaAuditoriaPdf = esFilaConIncidenciaAuditoriaPdf;

const construirDescripcionDiferenciaPrecio = (grupo) => {
  const detalles = grupo.filas.slice(0, 8).map((fila) => {
    let referencia = "Venta sin identificador";

    if (fila.detalleVentaId || fila.id) {
      referencia = [
        fila.contrato ? `Contrato ${fila.contrato}` : "",
        `Venta ${fila.id || "s/n"} / Detalle ${fila.detalleVentaId || "s/n"}`,
      ]
        .filter(Boolean)
        .join(" / ");
    } else if (fila.contrato) {
      referencia = `Contrato ${fila.contrato}`;
    }

    return [
      `- ${referencia}`,
      fila.fecha ? `fecha ${fila.fecha}` : "",
      fila.cliente ? `cliente ${fila.cliente}` : "",
      fila.modelo ? `modelo ${fila.modelo}` : "",
      `precio carga $${fila.precioVenta}`,
      `precio vendedor $${fila.precioVendedor}`,
      `diferencia $${fila.diferencia}`,
    ]
      .filter(Boolean)
      .join(" | ");
  });

  const pendientes = grupo.filas.length - detalles.length;
  const extra = pendientes > 0 ? [`... y ${pendientes} venta(s) mas.`] : [];

  return [
    `Se detectaron ${grupo.filas.length} venta(s) con diferencia entre precio de carga y precio del vendedor.`,
    `Vendedor: ${grupo.vendedor}`,
    "",
    ...detalles,
    ...extra,
  ].join("\n");
};

const getReferenciaDiferenciaPrecio = (fila = {}) => {
  if (fila.detalleVentaId) return `Detalle ${fila.detalleVentaId}`;
  if (fila.id) return `Venta ${fila.id}`;
  if (fila.contrato) return `Contrato ${fila.contrato}`;
  return null;
};

const crearTareaDiferenciaPrecio = async ({ admin, grupo, creadorId }) => {
  const inicioDia = new Date();
  inicioDia.setHours(0, 0, 0, 0);

  const title = `Revisar venta del vendedor ${grupo.vendedor}`;
  const referenciaUnica =
    grupo.filas.length === 1 ? getReferenciaDiferenciaPrecio(grupo.filas[0]) : null;
  const descripcion = construirDescripcionDiferenciaPrecio(grupo);
  const tareaExistente = referenciaUnica
    ? await Task.findOne({
        where: {
          assignedTo: admin.id,
          title,
          description: {
            [Op.iLike]: `%${referenciaUnica}%`,
          },
          createdAt: {
            [Op.gte]: inicioDia,
          },
        },
      })
    : await Task.findOne({
        where: {
          assignedTo: admin.id,
          title,
          createdAt: {
            [Op.gte]: inicioDia,
          },
        },
      });

  if (tareaExistente) return tareaExistente;

  const task = await Task.create({
    title,
    description: descripcion,
    assignedTo: admin.id,
    createdBy: creadorId,
    priority: "alta",
    status: "pendiente",
  });

  const fullTask = await Task.findByPk(task.id, {
    include: [
      {
        model: Usuario,
        as: "creator",
        attributes: ["id", "nombre", "email"],
      },
      {
        model: Usuario,
        as: "assignee",
        attributes: ["id", "nombre", "email"],
      },
    ],
  });

  return fullTask || task;
};

exports.notificarDiferenciasPrecioAuditoria = async (contexto, filas = []) => {
  try {
    const grupos = agruparDiferenciasPrecioPorVendedor(filas);

    if (!grupos.length) return [];

    const administradores = await obtenerAdministradoresActivos();

    if (!administradores.length) return [];

    const usuarioId = contexto?.usuarioId ?? contexto?.user?.id;
    const creadorId = usuarioId || administradores[0].id;
    const tareas = [];

    for (const admin of administradores) {
      for (const grupo of grupos) {
        const tarea = await crearTareaDiferenciaPrecio({
          admin,
          grupo,
          creadorId,
        });
        tareas.push(tarea);
      }
    }

    return tareas;
  } catch (error) {
    console.error("Error notificando diferencias de precio en auditoria:", error);
    return [];
  }
};

const toNumeroRequerido = (value, fallback, fieldName) => {
  const valueToParse = value === undefined ? fallback : value;
  const number = toNumero(valueToParse);

  if (number === null) {
    throw new Error(`${fieldName} no es valido`);
  }

  return number;
};

const normalizarFecha = (value) => {
  if (!value) return "";
  const raw = String(value).trim();

  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const numericDate = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+.*)?$/);
  if (numericDate) {
    const first = Number(numericDate[1]);
    const second = Number(numericDate[2]);
    const year = numericDate[3].length === 2 ? `20${numericDate[3]}` : numericDate[3];
    const isDayFirst = first > 12 && second <= 12;
    const monthNumber = isDayFirst ? second : first;
    const dayNumber = isDayFirst ? first : second;

    if (monthNumber >= 1 && monthNumber <= 12 && dayNumber >= 1 && dayNumber <= 31) {
      const day = String(dayNumber).padStart(2, "0");
      const month = String(monthNumber).padStart(2, "0");
      return `${year}-${month}-${day}`;
    }
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const day = String(parsed.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  return raw;
};

const levenshtein = (left, right) => {
  const a = normalizarTexto(left);
  const b = normalizarTexto(right);

  if (!a && !b) return 0;
  if (!a || !b) return Math.max(a.length, b.length);

  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }

  return matrix[a.length][b.length];
};

const conectoresNombre = new Set([
  "de",
  "del",
  "la",
  "las",
  "los",
  "el",
  "y",
]);

const tokenizarTexto = (value, { ignorarConectores = false } = {}) =>
  normalizarTexto(value)
    .split(" ")
    .filter((token) => token && (!ignorarConectores || !conectoresNombre.has(token)));

const normalizarTextoOrdenado = (value, options) =>
  tokenizarTexto(value, options).sort().join(" ");

const similitudPorTokens = (left, right, options) => {
  const tokensA = new Set(tokenizarTexto(left, options));
  const tokensB = new Set(tokenizarTexto(right, options));

  if (!tokensA.size && !tokensB.size) return 0;

  let interseccion = 0;
  tokensA.forEach((token) => {
    if (tokensB.has(token)) interseccion += 1;
  });

  const totalUnico = new Set([...tokensA, ...tokensB]).size;
  return Math.round((interseccion / totalUnico) * 100);
};

const similitudPorNombreIncompleto = (left, right, options) => {
  const tokensA = new Set(tokenizarTexto(left, options));
  const tokensB = new Set(tokenizarTexto(right, options));
  const minimoTokens = Math.min(tokensA.size, tokensB.size);

  if (minimoTokens < 2) return 0;

  let interseccion = 0;
  tokensA.forEach((token) => {
    if (tokensB.has(token)) interseccion += 1;
  });

  const faltantes = Math.max(tokensA.size, tokensB.size) - interseccion;
  return faltantes <= 1 && interseccion === minimoTokens ? 100 : 0;
};

const similitudTexto = (left, right) => {
  const a = normalizarTexto(left);
  const b = normalizarTexto(right);
  const maxLength = Math.max(a.length, b.length);

  if (!maxLength) return 0;

  const similitudOriginal = Math.round((1 - levenshtein(a, b) / maxLength) * 100);
  const aOrdenado = normalizarTextoOrdenado(left);
  const bOrdenado = normalizarTextoOrdenado(right);
  const aOrdenadoSinConectores = normalizarTextoOrdenado(left, {
    ignorarConectores: true,
  });
  const bOrdenadoSinConectores = normalizarTextoOrdenado(right, {
    ignorarConectores: true,
  });
  const maxLengthOrdenado = Math.max(aOrdenado.length, bOrdenado.length);
  const maxLengthOrdenadoSinConectores = Math.max(
    aOrdenadoSinConectores.length,
    bOrdenadoSinConectores.length,
  );
  const similitudOrdenada = maxLengthOrdenado
    ? Math.round((1 - levenshtein(aOrdenado, bOrdenado) / maxLengthOrdenado) * 100)
    : 0;
  const similitudOrdenadaSinConectores = maxLengthOrdenadoSinConectores
    ? Math.round(
        (1 -
          levenshtein(aOrdenadoSinConectores, bOrdenadoSinConectores) /
            maxLengthOrdenadoSinConectores) *
          100,
      )
    : 0;

  return Math.max(
    similitudOriginal,
    similitudOrdenada,
    similitudOrdenadaSinConectores,
    similitudPorTokens(left, right),
    similitudPorTokens(left, right, { ignorarConectores: true }),
    similitudPorNombreIncompleto(left, right),
    similitudPorNombreIncompleto(left, right, { ignorarConectores: true }),
  );
};

const getModeloMapeado = async ({ tipo, codigoPdf }) => {
  const codigoNormalizado = normalizarCodigoPdf(codigoPdf);
  const ModeloMapeo = tipo === "TV" ? ConciliacionModeloTv : ConciliacionModeloCelular;

  if (!codigoNormalizado) return null;

  return ModeloMapeo.findOne({
    where: {
      codigoNormalizado,
      estado: "MAPEADO",
    },
  });
};

const getValorVentasPdf = (record) => {
  const detectado =
    record.valor_ventas_detectado === true ||
    record.precio_vendedor_detectado === true;

  if (!detectado) return null;

  return toNumero(record.valor_ventas ?? record.precio_vendedor ?? record.precio);
};

const getReferenciaRecordPdf = ({ tipo, record }) =>
  tipo === "TV" ? record.codigo_pdf || "" : record.imei || "";

const getNombreModeloPdf = ({ record, mapeo, codigoPdf }) =>
  mapeo?.modeloRveNombre || record.modelo_normalizado || codigoPdf || "-";

const flattenVentasAuditoria = (ventas) => {
  const filas = [];

  ventas.forEach((venta) => {
    venta.detalleVenta?.forEach((detalle) => {
      filas.push({
        venta,
        detalle,
        id: venta.id,
        usuarioAgenciaId: venta.usuarioAgenciaId || venta.usuarioAgencia?.id || null,
        usuarioId: venta.usuarioAgencia?.usuario?.id || null,
        agenciaId: venta.usuarioAgencia?.agencia?.id || null,
        detalleVentaId: detalle.id,
        modeloId: detalle.modeloId,
        fecha: normalizarFecha(venta.fecha),
        cliente: venta.cliente?.cliente || "",
        tipo: detalle.dispositivoMarca?.dispositivo?.nombre || "",
        modelo: detalle.modelo?.nombre || "",
        contrato: detalle.contrato || "",
        referenciaPdf: detalle.referenciaPdf || "",
        precioVendedorPdf: toNumero(detalle.precioVendedorPdf),
        entradaPdf: toNumero(detalle.entradaPdf),
        precioVendedor: toNumero(detalle.precioVendedor),
        entrada: toNumero(detalle.entrada),
      });
    });
  });

  return filas;
};

const crearFilaPdfSinMatch = ({ record, tipo, mapeo, observacionError }) => ({
  controlFinancieroRegistroId:
    Number(record.control_financiero_registro_id) || null,
  id: null,
  activo: false,
  fecha: "",
  local: "",
  origen: record.origen || "",
  nombre: "",
  cedula: "",
  vendedor: "",
  tipo,
  marca: "",
  modelo: mapeo?.modeloRveNombre || record.modelo_normalizado || "",
  formaPago: "",
  precioVenta: "",
  precioVendedor: "",
  entrada: "",
  alcance: "",
  observaciones: "",
  comentarioAuditoria: "",
  contrato: record.factura || "",
  referenciaPdf: tipo === "TV" ? record.codigo_pdf || "" : record.imei || "",
  clientePdf: record.cliente || "",
  fechaPdf: normalizarFecha(record.fecha),
  precioVendedorPdf: getValorVentasPdf(record),
  entradaPdf:
    record.entrada_detectada === false ? null : toNumero(record.entrada),
  similitudCliente: 0,
  observacionError,
});

const construirObservacionModeloDiferente = ({ record, ventaMatch, tipo, mapeo, codigoPdf }) => {
  const observaciones = [
    `MODELO_DIFERENTE PDF:${getNombreModeloPdf({ record, mapeo, codigoPdf })} RVE:${
      ventaMatch.modelo || "-"
    }`,
  ];
  const observacionValores = construirObservacionesAuditoria({
    record,
    ventaMatch,
    tipo,
  });

  if (observacionValores !== "OK") {
    observaciones.push(observacionValores);
  }

  return observaciones.join("; ");
};

const construirObservacionesAuditoria = ({ record, ventaMatch, tipo }) => {
  const errores = [];
  const precioDetectado =
    record.valor_ventas_detectado === true ||
    record.precio_vendedor_detectado === true;
  const entradaDetectada = record.entrada_detectada !== false;
  const precioPdf = getValorVentasPdf(record);
  const entradaPdf = entradaDetectada ? toNumero(record.entrada) : null;
  const precioRve = ventaMatch.precioVendedor;
  const entradaRve = ventaMatch.entrada;

  if (!precioDetectado || precioPdf === null) {
    errores.push("VALOR_VENTAS_PDF_NO_DETECTADO");
  } else if (precioRve === null || Math.abs(precioPdf - precioRve) > 0.01) {
    errores.push(
      `PRECIO_VENDEDOR_DIFERENTE VENTAS_PDF:${precioPdf ?? "-"} RVE:${precioRve ?? "-"}`,
    );
  }

  if (!entradaDetectada || entradaPdf === null) {
    errores.push("ENTRADA_PDF_NO_DETECTADA");
  } else if (entradaRve === null || Math.abs(entradaPdf - entradaRve) > 0.01) {
    errores.push(`ENTRADA_DIFERENTE PDF:${entradaPdf} RVE:${entradaRve ?? "-"}`);
  }

  if (tipo === "CELULAR" && !record.imei) {
    errores.push("IMEI_PDF_NO_DETECTADO");
  }

  return errores.length ? errores.join("; ") : "OK";
};

const auditarRegistrosPdf = async ({ tipo, registrosPdf, ventas }) => {
  const ventasFlatten = flattenVentasAuditoria(ventas).filter((fila) =>
    esDispositivoDelTipoPdf(fila, tipo),
  );
  const resultadosBase = exports
    .formatearReporte(ventas)
    .filter((fila) => esDispositivoDelTipoPdf(fila, tipo))
    .map((fila) => ({
      ...fila,
      referenciaPdf: fila.referenciaPdf || "",
      clientePdf: "",
      fechaPdf: "",
      precioVendedorPdf: fila.precioVendedorPdf ?? null,
      entradaPdf: fila.entradaPdf ?? null,
      similitudCliente: "",
      observacionError: "NO_EN_PDF",
    }));
  const resultadosPorDetalle = new Map(
    resultadosBase.map((fila) => [Number(fila.detalleVentaId), fila]),
  );
  const filasPdfSinVenta = [];
  const errores = [];
  const detallesAsignados = new Set();

  for (const record of registrosPdf) {
    const codigoPdf = record.codigo_pdf || "";
    const referenciaRecordPdf = getReferenciaRecordPdf({ tipo, record });
    const contratoPdf = String(record.factura || "").trim();
    const precioVendedorPdf = getValorVentasPdf(record);
    const entradaPdf =
      record.entrada_detectada === false ? null : toNumero(record.entrada);
    const valoresPdfPersistibles = {
      ...(referenciaRecordPdf ? { referenciaPdf: referenciaRecordPdf } : {}),
      ...(contratoPdf ? { contrato: contratoPdf } : {}),
      ...(precioVendedorPdf !== null ? { precioVendedorPdf } : {}),
      ...(entradaPdf !== null ? { entradaPdf } : {}),
    };
    const contratoPdfNormalizado = normalizarContrato(contratoPdf);
    const mapeo = await getModeloMapeado({ tipo, codigoPdf });

    if (!mapeo?.modeloRveId) {
      filasPdfSinVenta.push(
        crearFilaPdfSinMatch({
          record,
          tipo,
          mapeo,
          observacionError: `MODELO_NO_MAPEADO: ${codigoPdf || "SIN_CODIGO"}`,
        }),
      );
      continue;
    }

    const fechaPdf = normalizarFecha(record.fecha);
    const candidatos = ventasFlatten
      .filter((venta) => Number(venta.modeloId) === Number(mapeo.modeloRveId))
      .map((venta) => ({
        ...venta,
        fechaOk: fechaPdf ? venta.fecha === fechaPdf : false,
        contratoOk: Boolean(
          contratoPdfNormalizado &&
            normalizarContrato(venta.contrato) === contratoPdfNormalizado,
        ),
        similitudCliente: similitudTexto(record.cliente, venta.cliente),
      }))
      .sort((a, b) => {
        if (a.contratoOk !== b.contratoOk) return a.contratoOk ? -1 : 1;
        return b.similitudCliente - a.similitudCliente;
      });

    const candidatosDisponibles = candidatos.filter(
      (venta) => !detallesAsignados.has(Number(venta.detalleVentaId)),
    );

    const matchPorContrato = contratoPdfNormalizado
      ? candidatosDisponibles.find((venta) => venta.contratoOk)
      : null;

    const matchPorImei =
      tipo === "CELULAR" && record.imei
        ? candidatosDisponibles.find(
            (venta) =>
              venta.fechaOk &&
              venta.similitudCliente >= 85 &&
              normalizarCodigoPdf(venta.referenciaPdf) ===
                normalizarCodigoPdf(record.imei),
          )
        : null;

    const match =
      matchPorContrato ||
      matchPorImei ||
      candidatosDisponibles.find(
        (venta) => venta.fechaOk && venta.similitudCliente >= 85,
      );

    if (!match) {
      const detalleCelularYaAsignado =
        tipo === "CELULAR" &&
        candidatos.length > 0 &&
        candidatosDisponibles.length === 0;
      const detalleTvYaAsignado =
        tipo === "TV" &&
        candidatos.length > 0 &&
        candidatosDisponibles.length === 0;
      const candidatosModeloDiferente = ventasFlatten
        .filter(
          (venta) =>
            Number(venta.modeloId) !== Number(mapeo.modeloRveId) &&
            esDispositivoDelTipoPdf(venta, tipo),
        )
        .map((venta) => ({
          ...venta,
          fechaOk: fechaPdf ? venta.fecha === fechaPdf : false,
          referenciaOk: Boolean(
            referenciaRecordPdf &&
              normalizarCodigoPdf(venta.referenciaPdf) ===
                normalizarCodigoPdf(referenciaRecordPdf),
          ),
          contratoOk: Boolean(
            contratoPdfNormalizado &&
              normalizarContrato(venta.contrato) === contratoPdfNormalizado,
          ),
          similitudCliente: similitudTexto(record.cliente, venta.cliente),
        }))
        .sort((a, b) => {
          if (a.contratoOk !== b.contratoOk) return a.contratoOk ? -1 : 1;
          if (a.referenciaOk !== b.referenciaOk) return a.referenciaOk ? -1 : 1;
          if (a.fechaOk !== b.fechaOk) return a.fechaOk ? -1 : 1;
          return b.similitudCliente - a.similitudCliente;
        });
      const candidatosModeloDiferenteDisponibles = candidatosModeloDiferente.filter(
        (venta) => !detallesAsignados.has(Number(venta.detalleVentaId)),
      );
      const matchModeloDiferentePorContrato = contratoPdfNormalizado
        ? candidatosModeloDiferenteDisponibles.find(
            (venta) => venta.contratoOk,
          )
        : null;
      const matchModeloDiferentePorReferencia = referenciaRecordPdf
        ? candidatosModeloDiferenteDisponibles.find(
            (venta) => venta.fechaOk && venta.similitudCliente >= 85 && venta.referenciaOk,
          )
        : null;
      const matchModeloDiferente =
        matchModeloDiferentePorContrato ||
        matchModeloDiferentePorReferencia ||
        candidatosModeloDiferenteDisponibles.find(
          (venta) => venta.fechaOk && venta.similitudCliente >= 85,
        );

      if (!detalleCelularYaAsignado && matchModeloDiferente) {
        detallesAsignados.add(Number(matchModeloDiferente.detalleVentaId));

        if (Object.keys(valoresPdfPersistibles).length) {
          await DetalleVenta.update(
            valoresPdfPersistibles,
            { where: { id: matchModeloDiferente.detalleVentaId } },
          );
        }

        const filaBase =
          resultadosPorDetalle.get(Number(matchModeloDiferente.detalleVentaId)) ||
          exports.formatearReporte([matchModeloDiferente.venta]).find(
            (venta) => venta.detalleVentaId === matchModeloDiferente.detalleVentaId,
          );

        resultadosPorDetalle.set(Number(matchModeloDiferente.detalleVentaId), {
          ...filaBase,
          controlFinancieroRegistroId:
            Number(record.control_financiero_registro_id) || null,
          contrato: contratoPdf || filaBase?.contrato || "",
          referenciaPdf: referenciaRecordPdf || filaBase?.referenciaPdf || "",
          clientePdf: record.cliente || "",
          fechaPdf,
          precioVendedorPdf,
          entradaPdf,
          similitudCliente: matchModeloDiferente.similitudCliente,
          observacionError: construirObservacionModeloDiferente({
            record,
            ventaMatch: matchModeloDiferente,
            tipo,
            mapeo,
            codigoPdf,
          }),
        });
        continue;
      }

      const mejor = candidatosDisponibles[0] || candidatos[0];
      const detalleError = [];
      const clientePdfDetectado = Boolean(normalizarTexto(record.cliente));
      const clienteExisteEnRve =
        clientePdfDetectado &&
        ventasFlatten.some(
          (venta) => similitudTexto(record.cliente, venta.cliente) >= 85,
        );

      if (!fechaPdf) detalleError.push("FECHA_PDF_NO_DETECTADA");
      else if (!candidatos.some((venta) => venta.fechaOk)) {
        detalleError.push(`FECHA_NO_COINCIDE PDF:${fechaPdf}`);
      }

      if (!clientePdfDetectado) {
        detalleError.push("CLIENTE_PDF_NO_DETECTADO");
      } else if (!clienteExisteEnRve) {
        detalleError.push(`CLIENTE_PDF_NO_EXISTE_EN_RVE: ${record.cliente}`);
      } else if (!mejor || mejor.similitudCliente < 85) {
        detalleError.push(
          `CLIENTE_NO_COINCIDE similitud:${mejor?.similitudCliente || 0}%`,
        );
      }

      if (detalleCelularYaAsignado) {
        detalleError.push("DETALLE_RVE_YA_ASIGNADO_A_OTRO_IMEI");
      }

      if (detalleTvYaAsignado) {
        detalleError.push("DETALLE_RVE_YA_ASIGNADO_A_OTRO_REGISTRO_PDF");
      }

      filasPdfSinVenta.push(
        crearFilaPdfSinMatch({
          record,
          tipo,
          mapeo,
          observacionError: detalleError.join("; ") || "VENTA_NO_ENCONTRADA",
        }),
      );
      continue;
    }

    detallesAsignados.add(Number(match.detalleVentaId));

    if (Object.keys(valoresPdfPersistibles).length) {
      await DetalleVenta.update(
        valoresPdfPersistibles,
        { where: { id: match.detalleVentaId } },
      );
    }

    const filaBase =
      resultadosPorDetalle.get(Number(match.detalleVentaId)) ||
      exports.formatearReporte([match.venta]).find(
        (venta) => venta.detalleVentaId === match.detalleVentaId,
      );
    const observacionError = construirObservacionesAuditoria({
      record,
      ventaMatch: match,
      tipo,
    });

    resultadosPorDetalle.set(Number(match.detalleVentaId), {
      ...filaBase,
      controlFinancieroRegistroId:
        Number(record.control_financiero_registro_id) || null,
      contrato: contratoPdf || filaBase?.contrato || "",
      referenciaPdf: referenciaRecordPdf || filaBase?.referenciaPdf || "",
      clientePdf: record.cliente || "",
      fechaPdf,
      precioVendedorPdf,
      entradaPdf,
      similitudCliente: match.similitudCliente,
      observacionError,
    });
  }

  const resultados = [...resultadosPorDetalle.values(), ...filasPdfSinVenta].map(
    agregarObservacionDiferenciaPrecioAuditoria,
  );

  return {
    resultados,
    errores,
  };
};

exports.auditarRegistrosPdf = auditarRegistrosPdf;

exports.listarRelacionesUsuarioAgenciaAuditoria = async (req, res) => {
  try {
    const relaciones = await UsuarioAgencia.findAll({
      where: { activo: true },
      attributes: ["id", "usuarioId", "agenciaId", "activo"],
      include: [
        {
          model: Usuario,
          as: "usuario",
          attributes: ["id", "nombre", "activo"],
          required: true,
          where: { activo: true },
        },
        {
          model: Agencia,
          as: "agencia",
          attributes: ["id", "nombre", "activo"],
          required: true,
          where: { activo: true },
        },
      ],
      order: [
        [{ model: Agencia, as: "agencia" }, "nombre", "ASC"],
        [{ model: Usuario, as: "usuario" }, "nombre", "ASC"],
      ],
    });

    return res.json({
      ok: true,
      relaciones: relaciones.map((relacion) => ({
        id: relacion.id,
        usuarioId: relacion.usuarioId,
        agenciaId: relacion.agenciaId,
        usuario: relacion.usuario
          ? { id: relacion.usuario.id, nombre: relacion.usuario.nombre }
          : null,
        agencia: relacion.agencia
          ? { id: relacion.agencia.id, nombre: relacion.agencia.nombre }
          : null,
      })),
    });
  } catch (error) {
    console.error("Error listando relaciones usuario-agencia para auditoria:", error);
    return res.status(500).json({
      ok: false,
      message: "No se pudieron cargar las relaciones de usuario y agencia",
    });
  }
};

exports.actualizarRelacionVentaAuditoria = async (req, res) => {
  try {
    const ventaId = Number(req.params.ventaId);
    const usuarioAgenciaId = Number(req.body?.usuarioAgenciaId);
    if (!Number.isInteger(ventaId) || ventaId <= 0 || !Number.isInteger(usuarioAgenciaId) || usuarioAgenciaId <= 0) {
      return res.status(400).json({
        ok: false,
        message: "La venta y la relacion usuario-agencia son obligatorias",
      });
    }

    const [venta, relacion] = await Promise.all([
      Venta.findByPk(ventaId),
      UsuarioAgencia.findByPk(usuarioAgenciaId, {
        include: [
          { model: Usuario, as: "usuario", attributes: ["id", "nombre", "activo"] },
          { model: Agencia, as: "agencia", attributes: ["id", "nombre", "activo"] },
        ],
      }),
    ]);

    if (!venta) {
      return res.status(404).json({ ok: false, message: "Venta no encontrada" });
    }
    if (!relacion || !relacion.activo || relacion.usuario?.activo === false || relacion.agencia?.activo === false) {
      return res.status(400).json({
        ok: false,
        message: "La relacion de usuario y agencia no esta activa",
      });
    }

    await venta.update({ usuarioAgenciaId: relacion.id });
    return res.json({
      ok: true,
      message: "Relacion de la venta actualizada",
      venta: {
        id: venta.id,
        usuarioAgenciaId: relacion.id,
        usuarioId: relacion.usuarioId,
        agenciaId: relacion.agenciaId,
        vendedor: relacion.usuario?.nombre || "",
        agencia: relacion.agencia?.nombre || "",
      },
    });
  } catch (error) {
    console.error("Error actualizando relacion usuario-agencia de la venta:", error);
    return res.status(500).json({
      ok: false,
      message: "No se pudo actualizar la relacion de la venta",
    });
  }
};


const obtenerDiaSemana = (fecha) => {
  const dias = [
    "domingo",
    "lunes",
    "martes",
    "miércoles",
    "jueves",
    "viernes",
    "sábado",
  ];

  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());

  return dias[d.getDay()];
};

exports.formatearReporte = (ventas) => {
  const filas = [];

  ventas.forEach((venta) => {
    venta.detalleVenta?.forEach((detalle) => {
      const fechaISO = venta.fecha
        ? normalizarFecha(venta.fecha)
        : "";

      filas.push({
        id: venta.id,
        usuarioAgenciaId: venta.usuarioAgenciaId || venta.usuarioAgencia?.id || null,
        usuarioId: venta.usuarioAgencia?.usuario?.id || null,
        agenciaId: venta.usuarioAgencia?.agencia?.id || null,
        detalleVentaId: detalle.id,
        modeloId: detalle.modeloId,
        activo: venta.activo,
        semana: venta.semana || null,
        dia: obtenerDiaSemana(new Date(venta.fecha)),
        valorAcumulado: null,

        fecha: fechaISO,
        createdAt: venta.createdAt || null,

        local: venta.usuarioAgencia?.agencia?.nombre || "",
        origen: venta.origen?.nombre || "",
        nombre: venta.cliente?.cliente || "",
        clienteId: venta.clienteId || null,
        cedula: venta.cliente?.cedula || "",

        vendedor: venta.usuarioAgencia?.usuario?.nombre || "",

        tipo: detalle.dispositivoMarca?.dispositivo?.nombre || "",
        marca: detalle.dispositivoMarca?.marca?.nombre || "",
        modelo: detalle.modelo?.nombre || "",
        referenciaPdf: detalle.referenciaPdf || "",
        precioVendedorPdf: detalle.precioVendedorPdf ?? null,
        entradaPdf: detalle.entradaPdf ?? null,
        formaPagoId: detalle.formaPagoId || null,
        formaPago: detalle.formaPago?.nombre || "",
        valorCorregido: detalle.precioUnitario || "",
        precioSistema: detalle.precioUnitario || "",
        precioVenta:
          detalle.precioCargaAuditoria ??
          detalle.precioVenta ??
          detalle.precioVendedor ??
          "",
        precioVendedor: detalle.precioVendedor || "",
        margen: detalle.margen || "",
        costo : detalle.costo || "" , 

        cierreCaja: detalle.cierreCaja || "",

        entrada: detalle.entrada || "0",
        alcance: detalle.alcance || "0",

        observaciones: venta.observacion || "",
        observacionDetalle: detalle.observacionDetalle || "",
        comentarioAuditoria: venta.comentarioAuditoria || "",
        contrato: detalle.contrato || "",
        validada: venta.validada || "",
      });
    });
  });

  return filas;
};

exports.actualizarVentaCompleta = async (req, res) => {
  const { id } = req.params; // id de la venta
  const datosVenta = req.body; // objeto completo con relaciones

  try {
    await sequelize.transaction(async (t) => {
      // 1️⃣ Actualizar datos principales de la venta
      const venta = await Venta.findByPk(id, { transaction: t });
      if (!venta)
        return res.status(404).json({ ok: false, msg: "Venta no encontrada" });

      await venta.update(datosVenta, { transaction: t });

      // 2️⃣ Actualizar detalles de venta
      if (datosVenta.detalleVentas && datosVenta.detalleVentas.length > 0) {
        for (const detalle of datosVenta.detalleVentas) {
          if (detalle.id) {
            // actualizar si ya existe
            await DetalleVenta.update(detalle, {
              where: { id: detalle.id },
              transaction: t,
            });
          } else {
            // crear si no existe
            await DetalleVenta.create(
              { ...detalle, entregaId: id },
              { transaction: t },
            );
          }
        }
      }

      // 3️⃣ Actualizar obsequios de venta
      if (datosVenta.obsequiosVenta && datosVenta.obsequiosVenta.length > 0) {
        for (const obsequio of datosVenta.obsequiosVenta) {
          if (obsequio.id) {
            await VentaObsequio.update(obsequio, {
              where: { id: obsequio.id },
              transaction: t,
            });
          } else {
            await VentaObsequio.create(
              { ...obsequio, entregaId: id },
              { transaction: t },
            );
          }
        }
      }
    });

    res.json({ ok: true, msg: "Venta actualizada correctamente" });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ ok: false, msg: "Error al actualizar la venta", error });
  }
};

exports.obtenerVentaPorId = async (req, res) => {
  const { id } = req.params;
  try {
    const venta = await Venta.findByPk(id, {
      include: [
        {
          model: UsuarioAgencia,
          as: "usuarioAgencia",
          include: [
            { model: Usuario, as: "usuario", attributes: ["id", "nombre"] },
            { model: Agencia, as: "agencia", attributes: ["id", "nombre"] },
          ],
        },
        {
          model: Cliente,
          as: "cliente",
          attributes: ["id", "cliente", "cedula", "telefono"],
        },
        { model: Origen, as: "origen", attributes: ["id", "nombre"] },
        {
          model: DetalleVenta,
          as: "detalleVenta",
          include: [
            { model: Modelo, as: "modelo", attributes: ["id", "nombre"] },
            {
              model: DispositivoMarca,
              as: "dispositivoMarca",
              include: [
                {
                  model: Dispositivo,
                  as: "dispositivo",
                  attributes: ["id", "nombre"],
                },
                { model: Marca, as: "marca", attributes: ["id", "nombre"] },
              ],
            },
            { model: FormaPago, as: "formaPago", attributes: ["id", "nombre"] },
          ],
        },
        {
          model: VentaObsequio,
          as: "obsequiosVenta",
          include: [
            { model: Obsequio, as: "obsequio", attributes: ["id", "nombre"] },
          ],
        },
      ],
    });

    if (!venta) {
      return res.status(404).json({ ok: false, msg: "Venta no encontrada" });
    }

    // Formateamos para el frontend
    const ventaFormateada = {
      id: venta.id,
      fecha: venta.fecha,
      dia: venta.dia,
      local: venta.local,
      vendedor: venta.vendedor,
      contrato: venta.contrato,
      entrada: venta.entrada,
      alcance: venta.alcance,
      pvp: venta.pvp,
      observacion: venta.observacion,
      usuarioAgencia: {
        id: venta.usuarioAgencia?.id,
        usuario: {
          id: venta.usuarioAgencia?.usuario?.id,
          nombre: venta.usuarioAgencia?.usuario?.nombre,
        },
        agencia: {
          id: venta.usuarioAgencia?.agencia?.id,
          nombre: venta.usuarioAgencia?.agencia?.nombre,
        },
      },
      cliente: {
        id: venta.cliente?.id,
        nombre: venta.cliente?.cliente, // atención: en tu include pusiste "cliente" como atributo
        cedula: venta.cliente?.cedula,
        telefono: venta.cliente?.telefono,
      },
      origen: { id: venta.origen?.id, nombre: venta.origen?.nombre },
      detalleVenta: venta.detalleVenta || [],
      obsequiosVenta: venta.obsequiosVenta || [],
    };

    return res.json({ ok: true, venta: ventaFormateada });
  } catch (error) {
    console.error("Error obteniendo venta por ID:", error);
    return res.status(500).json({ ok: false, error: error.message });
  }
};

exports.auditarVentasDesdePdf = async (req, res) => {
  const tempRoot = req.auditoriaTempRoot;

  try {
    const tipo = String(req.body.tipo || "").trim().toUpperCase();

    if (!["TV", "CELULAR"].includes(tipo)) {
      return res.status(400).json({
        ok: false,
        message: "tipo debe ser TV o CELULAR",
      });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    if (!files.length) {
      return res.status(400).json({
        ok: false,
        message: "Debes subir al menos un PDF",
      });
    }

    const resultadoAuditoria = await auditarVentasDesdeDirectorio({
      tipo,
      directorioEntrada: req.auditoriaInputDir,
      directorioSalida: path.join(tempRoot, "resultado"),
      fechaInicio: req.body.fechaInicio,
      fechaFin: req.body.fechaFin,
      usuarioId: req.user?.id,
      app: req.app,
      filtros: {
        agenciaId: req.body.agenciaId,
        vendedorId: req.body.vendedorId,
        modeloId: req.body.modeloId,
        cierreCaja: req.body.cierreCaja,
        origenId: req.body.origenId,
        dispositivoId: req.body.dispositivoId,
        estado: req.body.estado,
      },
      obtenerReporteAuditoria: exports.obtenerReporteAuditoria,
      auditarRegistrosPdf,
      contarDispositivosCreditoRve,
      esFilaConIncidencia: esFilaConIncidenciaAuditoriaPdf,
      notificarDiferenciasPrecioAuditoria:
        exports.notificarDiferenciasPrecioAuditoria,
      persistirAuditoriaVentasPdf: guardarAuditoriaVentasPdf,
      origenAuditoria: "MANUAL",
    });
    return res.json(resultadoAuditoria);
  } catch (error) {
    console.error("Error auditando ventas desde PDF:", error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      message: error.message || "Error al auditar PDFs",
      ...(error.resultado ? { resultado: error.resultado } : {}),
    });
  } finally {
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    }
  }
};

const formatearAuditoriaPdfPrecargada = (auditoria, fuenteControl = null) => {
  if (!auditoria) return null;

  return {
    id: auditoria.id,
    tipo: auditoria.tipo,
    fechaInicio: auditoria.fechaInicio,
    fechaFin: auditoria.fechaFin,
    origen: auditoria.origen,
    estado: auditoria.estado,
    resumen: auditoria.resumen || {},
    ventas: Array.isArray(auditoria.resultados) ? auditoria.resultados : [],
    errores: Array.isArray(auditoria.errores) ? auditoria.errores : [],
    actualizadoEn: auditoria.updatedAt || null,
    fuenteControlFinanciero: fuenteControl
      ? {
          cargaIds: fuenteControl.cargaIds,
          registros: fuenteControl.totalRegistrosPdf,
          archivos: fuenteControl.pdfsProcesados,
        }
      : null,
  };
};

exports.obtenerAuditoriaPdfPrecargada = async (req, res) => {
  try {
    const consulta = {
      tipo: req.query.tipo,
      fechaInicio: req.query.fechaInicio,
      fechaFin: req.query.fechaFin,
    };
    const fuenteControl =
      await obtenerRegistrosAuditoriaDesdeControlFinanciero(consulta);
    const tieneRegistrosControl = fuenteControl.totalRegistrosPdf > 0;
    const auditoria = await obtenerAuditoriaVentasPdfPrecargada({
      ...consulta,
      controlFinancieroCargaIds: tieneRegistrosControl
        ? fuenteControl.cargaIds
        : [],
    });
    const auditoriaPrecargada = auditoria
      ? formatearAuditoriaPdfPrecargada(
          auditoria,
          tieneRegistrosControl ? fuenteControl : null,
        )
      : tieneRegistrosControl
        ? {
            id: null,
            tipo: fuenteControl.tipo,
            fechaInicio: fuenteControl.fechaInicio,
            fechaFin: fuenteControl.fechaFin,
            origen: "CONTROL_FINANCIERO",
            estado: "PENDIENTE_AUDITORIA",
            resumen: {
              pdfsProcesados: fuenteControl.pdfsProcesados,
              registrosPdf: fuenteControl.totalRegistrosPdf,
              registrosPdfValidos: fuenteControl.totalRegistrosPdf,
              erroresDetectados: 0,
            },
            ventas: [],
            errores: [],
            actualizadoEn: null,
            fuenteControlFinanciero: {
              cargaIds: fuenteControl.cargaIds,
              registros: fuenteControl.totalRegistrosPdf,
              archivos: fuenteControl.pdfsProcesados,
            },
          }
        : null;

    return res.json({
      ok: true,
      auditoria: auditoriaPrecargada,
    });
  } catch (error) {
    console.error("Error obteniendo auditoria PDF precargada:", error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      message: error.message || "No se pudo obtener la auditoria precargada",
    });
  }
};

exports.reauditarVentasDesdeControlFinanciero = async (req, res) => {
  try {
    const fuenteControl =
      await obtenerRegistrosAuditoriaDesdeControlFinanciero({
        tipo: req.body.tipo,
        fechaInicio: req.body.fechaInicio,
        fechaFin: req.body.fechaFin,
      });
    if (!fuenteControl.totalRegistrosPdf) {
      return res.status(404).json({
        ok: false,
        message:
          "No existen reportes de ventas guardados en Control financiero para la fecha y tipo seleccionados",
      });
    }

    const auditoriaExistente =
      await obtenerAuditoriaVentasPdfPrecargada({
        tipo: fuenteControl.tipo,
        fechaInicio: fuenteControl.fechaInicio,
        fechaFin: fuenteControl.fechaFin,
        controlFinancieroCargaIds: fuenteControl.cargaIds,
      });
    const resultadoAuditoria = await auditarVentasDesdeRegistros({
      auditoriaId: auditoriaExistente?.id || null,
      tipo: fuenteControl.tipo,
      registrosPdf: fuenteControl.registrosPdf,
      totalRegistrosPdf: fuenteControl.totalRegistrosPdf,
      pdfsProcesados: fuenteControl.pdfsProcesados,
      erroresExtraccion: [],
      fechaInicio: fuenteControl.fechaInicio,
      fechaFin: fuenteControl.fechaFin,
      usuarioId: req.user?.id,
      app: req.app,
      filtros: {
        agenciaId: req.body.agenciaId,
        vendedorId: req.body.vendedorId,
        modeloId: req.body.modeloId,
        cierreCaja: req.body.cierreCaja,
        origenId: req.body.origenId,
        dispositivoId: req.body.dispositivoId,
        estado: req.body.estado,
      },
      origenAuditoria: "CONTROL_FINANCIERO",
      controlFinancieroCargaId:
        fuenteControl.cargaIds.length === 1 ? fuenteControl.cargaIds[0] : null,
      obtenerReporteAuditoria: exports.obtenerReporteAuditoria,
      auditarRegistrosPdf,
      contarDispositivosCreditoRve,
      esFilaConIncidencia: esFilaConIncidenciaAuditoriaPdf,
      notificarDiferenciasPrecioAuditoria:
        exports.notificarDiferenciasPrecioAuditoria,
      persistirAuditoriaVentasPdf: guardarAuditoriaVentasPdf,
    });

    return res.json(resultadoAuditoria);
  } catch (error) {
    console.error(
      "Error reauditando ventas desde Control financiero:",
      error,
    );
    return res.status(error.statusCode || 500).json({
      ok: false,
      message:
        error.message || "No se pudo reauditar desde Control financiero",
    });
  }
};

exports.reauditarVentasDesdePrecarga = async (req, res) => {
  try {
    const auditoria = await obtenerAuditoriaVentasPdfPorId(
      req.params.auditoriaId,
    );
    if (!auditoria) {
      return res.status(404).json({
        ok: false,
        message: "La auditoria PDF precargada no existe",
      });
    }

    const resultadoAuditoria = await auditarVentasDesdeRegistros({
      auditoriaId: auditoria.id,
      tipo: auditoria.tipo,
      registrosPdf: auditoria.registrosPdf,
      totalRegistrosPdf:
        auditoria.resumen?.registrosPdf || auditoria.registrosPdf?.length || 0,
      pdfsProcesados: auditoria.resumen?.pdfsProcesados || 0,
      erroresExtraccion: auditoria.errores,
      fechaInicio: auditoria.fechaInicio,
      fechaFin: auditoria.fechaFin,
      usuarioId: req.user?.id,
      app: req.app,
      filtros: {
        agenciaId: req.body.agenciaId,
        vendedorId: req.body.vendedorId,
        modeloId: req.body.modeloId,
        cierreCaja: req.body.cierreCaja,
        origenId: req.body.origenId,
        dispositivoId: req.body.dispositivoId,
        estado: req.body.estado,
      },
      origenAuditoria: auditoria.origen,
      controlFinancieroCargaId: auditoria.controlFinancieroCargaId,
      obtenerReporteAuditoria: exports.obtenerReporteAuditoria,
      auditarRegistrosPdf,
      contarDispositivosCreditoRve,
      esFilaConIncidencia: esFilaConIncidenciaAuditoriaPdf,
      notificarDiferenciasPrecioAuditoria:
        exports.notificarDiferenciasPrecioAuditoria,
      persistirAuditoriaVentasPdf: guardarAuditoriaVentasPdf,
    });

    return res.json(resultadoAuditoria);
  } catch (error) {
    console.error("Error reauditando ventas desde precarga PDF:", error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      message: error.message || "No se pudo reauditar la precarga PDF",
    });
  }
};

exports.actualizarDetalleVentaAuditoria = async (req, res) => {
  const { detalleVentaId } = req.params;
  const {
    modeloId,
    precioVendedor,
    entrada,
    alcance,
    observacion,
    observacionDetalle,
  } = req.body;
  const transaction = await sequelize.transaction();

  try {
    const detalleDB = await DetalleVenta.findByPk(detalleVentaId, {
      transaction,
      include: [
        {
          model: Venta,
          as: "venta",
          attributes: ["id", "fecha", "observacion"],
        },
        {
          model: FormaPago,
          as: "formaPago",
          attributes: ["id", "nombre"],
        },
      ],
    });

    if (!detalleDB) {
      await transaction.rollback();
      return res.status(404).json({
        ok: false,
        message: "Detalle de venta no encontrado",
      });
    }

    const modeloIdFinal = Number(modeloId || detalleDB.modeloId);
    if (!Number.isFinite(modeloIdFinal) || modeloIdFinal <= 0) {
      throw new Error("Modelo no valido");
    }

    const modeloDB = await Modelo.findByPk(modeloIdFinal, {
      transaction,
      include: [
        {
          model: DispositivoMarca,
          as: "dispositivoMarca",
          include: [
            { model: Dispositivo, as: "dispositivo", attributes: ["id", "nombre"] },
            { model: Marca, as: "marca", attributes: ["id", "nombre"] },
          ],
        },
      ],
    });

    if (!modeloDB) {
      throw new Error("Modelo no existe");
    }

    const fechaVenta = normalizarFecha(detalleDB.venta?.fecha);
    const costoDB = await CostoHistorico.findOne({
      where: {
        modeloId: modeloIdFinal,
        ...(fechaVenta && {
          fechaCompra: {
            [Op.lte]: fechaVenta,
          },
        }),
      },
      order: [
        ["fechaCompra", "DESC"],
        ["id", "DESC"],
      ],
      transaction,
    });

    if (!costoDB) {
      throw new Error(
        "No existe costo historico para este modelo, comunicate con Sistemas",
      );
    }

    const formaPagoDB =
      detalleDB.formaPago ||
      (await FormaPago.findByPk(detalleDB.formaPagoId, { transaction }));

    if (!formaPagoDB) {
      throw new Error("Forma de pago no existe");
    }

    const { precio: precioHistorico, tipoPrecioSolicitado } =
      seleccionarPrecioCostoHistorico(costoDB, formaPagoDB);

    if (!Number.isFinite(precioHistorico) || precioHistorico <= 0) {
      throw new Error(
        `No existe ${obtenerEtiquetaTipoPrecio(tipoPrecioSolicitado)} para este modelo en costo historico`,
      );
    }

    const precioVendedorFinal = toNumeroRequerido(
      precioVendedor,
      detalleDB.precioVendedor,
      "Precio vendedor",
    );
    const entradaFinal = toNumeroRequerido(entrada, detalleDB.entrada, "Entrada");
    const alcanceFinal = toNumeroRequerido(alcance, detalleDB.alcance, "Alcance");
    const costo = Number(costoDB.costo) || 0;
    const margen = Number((precioVendedorFinal + alcanceFinal - costo).toFixed(2));
    const dispositivoMarca = modeloDB.dispositivoMarca;
    const dispositivoId = Number(dispositivoMarca?.dispositivoId);

    let cierreCaja = "CONTADO";
    if (Number(formaPagoDB.id) === 1) {
      if (dispositivoId === 1) cierreCaja = "CREDITV";
      if (dispositivoId === 2) cierreCaja = "UPHONE";
    }

    await detalleDB.update(
      {
        precioUnitario: precioHistorico,
        precioVenta: precioHistorico,
        precioVendedor: precioVendedorFinal,
        margen,
        costo,
        dispositivoMarcaId: modeloDB.dispositivoMarcaId,
        modeloId: modeloIdFinal,
        entrada: entradaFinal,
        alcance: alcanceFinal,
        cierreCaja,
        ...(observacionDetalle !== undefined && { observacionDetalle }),
      },
      { transaction },
    );

    if (observacion !== undefined && detalleDB.venta) {
      await detalleDB.venta.update({ observacion }, { transaction });
    }

    await transaction.commit();

    return res.json({
      ok: true,
      message: "Detalle actualizado correctamente",
      detalle: {
        id: detalleDB.id,
        modeloId: modeloIdFinal,
        modelo: modeloDB.nombre,
        marca: dispositivoMarca?.marca?.nombre || "",
        dispositivo: dispositivoMarca?.dispositivo?.nombre || "",
        precioVenta: precioHistorico,
        precioVendedor: precioVendedorFinal,
        precioUnitario: precioHistorico,
        entrada: entradaFinal,
        alcance: alcanceFinal,
        margen,
        costo,
        cierreCaja,
        observacionDetalle:
          observacionDetalle !== undefined
            ? observacionDetalle
            : detalleDB.observacionDetalle,
      },
      venta: {
        id: detalleDB.ventaId,
        observacion:
          observacion !== undefined ? observacion : detalleDB.venta?.observacion || "",
      },
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Error actualizando detalle desde auditoria:", error);
    return res.status(400).json({
      ok: false,
      message: error.message || "No se pudo actualizar el detalle",
    });
  }
};

exports.actualizarComentarioAuditoriaVenta = async (req, res) => {
  const ventaId = Number(req.params.ventaId);
  const { comentarioAuditoria } = req.body || {};

  if (!Number.isInteger(ventaId) || ventaId <= 0) {
    return res.status(400).json({
      ok: false,
      message: "ID de venta no valido",
    });
  }

  if (typeof comentarioAuditoria !== "string") {
    return res.status(400).json({
      ok: false,
      message: "El comentario de auditoria debe ser texto",
    });
  }

  const comentarioNormalizado = comentarioAuditoria.trim();
  if (comentarioNormalizado.length > 2000) {
    return res.status(400).json({
      ok: false,
      message: "El comentario de auditoria no puede superar 2000 caracteres",
    });
  }

  try {
    const venta = await Venta.findByPk(ventaId);

    if (!venta) {
      return res.status(404).json({
        ok: false,
        message: "Venta no encontrada",
      });
    }

    await venta.update({
      comentarioAuditoria: comentarioNormalizado || null,
    });

    return res.json({
      ok: true,
      message: "Comentario de auditoria actualizado",
      venta: {
        id: venta.id,
        comentarioAuditoria: comentarioNormalizado,
      },
    });
  } catch (error) {
    console.error("Error actualizando comentario de auditoria:", error);
    return res.status(500).json({
      ok: false,
      message: "No se pudo actualizar el comentario de auditoria",
    });
  }
};

exports.actualizarComentarioAuditoriaResultadoPdf = async (req, res) => {
  const auditoriaId = Number(req.params.auditoriaId);
  const resultadoIndex = Number(req.params.resultadoIndex);
  const { comentarioAuditoria } = req.body || {};

  if (!Number.isInteger(auditoriaId) || auditoriaId <= 0) {
    return res.status(400).json({
      ok: false,
      message: "ID de auditoria no valido",
    });
  }

  if (!Number.isInteger(resultadoIndex) || resultadoIndex < 0) {
    return res.status(400).json({
      ok: false,
      message: "Indice de resultado no valido",
    });
  }

  if (typeof comentarioAuditoria !== "string") {
    return res.status(400).json({
      ok: false,
      message: "El comentario de auditoria debe ser texto",
    });
  }

  const comentarioNormalizado = comentarioAuditoria.trim();
  if (comentarioNormalizado.length > 2000) {
    return res.status(400).json({
      ok: false,
      message: "El comentario de auditoria no puede superar 2000 caracteres",
    });
  }

  try {
    const resultado = await actualizarComentarioResultadoAuditoriaVentasPdf({
      auditoriaId,
      resultadoIndex,
      comentarioAuditoria: comentarioNormalizado,
    });

    return res.json({
      ok: true,
      message: "Comentario de auditoria actualizado",
      resultado,
    });
  } catch (error) {
    console.error("Error actualizando comentario del resultado de auditoria:", error);
    return res.status(error.statusCode || 500).json({
      ok: false,
      message:
        error.statusCode === 404
          ? error.message
          : "No se pudo actualizar el comentario de auditoria",
    });
  }
};

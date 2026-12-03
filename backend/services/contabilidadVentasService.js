const { Op } = require("sequelize");
const AuditoriaVentaPdf = require("../models/AuditoriaVentaPdf");
const ControlFinancieroCarga = require("../models/ControlFinancieroCarga");
const ControlFinancieroRegistro = require("../models/ControlFinancieroRegistro");

const TIPOS_VENTA = ["VENTA_TV", "VENTA_CELULAR"];

const toPlain = (value) => (value?.get ? value.get({ plain: true }) : value);

const normalizarClave = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

const fechaIso = (value) => {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const iso = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return iso?.[1] || null;
};

const resultadoPerteneceAControl = (resultado = {}) =>
  resultado.observacionError !== "NO_EN_PDF" &&
  Boolean(
    resultado.controlFinancieroRegistroId ||
      resultado.clientePdf ||
      resultado.fechaPdf ||
      resultado.precioVendedorPdf != null,
  );

const puntuarResultado = (registro, resultado) => {
  const imei = normalizarClave(registro.imei);
  const contrato = normalizarClave(registro.contrato);
  const modelo = normalizarClave(registro.modelo);
  const cliente = normalizarClave(registro.cliente);
  const fecha = fechaIso(registro.fechaNormalizada) || fechaIso(registro.carga?.fechaReporte);
  let puntaje = 0;

  if (imei && imei === normalizarClave(resultado.referenciaPdf)) puntaje += 1000;
  if (contrato && contrato === normalizarClave(resultado.contrato)) puntaje += 500;
  if (fecha && fecha === (fechaIso(resultado.fechaPdf) || fechaIso(resultado.fecha))) puntaje += 100;
  if (modelo && modelo === normalizarClave(resultado.modelo)) puntaje += 50;
  if (cliente && cliente === normalizarClave(resultado.clientePdf || resultado.nombre)) puntaje += 25;

  return puntaje;
};

const vincularResultadosAuditoria = (registros = [], auditorias = []) => {
  const resultadosPorCargaTipo = new Map();
  auditorias.map(toPlain).forEach((auditoria) => {
    const clave = `${auditoria.controlFinancieroCargaId}:${auditoria.tipo}`;
    if (resultadosPorCargaTipo.has(clave)) return;
    resultadosPorCargaTipo.set(
      clave,
      (Array.isArray(auditoria.resultados) ? auditoria.resultados : [])
        .filter(resultadoPerteneceAControl),
    );
  });

  const usados = new Map();
  return registros.map((registroOriginal) => {
    const registro = toPlain(registroOriginal);
    const tipo = registro.tipoRegistro === "VENTA_TV" ? "TV" : "CELULAR";
    const clave = `${registro.cargaId}:${tipo}`;
    const resultados = resultadosPorCargaTipo.get(clave) || [];
    const usadosEnAuditoria = usados.get(clave) || new Set();
    let indice = resultados.findIndex(
      (resultado, position) =>
        !usadosEnAuditoria.has(position) &&
        Number(resultado.controlFinancieroRegistroId) === Number(registro.id),
    );

    if (indice < 0) {
      const candidatos = resultados
        .map((resultado, position) => ({
          position,
          puntaje: usadosEnAuditoria.has(position)
            ? -1
            : puntuarResultado(registro, resultado),
        }))
        .filter((item) => item.puntaje >= 150)
        .sort((left, right) => right.puntaje - left.puntaje);
      indice = candidatos[0]?.position ?? -1;
    }

    const auditoria = indice >= 0 ? resultados[indice] : null;
    if (indice >= 0) usadosEnAuditoria.add(indice);
    usados.set(clave, usadosEnAuditoria);

    return { registro, auditoria };
  });
};

const serializarVenta = ({ registro, auditoria }) => ({
  id: Number(registro.id),
  numeroContrato: registro.contrato || "",
  fecha:
    fechaIso(registro.fechaNormalizada) ||
    fechaIso(auditoria?.fechaPdf) ||
    fechaIso(registro.carga?.fechaReporte) ||
    registro.fecha ||
    "",
  agencia: auditoria?.local || registro.agencia || "",
  cliente: registro.cliente || auditoria?.clientePdf || auditoria?.nombre || "",
  vendedor: auditoria?.vendedor || "",
  modelo: registro.modelo || auditoria?.modelo || "",
  imei: registro.imei || (registro.tipoRegistro === "VENTA_CELULAR" ? auditoria?.referenciaPdf : "") || "",
  formaPago: auditoria?.formaPago || "",
  entrada: Number(registro.entradas || 0),
  alcance: auditoria?.alcance === "" || auditoria?.alcance == null
    ? null
    : Number(auditoria.alcance),
  tipo: registro.tipoRegistro === "VENTA_TV" ? "TV" : "CELULAR",
  ventaId: auditoria?.id ? Number(auditoria.id) : null,
  detalleVentaId: auditoria?.detalleVentaId ? Number(auditoria.detalleVentaId) : null,
  vinculadaAuditoria: Boolean(auditoria),
});

const listarVentasContabilidad = async ({
  pagina = 1,
  limite = 25,
  fechaInicio,
  fechaFin,
  buscar = "",
} = {}) => {
  const whereRegistro = { tipoRegistro: { [Op.in]: TIPOS_VENTA } };
  const termino = String(buscar || "").trim().slice(0, 120);
  if (termino) {
    whereRegistro[Op.or] = [
      { contrato: { [Op.iLike]: `%${termino}%` } },
      { modelo: { [Op.iLike]: `%${termino}%` } },
      { imei: { [Op.iLike]: `%${termino}%` } },
      { cliente: { [Op.iLike]: `%${termino}%` } },
      { vendedor: { [Op.iLike]: `%${termino}%` } },
      ...(Number.isInteger(Number(termino)) ? [{ id: Number(termino) }] : []),
    ];
  }

  const whereCarga = { estado: "ACTIVA" };
  if (fechaInicio || fechaFin) {
    whereCarga.fechaReporte = {};
    if (fechaInicio) whereCarga.fechaReporte[Op.gte] = fechaInicio;
    if (fechaFin) whereCarga.fechaReporte[Op.lte] = fechaFin;
  }

  const { rows, count } = await ControlFinancieroRegistro.findAndCountAll({
    where: whereRegistro,
    include: [{
      model: ControlFinancieroCarga,
      as: "carga",
      attributes: ["id", "fechaReporte"],
      where: whereCarga,
      required: true,
    }],
    distinct: true,
    limit: limite,
    offset: (pagina - 1) * limite,
    order: [["fechaNormalizada", "DESC"], ["id", "DESC"]],
  });

  const cargaIds = [...new Set(rows.map((row) => Number(toPlain(row).cargaId)))];
  const auditorias = cargaIds.length
    ? await AuditoriaVentaPdf.findAll({
        where: { controlFinancieroCargaId: { [Op.in]: cargaIds } },
        attributes: ["id", "tipo", "controlFinancieroCargaId", "resultados", "updatedAt"],
        order: [["updatedAt", "DESC"], ["id", "DESC"]],
      })
    : [];

  return {
    ventas: vincularResultadosAuditoria(rows, auditorias).map(serializarVenta),
    paginacion: {
      pagina,
      limite,
      total: count,
      totalPaginas: Math.max(1, Math.ceil(count / limite)),
    },
  };
};

module.exports = {
  listarVentasContabilidad,
  normalizarClave,
  puntuarResultado,
  serializarVenta,
  vincularResultadosAuditoria,
};

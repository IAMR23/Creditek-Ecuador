const { Op } = require("sequelize");
const CajaUsuarioEntrega = require("../models/CajaUsuarioEntrega");
const GastoVendedor = require("../models/GastoVendedor");
const Usuario = require("../models/Usuario");

const DOCUMENTOS_PERMITIDOS = ["Nota de venta", "Factura", "Otros"];

const errorHttp = (message, status = 400) =>
  Object.assign(new Error(message), { status });

const normalizarTexto = (value, campo, maximo) => {
  const texto = String(value || "").trim();
  if (!texto) throw errorHttp(`${campo} es obligatorio`);
  if (texto.length > maximo) {
    throw errorHttp(`${campo} no puede superar ${maximo} caracteres`);
  }
  return texto;
};

const normalizarValor = (value) => {
  const numero = Number(String(value ?? "").replace(",", "."));
  if (!Number.isFinite(numero) || numero <= 0 || numero >= 10000000000) {
    throw errorHttp("Valor debe ser un número mayor a cero");
  }
  return Number(numero.toFixed(2));
};

const normalizarDocumento = (value) => {
  const documento = normalizarTexto(value, "Documento", 100);
  if (!DOCUMENTOS_PERMITIDOS.includes(documento)) {
    throw errorHttp("Documento debe ser Nota de venta, Factura u Otros");
  }
  return documento;
};

const normalizarFechaRecepcion = (value) => {
  const fecha = String(value || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
    throw errorHttp("Fecha de recepción es obligatoria");
  }
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const validacion = new Date(Date.UTC(anio, mes - 1, dia));
  if (
    validacion.getUTCFullYear() !== anio ||
    validacion.getUTCMonth() !== mes - 1 ||
    validacion.getUTCDate() !== dia
  ) {
    throw errorHttp("Fecha de recepción no es válida");
  }
  return fecha;
};

const normalizarFechaGasto = (value) => {
  try {
    return normalizarFechaRecepcion(value);
  } catch {
    throw errorHttp("Fecha del gasto no es válida");
  }
};

const serializar = (registro) => {
  const plain = registro?.get ? registro.get({ plain: true }) : registro;
  return {
    ...plain,
    valor: Number(plain.valor),
    usuario: plain.vendedor?.nombre || "",
  };
};

const crear = async ({ user, data, evidencia }) => {
  if (!user?.id) {
    throw errorHttp("No se pudo determinar el usuario", 403);
  }
  const registro = await GastoVendedor.create({
    vendedorId: user.id,
    producto: normalizarTexto(data.producto, "Producto", 200),
    valor: normalizarValor(data.valor),
    documento: normalizarDocumento(data.documento),
    fechaGasto: normalizarFechaGasto(data.fechaGasto),
    evidencia,
  });
  return serializar(registro);
};

const crearEntregaCaja = async ({ user, data = {} }) => {
  if (!user?.id) throw errorHttp("No se pudo determinar el usuario", 403);
  const usuarioId = Number(data.usuarioId);
  if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
    throw errorHttp("Usuario es obligatorio");
  }
  const usuario = await Usuario.findByPk(usuarioId, { attributes: ["id", "nombre"] });
  if (!usuario) throw errorHttp("Usuario no encontrado", 404);
  const entrega = await CajaUsuarioEntrega.create({
    usuarioId,
    valorInicial: normalizarValor(data.valor),
    fechaRecepcion: normalizarFechaRecepcion(data.fechaRecepcion),
    creadoPorId: user.id,
  });
  const plain = entrega?.get ? entrega.get({ plain: true }) : entrega;
  return {
    ...plain,
    valorInicial: Number(plain.valorInicial),
    descontado: 0,
    saldo: Number(plain.valorInicial),
    usuario: usuario.nombre || "",
  };
};

const actualizar = async ({ id, data }) => {
  const registro = await GastoVendedor.findByPk(id, {
    include: [{ model: Usuario, as: "vendedor", attributes: ["id", "nombre"] }],
  });
  if (!registro) throw errorHttp("Gasto no encontrado", 404);
  await registro.update({
    producto: normalizarTexto(data.producto, "Producto", 200),
    valor: normalizarValor(data.valor),
    documento: normalizarDocumento(data.documento),
  });
  return serializar(registro);
};

const eliminar = async ({ id }) => {
  const registro = await GastoVendedor.findByPk(id);
  if (!registro) throw errorHttp("Gasto no encontrado", 404);
  const evidencia = registro.evidencia || null;
  await registro.destroy();
  return { id: registro.id, evidencia };
};

const construirWhere = ({ user, query, soloPropios = false }) => {
  const where = {};
  if (soloPropios) where.vendedorId = user.id;
  if (query.fechaInicio || query.fechaFin) {
    where.fechaGasto = {};
    if (query.fechaInicio) {
      where.fechaGasto[Op.gte] = normalizarFechaGasto(query.fechaInicio);
    }
    if (query.fechaFin) {
      where.fechaGasto[Op.lte] = normalizarFechaGasto(query.fechaFin);
    }
  }
  if (query.usuarioId && !soloPropios) where.vendedorId = query.usuarioId;
  if (query.documento) where.documento = normalizarDocumento(query.documento);
  const busqueda = String(query.busqueda || "").trim().slice(0, 100);
  if (busqueda) {
    where[Op.or] = [
      { producto: { [Op.iLike]: `%${busqueda}%` } },
      { documento: { [Op.iLike]: `%${busqueda}%` } },
    ];
  }
  return where;
};

const calcularControlCaja = async (query = {}) => {
  const entregas = await CajaUsuarioEntrega.findAll({
    include: [{ model: Usuario, as: "usuario", attributes: ["id", "nombre"] }],
    order: [["fechaRecepcion", "ASC"], ["id", "ASC"]],
  });
  const registros = (entregas || []).map((entrega) => {
    const plain = entrega?.get ? entrega.get({ plain: true }) : entrega;
    return {
      ...plain,
      valorInicial: Number(plain.valorInicial),
      descontado: 0,
      saldo: Number(plain.valorInicial),
      usuario: plain.usuario?.nombre || "",
    };
  });
  if (registros.length) {
    const gastos = await GastoVendedor.findAll({
      attributes: ["id", "valor", "fechaGasto"],
      order: [["fechaGasto", "ASC"], ["id", "ASC"]],
      raw: true,
    });
    for (const gasto of gastos || []) {
      const fechaGasto = gasto.fechaGasto || "";
      let vigente = null;
      for (const entrega of registros) {
        if (entrega.fechaRecepcion <= fechaGasto) vigente = entrega;
        else break;
      }
      if (vigente) vigente.descontado += Number(gasto.valor || 0);
    }
  }
  const visibles = registros
    .filter((item) => !query.fechaInicio || item.fechaRecepcion >= query.fechaInicio)
    .filter((item) => !query.fechaFin || item.fechaRecepcion <= query.fechaFin)
    .map((item) => ({
      ...item,
      descontado: Number(item.descontado.toFixed(2)),
      saldo: Number((item.valorInicial - item.descontado).toFixed(2)),
    }))
    .reverse();
  return {
    entregasCaja: visibles,
    resumenCaja: visibles.reduce((resumen, item) => ({
      recibido: Number((resumen.recibido + item.valorInicial).toFixed(2)),
      descontado: Number((resumen.descontado + item.descontado).toFixed(2)),
      saldo: Number((resumen.saldo + item.saldo).toFixed(2)),
    }), { recibido: 0, descontado: 0, saldo: 0 }),
  };
};

const listar = async ({ user, query = {}, soloPropios = false }) => {
  const pagina = Math.max(Number.parseInt(query.pagina, 10) || 1, 1);
  const limite = Math.min(Math.max(Number.parseInt(query.limite, 10) || 25, 10), 100);
  if (query.fechaInicio && query.fechaFin && query.fechaInicio > query.fechaFin) {
    throw errorHttp("La fecha inicial no puede ser mayor que la fecha final");
  }
  const [{ count, rows }, controlCaja] = await Promise.all([
    GastoVendedor.findAndCountAll({
      where: construirWhere({ user, query, soloPropios }),
      include: [
        { model: Usuario, as: "vendedor", attributes: ["id", "nombre"] },
      ],
      order: [["fechaGasto", "DESC"], ["id", "DESC"]],
      limit: limite,
      offset: (pagina - 1) * limite,
    }),
    soloPropios ? Promise.resolve({}) : calcularControlCaja(query),
  ]);
  return {
    gastos: rows.map(serializar),
    ...controlCaja,
    paginacion: {
      pagina,
      limite,
      total: Number(count),
      totalPaginas: Math.max(Math.ceil(Number(count) / limite), 1),
    },
  };
};

module.exports = {
  actualizar,
  crear,
  crearEntregaCaja,
  eliminar,
  listar,
  normalizarDocumento,
  normalizarFechaRecepcion,
  normalizarFechaGasto,
  normalizarValor,
};

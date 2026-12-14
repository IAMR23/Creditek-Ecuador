const { Op } = require("sequelize");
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
    evidencia,
  });
  return serializar(registro);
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

const construirWhere = ({ user, query, soloPropios = false }) => {
  const where = {};
  if (soloPropios) where.vendedorId = user.id;
  if (query.fechaInicio || query.fechaFin) {
    where.createdAt = {};
    if (query.fechaInicio) {
      where.createdAt[Op.gte] = new Date(`${query.fechaInicio}T00:00:00-05:00`);
    }
    if (query.fechaFin) {
      where.createdAt[Op.lte] = new Date(`${query.fechaFin}T23:59:59-05:00`);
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

const listar = async ({ user, query = {}, soloPropios = false }) => {
  const pagina = Math.max(Number.parseInt(query.pagina, 10) || 1, 1);
  const limite = Math.min(Math.max(Number.parseInt(query.limite, 10) || 25, 10), 100);
  if (query.fechaInicio && query.fechaFin && query.fechaInicio > query.fechaFin) {
    throw errorHttp("La fecha inicial no puede ser mayor que la fecha final");
  }
  const { count, rows } = await GastoVendedor.findAndCountAll({
    where: construirWhere({ user, query, soloPropios }),
    include: [
      { model: Usuario, as: "vendedor", attributes: ["id", "nombre"] },
    ],
    order: [["createdAt", "DESC"], ["id", "DESC"]],
    limit: limite,
    offset: (pagina - 1) * limite,
  });
  return {
    gastos: rows.map(serializar),
    paginacion: {
      pagina,
      limite,
      total: Number(count),
      totalPaginas: Math.max(Math.ceil(Number(count) / limite), 1),
    },
  };
};

module.exports = { actualizar, crear, listar, normalizarDocumento, normalizarValor };

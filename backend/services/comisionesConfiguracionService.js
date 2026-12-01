const { Op } = require("sequelize");
const ComisionConfiguracion = require("../models/ComisionConfiguracion");
const RolPago = require("../models/RolPago");
const Usuario = require("../models/Usuario");

const toNumberOrNull = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const serializarComision = (comision) => ({
  id: comision.id,
  rolPagoId: comision.rolPagoId || null,
  rolPago: comision.rolPago || null,
  usuarioId: comision.usuarioId || null,
  usuario: comision.usuario || null,
  grupo: comision.grupo,
  subgrupo: comision.subgrupo || "",
  periodo: comision.periodo,
  unidadesVendidas: comision.unidadesVendidas || "",
  comisionPorEquipo:
    comision.comisionPorEquipo === null ? null : Number(comision.comisionPorEquipo),
  porcentaje: comision.porcentaje === null ? null : Number(comision.porcentaje),
  promedioPorVendedor: comision.promedioPorVendedor || "",
  bono: comision.bono === null ? null : Number(comision.bono),
  valorAproximado: comision.valorAproximado || "",
  notas: comision.notas || "",
  orden: Number(comision.orden || 0),
  activo: Boolean(comision.activo),
  createdAt: comision.createdAt,
  updatedAt: comision.updatedAt,
});

const parseExplicitRange = (value) => {
  const raw = String(value || "").trim();
  const closed = raw.match(/^(\d+)\s*(?:-|a)\s*(\d+)$/i);
  if (closed) return { min: Number(closed[1]), max: Number(closed[2]) };
  const open = raw.match(/^(\d+)\s*(?:\.{3}|…|â€¦)$/i);
  if (open) return { min: Number(open[1]), max: null };
  return null;
};

const rangesOverlap = (first, second) =>
  first.min <= (second.max === null ? Infinity : second.max) &&
  second.min <= (first.max === null ? Infinity : first.max);

const getCommissionIncludes = () => [
  { model: RolPago, as: "rolPago", attributes: ["id", "cargo", "nivel"], required: false },
  { model: Usuario, as: "usuario", attributes: ["id", "nombre", "rolPagoId", "activo"], required: false },
];

const validateParticularTable = async (data, currentId = null) => {
  if (data.activo === false) return;
  const currentRange = parseExplicitRange(data.unidadesVendidas);
  if (!data.usuarioId) {
    if (!currentRange) return;
    const generalRows = await ComisionConfiguracion.findAll({
      where: {
        id: currentId ? { [Op.ne]: currentId } : { [Op.ne]: 0 },
        usuarioId: null,
        rolPagoId: data.rolPagoId,
        periodo: data.periodo,
        subgrupo: data.subgrupo,
        activo: true,
      },
    });
    if (generalRows.some((row) => {
      const candidate = parseExplicitRange(row.unidadesVendidas);
      return candidate && rangesOverlap(currentRange, candidate);
    })) {
      const error = new Error("El rango se solapa con otra regla general activa del mismo cargo, subgrupo y periodo");
      error.statusCode = 400;
      throw error;
    }
    return;
  }
  if (!currentRange || currentRange.min > (currentRange.max ?? Infinity)) {
    const error = new Error("Las comisiones particulares requieren un rango explícito válido");
    error.statusCode = 400;
    throw error;
  }

  const rows = await ComisionConfiguracion.findAll({
    where: {
      id: currentId ? { [Op.ne]: currentId } : { [Op.ne]: 0 },
      usuarioId: data.usuarioId,
      rolPagoId: data.rolPagoId,
      periodo: "COMISION_SEMANAL",
      activo: true,
    },
  });
  if (rows.some((row) => {
    const candidate = parseExplicitRange(row.unidadesVendidas);
    return candidate && rangesOverlap(currentRange, candidate);
  })) {
    const error = new Error("El rango se solapa con otro escalón activo de la misma tabla particular");
    error.statusCode = 400;
    throw error;
  }
};

const normalizarPayload = async (payload = {}) => {
  const rolPagoId = Number(payload.rolPagoId);
  const periodo = String(payload.periodo || "").trim();
  const hasUsuarioId = payload.usuarioId !== null && payload.usuarioId !== undefined &&
    String(payload.usuarioId).trim() !== "";
  const usuarioId = hasUsuarioId ? Number(payload.usuarioId) : null;

  if (!Number.isInteger(rolPagoId) || rolPagoId <= 0) {
    const error = new Error("Debe seleccionar un cargo de Roles de Pago");
    error.statusCode = 400;
    throw error;
  }
  const rolPago = await RolPago.findOne({ where: { id: rolPagoId, activo: true } });
  if (!rolPago) {
    const error = new Error("El rol de pago seleccionado no existe o esta inactivo");
    error.statusCode = 400;
    throw error;
  }
  if (!periodo) throw new Error("El periodo es obligatorio");

  if (usuarioId !== null) {
    if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
      const error = new Error("Debe seleccionar un usuario válido");
      error.statusCode = 400;
      throw error;
    }
    if (periodo !== "COMISION_SEMANAL") {
      const error = new Error("Las reglas particulares solo aplican a la comisión semanal");
      error.statusCode = 400;
      throw error;
    }
    const usuario = await Usuario.findByPk(usuarioId, {
      include: [{ model: RolPago, as: "rolesPago", attributes: ["id"], through: { attributes: [] }, required: false }],
    });
    const rolesCompatibles = new Set([
      Number(usuario?.rolPagoId || 0),
      ...(usuario?.rolesPago || []).map((item) => Number(item.id)),
    ]);
    if (!usuario || !usuario.activo || !rolesCompatibles.has(rolPagoId)) {
      const error = new Error("El usuario no está activo o no tiene asignado el cargo seleccionado");
      error.statusCode = 400;
      throw error;
    }
    const comisionParticular = toNumberOrNull(payload.comisionPorEquipo);
    if (toNumberOrNull(payload.porcentaje) !== null || comisionParticular === null || comisionParticular < 0) {
      const error = new Error("La comisión particular debe configurarse en dólares por equipo");
      error.statusCode = 400;
      throw error;
    }
  }

  return {
    rolPagoId,
    usuarioId,
    grupo: rolPago.cargo,
    subgrupo: usuarioId === null && payload.subgrupo ? String(payload.subgrupo).trim() : null,
    periodo,
    unidadesVendidas: payload.unidadesVendidas
      ? String(payload.unidadesVendidas).trim()
      : null,
    comisionPorEquipo: toNumberOrNull(payload.comisionPorEquipo),
    porcentaje: toNumberOrNull(payload.porcentaje),
    promedioPorVendedor: payload.promedioPorVendedor
      ? String(payload.promedioPorVendedor).trim()
      : null,
    bono: toNumberOrNull(payload.bono),
    valorAproximado: usuarioId === null && payload.valorAproximado
      ? String(payload.valorAproximado).trim()
      : null,
    notas: usuarioId === null && payload.notas ? String(payload.notas).trim() : null,
    orden: usuarioId === null ? Number(payload.orden || 0) : 0,
    activo: payload.activo === undefined ? true : Boolean(payload.activo),
  };
};

const listarComisiones = async ({
  grupo,
  rolPagoId,
  periodo,
  activo = "true",
  q,
  usuarioId,
  aplicacion,
} = {}) => {
  const where = {};

  if (grupo) where.grupo = String(grupo).trim();
  if (rolPagoId) where.rolPagoId = Number(rolPagoId);
  if (periodo) where.periodo = String(periodo).trim();
  if (usuarioId) where.usuarioId = Number(usuarioId);
  if (aplicacion === "general") where.usuarioId = null;
  if (aplicacion === "particular") where.usuarioId = { [Op.ne]: null };
  if (q) {
    const term = `%${String(q).trim()}%`;
    where[Op.or] = [
      { grupo: { [Op.iLike]: term } },
      { subgrupo: { [Op.iLike]: term } },
      { unidadesVendidas: { [Op.iLike]: term } },
      { valorAproximado: { [Op.iLike]: term } },
      { notas: { [Op.iLike]: term } },
    ];
  }
  if (activo !== "" && activo !== "todos" && activo !== "all") {
    where.activo = ["true", "1", "si", "sí"].includes(
      String(activo).trim().toLowerCase(),
    );
  }

  const registros = await ComisionConfiguracion.findAll({
    where,
    include: getCommissionIncludes(),
    order: [
      ["grupo", "ASC"],
      ["periodo", "ASC"],
      ["orden", "ASC"],
      ["id", "ASC"],
    ],
  });

  return registros.map(serializarComision);
};

const listarUsuariosDisponibles = async () =>
  Usuario.findAll({
    where: { activo: true },
    attributes: ["id", "nombre", "rolPagoId"],
    include: [
      { model: RolPago, as: "rolPago", attributes: ["id", "cargo"], required: false },
      {
        model: RolPago,
        as: "rolesPago",
        attributes: ["id", "cargo"],
        through: { attributes: [] },
        required: false,
      },
    ],
    order: [["nombre", "ASC"]],
  });

const obtenerComision = async (id) => {
  const comision = await ComisionConfiguracion.findByPk(id, { include: getCommissionIncludes() });

  if (!comision) {
    const error = new Error("Configuracion de comision no encontrada");
    error.statusCode = 404;
    throw error;
  }

  return serializarComision(comision);
};

const crearComision = async (payload) => {
  const data = await normalizarPayload(payload);
  await validateParticularTable(data);
  return serializarComision(await ComisionConfiguracion.create(data));
};

const actualizarComision = async (id, payload) => {
  const comision = await ComisionConfiguracion.findByPk(id);

  if (!comision) {
    const error = new Error("Configuracion de comision no encontrada");
    error.statusCode = 404;
    throw error;
  }

  const data = await normalizarPayload({ ...comision.toJSON(), ...payload });
  await validateParticularTable(data, comision.id);
  await comision.update(data);
  return serializarComision(comision);
};

const desactivarComision = async (id) => {
  const comision = await ComisionConfiguracion.findByPk(id);

  if (!comision) {
    const error = new Error("Configuracion de comision no encontrada");
    error.statusCode = 404;
    throw error;
  }

  await comision.update({ activo: false });
  return serializarComision(comision);
};

module.exports = {
  listarComisiones,
  listarUsuariosDisponibles,
  obtenerComision,
  crearComision,
  actualizarComision,
  desactivarComision,
};

const Usuario = require("../models/Usuario");
const UphoneUsuarioAsignacion = require("../models/UphoneUsuarioAsignacion");
const { listarNormalizaciones, normalizarClave } = require("./uphoneUsuariosNormalizacionService");

const AGENCIAS = ["SANGOLQUI", "CAUPICHO", "CHILLOGALLO", "NUEVA AURORA"];
const errorValidacion = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

const normalizarAgencia = (value) => String(value || "").trim().toUpperCase();
const canalPorAgencia = (agencia) => agencia === "CHILLOGALLO" ? "Call Center" : "Piso";

const listarConfiguracion = async () => {
  const [base, asignaciones] = await Promise.all([
    listarNormalizaciones(),
    UphoneUsuarioAsignacion.findAll({ raw: true }),
  ]);
  const porClave = new Map(asignaciones.map((item) => [normalizarClave(item.usuarioUphone), item]));
  const usuariosPorId = new Map(base.usuarios.map((usuario) => [Number(usuario.id), usuario]));
  return {
    usuarios: base.usuarios,
    normalizaciones: base.normalizaciones.map((fila) => {
      const asignacion = porClave.get(normalizarClave(fila.usuarioUphone));
      if (!asignacion) return fila;
      return {
        ...fila,
        agenciaUphone: asignacion.agenciaUphone,
        canal: asignacion.canal,
        usuarioRve: usuariosPorId.get(Number(asignacion.usuarioId)) || null,
      };
    }),
    asignaciones: asignaciones.map((item) => ({
      usuarioUphone: normalizarClave(item.usuarioUphone),
      agenciaUphone: item.agenciaUphone,
      canal: item.canal,
      usuarioRve: usuariosPorId.get(Number(item.usuarioId)) || null,
    })),
  };
};

const guardarConfiguracion = async ({ usuarioUphone, usuarioId, agenciaUphone }) => {
  const clave = normalizarClave(usuarioUphone);
  const agencia = normalizarAgencia(agenciaUphone);
  const id = usuarioId === null || usuarioId === undefined || usuarioId === "" ? null : Number(usuarioId);
  if (!clave || clave.length > 100) throw errorValidacion("La clave Uphone no es válida");
  if (!AGENCIAS.includes(agencia)) throw errorValidacion("La agencia Uphone no es válida");
  if (id !== null && (!Number.isInteger(id) || id < 1)) throw errorValidacion("El usuario seleccionado no es válido");
  if (id !== null && !(await Usuario.findByPk(id))) throw errorValidacion("El usuario de RVE no existe", 404);

  const datos = { usuarioUphone: clave, usuarioId: id, agenciaUphone: agencia, canal: canalPorAgencia(agencia) };
  const existente = await UphoneUsuarioAsignacion.findOne({ where: { usuarioUphone: clave } });
  const asignacion = existente ? await existente.update(datos) : await UphoneUsuarioAsignacion.create(datos);
  return { ...datos, id: Number(asignacion.id) };
};

module.exports = { AGENCIAS, canalPorAgencia, guardarConfiguracion, listarConfiguracion };

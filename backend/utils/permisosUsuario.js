const normalizarPermiso = (valor) =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const tienePermisoUsuario = (req, permiso) => {
  const permisoNormalizado = normalizarPermiso(permiso);
  return (req.user?.permisos || []).some(
    (item) => normalizarPermiso(item) === permisoNormalizado,
  );
};

// Los permisos se asignan al usuario, no a una relacion usuario-agencia.
// Administracion conserva el mismo alcance global que ya tenia.
const tieneAccesoGlobalLogistica = (req) =>
  tienePermisoUsuario(req, "Logistica") ||
  tienePermisoUsuario(req, "Administracion");

module.exports = {
  normalizarPermiso,
  tienePermisoUsuario,
  tieneAccesoGlobalLogistica,
};

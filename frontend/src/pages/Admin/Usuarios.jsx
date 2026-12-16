import { useEffect, useMemo, useState } from "react";
import axios from "axios";
import Swal from "sweetalert2";
import { API_URL } from "../../../config";
import { api } from "../../api/client";
import {
  obtenerAgenciaUsuarioUphone,
  obtenerUsuarioUphoneCanonico,
  USUARIOS_UPHONE_POR_AGENCIA,
} from "../../config/usuariosUphone";

const normalizeText = (value) => (value?.trim() ? value.trim() : null);
const FILTROS_USUARIOS_STORAGE = "administracionUsuariosFiltros";
const REGISTROS_USUARIOS_STORAGE = "administracionUsuariosPorPagina";
const REGISTROS_POR_PAGINA_PERMITIDOS = [10, 25, 50];

const obtenerFiltrosGuardados = () => {
  try {
    const filtros = JSON.parse(
      localStorage.getItem(FILTROS_USUARIOS_STORAGE) || "{}",
    );

    return {
      q: typeof filtros.q === "string" ? filtros.q : "",
      rolId: typeof filtros.rolId === "string" ? filtros.rolId : "",
      activo: ["", "true", "false"].includes(filtros.activo)
        ? filtros.activo
        : "",
    };
  } catch {
    return { q: "", rolId: "", activo: "" };
  }
};

const obtenerRegistrosPorPagina = () => {
  const cantidad = Number(localStorage.getItem(REGISTROS_USUARIOS_STORAGE));
  return REGISTROS_POR_PAGINA_PERMITIDOS.includes(cantidad) ? cantidad : 10;
};

const JORNADAS_LABORALES = [
  { value: "tiempo_completo", label: "Tiempo completo" },
  { value: "tres_cuartos_tiempo", label: "75% de tiempo" },
  { value: "medio_tiempo", label: "Medio tiempo" },
];
const etiquetaJornadaLaboral = (value) =>
  JORNADAS_LABORALES.find((jornada) => jornada.value === value)?.label ||
  "Tiempo completo";
const getRolesPagoUsuario = (usuario) =>
  usuario?.rolesPago?.length
    ? usuario.rolesPago
    : usuario?.rolPago
      ? [usuario.rolPago]
      : [];

const obtenerCamposObligatoriosFaltantes = (
  datos,
  {
    passwordObligatoria = false,
    cargoSalarialObligatorio = false,
  } = {},
) => {
  const faltantes = [];

  if (!String(datos.email || "").trim()) faltantes.push("Correo electrónico");
  if (!String(datos.usuario || "").trim()) faltantes.push("Nombre de usuario");
  if (passwordObligatoria && !String(datos.password || "").trim()) {
    faltantes.push("Contraseña");
  }
  if (!Array.isArray(datos.rolIds) || datos.rolIds.length === 0) {
    faltantes.push("Al menos un rol");
  }
  if (
    cargoSalarialObligatorio &&
    (!Array.isArray(datos.rolesPagoIds) || datos.rolesPagoIds.length === 0)
  ) {
    faltantes.push("Al menos un cargo salarial");
  }

  return faltantes;
};

const obtenerMensajeError = (error, mensajePredeterminado) => {
  const respuesta = error.response?.data;
  const detalles = Array.isArray(respuesta?.details)
    ? respuesta.details
    : respuesta?.detail
      ? [respuesta.detail]
      : [];
  const mensajes = [
    respuesta?.message || mensajePredeterminado,
    ...detalles,
  ].filter(Boolean);

  return [...new Set(mensajes)].join("\n");
};

const renderizarSelectorUsuarioUphone = ({
  value,
  onChange,
  usuarios,
  usuarioId = null,
}) => {
  const agenciaSeleccionada = obtenerAgenciaUsuarioUphone(value);
  const valorSeleccionado = obtenerUsuarioUphoneCanonico(value);
  const valorFueraDelCatalogo = value && !agenciaSeleccionada;
  const estaAsignadoAOtroUsuario = (usuarioUphone) =>
    usuarios.some(
      (usuario) =>
        String(usuario.usuarioUphone || "").trim().toLowerCase() ===
          usuarioUphone.toLowerCase() &&
        Number(usuario.id) !== Number(usuarioId),
    );

  return (
    <div className="space-y-1.5">
      <label className="text-sm font-semibold text-slate-700">
        Usuario Uphone
      </label>
      <select
        className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
        value={valorSeleccionado}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Sin usuario Uphone</option>
        {valorFueraDelCatalogo ? (
          <optgroup label="SIN AGENCIA CONFIGURADA">
            <option value={valorSeleccionado}>{valorSeleccionado}</option>
          </optgroup>
        ) : null}
        {USUARIOS_UPHONE_POR_AGENCIA.map(({ agencia, usuarios: opciones }) => (
          <optgroup key={agencia} label={agencia}>
            {opciones.map((usuarioUphone) => {
              const asignado = estaAsignadoAOtroUsuario(usuarioUphone);
              return (
                <option
                  key={usuarioUphone}
                  value={usuarioUphone}
                  disabled={asignado}
                >
                  {usuarioUphone}{asignado ? " - ASIGNADO" : ""}
                </option>
              );
            })}
          </optgroup>
        ))}
      </select>
      {value ? (
        <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">Usuario:</span>{" "}
          {valorSeleccionado}
          <span className="mx-2 text-slate-300">|</span>
          <span className="font-semibold text-slate-800">Agencia:</span>{" "}
          {agenciaSeleccionada || "Sin agencia configurada"}
        </div>
      ) : (
        <p className="text-xs text-slate-500">Campo opcional.</p>
      )}
    </div>
  );
};

export default function Usuarios() {
  const [usuarios, setUsuarios] = useState([]);
  const [roles, setRoles] = useState([]);
  const [rolesPago, setRolesPago] = useState([]);
  const [loading, setLoading] = useState(false);
  const [buscandoUsuarioAbs, setBuscandoUsuarioAbs] = useState(false);

  const [filters, setFilters] = useState(obtenerFiltrosGuardados);
  const [paginaActual, setPaginaActual] = useState(1);
  const [registrosPorPagina, setRegistrosPorPagina] = useState(
    obtenerRegistrosPorPagina,
  );

  const [form, setForm] = useState({
    nombre: "",
    cedula: "",
    email: "",
    usuario: "",
    usuarioUphone: "",
    password: "",
    rolId: "",
    rolIds: [],
    rolesPagoIds: [],
    fechaIngreso: "",
    fechaSalida: "",
    jornadaLaboral: "tiempo_completo",
    afiliadoIess: true,
    activoNomina: true,
    numeroCuenta: "",
    entidadFinanciera: "",
    direccion: "",
    telefono: "",
  });

  const [editModal, setEditModal] = useState(false);
  const [editForm, setEditForm] = useState({
    id: null,
    nombre: "",
    cedula: "",
    email: "",
    usuario: "",
    usuarioUphone: "",
    password: "",
    rolId: "",
    rolIds: [],
    rolesPagoIds: [],
    fechaIngreso: "",
    fechaSalida: "",
    jornadaLaboral: "tiempo_completo",
    afiliadoIess: true,
    activoNomina: true,
    numeroCuenta: "",
    entidadFinanciera: "",
    direccion: "",
    telefono: "",
    activo: true,
  });

  const abrirModalEditar = (usuario) => {
    const rolIds = usuario.roles?.length
      ? usuario.roles.map((rol) => String(rol.id))
      : usuario.rol?.id
        ? [String(usuario.rol.id)]
        : [];
    const rolesPagoIds = getRolesPagoUsuario(usuario).map((rolPago) =>
      String(rolPago.id),
    );

    setEditForm({
      id: usuario.id,
      nombre: usuario.nombre || "",
      cedula: usuario.cedula || "",
      email: usuario.email || "",
      usuario: usuario.usuario || "",
      usuarioUphone: usuario.usuarioUphone || "",
      password: "",
      rolId: rolIds[0] || "",
      rolIds,
      rolesPagoIds,
      fechaIngreso: usuario.fechaIngreso || "",
      fechaSalida: usuario.fechaSalida || "",
      jornadaLaboral: usuario.jornadaLaboral || "tiempo_completo",
      afiliadoIess: usuario.afiliadoIess ?? true,
      activoNomina: usuario.activoNomina ?? true,
      numeroCuenta: usuario.numeroCuenta || "",
      entidadFinanciera: usuario.entidadFinanciera || "",
      direccion: usuario.direccion || "",
      telefono: usuario.telefono || "",
      activo: !!usuario.activo,
    });
    setEditModal(true);
  };

  const cerrarModalEditar = () => {
    setEditModal(false);
    setEditForm({
      id: null,
      nombre: "",
      cedula: "",
      email: "",
      usuario: "",
      usuarioUphone: "",
      password: "",
      rolId: "",
      rolIds: [],
      rolesPagoIds: [],
      fechaIngreso: "",
      fechaSalida: "",
      jornadaLaboral: "tiempo_completo",
      afiliadoIess: true,
      activoNomina: true,
      numeroCuenta: "",
      entidadFinanciera: "",
      direccion: "",
      telefono: "",
      activo: true,
    });
  };

  const cargarUsuarios = async () => {
    const res = await axios.get(`${API_URL}/usuarios`, {
      params: { incluirInactivos: true },
    });
    setUsuarios(res.data);
  };

  const cargarRoles = async () => {
    const res = await axios.get(`${API_URL}/rol`);
    setRoles(res.data);
  };

  const cargarRolesPago = async () => {
    try {
      const { data } = await api.get("/api/contabilidad/roles-pago");
      setRolesPago(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error cargando roles de pago", error);
      setRolesPago([]);
    }
  };

  const toggleRol = (estado, setEstado, rolId) => {
    setEstado((prev) => {
      const rolIds = prev.rolIds || [];
      const existe = rolIds.includes(String(rolId));
      const nuevosRolIds = existe
        ? rolIds.filter((id) => id !== String(rolId))
        : [...rolIds, String(rolId)];

      return {
        ...prev,
        rolIds: nuevosRolIds,
        rolId: nuevosRolIds[0] || "",
      };
    });
  };

  useEffect(() => {
    cargarUsuarios();
    cargarRoles();
    cargarRolesPago();
  }, []);

  const jalarUsuarioDesdeAbs = async () => {
    const cedula = String(form.cedula || "").trim();

    if (!cedula) {
      await Swal.fire({
        icon: "warning",
        title: "Cédula requerida",
        text: "Ingresa la cédula del usuario que deseas buscar en ABS.",
      });
      return;
    }

    try {
      setBuscandoUsuarioAbs(true);
      const { data } = await api.get(
        `/api/usuarios-abs/por-cedula/${encodeURIComponent(cedula)}`,
      );

      if (!data?.encontrado || !data?.usuario) {
        await Swal.fire({
          icon: "info",
          title: "Usuario no encontrado",
          text: "No existe un usuario en ABS con la cédula indicada.",
        });
        return;
      }

      if (data?.existeEnRve && data?.vinculadoPorCedula) {
        const confirmacion = await Swal.fire({
          icon: "question",
          title: "Usuario encontrado en ambos sistemas",
          html:
            "La cédula ya vincula las dos cuentas.<br/><br/>" +
            "¿Deseas actualizar en RVE los datos personales y fechas desde ABS?<br/>" +
            "<strong>Se conservarán contraseña, correo/usuario de acceso, roles, agencias y cargo salarial de RVE.</strong>",
          showCancelButton: true,
          confirmButtonText: "Actualizar desde ABS",
          cancelButtonText: "Cancelar",
          confirmButtonColor: "#059669",
        });

        if (!confirmacion.isConfirmed) return;

        const { data: actualizacion } = await api.patch(
          `/api/usuarios-abs/por-cedula/${encodeURIComponent(cedula)}`,
        );
        await cargarUsuarios();

        await Swal.fire({
          icon: "success",
          title: "Usuarios vinculados por cédula",
          text: actualizacion?.actualizado
            ? "Los datos personales de RVE fueron actualizados desde ABS."
            : "Los usuarios ya estaban unificados y no fue necesario cambiar datos.",
        });
        return;
      }

      const usuarioAbs = data.usuarioAbs || data.usuario;
      setForm((actual) => ({
        ...actual,
        nombre: usuarioAbs.nombre || "",
        cedula: usuarioAbs.cedula || cedula,
        email: usuarioAbs.email || "",
        usuario: usuarioAbs.usuario || "",
        fechaIngreso: usuarioAbs.fechaIngreso || "",
        fechaSalida: usuarioAbs.fechaSalida || "",
        numeroCuenta: usuarioAbs.numeroCuenta || "",
        direccion: usuarioAbs.direccion || "",
        telefono: usuarioAbs.telefono || "",
      }));

      await Swal.fire({
        icon: "success",
        title: "Usuario encontrado en ABS",
        text:
          "Los datos fueron precargados. Completa la contraseña, los roles y la configuración propia de RVE antes de crear el usuario.",
      });
    } catch (error) {
      await Swal.fire({
        icon: "error",
        title: "No se pudo consultar ABS",
        text: obtenerMensajeError(
          error,
          "No se pudo consultar el usuario en ABS.",
        ),
      });
    } finally {
      setBuscandoUsuarioAbs(false);
    }
  };

  const toggleRolPago = (setEstado, rolPagoId) => {
    setEstado((prev) => {
      const rolesPagoIds = prev.rolesPagoIds || [];
      const id = String(rolPagoId);
      const nuevosRolesPagoIds = rolesPagoIds.includes(id)
        ? rolesPagoIds.filter((currentId) => currentId !== id)
        : [...rolesPagoIds, id];

      return {
        ...prev,
        rolesPagoIds: nuevosRolesPagoIds,
      };
    });
  };

  const crearUsuario = async (e) => {
    e.preventDefault();
    const camposFaltantes = obtenerCamposObligatoriosFaltantes(form, {
      passwordObligatoria: true,
      cargoSalarialObligatorio: true,
    });

    if (camposFaltantes.length > 0) {
      await Swal.fire({
        icon: "warning",
        title: "Campos obligatorios",
        text: `Complete: ${camposFaltantes.join(", ")}.`,
      });
      return;
    }

    try {
      setLoading(true);
      await api.post("/usuarios", {
        nombre: form.nombre,
        cedula: form.cedula,
        email: form.email,
        usuario: form.usuario,
        usuarioUphone: normalizeText(form.usuarioUphone),
        password: form.password,
        rolId: form.rolIds[0] || form.rolId,
        rolIds: form.rolIds,
        rolesPagoIds: form.rolesPagoIds,
        fechaIngreso: form.fechaIngreso || null,
        fechaSalida: form.fechaSalida || null,
        jornadaLaboral: form.jornadaLaboral,
        afiliadoIess: form.afiliadoIess,
        activoNomina: form.activoNomina,
        numeroCuenta: normalizeText(form.numeroCuenta),
        entidadFinanciera: normalizeText(form.entidadFinanciera),
        direccion: normalizeText(form.direccion),
        telefono: normalizeText(form.telefono),
      });

      setForm({
        nombre: "",
        cedula: "",
        email: "",
        usuario: "",
        usuarioUphone: "",
        password: "",
        rolId: "",
        rolIds: [],
        rolesPagoIds: [],
        fechaIngreso: "",
        fechaSalida: "",
        jornadaLaboral: "tiempo_completo",
        afiliadoIess: true,
        activoNomina: true,
        numeroCuenta: "",
        entidadFinanciera: "",
        direccion: "",
        telefono: "",
      });

      await cargarUsuarios();

      Swal.fire({
        icon: "success",
        title: "Usuario creado",
        timer: 2000,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: "No se pudo crear el usuario",
        text: obtenerMensajeError(error, "No se pudo crear el usuario"),
      });
    } finally {
      setLoading(false);
    }
  };

  const actualizarUsuario = async (e) => {
    e.preventDefault();
    const camposFaltantes = obtenerCamposObligatoriosFaltantes(editForm);

    if (camposFaltantes.length > 0) {
      await Swal.fire({
        icon: "warning",
        title: "Campos obligatorios",
        text: `Complete: ${camposFaltantes.join(", ")}.`,
      });
      return;
    }

    try {
      await api.put(`/usuarios/${editForm.id}`, {
        nombre: editForm.nombre,
        cedula: editForm.cedula,
        email: editForm.email,
        usuario: editForm.usuario,
        usuarioUphone: normalizeText(editForm.usuarioUphone),
        password: editForm.password || undefined,
        rolId: editForm.rolIds[0] || editForm.rolId,
        rolIds: editForm.rolIds,
        rolesPagoIds: editForm.rolesPagoIds,
        fechaIngreso: editForm.fechaIngreso || null,
        fechaSalida: editForm.fechaSalida || null,
        jornadaLaboral: editForm.jornadaLaboral,
        afiliadoIess: editForm.afiliadoIess,
        activoNomina: editForm.activoNomina,
        numeroCuenta: normalizeText(editForm.numeroCuenta),
        entidadFinanciera: normalizeText(editForm.entidadFinanciera),
        direccion: normalizeText(editForm.direccion),
        telefono: normalizeText(editForm.telefono),
        activo: editForm.activo,
      });

      cerrarModalEditar();
      await cargarUsuarios();

      Swal.fire({
        icon: "success",
        title: "Actualizado",
        timer: 1500,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: "No se pudo actualizar el usuario",
        text: obtenerMensajeError(error, "No se pudo actualizar el usuario"),
      });
    }
  };

  const usuariosFiltrados = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return usuarios
      .filter((u) => {
        if (!q) return true;
        const nombre = (u.nombre || "").toLowerCase();
        const email = (u.email || "").toLowerCase();
        const usuario = (u.usuario || "").toLowerCase();
        const usuarioUphone = (u.usuarioUphone || "").toLowerCase();
        const cedula = (u.cedula || "").toLowerCase();
        const telefono = (u.telefono || "").toLowerCase();
        return (
          nombre.includes(q) ||
          email.includes(q) ||
          usuario.includes(q) ||
          usuarioUphone.includes(q) ||
          cedula.includes(q) ||
          telefono.includes(q)
        );
      })
      .filter((u) => {
        if (!filters.rolId) return true;
        const rolesUsuario = u.roles?.length ? u.roles : u.rol ? [u.rol] : [];
        return rolesUsuario.some((rol) => String(rol.id) === String(filters.rolId));
      })
      .filter((u) => {
        if (filters.activo === "") return true;
        return u.activo === (filters.activo === "true");
      });
  }, [usuarios, filters]);

  const totalPaginas = Math.max(
    1,
    Math.ceil(usuariosFiltrados.length / registrosPorPagina),
  );
  const indiceInicial = (paginaActual - 1) * registrosPorPagina;
  const usuariosPaginados = usuariosFiltrados.slice(
    indiceInicial,
    indiceInicial + registrosPorPagina,
  );
  const primerRegistro = usuariosFiltrados.length ? indiceInicial + 1 : 0;
  const ultimoRegistro = Math.min(
    indiceInicial + registrosPorPagina,
    usuariosFiltrados.length,
  );

  useEffect(() => {
    localStorage.setItem(FILTROS_USUARIOS_STORAGE, JSON.stringify(filters));
  }, [filters]);

  useEffect(() => {
    localStorage.setItem(
      REGISTROS_USUARIOS_STORAGE,
      String(registrosPorPagina),
    );
  }, [registrosPorPagina]);

  useEffect(() => {
    setPaginaActual(1);
  }, [filters, registrosPorPagina]);

  useEffect(() => {
    if (paginaActual > totalPaginas) setPaginaActual(totalPaginas);
  }, [paginaActual, totalPaginas]);

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* HEADER */}
        <div className="rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-emerald-600">
                Administración
              </p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Gestión de Usuarios
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                Controla usuarios, roles, accesos y estado operativo del
                sistema.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:flex">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-xs font-medium text-slate-500">Total</p>
                <p className="text-xl font-bold text-slate-900">
                  {usuarios.length}
                </p>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="text-xs font-medium text-emerald-700">
                  Mostrando
                </p>
                <p className="text-xl font-bold text-emerald-700">
                  {usuariosFiltrados.length}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* FORM CREAR USUARIO */}
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5">
            <h2 className="text-lg font-bold text-slate-900">Crear Usuario</h2>
            <p className="mt-1 text-sm text-slate-500">
              Registra un nuevo usuario con su información personal y rol
              asignado.
            </p>
            <p className="mt-2 text-xs font-semibold text-red-600">
              Los campos marcados con * son obligatorios.
            </p>
          </div>

          <form onSubmit={crearUsuario} className="p-6">
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Nombre completo
                </label>
                <input
                  type="text"
                  placeholder="Ej: Juan Pérez"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-slate-700">
                    Cédula
                  </label>
                  <span className="text-xs font-medium text-emerald-700">
                    Importación desde ABS
                  </span>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    placeholder="Ej: 1723456789"
                    className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                    value={form.cedula}
                    onChange={(e) =>
                      setForm({ ...form, cedula: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    onClick={jalarUsuarioDesdeAbs}
                    disabled={buscandoUsuarioAbs || !form.cedula.trim()}
                    className="shrink-0 rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    {buscandoUsuarioAbs ? "Buscando..." : "Jalar desde ABS"}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Correo electrónico <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  placeholder="usuario@empresa.com"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Nombre de usuario <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ej: juan.perez"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.usuario}
                  onChange={(e) =>
                    setForm({ ...form, usuario: e.target.value.toLowerCase() })
                  }
                  pattern="[a-z0-9._-]{3,50}"
                  title="Use entre 3 y 50 letras, numeros, puntos, guiones o guiones bajos"
                  autoComplete="username"
                  required
                />
              </div>

              {renderizarSelectorUsuarioUphone({
                value: form.usuarioUphone,
                onChange: (usuarioUphone) =>
                  setForm({ ...form, usuarioUphone }),
                usuarios,
              })}

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Contraseña <span className="text-red-600">*</span>
                </label>
                <input
                  type="password"
                  placeholder="Contraseña de acceso"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.password}
                  onChange={(e) =>
                    setForm({ ...form, password: e.target.value })
                  }
                  minLength={6}
                  pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,}"
                  title="Use mínimo 6 caracteres e incluya letras y números"
                  required
                />
                <p className="text-xs text-slate-500">
                  Mínimo 6 caracteres, con letras y números.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Rol del usuario <span className="text-red-600">*</span>
                </label>
                <div
                  className="max-h-36 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3"
                  role="group"
                  aria-required="true"
                >
                  {roles.map((r) => (
                    <label key={r.id} className="mb-2 flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={(form.rolIds || []).includes(String(r.id))}
                        onChange={() => toggleRol(form, setForm, r.id)}
                        className="accent-emerald-600"
                      />
                      <span>{r.nombre}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Cargos salariales <span className="text-red-600">*</span>
                </label>
                <div
                  className="max-h-44 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3"
                  role="group"
                  aria-required="true"
                >
                  {rolesPago.map((rolPago) => (
                    <label
                      key={rolPago.id}
                      className="mb-2 flex items-start gap-2 text-sm text-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={(form.rolesPagoIds || []).includes(
                          String(rolPago.id),
                        )}
                        onChange={() => toggleRolPago(setForm, rolPago.id)}
                        className="mt-0.5 accent-emerald-600"
                      />
                      <span>
                        <span className="font-semibold">{rolPago.cargo}</span>
                        <span className="block text-xs text-slate-400">
                          {rolPago.nivel}
                        </span>
                      </span>
                    </label>
                  ))}
                  {!rolesPago.length ? (
                    <p className="text-sm text-slate-400">
                      No hay cargos salariales activos.
                    </p>
                  ) : null}
                </div>
                <p className="text-xs text-slate-500">
                  Puedes seleccionar más de uno. El mejor pagado quedará como
                  principal y el doble cargo no tendrá sanción por meta.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Teléfono
                </label>
                <input
                  type="text"
                  placeholder="Ej: 0999999999"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.telefono}
                  onChange={(e) =>
                    setForm({ ...form, telefono: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Número de cuenta
                </label>
                <input
                  type="text"
                  placeholder="Cuenta bancaria"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.numeroCuenta}
                  onChange={(e) =>
                    setForm({ ...form, numeroCuenta: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Entidad financiera
                </label>
                <input
                  type="text"
                  placeholder="Banco o cooperativa"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.entidadFinanciera}
                  onChange={(e) =>
                    setForm({ ...form, entidadFinanciera: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Fecha de ingreso
                </label>
                <input
                  type="date"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.fechaIngreso}
                  onChange={(e) =>
                    setForm({ ...form, fechaIngreso: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Fecha de salida
                </label>
                <input
                  type="date"
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.fechaSalida}
                  onChange={(e) =>
                    setForm({ ...form, fechaSalida: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Jornada laboral
                </label>
                <select
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.jornadaLaboral}
                  onChange={(e) =>
                    setForm({ ...form, jornadaLaboral: e.target.value })
                  }
                >
                  {JORNADAS_LABORALES.map((jornada) => (
                    <option key={jornada.value} value={jornada.value}>
                      {jornada.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Afiliación al IESS
                </label>
                <select
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={String(form.afiliadoIess)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      afiliadoIess: e.target.value === "true",
                    })
                  }
                >
                  <option value="true">Afiliado</option>
                  <option value="false">No afiliado</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Activo para nómina
                </label>
                <select
                  className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={String(form.activoNomina)}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      activoNomina: e.target.value === "true",
                    })
                  }
                >
                  <option value="true">Sí, incluir en nómina</option>
                  <option value="false">No, excluir de nómina</option>
                </select>
              </div>

              <div className="space-y-1.5 md:col-span-2 xl:col-span-3">
                <label className="text-sm font-semibold text-slate-700">
                  Dirección
                </label>
                <textarea
                  placeholder="Dirección domiciliaria"
                  className="min-h-[90px] w-full resize-none rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                  value={form.direccion}
                  onChange={(e) =>
                    setForm({ ...form, direccion: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="mt-6  flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="submit"
                disabled={loading}
                className="bg-black  text-white inline-flex items-center justify-center rounded-2xl  px-6 py-3 text-sm font-bold  shadow-sm transition "
              >
                {loading ? "Creando usuario..." : "Crear Usuario"}
              </button>
            </div>
          </form>
        </div>

        {/* LISTA USUARIOS */}
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-6 py-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Lista de Usuarios
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Filtra, revisa y administra usuarios registrados.
                </p>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1.5 md:col-span-2">
                <label className="text-sm font-semibold text-slate-700">
                  Buscar usuario
                </label>
                <input
                  type="text"
                  placeholder="Buscar por nombre, usuario, email, cédula o teléfono"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                  value={filters.q}
                  onChange={(e) =>
                    setFilters({ ...filters, q: e.target.value })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Filtrar por rol
                </label>
                <select
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                  value={filters.rolId}
                  onChange={(e) =>
                    setFilters({ ...filters, rolId: e.target.value })
                  }
                >
                  <option value="">Todos los roles</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">
                  Estado
                </label>
                <select
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:bg-white focus:ring-4 focus:ring-emerald-100"
                  value={filters.activo}
                  onChange={(e) =>
                    setFilters({ ...filters, activo: e.target.value })
                  }
                >
                  <option value="">Todos</option>
                  <option value="true">Activos</option>
                  <option value="false">Inactivos</option>
                </select>
              </div>
            </div>

            <div className="mt-4">
              <button
                type="button"
                onClick={() => setFilters({ q: "", rolId: "", activo: "" })}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
              >
                Limpiar filtros
              </button>
            </div>
          </div>

          {/* DESKTOP TABLE */}
          <div className="hidden overflow-hidden lg:block">
            <table className="w-full table-fixed border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <th className="w-[15%] px-3 py-4 text-left">Usuario</th>
                  <th className="w-[9%] px-3 py-4 text-left">Cédula</th>
                  <th className="w-[12%] px-3 py-4 text-left">Contacto</th>
                  <th className="w-[10%] px-3 py-4 text-left">Rol</th>
                  <th className="w-[12%] px-3 py-4 text-left">Cargo salarial</th>
                  <th className="w-[10%] px-3 py-4 text-left">Ingreso</th>
                  <th className="w-[14%] px-3 py-4 text-left">Condición laboral</th>
                  <th className="w-[9%] px-3 py-4 text-left">Estado</th>
                  <th className="w-[9%] px-3 py-4 text-center">Acciones</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 [&_td]:overflow-hidden [&_td]:break-words [&_td]:px-3 [&_td]:align-top">
                {usuariosPaginados.map((u) => (
                  <tr key={u.id} className="transition hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {u.nombre}
                        </p>
                        <p className="text-xs font-medium text-emerald-700">
                          @{u.usuario || "sin-usuario"}
                        </p>
                        <p className="text-xs text-slate-500">
                          Uphone: {u.usuarioUphone || "-"}
                          {u.usuarioUphone
                            ? ` · ${obtenerAgenciaUsuarioUphone(u.usuarioUphone) || "Sin agencia"}`
                            : ""}
                        </p>
                        <p className="text-sm text-slate-500">{u.email}</p>
                      </div>
                    </td>

                    <td className="px-6 py-4 text-sm text-slate-700">
                      {u.cedula}
                    </td>

                    <td className="px-6 py-4">
                      <p className="text-sm text-slate-700">
                        {u.telefono || "-"}
                      </p>
                      <p className="text-xs text-slate-400">
                        Cuenta: {u.numeroCuenta || "-"}
                      </p>
                      <p className="text-xs text-slate-400">
                        Entidad: {u.entidadFinanciera || "-"}
                      </p>
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex flex-wrap gap-1">
                        {(u.roles?.length ? u.roles : u.rol ? [u.rol] : []).map((rol) => (
                          <span key={rol.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                            {rol.nombre}
                          </span>
                        ))}
                        {!(u.roles?.length || u.rol) && (
                          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
                            Sin rol
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex max-w-64 flex-wrap gap-1">
                        {getRolesPagoUsuario(u).length
                          ? getRolesPagoUsuario(u).map((rolPago) => (
                              <span
                                key={rolPago.id}
                                className={`rounded-full px-2 py-1 text-xs font-semibold ${
                                  Number(rolPago.id) === Number(u.rolPagoId)
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-blue-100 text-blue-800"
                                }`}
                                title={rolPago.nivel || ""}
                              >
                                {rolPago.cargo}
                                {Number(rolPago.id) === Number(u.rolPagoId)
                                  ? " · Principal"
                                  : ""}
                              </span>
                            ))
                          : "-"}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <p className="text-sm text-slate-700">
                        {u.fechaIngreso || "-"}
                      </p>
                      <p className="text-xs text-slate-400">
                        Salida: {u.fechaSalida || "-"}
                      </p>
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-bold text-blue-700">
                          {etiquetaJornadaLaboral(u.jornadaLaboral)}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            (u.afiliadoIess ?? true)
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {(u.afiliadoIess ?? true)
                            ? "Afiliado IESS"
                            : "No afiliado"}
                        </span>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            (u.activoNomina ?? true)
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {(u.activoNomina ?? true)
                            ? "En nómina"
                            : "Fuera de nómina"}
                        </span>
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          u.activo
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {u.activo ? "Activo" : "Inactivo"}
                      </span>
                    </td>

                    <td className="px-6 py-4 text-center">
                      <button
                        onClick={() => abrirModalEditar(u)}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-slate-700"
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}

                {usuariosFiltrados.length === 0 && (
                  <tr>
                    <td colSpan="9" className="px-6 py-10 text-center">
                      <p className="font-semibold text-slate-700">
                        No se encontraron usuarios
                      </p>
                      <p className="mt-1 text-sm text-slate-500">
                        Ajusta los filtros para ver más resultados.
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* MOBILE CARDS */}
          <div className="grid grid-cols-1 gap-4 p-4 lg:hidden">
            {usuariosPaginados.map((u) => (
              <div
                key={u.id}
                className="min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-slate-900">{u.nombre}</h3>
                    <p className="text-xs font-medium text-emerald-700">
                      @{u.usuario || "sin-usuario"}
                    </p>
                    <p className="text-xs text-slate-500">
                      Uphone: {u.usuarioUphone || "-"}
                      {u.usuarioUphone
                        ? ` · ${obtenerAgenciaUsuarioUphone(u.usuarioUphone) || "Sin agencia"}`
                        : ""}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">{u.email}</p>
                  </div>

                  <span
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                      u.activo
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {u.activo ? "Activo" : "Inactivo"}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 [&>div]:min-w-0 [&_p]:break-words">
                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Cédula
                    </p>
                    <p className="font-medium text-slate-700">{u.cedula}</p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">Rol</p>
                    <p className="font-medium text-slate-700">
                      {(u.roles?.length ? u.roles : u.rol ? [u.rol] : [])
                        .map((rol) => rol.nombre)
                        .join(", ") || "Sin rol"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Cargo salarial
                    </p>
                    <p className="font-medium text-slate-700">
                      {getRolesPagoUsuario(u)
                        .map((rolPago) => rolPago.cargo)
                        .join(", ") || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Teléfono
                    </p>
                    <p className="font-medium text-slate-700">
                      {u.telefono || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Entidad financiera
                    </p>
                    <p className="font-medium text-slate-700">
                      {u.entidadFinanciera || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Ingreso
                    </p>
                    <p className="font-medium text-slate-700">
                      {u.fechaIngreso || "-"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Jornada laboral
                    </p>
                    <p className="font-medium text-slate-700">
                      {etiquetaJornadaLaboral(u.jornadaLaboral)}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Afiliación IESS
                    </p>
                    <p className="font-medium text-slate-700">
                      {(u.afiliadoIess ?? true) ? "Afiliado" : "No afiliado"}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-slate-400">
                      Activo para nómina
                    </p>
                    <p className="font-medium text-slate-700">
                      {(u.activoNomina ?? true) ? "Sí" : "No"}
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => abrirModalEditar(u)}
                  className="mt-5 w-full rounded-2xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-700"
                >
                  Editar usuario
                </button>
              </div>
            ))}

            {usuariosFiltrados.length === 0 && (
              <div className="rounded-3xl border border-dashed border-slate-300 p-8 text-center">
                <p className="font-semibold text-slate-700">
                  No hay usuarios para los filtros actuales.
                </p>
              </div>
            )}
          </div>

          {usuariosFiltrados.length > 0 && (
            <nav
              className="flex flex-col gap-3 border-t border-slate-100 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              aria-label="Paginación de usuarios"
            >
              <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
                <span>
                  Mostrando {primerRegistro}-{ultimoRegistro} de{" "}
                  {usuariosFiltrados.length}
                </span>
                <select
                  value={registrosPorPagina}
                  onChange={(event) =>
                    setRegistrosPorPagina(Number(event.target.value))
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
                  aria-label="Registros por página"
                >
                  {REGISTROS_POR_PAGINA_PERMITIDOS.map((cantidad) => (
                    <option key={cantidad} value={cantidad}>
                      {cantidad} por página
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() =>
                    setPaginaActual((pagina) => Math.max(1, pagina - 1))
                  }
                  disabled={paginaActual === 1}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Anterior
                </button>
                <span className="min-w-24 text-center text-sm font-semibold text-slate-700">
                  Página {paginaActual} de {totalPaginas}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPaginaActual((pagina) =>
                      Math.min(totalPaginas, pagina + 1),
                    )
                  }
                  disabled={paginaActual === totalPaginas}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            </nav>
          )}
        </div>

        {/* MODAL EDITAR */}
        {editModal && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/50 p-3 backdrop-blur-sm sm:p-4">
            <div className="flex min-h-full items-start justify-center py-4 sm:py-6">
              <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl max-sm:min-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-3rem)]">
              <div className="sticky top-0 z-10 border-b border-slate-100 bg-white px-6 py-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Editar Usuario
                    </h2>
                    <p className="mt-1 text-sm text-slate-500">
                      Actualiza la información y permisos principales del
                      usuario.
                    </p>
                    <p className="mt-2 text-xs font-semibold text-red-600">
                      Los campos marcados con * son obligatorios.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={cerrarModalEditar}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <form onSubmit={actualizarUsuario} className="flex-1 overflow-y-auto p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Nombre completo
                    </label>
                    <input
                      type="text"
                      placeholder="Nombre"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.nombre}
                      onChange={(e) =>
                        setEditForm({ ...editForm, nombre: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Entidad financiera
                    </label>
                    <input
                      type="text"
                      placeholder="Banco o cooperativa"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.entidadFinanciera}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          entidadFinanciera: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Cédula
                    </label>
                    <input
                      type="text"
                      placeholder="Cédula"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.cedula}
                      onChange={(e) =>
                        setEditForm({ ...editForm, cedula: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Correo electrónico <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="email"
                      placeholder="Email"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.email}
                      onChange={(e) =>
                        setEditForm({ ...editForm, email: e.target.value })
                      }
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Nombre de usuario <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: juan.perez"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.usuario}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          usuario: e.target.value.toLowerCase(),
                        })
                      }
                      pattern="[a-z0-9._-]{3,50}"
                      title="Use entre 3 y 50 letras, numeros, puntos, guiones o guiones bajos"
                      autoComplete="username"
                      required
                    />
                  </div>

                  {renderizarSelectorUsuarioUphone({
                    value: editForm.usuarioUphone,
                    onChange: (usuarioUphone) =>
                      setEditForm({ ...editForm, usuarioUphone }),
                    usuarios,
                    usuarioId: editForm.id,
                  })}

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Nueva contraseña
                    </label>
                    <input
                      type="password"
                      placeholder="Opcional"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.password}
                      onChange={(e) =>
                        setEditForm({ ...editForm, password: e.target.value })
                      }
                      minLength={6}
                      pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,}"
                      title="Use mínimo 6 caracteres e incluya letras y números"
                    />
                    <p className="text-xs text-slate-500">
                      Opcional. Si se llena, debe incluir letras y números.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Rol <span className="text-red-600">*</span>
                    </label>
                    <div
                      className="max-h-36 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3"
                      role="group"
                      aria-required="true"
                    >
                      {roles.map((r) => (
                        <label key={r.id} className="mb-2 flex items-center gap-2 text-sm text-slate-700">
                          <input
                            type="checkbox"
                            checked={(editForm.rolIds || []).includes(String(r.id))}
                            onChange={() => toggleRol(editForm, setEditForm, r.id)}
                            className="accent-emerald-600"
                          />
                          <span>{r.nombre}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Cargos salariales
                    </label>
                    <div
                      className="max-h-44 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3"
                      role="group"
                    >
                      {rolesPago.map((rolPago) => (
                        <label
                          key={rolPago.id}
                          className="mb-2 flex items-start gap-2 text-sm text-slate-700"
                        >
                          <input
                            type="checkbox"
                            checked={(editForm.rolesPagoIds || []).includes(
                              String(rolPago.id),
                            )}
                            onChange={() =>
                              toggleRolPago(setEditForm, rolPago.id)
                            }
                            className="mt-0.5 accent-emerald-600"
                          />
                          <span>
                            <span className="font-semibold">
                              {rolPago.cargo}
                            </span>
                            <span className="block text-xs text-slate-400">
                              {rolPago.nivel}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="text-xs text-slate-500">
                      El cargo mejor pagado se usará como principal.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Teléfono
                    </label>
                    <input
                      type="text"
                      placeholder="Teléfono"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.telefono}
                      onChange={(e) =>
                        setEditForm({ ...editForm, telefono: e.target.value })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Número de cuenta
                    </label>
                    <input
                      type="text"
                      placeholder="Número de cuenta"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.numeroCuenta}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          numeroCuenta: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Estado
                    </label>
                    <select
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.activo}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          activo: e.target.value === "true",
                        })
                      }
                    >
                      <option value="true">Activo</option>
                      <option value="false">Inactivo</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Fecha de ingreso
                    </label>
                    <input
                      type="date"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.fechaIngreso}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          fechaIngreso: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Fecha de salida
                    </label>
                    <input
                      type="date"
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.fechaSalida}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          fechaSalida: e.target.value,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Jornada laboral
                    </label>
                    <select
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.jornadaLaboral}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          jornadaLaboral: e.target.value,
                        })
                      }
                    >
                      {JORNADAS_LABORALES.map((jornada) => (
                        <option key={jornada.value} value={jornada.value}>
                          {jornada.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Afiliación al IESS
                    </label>
                    <select
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={String(editForm.afiliadoIess)}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          afiliadoIess: e.target.value === "true",
                        })
                      }
                    >
                      <option value="true">Afiliado</option>
                      <option value="false">No afiliado</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-sm font-semibold text-slate-700">
                      Activo para nómina
                    </label>
                    <select
                      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={String(editForm.activoNomina)}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          activoNomina: e.target.value === "true",
                        })
                      }
                    >
                      <option value="true">Sí, incluir en nómina</option>
                      <option value="false">No, excluir de nómina</option>
                    </select>
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-sm font-semibold text-slate-700">
                      Dirección
                    </label>
                    <textarea
                      placeholder="Dirección"
                      className="min-h-[90px] w-full resize-none rounded-2xl border border-slate-200 px-4 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
                      value={editForm.direccion}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          direccion: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="mt-6 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={cerrarModalEditar}
                    className="rounded-2xl border border-slate-200 px-5 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    className="rounded-2xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700"
                  >
                    Guardar Cambios
                  </button>
                </div>
              </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

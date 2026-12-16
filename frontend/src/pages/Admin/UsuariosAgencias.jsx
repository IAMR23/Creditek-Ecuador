import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FilterX,
  Pencil,
  Trash2,
} from "lucide-react";
import Select from "react-select";
import api from "../../api/client";

const nuevaClaveOperacion = () =>
  globalThis.crypto?.randomUUID?.() ||
  `usuario-agencia-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const normalizarTexto = (valor = "") =>
  String(valor)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const estilosSelector = {
  control: (base, estado) => ({
    ...base,
    minHeight: "42px",
    borderColor: estado.isFocused ? "#22c55e" : "#d1d5db",
    boxShadow: estado.isFocused ? "0 0 0 1px #22c55e" : "none",
    "&:hover": { borderColor: estado.isFocused ? "#22c55e" : "#9ca3af" },
  }),
  menuPortal: (base) => ({ ...base, zIndex: 50 }),
};

export default function UsuarioAgencia() {
  const [usuarios, setUsuarios] = useState([]);
  const [agencias, setAgencias] = useState([]);
  const [relaciones, setRelaciones] = useState([]);
  const [repartidores, setRepartidores] = useState([]);

  const [filtroUsuario, setFiltroUsuario] = useState(
    () =>
      localStorage.getItem("filtroUsuarioAgenciaNombre") ||
      localStorage.getItem("filtroUsuarioAgencia") ||
      "",
  );
  const [filtroAgencia, setFiltroAgencia] = useState(
    () => localStorage.getItem("filtroUsuarioAgenciaAgencia") || "",
  );
  const [filtroEstado, setFiltroEstado] = useState(
    () => localStorage.getItem("filtroUsuarioAgenciaEstado") || "",
  );
  const [paginaActual, setPaginaActual] = useState(1);
  const [registrosPorPagina, setRegistrosPorPagina] = useState(
    () => Number(localStorage.getItem("usuariosAgenciasPorPagina")) || 10,
  );
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    usuarioId: "",
    agenciaId: "",
    activo: true,
    responsableDestinoId: "",
    motivo: "",
  });

  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");

  // ================================
  // CARGA INICIAL
  // ================================
  useEffect(() => {
    cargarDatos();
  }, []);

  useEffect(() => {
    localStorage.setItem("filtroUsuarioAgenciaNombre", filtroUsuario);
    localStorage.setItem("filtroUsuarioAgenciaAgencia", filtroAgencia);
    localStorage.setItem("filtroUsuarioAgenciaEstado", filtroEstado);
    localStorage.removeItem("filtroUsuarioAgencia");
  }, [filtroUsuario, filtroAgencia, filtroEstado]);

  useEffect(() => {
    localStorage.setItem(
      "usuariosAgenciasPorPagina",
      String(registrosPorPagina),
    );
  }, [registrosPorPagina]);

  useEffect(() => {
    setPaginaActual(1);
  }, [filtroUsuario, filtroAgencia, filtroEstado, registrosPorPagina]);

  const cargarDatos = async () => {
    try {
      setLoading(true);

      const [u, a, r, repartidoresRes] = await Promise.all([
        api.get("/usuarios"),
        api.get("/agencias"),
        api.get("/usuario-agencia"),
        api.get("/api/usuario-permisos/usuarios-repartidores"),
      ]);

      setUsuarios(u.data);
      setAgencias(a.data);
      setRelaciones(r.data);
      setRepartidores(repartidoresRes.data);
    } catch {
      setError("Error cargando datos");
    } finally {
      setLoading(false);
    }
  };

  // ================================
  // FILTRO
  // ================================
  const relacionesFiltradas = relaciones.filter((relacion) => {
    const coincideUsuario = normalizarTexto(relacion.usuario?.nombre).includes(
      normalizarTexto(filtroUsuario),
    );
    const coincideAgencia = normalizarTexto(relacion.agencia?.nombre).includes(
      normalizarTexto(filtroAgencia),
    );
    const coincideEstado =
      !filtroEstado || String(relacion.activo) === filtroEstado;

    return coincideUsuario && coincideAgencia && coincideEstado;
  });

  const opcionesUsuarios = useMemo(
    () =>
      usuarios.map((usuario) => ({
        value: String(usuario.id),
        label: usuario.nombre,
      })),
    [usuarios],
  );

  const opcionesAgencias = useMemo(
    () =>
      agencias.map((agencia) => ({
        value: String(agencia.id),
        label: `${agencia.nombre}${agencia.ciudad ? ` — ${agencia.ciudad}` : ""}`,
      })),
    [agencias],
  );

  const opcionUsuarioSeleccionada =
    opcionesUsuarios.find(
      (opcion) => opcion.value === String(form.usuarioId),
    ) || null;

  const opcionAgenciaSeleccionada =
    opcionesAgencias.find(
      (opcion) => opcion.value === String(form.agenciaId),
    ) || null;

  const filtrosActivos = Boolean(
    filtroUsuario || filtroAgencia || filtroEstado,
  );

  const totalPaginas = Math.max(
    1,
    Math.ceil(relacionesFiltradas.length / registrosPorPagina),
  );
  const indiceInicio = (paginaActual - 1) * registrosPorPagina;
  const relacionesPaginadas = relacionesFiltradas.slice(
    indiceInicio,
    indiceInicio + registrosPorPagina,
  );
  const primerRegistro = relacionesFiltradas.length ? indiceInicio + 1 : 0;
  const ultimoRegistro = Math.min(
    indiceInicio + registrosPorPagina,
    relacionesFiltradas.length,
  );

  useEffect(() => {
    if (paginaActual > totalPaginas) setPaginaActual(totalPaginas);
  }, [paginaActual, totalPaginas]);

  const limpiarFiltros = () => {
    setFiltroUsuario("");
    setFiltroAgencia("");
    setFiltroEstado("");
  };

  // ================================
  // INPUTS
  // ================================
  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;

    setForm({
      ...form,
      [name]: type === "checkbox" ? checked : value,
    });
  };

  // ================================
  // GUARDAR
  // ================================
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!form.usuarioId || !form.agenciaId) {
      setError("Selecciona usuario y agencia");
      return;
    }

    try {
      setLoading(true);

      if (editingId) {
        await api.put(`/usuario-agencia/${editingId}`, {
          ...form,
          responsableDestinoId: form.responsableDestinoId
            ? Number(form.responsableDestinoId)
            : null,
          idempotencyKey: nuevaClaveOperacion(),
        });
      } else {
        await api.post("/usuario-agencia", form);
      }

      await cargarDatos();

      resetForm();
    } catch (err) {
      setError(err.response?.data?.message || "Error al guardar");
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setForm({
      usuarioId: "",
      agenciaId: "",
      activo: true,
      responsableDestinoId: "",
      motivo: "",
    });
    setEditingId(null);
  };

  // ================================
  // EDITAR
  // ================================
  const handleEdit = (rel) => {
    setEditingId(rel.id);

    setForm({
      usuarioId: rel.usuario?.id || "",
      agenciaId: rel.agencia?.id || "",
      activo: rel.activo,
      responsableDestinoId: "",
      motivo: "",
    });

    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ================================
  // ELIMINAR
  // ================================
  const handleDelete = async (id) => {
    const confirmacion = window.confirm(
      "¿Seguro que deseas desactivar esta relación? Si tiene entregas abiertas, la operación será bloqueada hasta elegir un responsable de destino."
    );

    if (!confirmacion) return;

    try {
      await api.put(`/usuario-agencia/${id}`, {
        activo: false,
        motivo: "Desactivación administrativa",
        idempotencyKey: nuevaClaveOperacion(),
      });
      cargarDatos();
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo desactivar");
      const relacion = relaciones.find((item) => item.id === id);
      if (relacion) handleEdit({ ...relacion, activo: false });
    }
  };

  return (
    <div className="space-y-4 p-3 sm:space-y-6 sm:p-6">

      {/* HEADER */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-bold text-gray-800 sm:text-3xl">
          Usuarios ↔ Agencias
        </h1>

        <span className="text-sm text-gray-500">
          {relacionesFiltradas.length} registros
        </span>
      </div>

      {/* FORM */}
      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-4 rounded-xl border bg-white p-4 shadow sm:p-6 md:grid-cols-3"
      >
        {error && (
          <div className="col-span-full rounded bg-red-100 p-3 text-red-700">
            {error}
          </div>
        )}

        {/* USUARIO */}
        <div>
          <label className="text-sm font-semibold">Usuario</label>

          <Select
            inputId="usuario-agencia-usuario"
            value={opcionUsuarioSeleccionada}
            onChange={(opcion) =>
              setForm((actual) => ({
                ...actual,
                usuarioId: opcion?.value || "",
              }))
            }
            options={opcionesUsuarios}
            isDisabled={Boolean(editingId)}
            isClearable
            isSearchable
            placeholder="Escribe para buscar un usuario..."
            noOptionsMessage={() => "No se encontraron usuarios"}
            className="mt-1"
            styles={estilosSelector}
            menuPortalTarget={document.body}
          />
        </div>

        {/* AGENCIA */}
        <div>
          <label className="text-sm font-semibold">Agencia</label>

          <Select
            inputId="usuario-agencia-agencia"
            value={opcionAgenciaSeleccionada}
            onChange={(opcion) =>
              setForm((actual) => ({
                ...actual,
                agenciaId: opcion?.value || "",
              }))
            }
            options={opcionesAgencias}
            isDisabled={Boolean(editingId)}
            isClearable
            isSearchable
            placeholder="Escribe para buscar una agencia..."
            noOptionsMessage={() => "No se encontraron agencias"}
            className="mt-1"
            styles={estilosSelector}
            menuPortalTarget={document.body}
          />
        </div>

        {/* ACTIVO */}
        <div className="flex items-center gap-3 md:mt-6">
          <input
            type="checkbox"
            name="activo"
            checked={form.activo}
            onChange={handleChange}
            className="w-5 h-5"
          />

          <span className="font-medium">Activo</span>
        </div>

        {editingId && !form.activo && (
          <>
            <div>
              <label className="text-sm font-semibold">Transferir entregas abiertas a</label>
              <select
                name="responsableDestinoId"
                value={form.responsableDestinoId}
                onChange={handleChange}
                className="border p-2 rounded w-full mt-1"
              >
                <option value="">Sin transferencia (solo si no tiene abiertas)</option>
                {repartidores
                  .filter((item) => Number(item.id) !== Number(editingId))
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.usuario?.nombre} — {item.agencia?.nombre}
                    </option>
                  ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="text-sm font-semibold">Motivo de desactivación/transferencia</label>
              <input
                name="motivo"
                value={form.motivo}
                onChange={handleChange}
                required
                className="border p-2 rounded w-full mt-1"
              />
            </div>
          </>
        )}

        {/* BOTONES */}
        <div className="col-span-full mt-2 flex flex-col gap-3 sm:flex-row">
          <button
            disabled={loading}
            className="w-full rounded bg-green-500 px-4 py-2 text-white hover:bg-green-600 disabled:opacity-60 sm:w-auto"
          >
            {editingId ? "Actualizar relación" : "Crear relación"}
          </button>

          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="w-full rounded bg-gray-300 px-4 py-2 hover:bg-gray-400 sm:w-auto"
            >
              Cancelar
            </button>
          )}
        </div>
      </form>

      {/* FILTROS */}
      <div className="rounded-xl border bg-white p-4 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div>
            <label htmlFor="filtro-usuario" className="text-sm font-semibold">
              Buscar por usuario
            </label>
            <input
              id="filtro-usuario"
              type="search"
              placeholder="Nombre del usuario..."
              value={filtroUsuario}
              onChange={(e) => setFiltroUsuario(e.target.value)}
              className="mt-1 w-full rounded border p-2"
            />
          </div>

          <div>
            <label htmlFor="filtro-agencia" className="text-sm font-semibold">
              Buscar por agencia
            </label>
            <input
              id="filtro-agencia"
              type="search"
              placeholder="Nombre de la agencia..."
              value={filtroAgencia}
              onChange={(e) => setFiltroAgencia(e.target.value)}
              className="mt-1 w-full rounded border p-2"
            />
          </div>

          <div>
            <label htmlFor="filtro-estado" className="text-sm font-semibold">
              Estado
            </label>
            <select
              id="filtro-estado"
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
              className="mt-1 w-full rounded border bg-white p-2"
            >
              <option value="">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </select>
          </div>

          <button
            type="button"
            onClick={limpiarFiltros}
            disabled={!filtrosActivos}
            aria-label="Limpiar filtros"
            title="Limpiar filtros"
            className="flex h-10 w-10 items-center justify-center rounded bg-gray-200 text-gray-700 hover:bg-gray-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FilterX size={19} aria-hidden="true" />
          </button>
        </div>

        {loading && (
          <span className="mt-3 block text-sm text-gray-500">Cargando...</span>
        )}
      </div>

      {/* LISTADO MOVIL */}
      <div className="space-y-3 md:hidden">
        {relacionesPaginadas.map((r) => (
          <article key={r.id} className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-semibold text-gray-900">
                  {r.usuario?.nombre || "Sin usuario"}
                </p>
                <p className="mt-1 break-words text-sm text-gray-600">
                  {r.agencia?.nombre || "Sin agencia"}
                </p>
                <p className="mt-1 text-xs text-gray-400">ID: {r.id}</p>
              </div>

              <span
                className={`shrink-0 rounded px-2 py-1 text-xs font-semibold ${
                  r.activo
                    ? "bg-green-100 text-green-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {r.activo ? "Activo" : "Inactivo"}
              </span>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => handleEdit(r)}
                aria-label={`Editar relación de ${r.usuario?.nombre || "usuario"}`}
                title="Editar"
                className="flex h-10 w-10 items-center justify-center rounded bg-yellow-400 text-gray-900 hover:bg-yellow-500"
              >
                <Pencil size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(r.id)}
                aria-label={`Eliminar relación de ${r.usuario?.nombre || "usuario"}`}
                title="Eliminar"
                className="flex h-10 w-10 items-center justify-center rounded bg-red-500 text-white hover:bg-red-600"
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}

        {relacionesFiltradas.length === 0 && (
          <div className="rounded-xl border bg-white p-6 text-center text-gray-500 shadow-sm">
            No se encontraron resultados
          </div>
        )}
      </div>

      {/* TABLA ESCRITORIO */}
      <div className="hidden overflow-x-auto rounded-xl shadow md:block">

        <table className="w-full min-w-[720px] bg-white">

          <thead className="bg-green-500 text-white">
            <tr>
              <th className="p-3 text-left">ID</th>
              <th className="p-3 text-left">Usuario</th>
              <th className="p-3 text-left">Agencia</th>
              <th className="p-3 text-left">Estado</th>
              <th className="p-3 text-left">Acciones</th>
            </tr>
          </thead>

          <tbody>

            {relacionesPaginadas.map((r) => (
              <tr key={r.id} className="border-t hover:bg-gray-50">

                <td className="p-3">{r.id}</td>

                <td className="p-3 font-medium">
                  {r.usuario?.nombre}
                </td>

                <td className="p-3">
                  {r.agencia?.nombre}
                </td>

                <td className="p-3">

                  <span
                    className={`px-2 py-1 text-xs rounded font-semibold ${
                      r.activo
                        ? "bg-green-100 text-green-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {r.activo ? "Activo" : "Inactivo"}
                  </span>

                </td>

                <td className="flex gap-2 p-3">

                  <button
                    type="button"
                    onClick={() => handleEdit(r)}
                    aria-label={`Editar relación de ${r.usuario?.nombre || "usuario"}`}
                    title="Editar"
                    className="flex h-9 w-9 items-center justify-center rounded bg-yellow-400 text-gray-900 hover:bg-yellow-500"
                  >
                    <Pencil size={17} aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDelete(r.id)}
                    aria-label={`Eliminar relación de ${r.usuario?.nombre || "usuario"}`}
                    title="Eliminar"
                    className="flex h-9 w-9 items-center justify-center rounded bg-red-500 text-white hover:bg-red-600"
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>

                </td>

              </tr>
            ))}

            {relacionesFiltradas.length === 0 && (
              <tr>
                <td colSpan="5" className="text-center p-6 text-gray-500">
                  No se encontraron resultados
                </td>
              </tr>
            )}

          </tbody>

        </table>

      </div>

      {relacionesFiltradas.length > 0 && (
        <nav
          className="flex flex-col gap-3 rounded-xl border bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
          aria-label="Paginación de usuarios y agencias"
        >
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            <span>
              Mostrando {primerRegistro}-{ultimoRegistro} de {relacionesFiltradas.length}
            </span>
            <label className="flex items-center gap-2">
              <span className="sr-only">Registros por página</span>
              <select
                value={registrosPorPagina}
                onChange={(event) =>
                  setRegistrosPorPagina(Number(event.target.value))
                }
                className="rounded border bg-white px-2 py-1 text-sm"
                aria-label="Registros por página"
              >
                <option value="10">10 por página</option>
                <option value="25">25 por página</option>
                <option value="50">50 por página</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setPaginaActual((pagina) => Math.max(1, pagina - 1))}
              disabled={paginaActual === 1}
              aria-label="Página anterior"
              title="Página anterior"
              className="flex h-9 w-9 items-center justify-center rounded border bg-white text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>

            <span className="min-w-24 text-center text-sm font-medium text-gray-700">
              Página {paginaActual} de {totalPaginas}
            </span>

            <button
              type="button"
              onClick={() =>
                setPaginaActual((pagina) => Math.min(totalPaginas, pagina + 1))
              }
              disabled={paginaActual === totalPaginas}
              aria-label="Página siguiente"
              title="Página siguiente"
              className="flex h-9 w-9 items-center justify-center rounded border bg-white text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}

    </div>
  );
}

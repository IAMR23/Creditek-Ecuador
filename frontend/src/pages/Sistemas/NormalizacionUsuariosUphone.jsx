/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import {
  CheckCircle2,
  KeyRound,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Search,
  UserRoundCheck,
  UserRoundX,
} from "lucide-react";
import { api } from "../../api/client";
import {
  obtenerAgenciaUsuarioUphone,
  USUARIOS_UPHONE_POR_AGENCIA,
} from "../../config/usuariosUphone";

const ENDPOINT = "/api/sistemas/uphone-usuarios";
const CLAVES_CONFIGURADAS = USUARIOS_UPHONE_POR_AGENCIA.flatMap(({ usuarios }) => usuarios);

const getErrorMessage = (error, fallback) =>
  error.response?.data?.message || error.message || fallback;

const formatearFecha = (fecha) => {
  if (!fecha) return "Sin actividad";
  return new Intl.DateTimeFormat("es-EC", {
    dateStyle: "medium",
  }).format(new Date(`${String(fecha).slice(0, 10)}T12:00:00`));
};

const obtenerCanal = (agencia) => agencia === "CHILLOGALLO" ? "Call Center" : "Piso";

export default function NormalizacionUsuariosUphone({
  endpoint = ENDPOINT,
  embebido = false,
  onConfiguracionGuardada,
}) {
  const [normalizaciones, setNormalizaciones] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [selecciones, setSelecciones] = useState({});
  const [agenciasSeleccionadas, setAgenciasSeleccionadas] = useState({});
  const [busqueda, setBusqueda] = useState("");
  const [agenciaFiltro, setAgenciaFiltro] = useState("");
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(endpoint);
      const filasBase = data.normalizaciones || [];
      const clavesBase = new Set(filasBase.map((fila) => String(fila.usuarioUphone || "").toUpperCase()));
      const filasApi = [
        ...filasBase,
        ...(data.asignaciones || []).filter((fila) => !clavesBase.has(
          String(fila.usuarioUphone || "").toUpperCase(),
        )),
      ];
      const filasPorClave = new Map(
        filasApi.map((fila) => [String(fila.usuarioUphone || "").toUpperCase(), fila]),
      );
      const filas = [
        ...CLAVES_CONFIGURADAS.map((usuarioUphone) =>
          filasPorClave.get(usuarioUphone) || {
            usuarioUphone,
            nombreReportado: null,
            solicitudes: 0,
            ultimaSolicitud: null,
            usuarioRve: null,
          }),
        ...filasApi.filter((fila) => !CLAVES_CONFIGURADAS.includes(
          String(fila.usuarioUphone || "").toUpperCase(),
        )),
      ];
      setNormalizaciones(filas);
      setUsuarios(data.usuarios || []);
      setSelecciones(
        Object.fromEntries(
          filas.map((fila) => [
            fila.usuarioUphone,
            fila.usuarioRve?.id ? String(fila.usuarioRve.id) : "",
          ]),
        ),
      );
      setAgenciasSeleccionadas(Object.fromEntries(filas.map((fila) => [
        fila.usuarioUphone,
        fila.agenciaUphone || obtenerAgenciaUsuarioUphone(fila.usuarioUphone) || "",
      ])));
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo cargar la normalización Uphone."),
        "error",
      );
    } finally {
      setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const filasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLocaleLowerCase("es");
    return normalizaciones.filter((fila) => {
      const agencia = agenciasSeleccionadas[fila.usuarioUphone] || "SIN AGENCIA";
      const coincideAgencia = !agenciaFiltro || agencia === agenciaFiltro;
      const coincideTexto = !texto || [
        fila.usuarioUphone,
        fila.nombreReportado,
        fila.usuarioRve?.nombre,
        fila.usuarioRve?.email,
        agencia,
      ].some((valor) => String(valor || "").toLocaleLowerCase("es").includes(texto));
      return coincideAgencia && coincideTexto;
    });
  }, [agenciaFiltro, agenciasSeleccionadas, busqueda, normalizaciones]);

  const totales = useMemo(() => {
    const asignadas = normalizaciones.filter((fila) => fila.usuarioRve).length;
    return {
      claves: normalizaciones.length,
      asignadas,
      pendientes: normalizaciones.length - asignadas,
    };
  }, [normalizaciones]);

  const guardar = async (fila) => {
    const valorSeleccionado = selecciones[fila.usuarioUphone] || "";
    const agenciaUphone = agenciasSeleccionadas[fila.usuarioUphone] || "";
    const usuarioId = valorSeleccionado ? Number(valorSeleccionado) : null;
    const idActual = fila.usuarioRve?.id || null;
    const agenciaActual = fila.agenciaUphone
      || obtenerAgenciaUsuarioUphone(fila.usuarioUphone)
      || "";
    if (usuarioId === idActual && agenciaUphone === agenciaActual) return;

    const usuarioDestino = usuarios.find((usuario) => usuario.id === usuarioId);
    const impactos = [];
    if (fila.usuarioRve && fila.usuarioRve.id !== usuarioId) {
      impactos.push(`${fila.usuarioRve.nombre} dejará de usar ${fila.usuarioUphone}.`);
    }
    if (
      usuarioDestino?.usuarioUphone &&
      usuarioDestino.usuarioUphone !== fila.usuarioUphone
    ) {
      impactos.push(
        `${usuarioDestino.nombre} dejará sin asignar su clave ${usuarioDestino.usuarioUphone}.`,
      );
    }
    if (agenciaUphone !== agenciaActual) {
      impactos.push(
        `${fila.usuarioUphone} cambiará de ${agenciaActual || "sin agencia"} a ${agenciaUphone}.`,
      );
    }

    const detalleImpactos = impactos.length ? `\n\n${impactos.join("\n")}` : "";
    const confirmacion = await Swal.fire({
      title: usuarioDestino ? "¿Asignar clave Uphone?" : "¿Dejar clave sin asignar?",
      text: usuarioDestino
        ? `${fila.usuarioUphone} se vinculará con ${usuarioDestino.nombre}.${detalleImpactos}`
        : `${fila.usuarioUphone} quedará disponible para una asignación posterior.${detalleImpactos}`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, guardar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#2563eb",
    });

    if (!confirmacion.isConfirmed) {
      setSelecciones((actual) => ({
        ...actual,
        [fila.usuarioUphone]: idActual ? String(idActual) : "",
      }));
      return;
    }

    setGuardando(fila.usuarioUphone);
    try {
      const { data } = await api.put(
        `${endpoint}/${encodeURIComponent(fila.usuarioUphone)}`,
        {
          usuarioId,
          agenciaUphone,
        },
      );
      await cargar();
      await onConfiguracionGuardada?.();
      Swal.fire({
        title: "Guardado",
        text: data.message,
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo guardar la asignación."),
        "error",
      );
    } finally {
      setGuardando(null);
    }
  };

  const tarjetas = [
    {
      label: "Claves Uphone",
      value: totales.claves,
      icon: KeyRound,
      color: "text-blue-600 bg-blue-50",
    },
    {
      label: "Normalizadas",
      value: totales.asignadas,
      icon: UserRoundCheck,
      color: "text-emerald-600 bg-emerald-50",
    },
    {
      label: "Pendientes",
      value: totales.pendientes,
      icon: UserRoundX,
      color: "text-amber-600 bg-amber-50",
    },
  ];

  return (
    <div className={embebido ? "rounded-xl bg-slate-50 p-1" : "min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8"}>
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-blue-600">
              {embebido ? "Jefes comerciales · Uphone" : "Sistemas · Uphone"}
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">
              {embebido ? "Configuración de usuarios y agencias" : "Normalización de usuarios Uphone"}
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              Vincula cada clave Uphone con la persona que realmente la utiliza. La agencia
              corresponde a la credencial, sin cambiar la agencia laboral del usuario en RVE.
              Chillogallo se mantiene únicamente como Call Center y equivale a Martha Bucaram.
            </p>
          </div>
          <button
            type="button"
            onClick={cargar}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
            Actualizar
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {tarjetas.map(({ label, value, icon: Icono, color }) => (
            <div key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-500">{label}</p>
                  <p className="mt-1 text-3xl font-bold text-slate-900">{value}</p>
                </div>
                <div className={`rounded-xl p-3 ${color}`}>
                  <Icono size={24} />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <Link2 size={19} className="text-blue-600" />
                Tabla de equivalencias
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Los cambios afectan el nombre mostrado en los reportes; no alteran las solicitudes históricas.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={agenciaFiltro}
                onChange={(event) => setAgenciaFiltro(event.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-500"
                aria-label="Filtrar por agencia Uphone"
              >
                <option value="">Todas las agencias</option>
                {USUARIOS_UPHONE_POR_AGENCIA.map(({ agencia }) => (
                  <option key={agencia} value={agencia}>{agencia}</option>
                ))}
                <option value="SIN AGENCIA">Sin agencia configurada</option>
              </select>
              <label className="relative block sm:w-80">
              <Search
                size={17}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                value={busqueda}
                onChange={(event) => setBusqueda(event.target.value)}
                placeholder="Buscar clave, nombre o correo..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              />
              </label>
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-slate-500">
              <Loader2 size={22} className="animate-spin" /> Cargando normalizaciones...
            </div>
          ) : filasFiltradas.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center px-4 text-center text-slate-500">
              <CheckCircle2 size={36} className="mb-3 text-slate-300" />
              <p className="font-medium">No hay claves que coincidan con la búsqueda.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Clave Uphone</th>
                    <th className="px-4 py-3">Agencia / canal</th>
                    <th className="px-4 py-3">Nombre en reporte</th>
                    <th className="px-4 py-3">Actividad</th>
                    <th className="min-w-72 px-4 py-3">Persona actual en RVE</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filasFiltradas.map((fila) => {
                    const agencia = agenciasSeleccionadas[fila.usuarioUphone] || "";
                    const seleccion = selecciones[fila.usuarioUphone] || "";
                    const agenciaOriginal = fila.agenciaUphone || obtenerAgenciaUsuarioUphone(fila.usuarioUphone) || "";
                    const modificada = seleccion !== String(fila.usuarioRve?.id || "") || agencia !== agenciaOriginal;
                    const estaGuardando = guardando === fila.usuarioUphone;
                    return (
                      <tr key={fila.usuarioUphone} className="align-middle hover:bg-slate-50/70">
                        <td className="px-4 py-4">
                          <span className="rounded-md bg-blue-50 px-2.5 py-1 font-mono font-semibold text-blue-700">
                            {fila.usuarioUphone}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <select
                            value={agencia}
                            onChange={(event) => setAgenciasSeleccionadas((actual) => ({
                              ...actual,
                              [fila.usuarioUphone]: event.target.value,
                            }))}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-semibold text-slate-800"
                          >
                            <option value="">Seleccionar agencia</option>
                            {USUARIOS_UPHONE_POR_AGENCIA.map(({ agencia: opcion }) => (
                              <option key={opcion} value={opcion}>{opcion}</option>
                            ))}
                          </select>
                          <p className={`mt-0.5 text-xs font-semibold ${agencia === "CHILLOGALLO" ? "text-fuchsia-700" : "text-slate-500"}`}>
                            {agencia ? obtenerCanal(agencia) : "Pendiente de organizar"}
                          </p>
                        </td>
                        <td className="px-4 py-4">
                          <p className="font-medium text-slate-800">
                            {fila.nombreReportado || "Sin nombre reportado"}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">Dato histórico de Uphone</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-4 text-slate-700">
                          <p>{fila.solicitudes} solicitudes</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            Última: {formatearFecha(fila.ultimaSolicitud)}
                          </p>
                        </td>
                        <td className="px-4 py-4">
                          <select
                            value={seleccion}
                            onChange={(event) =>
                              setSelecciones((actual) => ({
                                ...actual,
                                [fila.usuarioUphone]: event.target.value,
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                          >
                            <option value="">Sin asignar</option>
                            {usuarios.map((usuario) => (
                              <option key={usuario.id} value={usuario.id}>
                                {usuario.nombre} · {usuario.email}
                                {!usuario.activo ? " (inactivo)" : ""}
                                {usuario.usuarioUphone &&
                                usuario.usuarioUphone !== fila.usuarioUphone
                                  ? ` · usa ${usuario.usuarioUphone}`
                                  : ""}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-4">
                          {fila.usuarioRve ? (
                            <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                              Normalizada
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                              Pendiente
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => guardar(fila)}
                            disabled={!modificada || !agencia || Boolean(guardando)}
                            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                          >
                            {estaGuardando ? (
                              <Loader2 size={15} className="animate-spin" />
                            ) : (
                              <Save size={15} />
                            )}
                            Guardar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

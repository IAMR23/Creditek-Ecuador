import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  PackageCheck,
  ListChecks,
  RefreshCw,
  ShoppingCart,
  UserRound,
  X,
} from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../../api/client";
import CrearVentaCompleta from "../Vendedores/CrearVentaCompleta";
import CrearEntregaCompleta from "../Vendedores/CrearEntregaCompleta";
import RegistrosAsesor from "./RegistrosAsesor";

const PESTANAS = [
  { id: "subir-venta", label: "Subir venta", icon: ShoppingCart },
  { id: "mis-ventas", label: "Mis ventas", icon: ListChecks },
  { id: "subir-entrega", label: "Subir entrega", icon: PackageCheck },
  { id: "mis-entregas", label: "Mis entregas", icon: ListChecks },
];

const normalizarTexto = (valor) =>
  String(valor || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const etiquetaAsesor = (asesor) =>
  asesor ? `${asesor.nombre} - ${asesor.agencia}` : "";

export default function CargarVentasEntregas() {
  const asesorInputRef = useRef(null);
  const [pestana, setPestana] = useState("subir-venta");
  const [asesores, setAsesores] = useState([]);
  const [usuarioAgenciaId, setUsuarioAgenciaId] = useState("");
  const [busquedaAsesor, setBusquedaAsesor] = useState("");
  const [mostrarOpciones, setMostrarOpciones] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  const asesorSeleccionado = useMemo(
    () =>
      asesores.find(
        (asesor) =>
          Number(asesor.usuarioAgenciaId) === Number(usuarioAgenciaId),
      ) || null,
    [asesores, usuarioAgenciaId],
  );

  const asesoresFiltrados = useMemo(() => {
    const termino = normalizarTexto(busquedaAsesor);
    if (!termino || asesorSeleccionado) return asesores;

    return asesores.filter((asesor) =>
      normalizarTexto(
        `${asesor.nombre} ${asesor.email || ""} ${asesor.agencia}`,
      ).includes(termino),
    );
  }, [asesorSeleccionado, asesores, busquedaAsesor]);

  const seleccionarAsesor = (asesor) => {
    setUsuarioAgenciaId(String(asesor.usuarioAgenciaId));
    setBusquedaAsesor(etiquetaAsesor(asesor));
    setMostrarOpciones(false);
  };

  const limpiarAsesor = () => {
    setBusquedaAsesor("");
    setUsuarioAgenciaId("");
    setMostrarOpciones(true);
    window.setTimeout(() => asesorInputRef.current?.focus(), 0);
  };

  const cargarAsesores = useCallback(async (seleccionActual = "") => {
    try {
      setCargando(true);
      setError("");
      const { data } = await api.get("/api/supervisores/cargas/asesores");
      const opciones = Array.isArray(data?.asesores) ? data.asesores : [];
      setAsesores(opciones);
      const seleccionVigente = opciones.find(
        (asesor) =>
          Number(asesor.usuarioAgenciaId) === Number(seleccionActual),
      );
      setUsuarioAgenciaId(
        seleccionVigente ? String(seleccionVigente.usuarioAgenciaId) : "",
      );
      setBusquedaAsesor(
        seleccionVigente ? etiquetaAsesor(seleccionVigente) : "",
      );
    } catch (requestError) {
      const mensaje =
        requestError.response?.data?.message ||
        "No se pudieron cargar los usuarios-agencia activos.";
      setAsesores([]);
      setUsuarioAgenciaId("");
      setBusquedaAsesor("");
      setError(mensaje);
      Swal.fire("Error", mensaje, "error");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargarAsesores();
  }, [cargarAsesores]);

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-6">
      <div className="mb-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-emerald-700">
            Supervisores
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Subir ventas y entregas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Registra la gestion con los mismos campos del asesor y asignala a
            su relacion UsuarioAgencia activa.
          </p>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 md:grid-cols-4">
          {PESTANAS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPestana(id)}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition ${
                pestana === id
                  ? "bg-white text-emerald-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Icon size={18} />
              {label}
            </button>
          ))}
        </div>

        <div className="mt-5">
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="asesor-carga-supervisor"
              className="text-sm font-semibold text-slate-700"
            >
              Asesor *
            </label>
            <button
              type="button"
              onClick={() => cargarAsesores(usuarioAgenciaId)}
              disabled={cargando}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 disabled:opacity-50"
            >
              <RefreshCw size={13} className={cargando ? "animate-spin" : ""} />
              Actualizar
            </button>
          </div>

          <div className="relative">
            <UserRound
              size={18}
              className="pointer-events-none absolute left-3 top-3 text-slate-400"
            />
            <input
              ref={asesorInputRef}
              id="asesor-carga-supervisor"
              type="text"
              role="combobox"
              autoComplete="off"
              aria-autocomplete="list"
              aria-expanded={mostrarOpciones}
              value={busquedaAsesor}
              onFocus={() => setMostrarOpciones(true)}
              onBlur={() => window.setTimeout(() => setMostrarOpciones(false), 150)}
              onChange={(event) => {
                setBusquedaAsesor(event.target.value);
                setUsuarioAgenciaId("");
                setMostrarOpciones(true);
              }}
              disabled={cargando || asesores.length === 0}
              placeholder={
                cargando
                  ? "Cargando asesores..."
                  : "Escribe el nombre del asesor"
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100"
            />

            {busquedaAsesor && !cargando && (
              <button
                type="button"
                aria-label="Limpiar asesor"
                title="Limpiar asesor"
                onMouseDown={(event) => event.preventDefault()}
                onClick={limpiarAsesor}
                className="absolute right-2 top-1.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-200"
              >
                <X size={17} />
              </button>
            )}

            {mostrarOpciones && !cargando && (
              <div
                role="listbox"
                className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl"
              >
                {asesoresFiltrados.length > 0 ? (
                  asesoresFiltrados.map((asesor) => (
                    <button
                      key={asesor.usuarioAgenciaId}
                      type="button"
                      role="option"
                      aria-selected={
                        Number(usuarioAgenciaId) ===
                        Number(asesor.usuarioAgenciaId)
                      }
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => seleccionarAsesor(asesor)}
                      className="block w-full px-4 py-2.5 text-left hover:bg-emerald-50"
                    >
                      <span className="block text-sm font-semibold text-slate-800">
                        {asesor.nombre}
                      </span>
                      <span className="block text-xs text-slate-500">
                        {asesor.agencia}
                        {asesor.email ? ` · ${asesor.email}` : ""}
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="px-4 py-3 text-sm text-slate-500">
                    No se encontraron asesores con ese texto.
                  </p>
                )}
              </div>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Escribe para filtrar por nombre, correo o agencia y selecciona una opcion.
          </p>
          {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
        </div>
      </div>

      {!asesorSeleccionado && !cargando ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Selecciona un asesor para habilitar el registro. La venta o entrega se
          guardara con su UsuarioAgencia.
        </div>
      ) : null}

      <div className={!asesorSeleccionado ? "pointer-events-none opacity-60" : ""}>
        {pestana === "subir-venta" && (
          <CrearVentaCompleta
            key={`venta-${asesorSeleccionado?.usuarioAgenciaId || "sin-asesor"}`}
            modoSupervisor
            asesorSeleccionado={asesorSeleccionado}
          />
        )}
        {pestana === "mis-ventas" && (
          <RegistrosAsesor tipo="venta" asesor={asesorSeleccionado} />
        )}
        {pestana === "subir-entrega" && (
          <CrearEntregaCompleta
            key={`entrega-${asesorSeleccionado?.usuarioAgenciaId || "sin-asesor"}`}
            modoSupervisor
            asesorSeleccionado={asesorSeleccionado}
          />
        )}
        {pestana === "mis-entregas" && (
          <RegistrosAsesor tipo="entrega" asesor={asesorSeleccionado} />
        )}
      </div>
    </section>
  );
}

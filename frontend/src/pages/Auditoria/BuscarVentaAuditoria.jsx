/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Search, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import CollaboratorSearchInput from "../../components/CollaboratorSearchInput";

const filtrosIniciales = () => ({
  fechaInicio: "", fechaFin: "", agenciaId: "", vendedorId: "",
  modeloId: "", cierreCaja: "", origenId: "", dispositivoId: "", estado: "",
});

const COLUMNAS = [
  ["id", "ID Venta"], ["contrato", "Contrato"], ["fecha", "Fecha"],
  ["cedula", "Cédula"], ["nombre", "Cliente"], ["vendedor", "Vendedor"],
  ["modeloCompleto", "Modelo"], ["referenciaPdf", "Código / IMEI"],
  ["precioVenta", "Precio Carga", "money"], ["precioVendedor", "Precio Vendedor", "money"],
  ["costo", "Costo", "money"], ["margen", "Margen", "money"],
  ["precioVendedorPdf", "Reporte UPH", "money"], ["formaPago", "Forma de pago"],
  ["entrada", "Entrada", "money"], ["entradaPdf", "Entrada UPH", "money"],
  ["alcance", "Alcance"], ["observaciones", "Observación"],
  ["observacionDetalle", "Observación detalle"],
];

const dinero = (valor) => {
  if (valor === null || valor === undefined || valor === "") return "-";
  const numero = Number(valor);
  return Number.isFinite(numero)
    ? new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(numero)
    : "-";
};

const paginasVisibles = (actual, total) => {
  const inicio = Math.max(1, Math.min(actual - 2, total - 4));
  const fin = Math.min(total, Math.max(actual + 2, 5));
  return Array.from({ length: Math.max(fin - inicio + 1, 0) }, (_, i) => inicio + i);
};

const getVendedorDetalle = (usuario) => {
  const detalle = usuario.cargoComision || usuario.cargo || usuario.rol;
  return typeof detalle === "object" ? detalle?.nombre || "" : detalle || "";
};

const getModeloLabel = (modelo) => modelo.label || modelo.nombre || "";
const getModeloDetalle = (modelo) =>
  modelo.dispositivoMarca?.dispositivo?.nombre || "";

function SelectFiltro({ label, value, onChange, options, emptyLabel = "Todos" }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
        <option value="">{emptyLabel}</option>
        {options.map((opcion) => <option key={opcion.id} value={opcion.id}>{opcion.label || opcion.nombre}</option>)}
      </select>
    </label>
  );
}

export default function BuscarVentaAuditoria() {
  const [filtros, setFiltros] = useState(filtrosIniciales);
  const [busquedas, setBusquedas] = useState({ nombre: "", cedula: "", telefono: "" });
  const [busquedasDebounce, setBusquedasDebounce] = useState({ nombre: "", cedula: "", telefono: "" });
  const [vendedorBusqueda, setVendedorBusqueda] = useState("");
  const [vendedorSelectorOpen, setVendedorSelectorOpen] = useState(false);
  const [modeloBusqueda, setModeloBusqueda] = useState("");
  const [modeloSelectorOpen, setModeloSelectorOpen] = useState(false);
  const [pagina, setPagina] = useState(1);
  const [limite, setLimite] = useState(25);
  const [filas, setFilas] = useState([]);
  const [paginacion, setPaginacion] = useState({ pagina: 1, limite: 25, total: 0, totalPaginas: 1 });
  const [catalogos, setCatalogos] = useState({ agencias: [], usuarios: [], modelos: [], origenes: [], dispositivos: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBusquedasDebounce({
        nombre: busquedas.nombre.trim(),
        cedula: busquedas.cedula.trim(),
        telefono: busquedas.telefono.trim(),
      });
      setPagina(1);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [busquedas]);

  useEffect(() => {
    let activo = true;
    Promise.all([
      api.get("/agencias"), api.get("/usuarios", { params: { rol: "Vendedor" } }),
      api.get("/modelos/activos"), api.get("/origen"), api.get("/dispositivos"),
    ]).then(([agencias, usuarios, modelos, origenes, dispositivos]) => {
      if (!activo) return;
      setCatalogos({
        agencias: agencias.data || [], usuarios: usuarios.data || [],
        modelos: (modelos.data || []).map((modelo) => ({
          ...modelo,
          label: [modelo.dispositivoMarca?.marca?.nombre, modelo.nombre].filter(Boolean).join(" "),
        })).sort((a, b) => a.label.localeCompare(b.label, "es")),
        origenes: origenes.data || [], dispositivos: dispositivos.data || [],
      });
    }).catch(() => { if (activo) setError("No se pudieron cargar los catálogos de filtros."); });
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    const vendedor = catalogos.usuarios.find(
      (usuario) => String(usuario.id) === String(filtros.vendedorId),
    );
    if (vendedor) setVendedorBusqueda(vendedor.nombre || "");
  }, [catalogos.usuarios, filtros.vendedorId]);

  useEffect(() => {
    const modelo = catalogos.modelos.find(
      (item) => String(item.id) === String(filtros.modeloId),
    );
    if (modelo) setModeloBusqueda(getModeloLabel(modelo));
  }, [catalogos.modelos, filtros.modeloId]);

  const parametros = useMemo(() => ({
    ...Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== "")),
    ...Object.fromEntries(Object.entries(busquedasDebounce).filter(([, valor]) => valor !== "")),
    pagina, limite,
  }), [busquedasDebounce, filtros, limite, pagina]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get("/auditoria/ventas/buscar", { params: parametros, signal: controller.signal })
      .then(({ data }) => {
        setFilas(data.ventas || []);
        setPaginacion(data.paginacion || {});
      })
      .catch((requestError) => {
        if (requestError.code === "ERR_CANCELED") return;
        setFilas([]);
        setError(requestError.response?.data?.message || "No se pudieron consultar las ventas.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [parametros, recarga]);

  const cambiarFiltro = (nombre, valor) => {
    setFiltros((actual) => ({ ...actual, [nombre]: valor }));
    setPagina(1);
  };

  const limpiar = () => {
    setFiltros({ fechaInicio: "", fechaFin: "", agenciaId: "", vendedorId: "", modeloId: "", cierreCaja: "", origenId: "", dispositivoId: "", estado: "" });
    setBusquedas({ nombre: "", cedula: "", telefono: "" });
    setBusquedasDebounce({ nombre: "", cedula: "", telefono: "" });
    setVendedorBusqueda("");
    setModeloBusqueda("");
    setVendedorSelectorOpen(false);
    setModeloSelectorOpen(false);
    setPagina(1);
  };

  const desde = paginacion.total ? (pagina - 1) * limite + 1 : 0;
  const hasta = Math.min(pagina * limite, paginacion.total || 0);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <div className="mx-auto max-w-[1900px]">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-slate-900">Buscar Venta</h1>
        </div>

        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {[
              ["nombre", "Nombre del cliente", "Ej. María Pérez"],
              ["cedula", "Cédula", "Ej. 0912345678"],
              ["telefono", "Teléfono", "Ej. 0991234567"],
            ].map(([clave, label, placeholder]) => (
              <label key={clave} className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
                  <input
                    value={busquedas[clave]}
                    onChange={(e) => setBusquedas((actual) => ({ ...actual, [clave]: e.target.value }))}
                    placeholder={placeholder}
                    className="w-full rounded-lg border border-slate-300 py-2 pl-10 pr-9 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                  {busquedas[clave] && (
                    <button
                      type="button"
                      onClick={() => setBusquedas((actual) => ({ ...actual, [clave]: "" }))}
                      className="absolute right-2 top-2 rounded p-0.5 text-slate-400 hover:bg-slate-100"
                      aria-label={`Limpiar ${label.toLowerCase()}`}
                    >
                      <X size={17} />
                    </button>
                  )}
                </div>
              </label>
            ))}
            {[["fechaInicio", "Fecha inicio"], ["fechaFin", "Fecha fin"]].map(([clave, label]) => (
              <label key={clave} className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
                <input type="date" value={filtros[clave]} onChange={(e) => cambiarFiltro(clave, e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500" />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            <SelectFiltro label="Agencia" value={filtros.agenciaId} onChange={(v) => cambiarFiltro("agenciaId", v)} options={catalogos.agencias} emptyLabel="Todas" />
            <CollaboratorSearchInput
              label="Vendedor"
              options={catalogos.usuarios}
              getOptionDetail={getVendedorDetalle}
              searchValue={vendedorBusqueda}
              selectedId={filtros.vendedorId}
              open={vendedorSelectorOpen}
              placeholder="Todos los vendedores"
              debounceMs={300}
              onOpenChange={setVendedorSelectorOpen}
              onSearchChange={(value) => {
                setVendedorBusqueda(value);
                cambiarFiltro("vendedorId", "");
                setVendedorSelectorOpen(true);
              }}
              onShowAll={() => {
                setVendedorBusqueda("");
                cambiarFiltro("vendedorId", "");
                setVendedorSelectorOpen(true);
              }}
              onSelect={(usuario) => {
                cambiarFiltro("vendedorId", String(usuario.id));
                setVendedorBusqueda(usuario.nombre || "");
                setVendedorSelectorOpen(false);
              }}
            />
            <CollaboratorSearchInput
              label="Modelo"
              options={catalogos.modelos}
              getOptionLabel={getModeloLabel}
              getOptionDetail={getModeloDetalle}
              searchValue={modeloBusqueda}
              selectedId={filtros.modeloId}
              open={modeloSelectorOpen}
              placeholder="Todos los modelos"
              showAllTitle="Ver modelos"
              debounceMs={300}
              onOpenChange={setModeloSelectorOpen}
              onSearchChange={(value) => {
                setModeloBusqueda(value);
                cambiarFiltro("modeloId", "");
                setModeloSelectorOpen(true);
              }}
              onShowAll={() => {
                setModeloBusqueda("");
                cambiarFiltro("modeloId", "");
                setModeloSelectorOpen(true);
              }}
              onSelect={(modelo) => {
                cambiarFiltro("modeloId", String(modelo.id));
                setModeloBusqueda(getModeloLabel(modelo));
                setModeloSelectorOpen(false);
              }}
            />
            <SelectFiltro label="Origen" value={filtros.origenId} onChange={(v) => cambiarFiltro("origenId", v)} options={catalogos.origenes} />
            <SelectFiltro label="Dispositivo" value={filtros.dispositivoId} onChange={(v) => cambiarFiltro("dispositivoId", v)} options={catalogos.dispositivos} />
            <SelectFiltro label="Cierre de caja" value={filtros.cierreCaja} onChange={(v) => cambiarFiltro("cierreCaja", v)} options={[{ id: "CONTADO", nombre: "Contado" }, { id: "CREDITV", nombre: "CrediTV" }, { id: "UPHONE", nombre: "Uphone" }]} />
            <SelectFiltro label="Estado" value={filtros.estado} onChange={(v) => cambiarFiltro("estado", v)} options={[{ id: "activo", nombre: "Activo" }, { id: "desactivada", nombre: "Desactivada" }]} />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
            <span className="text-xs text-slate-500">La búsqueda espera 400 ms después de escribir para consultar.</span>
            <div className="flex gap-2">
              <button type="button" onClick={limpiar} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Limpiar filtros</button>
              <button type="button" onClick={() => setRecarga((n) => n + 1)} disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"><RefreshCw size={15} className={loading ? "animate-spin" : ""} />Actualizar</button>
            </div>
          </div>
        </section>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <p className="text-sm font-semibold text-slate-700">{loading ? "Consultando..." : `${paginacion.total || 0} registros`}{!loading && paginacion.total > 0 && <span className="font-normal text-slate-500"> · Mostrando {desde}-{hasta}</span>}</p>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">Filas por página
              <select value={limite} onChange={(e) => { setLimite(Number(e.target.value)); setPagina(1); }} className="rounded border border-slate-300 bg-white px-2 py-1.5">{[10, 25, 50, 100].map((v) => <option key={v} value={v}>{v}</option>)}</select>
            </label>
          </div>
          <div className="max-w-full overflow-auto">
            <table className="w-full min-w-[2500px] border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100 text-left uppercase text-slate-600"><tr><th className="sticky left-0 z-20 border-b border-slate-200 bg-slate-100 px-3 py-2">#</th>{COLUMNAS.map(([, etiqueta]) => <th key={etiqueta} className="whitespace-nowrap border-b border-slate-200 px-3 py-2">{etiqueta}</th>)}</tr></thead>
              <tbody className={loading ? "opacity-50" : ""}>
                {filas.map((fila, indice) => {
                  const valores = { ...fila, modeloCompleto: [fila.marca, fila.modelo].filter(Boolean).join(" ").toUpperCase() };
                  return <tr key={fila.detalleVentaId} className="border-b border-slate-100 hover:bg-blue-50/50">
                    <td className="sticky left-0 bg-white px-3 py-2 font-semibold text-slate-500">{(pagina - 1) * limite + indice + 1}</td>
                    {COLUMNAS.map(([clave, etiqueta, tipo]) => <td key={etiqueta} className={`px-3 py-2 ${tipo === "money" ? "whitespace-nowrap text-right tabular-nums" : "max-w-64 whitespace-normal"}`}>
                      {clave === "id" ? <Link to={`/ventas-auditoria/${fila.id}`} className="font-bold text-blue-700 hover:underline">{fila.id}</Link> : tipo === "money" ? dinero(valores[clave]) : valores[clave] || "-"}
                    </td>)}
                  </tr>;
                })}
                {!loading && filas.length === 0 && <tr><td colSpan={COLUMNAS.length + 1} className="px-4 py-12 text-center text-sm text-slate-500">No se encontraron ventas con los filtros seleccionados.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
            <span className="text-xs text-slate-500">Página {pagina} de {paginacion.totalPaginas || 1}</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={pagina <= 1 || loading} className="rounded border border-slate-300 p-1.5 disabled:opacity-40" aria-label="Página anterior"><ChevronLeft size={16} /></button>
              {paginasVisibles(pagina, paginacion.totalPaginas || 1).map((n) => <button key={n} type="button" onClick={() => setPagina(n)} disabled={loading} className={`min-w-8 rounded px-2 py-1.5 text-xs font-semibold ${n === pagina ? "bg-blue-600 text-white" : "border border-slate-300 text-slate-700 hover:bg-slate-50"}`}>{n}</button>)}
              <button type="button" onClick={() => setPagina((p) => Math.min(paginacion.totalPaginas || 1, p + 1))} disabled={pagina >= (paginacion.totalPaginas || 1) || loading} className="rounded border border-slate-300 p-1.5 disabled:opacity-40" aria-label="Página siguiente"><ChevronRight size={16} /></button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

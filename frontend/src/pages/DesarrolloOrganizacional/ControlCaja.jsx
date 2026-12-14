import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  X,
} from "lucide-react";
import { API_URL } from "../../../config";
import { api } from "../../api/client";

const TIPOS_DOCUMENTO = ["Nota de venta", "Factura", "Otros"];
const dinero = (value) => new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(Number(value) || 0);
const fechaHora = (value) => value ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Guayaquil" }).format(new Date(value)) : "-";

export default function ControlCaja() {
  const [filtros, setFiltros] = useState({ documento: "", fechaInicio: "", fechaFin: "", usuarioId: "" });
  const [pagina, setPagina] = useState(1);
  const [data, setData] = useState({ gastos: [], paginacion: { total: 0, totalPaginas: 1 } });
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [foto, setFoto] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [rotacion, setRotacion] = useState(0);
  const [editando, setEditando] = useState(null);
  const [formEdicion, setFormEdicion] = useState({ producto: "", documento: "", valor: "" });
  const [guardando, setGuardando] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState("");

  useEffect(() => {
    api.get("/usuarios", { params: { rol: "Vendedor" } })
      .then(({ data: response }) => setUsuarios(Array.isArray(response) ? response : []))
      .catch(() => setUsuarios([]));
  }, []);

  const params = useMemo(() => ({
    pagina,
    limite: 25,
    ...Object.fromEntries(Object.entries(filtros).filter(([, value]) => value)),
  }), [filtros, pagina]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    api.get("/api/gastos-vendedores/control-caja", { params, signal: controller.signal })
      .then(({ data: response }) => setData(response))
      .catch((requestError) => {
        if (requestError.code !== "ERR_CANCELED") {
          setError(requestError.response?.data?.message || "No se pudo cargar el control de caja");
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [params]);

  const cambiarFiltro = (campo, value) => {
    setFiltros((actual) => ({ ...actual, [campo]: value }));
    setPagina(1);
  };

  const abrirFoto = (gasto) => {
    setFoto(gasto);
    setZoom(1);
    setRotacion(0);
  };

  const abrirEdicion = (gasto) => {
    setEditando(gasto);
    setFormEdicion({
      producto: gasto.producto || "",
      documento: TIPOS_DOCUMENTO.includes(gasto.documento) ? gasto.documento : "Otros",
      valor: String(gasto.valor ?? ""),
    });
    setErrorEdicion("");
  };

  const cambiarValor = (value) => {
    const normalizado = value.replace(",", ".");
    if (/^\d{0,10}(\.\d{0,2})?$/.test(normalizado)) {
      setFormEdicion((actual) => ({ ...actual, valor: normalizado }));
    }
  };

  const guardarEdicion = async (event) => {
    event.preventDefault();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(formEdicion.valor) || Number(formEdicion.valor) <= 0) {
      setErrorEdicion("Ingresa un valor mayor a 0 con máximo dos decimales");
      return;
    }
    setGuardando(true);
    setErrorEdicion("");
    try {
      const { data: response } = await api.put(`/api/gastos-vendedores/control-caja/${editando.id}`, {
        producto: formEdicion.producto.trim(),
        documento: formEdicion.documento,
        valor: formEdicion.valor,
      });
      setData((actual) => ({
        ...actual,
        gastos: actual.gastos.map((gasto) => gasto.id === editando.id
          ? { ...gasto, ...response.registro }
          : gasto),
      }));
      setEditando(null);
    } catch (requestError) {
      setErrorEdicion(requestError.response?.data?.message || "No se pudo actualizar el gasto");
    } finally {
      setGuardando(false);
    }
  };

  const totalPagina = data.gastos.reduce((sum, item) => sum + Number(item.valor || 0), 0);

  return (
    <main className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-slate-900">Control de Caja</h1>
          <p className="mt-1 text-sm text-slate-500">Gastos reportados por los usuarios.</p>
        </div>

        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Documento</span>
              <select value={filtros.documento} onChange={(event) => cambiarFiltro("documento", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Todos</option>
                {TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Desde</span>
              <input type="date" value={filtros.fechaInicio} onChange={(event) => cambiarFiltro("fechaInicio", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Hasta</span>
              <input type="date" value={filtros.fechaFin} onChange={(event) => cambiarFiltro("fechaFin", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Usuario</span>
              <select value={filtros.usuarioId} onChange={(event) => cambiarFiltro("usuarioId", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Todos</option>
                {usuarios.map((usuario) => <option key={usuario.id} value={usuario.id}>{usuario.nombre}</option>)}
              </select>
            </label>
          </div>
        </section>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <span className="text-sm font-bold text-slate-700">{data.paginacion?.total || 0} registros · Total página: {dinero(totalPagina)}</span>
            {loading && <RefreshCw size={17} className="animate-spin text-blue-600" />}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[950px] text-sm">
              <thead className="bg-slate-100 text-left text-xs uppercase text-slate-600">
                <tr>{["Fecha", "Usuario", "Producto", "Documento", "Valor", "Evidencia", "Acciones"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr>
              </thead>
              <tbody>
                {data.gastos.map((gasto) => (
                  <tr key={gasto.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3">{fechaHora(gasto.createdAt)}</td>
                    <td className="px-4 py-3 font-semibold">{gasto.usuario || "-"}</td>
                    <td className="px-4 py-3">{gasto.producto}</td>
                    <td className="px-4 py-3">{gasto.documento}</td>
                    <td className="px-4 py-3 font-bold tabular-nums">{dinero(gasto.valor)}</td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => abrirFoto(gasto)} className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline">
                        <Eye size={15} /> Ver foto
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => abrirEdicion(gasto)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400 hover:text-blue-700">
                        <Pencil size={14} /> Editar
                      </button>
                    </td>
                  </tr>
                ))}
                {!loading && !data.gastos.length && <tr><td colSpan="7" className="px-4 py-12 text-center text-slate-500">No hay gastos con los filtros seleccionados.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3">
            <span className="text-xs text-slate-500">Página {pagina} de {data.paginacion?.totalPaginas || 1}</span>
            <div className="flex gap-2">
              <button type="button" disabled={pagina <= 1 || loading} onClick={() => setPagina((actual) => actual - 1)} className="rounded border border-slate-300 p-2 disabled:opacity-40"><ChevronLeft size={16} /></button>
              <button type="button" disabled={pagina >= (data.paginacion?.totalPaginas || 1) || loading} onClick={() => setPagina((actual) => actual + 1)} className="rounded border border-slate-300 p-2 disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
          </div>
        </section>
      </div>

      {foto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-label="Evidencia del gasto">
          <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div><h2 className="font-bold text-slate-900">Evidencia</h2><p className="text-xs text-slate-500">{foto.producto} · {foto.usuario}</p></div>
              <div className="flex items-center gap-2">
                <button type="button" title="Alejar" onClick={() => setZoom((actual) => Math.max(0.5, actual - 0.25))} className="rounded-lg border border-slate-300 p-2"><Minus size={18} /></button>
                <span className="w-14 text-center text-xs font-bold text-slate-600">{Math.round(zoom * 100)}%</span>
                <button type="button" title="Acercar" onClick={() => setZoom((actual) => Math.min(3, actual + 0.25))} className="rounded-lg border border-slate-300 p-2"><Plus size={18} /></button>
                <button type="button" title="Rotar a la izquierda" onClick={() => setRotacion((actual) => actual - 90)} className="rounded-lg border border-slate-300 p-2"><RotateCcw size={18} /></button>
                <button type="button" title="Rotar a la derecha" onClick={() => setRotacion((actual) => actual + 90)} className="rounded-lg border border-slate-300 p-2"><RotateCw size={18} /></button>
                <button type="button" title="Cerrar" onClick={() => setFoto(null)} className="rounded-lg bg-slate-100 p-2 text-slate-700"><X size={20} /></button>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-900 p-8">
              <img src={`${API_URL}${foto.evidencia}`} alt={`Evidencia de ${foto.producto}`} className="max-h-[72vh] max-w-full object-contain transition-transform duration-200" style={{ transform: `scale(${zoom}) rotate(${rotacion}deg)` }} />
            </div>
          </div>
        </div>
      )}

      {editando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Editar gasto">
          <form onSubmit={guardarEdicion} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div><h2 className="text-xl font-bold text-slate-900">Editar gasto</h2><p className="mt-1 text-sm text-slate-500">Usuario: {editando.usuario}</p></div>
              <button type="button" onClick={() => setEditando(null)} className="rounded-lg bg-slate-100 p-2 text-slate-600"><X size={20} /></button>
            </div>
            <div className="space-y-4">
              <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Producto</span><input required maxLength={200} value={formEdicion.producto} onChange={(event) => setFormEdicion((actual) => ({ ...actual, producto: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label>
              <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Documento</span><select required value={formEdicion.documento} onChange={(event) => setFormEdicion((actual) => ({ ...actual, documento: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Selecciona</option>{TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}</select></label>
              <label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Valor</span><div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" maxLength={13} value={formEdicion.valor} onChange={(event) => cambiarValor(event.target.value)} className="w-full rounded-lg border border-slate-300 py-2.5 pl-8 pr-3" /></div></label>
            </div>
            {errorEdicion && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errorEdicion}</div>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={guardando} onClick={() => setEditando(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700">Cancelar</button>
              <button type="submit" disabled={guardando} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-50">{guardando ? <RefreshCw size={17} className="animate-spin" /> : <Save size={17} />}{guardando ? "Guardando..." : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

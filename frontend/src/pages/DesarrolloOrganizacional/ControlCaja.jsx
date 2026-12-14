import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  WalletCards,
  X,
} from "lucide-react";
import { API_URL } from "../../../config";
import { api } from "../../api/client";

const TIPOS_DOCUMENTO = ["Nota de venta", "Factura", "Otros"];
const fechaActual = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
const dinero = (value) => new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD" }).format(Number(value) || 0);
const fecha = (value) => value ? new Intl.DateTimeFormat("es-EC", { dateStyle: "medium", timeZone: "America/Guayaquil" }).format(new Date(`${String(value).slice(0, 10)}T12:00:00-05:00`)) : "-";
const dataInicial = {
  gastos: [],
  entregasCaja: [],
  resumenCaja: { recibido: 0, descontado: 0, saldo: 0 },
  paginacion: { total: 0, totalPaginas: 1 },
};

export default function ControlCaja() {
  const [filtros, setFiltros] = useState({ documento: "", fechaInicio: "", fechaFin: "", usuarioId: "" });
  const [pagina, setPagina] = useState(1);
  const [data, setData] = useState(dataInicial);
  const [usuarios, setUsuarios] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refrescar, setRefrescar] = useState(0);
  const [exportando, setExportando] = useState(false);
  const [foto, setFoto] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [rotacion, setRotacion] = useState(0);
  const [editando, setEditando] = useState(null);
  const [formEdicion, setFormEdicion] = useState({ producto: "", documento: "", valor: "" });
  const [guardando, setGuardando] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState("");
  const [caja, setCaja] = useState({ usuarioId: "", fechaRecepcion: fechaActual(), valor: "" });
  const [guardandoCaja, setGuardandoCaja] = useState(false);
  const [mensajeCaja, setMensajeCaja] = useState({ tipo: "", texto: "" });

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
      .then(({ data: response }) => setData({ ...dataInicial, ...response }))
      .catch((requestError) => {
        if (requestError.code !== "ERR_CANCELED") {
          setError(requestError.response?.data?.message || "No se pudo cargar el control de caja");
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [params, refrescar]);

  const cambiarFiltro = (campo, value) => {
    setFiltros((actual) => ({ ...actual, [campo]: value }));
    setPagina(1);
  };

  const cambiarDecimal = (value, callback) => {
    const normalizado = value.replace(",", ".");
    if (/^\d{0,10}(\.\d{0,2})?$/.test(normalizado)) callback(normalizado);
  };

  const registrarCaja = async (event) => {
    event.preventDefault();
    if (!caja.usuarioId || !caja.fechaRecepcion || !/^\d{1,10}(\.\d{1,2})?$/.test(caja.valor) || Number(caja.valor) <= 0) {
      setMensajeCaja({ tipo: "error", texto: "Selecciona el usuario, la fecha e ingresa un valor mayor a cero." });
      return;
    }
    setGuardandoCaja(true);
    setMensajeCaja({ tipo: "", texto: "" });
    try {
      const { data: response } = await api.post("/api/gastos-vendedores/control-caja/entregas", caja);
      setCaja((actual) => ({ ...actual, valor: "" }));
      setMensajeCaja({ tipo: "ok", texto: response.message || "Caja registrada correctamente." });
      setRefrescar((actual) => actual + 1);
    } catch (requestError) {
      setMensajeCaja({ tipo: "error", texto: requestError.response?.data?.message || "No se pudo registrar la caja." });
    } finally {
      setGuardandoCaja(false);
    }
  };

  const descargarExcel = async () => {
    setExportando(true);
    setError("");
    try {
      const gastos = [];
      let paginaExcel = 1;
      let totalPaginas = 1;
      let entregasCaja = [];
      do {
        const { data: response } = await api.get("/api/gastos-vendedores/control-caja", {
          params: { ...params, pagina: paginaExcel, limite: 100 },
        });
        gastos.push(...(response.gastos || []));
        if (paginaExcel === 1) entregasCaja = response.entregasCaja || [];
        totalPaginas = response.paginacion?.totalPaginas || 1;
        paginaExcel += 1;
      } while (paginaExcel <= totalPaginas);

      const modulo = await import("xlsx");
      const XLSX = modulo.default || modulo;
      const libro = XLSX.utils.book_new();
      const hojaCaja = XLSX.utils.json_to_sheet(entregasCaja.map((item) => ({
        Usuario: item.usuario || "",
        "Fecha que recibió caja": item.fechaRecepcion || "",
        "Valor recibido": Number(item.valorInicial || 0),
        "Descontado en facturas/gastos": Number(item.descontado || 0),
        Saldo: Number(item.saldo || 0),
      })));
      const hojaGastos = XLSX.utils.json_to_sheet(gastos.map((item) => ({
        Usuario: item.usuario || "",
        Producto: item.producto || "",
        Documento: item.documento || "",
        Valor: Number(item.valor || 0),
        Evidencia: item.evidencia ? `${API_URL}${item.evidencia}` : "",
      })));
      hojaCaja["!cols"] = [{ wch: 28 }, { wch: 22 }, { wch: 16 }, { wch: 30 }, { wch: 16 }];
      hojaGastos["!cols"] = [{ wch: 28 }, { wch: 32 }, { wch: 18 }, { wch: 14 }, { wch: 55 }];
      XLSX.utils.book_append_sheet(libro, hojaCaja, "Caja recibida");
      XLSX.utils.book_append_sheet(libro, hojaGastos, "Facturas y gastos");
      XLSX.writeFile(libro, `control-caja-${fechaActual()}.xlsx`);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "No se pudo generar el Excel.");
    } finally {
      setExportando(false);
    }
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
        gastos: actual.gastos.map((gasto) => gasto.id === editando.id ? { ...gasto, ...response.registro } : gasto),
      }));
      setEditando(null);
      setRefrescar((actual) => actual + 1);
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
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Control de Caja</h1>
            <p className="mt-1 text-sm text-slate-500">Registra el dinero entregado y descuenta automáticamente las facturas y gastos de cada usuario.</p>
          </div>
          <button type="button" disabled={exportando} onClick={descargarExcel} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
            {exportando ? <RefreshCw size={17} className="animate-spin" /> : <Download size={17} />}
            {exportando ? "Generando..." : "Descargar Excel"}
          </button>
        </div>

        <form onSubmit={registrarCaja} className="mb-4 rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-emerald-800"><WalletCards size={21} /><h2 className="font-bold">Registrar caja recibida</h2></div>
          <div className="grid gap-3 md:grid-cols-4">
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Usuario</span><select required value={caja.usuarioId} onChange={(event) => setCaja((actual) => ({ ...actual, usuarioId: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm"><option value="">Selecciona</option>{usuarios.map((usuario) => <option key={usuario.id} value={usuario.id}>{usuario.nombre}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Fecha que recibió caja</span><input required type="date" value={caja.fechaRecepcion} onChange={(event) => setCaja((actual) => ({ ...actual, fechaRecepcion: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Valor recibido</span><div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" value={caja.valor} onChange={(event) => cambiarDecimal(event.target.value, (valor) => setCaja((actual) => ({ ...actual, valor })))} className="w-full rounded-lg border border-slate-300 py-2.5 pl-8 pr-3 text-sm" /></div></label>
            <button type="submit" disabled={guardandoCaja} className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">{guardandoCaja ? <RefreshCw size={17} className="animate-spin" /> : <Save size={17} />}{guardandoCaja ? "Guardando..." : "Registrar caja"}</button>
          </div>
          {mensajeCaja.texto && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${mensajeCaja.tipo === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{mensajeCaja.texto}</p>}
        </form>

        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Documento</span><select value={filtros.documento} onChange={(event) => cambiarFiltro("documento", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Todos</option>{TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Desde</span><input type="date" value={filtros.fechaInicio} onChange={(event) => cambiarFiltro("fechaInicio", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Hasta</span><input type="date" value={filtros.fechaFin} onChange={(event) => cambiarFiltro("fechaFin", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Usuario</span><select value={filtros.usuarioId} onChange={(event) => cambiarFiltro("usuarioId", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Todos</option>{usuarios.map((usuario) => <option key={usuario.id} value={usuario.id}>{usuario.nombre}</option>)}</select></label>
          </div>
        </section>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <section className="mb-4 grid gap-3 sm:grid-cols-3">
          {[["Caja recibida", data.resumenCaja?.recibido, "text-emerald-700"], ["Descontado", data.resumenCaja?.descontado, "text-amber-700"], ["Saldo disponible", data.resumenCaja?.saldo, Number(data.resumenCaja?.saldo) < 0 ? "text-red-700" : "text-blue-700"]].map(([label, value, color]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase text-slate-500">{label}</p><p className={`mt-1 text-2xl font-black ${color}`}>{dinero(value)}</p></div>)}
        </section>

        <section className="mb-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3"><h2 className="font-bold text-slate-800">Caja recibida por usuario</h2><p className="text-xs text-slate-500">Cada factura o gasto se descuenta de la última caja recibida por el usuario según su fecha.</p></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-sm"><thead className="bg-slate-100 text-left text-xs uppercase text-slate-600"><tr>{["Fecha que recibió caja", "Usuario", "Valor recibido", "Descontado", "Saldo"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{data.entregasCaja.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-4 py-3">{fecha(item.fechaRecepcion)}</td><td className="px-4 py-3 font-semibold">{item.usuario || "-"}</td><td className="px-4 py-3 font-bold">{dinero(item.valorInicial)}</td><td className="px-4 py-3 text-amber-700">{dinero(item.descontado)}</td><td className={`px-4 py-3 font-black ${Number(item.saldo) < 0 ? "text-red-700" : "text-emerald-700"}`}>{dinero(item.saldo)}</td></tr>)}{!loading && !data.entregasCaja.length && <tr><td colSpan="5" className="px-4 py-8 text-center text-slate-500">Todavía no hay valores de caja registrados.</td></tr>}</tbody></table></div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><span className="text-sm font-bold text-slate-700">{data.paginacion?.total || 0} facturas/gastos · Total página: {dinero(totalPagina)}</span>{loading && <RefreshCw size={17} className="animate-spin text-blue-600" />}</div>
          <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-sm"><thead className="bg-slate-100 text-left text-xs uppercase text-slate-600"><tr>{["Usuario", "Producto", "Documento", "Valor", "Evidencia", "Acciones"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{data.gastos.map((gasto) => <tr key={gasto.id} className="border-t border-slate-100 hover:bg-slate-50"><td className="px-4 py-3 font-semibold">{gasto.usuario || "-"}</td><td className="px-4 py-3">{gasto.producto}</td><td className="px-4 py-3">{gasto.documento}</td><td className="px-4 py-3 font-bold tabular-nums">{dinero(gasto.valor)}</td><td className="px-4 py-3"><button type="button" onClick={() => abrirFoto(gasto)} className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline"><Eye size={15} /> Ver foto</button></td><td className="px-4 py-3"><button type="button" onClick={() => abrirEdicion(gasto)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:border-blue-400 hover:text-blue-700"><Pencil size={14} /> Editar</button></td></tr>)}{!loading && !data.gastos.length && <tr><td colSpan="6" className="px-4 py-12 text-center text-slate-500">No hay facturas o gastos con los filtros seleccionados.</td></tr>}</tbody></table></div>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3"><span className="text-xs text-slate-500">Página {pagina} de {data.paginacion?.totalPaginas || 1}</span><div className="flex gap-2"><button type="button" disabled={pagina <= 1 || loading} onClick={() => setPagina((actual) => actual - 1)} className="rounded border border-slate-300 p-2 disabled:opacity-40"><ChevronLeft size={16} /></button><button type="button" disabled={pagina >= (data.paginacion?.totalPaginas || 1) || loading} onClick={() => setPagina((actual) => actual + 1)} className="rounded border border-slate-300 p-2 disabled:opacity-40"><ChevronRight size={16} /></button></div></div>
        </section>
      </div>

      {foto && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-label="Evidencia del gasto"><div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3"><div><h2 className="font-bold text-slate-900">Evidencia</h2><p className="text-xs text-slate-500">{foto.producto} · {foto.usuario}</p></div><div className="flex items-center gap-2"><button type="button" title="Alejar" onClick={() => setZoom((actual) => Math.max(0.5, actual - 0.25))} className="rounded-lg border border-slate-300 p-2"><Minus size={18} /></button><span className="w-14 text-center text-xs font-bold text-slate-600">{Math.round(zoom * 100)}%</span><button type="button" title="Acercar" onClick={() => setZoom((actual) => Math.min(3, actual + 0.25))} className="rounded-lg border border-slate-300 p-2"><Plus size={18} /></button><button type="button" title="Rotar a la izquierda" onClick={() => setRotacion((actual) => actual - 90)} className="rounded-lg border border-slate-300 p-2"><RotateCcw size={18} /></button><button type="button" title="Rotar a la derecha" onClick={() => setRotacion((actual) => actual + 90)} className="rounded-lg border border-slate-300 p-2"><RotateCw size={18} /></button><button type="button" title="Cerrar" onClick={() => setFoto(null)} className="rounded-lg bg-slate-100 p-2 text-slate-700"><X size={20} /></button></div></div><div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-900 p-8"><img src={`${API_URL}${foto.evidencia}`} alt={`Evidencia de ${foto.producto}`} className="max-h-[72vh] max-w-full object-contain transition-transform duration-200" style={{ transform: `scale(${zoom}) rotate(${rotacion}deg)` }} /></div></div></div>}

      {editando && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Editar gasto"><form onSubmit={guardarEdicion} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Editar gasto</h2><p className="mt-1 text-sm text-slate-500">Usuario: {editando.usuario}</p></div><button type="button" onClick={() => setEditando(null)} className="rounded-lg bg-slate-100 p-2 text-slate-600"><X size={20} /></button></div><div className="space-y-4"><label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Producto</span><input required maxLength={200} value={formEdicion.producto} onChange={(event) => setFormEdicion((actual) => ({ ...actual, producto: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Documento</span><select required value={formEdicion.documento} onChange={(event) => setFormEdicion((actual) => ({ ...actual, documento: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Selecciona</option>{TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}</select></label><label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Valor</span><div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" maxLength={13} value={formEdicion.valor} onChange={(event) => cambiarDecimal(event.target.value, (valor) => setFormEdicion((actual) => ({ ...actual, valor })))} className="w-full rounded-lg border border-slate-300 py-2.5 pl-8 pr-3" /></div></label></div>{errorEdicion && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errorEdicion}</div>}<div className="mt-6 flex justify-end gap-3"><button type="button" disabled={guardando} onClick={() => setEditando(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700">Cancelar</button><button type="submit" disabled={guardando} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-50">{guardando ? <RefreshCw size={17} className="animate-spin" /> : <Save size={17} />}{guardando ? "Guardando..." : "Guardar"}</button></div></form></div>}
    </main>
  );
}

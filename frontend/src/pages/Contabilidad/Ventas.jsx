import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Link2,
  LoaderCircle,
  RefreshCcw,
  Search,
  ShoppingCart,
} from "lucide-react";
import { api } from "../../api/client";

const PAGE_SIZE = 25;
const money = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

const hoyEcuador = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};

const filtrosIniciales = () => {
  const fechaFin = hoyEcuador();
  return { fechaInicio: `${fechaFin.slice(0, 7)}-01`, fechaFin, buscar: "" };
};

const texto = (value, fallback = "—") => String(value || "").trim() || fallback;

export default function Ventas() {
  const [filtros, setFiltros] = useState(filtrosIniciales);
  const [filtrosAplicados, setFiltrosAplicados] = useState(filtrosIniciales);
  const [ventas, setVentas] = useState([]);
  const [paginacion, setPaginacion] = useState({ pagina: 1, total: 0, totalPaginas: 1 });
  const [pagina, setPagina] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/api/contabilidad/ventas", {
        params: {
          pagina,
          limite: PAGE_SIZE,
          ...filtrosAplicados,
        },
      });
      setVentas(data.ventas || []);
      setPaginacion(data.paginacion || { pagina, total: 0, totalPaginas: 1 });
    } catch (requestError) {
      setVentas([]);
      setError(
        requestError.response?.data?.message ||
          "No se pudieron cargar las ventas de Control Financiero.",
      );
    } finally {
      setLoading(false);
    }
  }, [filtrosAplicados, pagina]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const aplicarFiltros = (event) => {
    event.preventDefault();
    if (filtros.fechaInicio && filtros.fechaFin && filtros.fechaInicio > filtros.fechaFin) {
      setError("La fecha inicial no puede ser mayor que la fecha final.");
      return;
    }
    setPagina(1);
    setFiltrosAplicados({
      fechaInicio: filtros.fechaInicio,
      fechaFin: filtros.fechaFin,
      buscar: filtros.buscar.trim(),
    });
  };

  const vinculadas = ventas.filter((venta) => venta.vinculadaAuditoria).length;

  return (
    <div className="min-h-screen space-y-5 bg-gray-50 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-green-700">
            <ShoppingCart size={18} /> Contabilidad
          </div>
          <h1 className="mt-1 text-2xl font-bold text-gray-900">Ventas</h1>
          <p className="mt-1 text-sm text-gray-500">
            Ventas de cargas activas de Control Financiero, complementadas con Ventas Auditoría.
          </p>
        </div>
        <button type="button" onClick={cargar} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-bold text-gray-700 shadow-sm disabled:opacity-50">
          <RefreshCcw size={17} className={loading ? "animate-spin" : ""} /> Actualizar
        </button>
      </header>

      <form onSubmit={aplicarFiltros} className="grid gap-3 rounded-xl border bg-white p-4 shadow-sm md:grid-cols-[180px_180px_1fr_auto] md:items-end">
        <label className="text-xs font-bold text-gray-600">
          Desde
          <input type="date" value={filtros.fechaInicio} onChange={(event) => setFiltros((current) => ({ ...current, fechaInicio: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </label>
        <label className="text-xs font-bold text-gray-600">
          Hasta
          <input type="date" value={filtros.fechaFin} onChange={(event) => setFiltros((current) => ({ ...current, fechaFin: event.target.value }))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm" />
        </label>
        <label className="text-xs font-bold text-gray-600">
          Buscar
          <span className="relative mt-1 block">
            <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
            <input type="search" value={filtros.buscar} onChange={(event) => setFiltros((current) => ({ ...current, buscar: event.target.value }))} placeholder="ID, contrato, modelo, IMEI, cliente o vendedor" className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm" />
          </span>
        </label>
        <button type="submit" disabled={loading} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Aplicar</button>
      </form>

      {error && <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle size={18} className="mt-0.5 shrink-0" />{error}</div>}

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-4 shadow-sm"><div className="text-2xl font-bold text-gray-900">{paginacion.total || 0}</div><div className="text-xs text-gray-500">Ventas encontradas</div></div>
        <div className="rounded-xl border bg-white p-4 shadow-sm"><div className="text-2xl font-bold text-green-700">{vinculadas}</div><div className="text-xs text-gray-500">Vinculadas en esta página</div></div>
        <div className="rounded-xl border bg-white p-4 shadow-sm"><div className="text-2xl font-bold text-amber-700">{ventas.length - vinculadas}</div><div className="text-xs text-gray-500">Sin vínculo en esta página</div></div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div><h2 className="font-bold text-gray-900">Detalle de ventas</h2><p className="text-xs text-gray-500">Entrada proviene de Control Financiero; vendedor, forma de pago y alcance se completan desde Ventas Auditoría.</p></div>
          <span className="text-xs font-semibold text-gray-500">Página {paginacion.pagina || pagina} de {paginacion.totalPaginas || 1}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[1350px] w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
              <tr><th className="px-3 py-3">ID</th><th className="px-3 py-3">Nro. contrato</th><th className="px-3 py-3">Fecha</th><th className="px-3 py-3">Agencia</th><th className="px-3 py-3">Cliente</th><th className="px-3 py-3">Vendedor</th><th className="px-3 py-3">Modelo</th><th className="px-3 py-3">IMEI</th><th className="px-3 py-3">Forma de pago</th><th className="px-3 py-3 text-right">Entrada</th><th className="px-3 py-3 text-right">Alcance</th></tr>
            </thead>
            <tbody className="divide-y">
              {ventas.map((venta) => (
                <tr key={venta.id} className="hover:bg-gray-50">
                  <td className="px-3 py-3 font-bold text-gray-800">{venta.id}</td>
                  <td className="px-3 py-3 font-semibold text-gray-800">{texto(venta.numeroContrato)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-gray-600">{texto(venta.fecha)}</td>
                  <td className="px-3 py-3 text-gray-700">{texto(venta.agencia)}</td>
                  <td className="px-3 py-3 font-semibold text-gray-800">{texto(venta.cliente)}</td>
                  <td className="px-3 py-3"><div className="font-semibold text-gray-800">{texto(venta.vendedor, "Sin vincular")}</div>{venta.vinculadaAuditoria ? <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-green-700"><Link2 size={12} />Ventas Auditoría</span> : <span className="mt-1 text-[11px] font-bold text-amber-700">Sin vínculo de auditoría</span>}</td>
                  <td className="px-3 py-3 text-gray-700">{texto(venta.modelo)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-xs text-gray-700">{texto(venta.imei)}</td>
                  <td className="px-3 py-3 text-gray-700">{texto(venta.formaPago, venta.vinculadaAuditoria ? "Sin registrar" : "Sin vincular")}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-gray-800">{money.format(Number(venta.entrada || 0))}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold text-gray-800">{venta.alcance == null ? "—" : money.format(Number(venta.alcance))}</td>
                </tr>
              ))}
              {!loading && !ventas.length && <tr><td colSpan="11" className="px-4 py-12 text-center text-gray-500">No se encontraron ventas con los filtros seleccionados.</td></tr>}
              {loading && <tr><td colSpan="11" className="px-4 py-12 text-center text-gray-500"><LoaderCircle size={20} className="mr-2 inline animate-spin" />Cargando ventas...</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-gray-600">
          <span>{paginacion.total || 0} registros</span>
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Página anterior" onClick={() => setPagina((current) => Math.max(1, current - 1))} disabled={pagina <= 1 || loading} className="rounded-lg border p-2 disabled:opacity-40"><ChevronLeft size={16} /></button>
            <button type="button" aria-label="Página siguiente" onClick={() => setPagina((current) => Math.min(paginacion.totalPaginas || 1, current + 1))} disabled={pagina >= (paginacion.totalPaginas || 1) || loading} className="rounded-lg border p-2 disabled:opacity-40"><ChevronRight size={16} /></button>
          </div>
        </div>
      </section>
    </div>
  );
}

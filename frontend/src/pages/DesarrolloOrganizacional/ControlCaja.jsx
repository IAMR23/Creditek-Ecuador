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
  Trash2,
  WalletCards,
  X,
} from "lucide-react";
import Select from "react-select";
import Swal from "sweetalert2";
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
  const [eliminandoId, setEliminandoId] = useState(null);
  const [errorEdicion, setErrorEdicion] = useState("");
  const [caja, setCaja] = useState({ usuarioId: "", fechaRecepcion: fechaActual(), valor: "" });
  const [guardandoCaja, setGuardandoCaja] = useState(false);
  const [mensajeCaja, setMensajeCaja] = useState({ tipo: "", texto: "" });
  const opcionesUsuarios = useMemo(() => usuarios.map((usuario) => ({
    value: String(usuario.id),
    label: usuario.nombre || usuario.usuario || `Usuario ${usuario.id}`,
  })), [usuarios]);

  const estilosSelectorUsuario = {
    control: (base, state) => ({
      ...base,
      minHeight: "2.625rem",
      borderColor: state.isFocused ? "#047857" : "#cbd5e1",
      boxShadow: state.isFocused ? "0 0 0 1px #047857" : "none",
      fontSize: "0.875rem",
    }),
    menuPortal: (base) => ({ ...base, zIndex: 60 }),
  };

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

      const { default: ExcelJS } = await import("exceljs");
      const libro = new ExcelJS.Workbook();
      libro.creator = "Creditek Ecuador";
      libro.created = new Date();
      const hoja = libro.addWorksheet("Control de caja", {
        views: [{ state: "frozen", ySplit: 3, showGridLines: false }],
        pageSetup: {
          orientation: "landscape",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
          margins: { left: 0.25, right: 0.25, top: 0.25, bottom: 0.25, header: 0.15, footer: 0.15 },
        },
      });
      hoja.columns = [
        { width: 16 }, { width: 28 }, { width: 32 }, { width: 20 }, { width: 18 }, { width: 42 },
      ];

      const estiloTitulo = (row) => {
        row.height = 24;
        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF000000" } };
          cell.font = { name: "Arial", bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
          cell.alignment = { vertical: "middle", horizontal: "center" };
          cell.border = {
            top: { style: "thin", color: { argb: "FF000000" } },
            left: { style: "thin", color: { argb: "FFFFFFFF" } },
            bottom: { style: "thin", color: { argb: "FF000000" } },
            right: { style: "thin", color: { argb: "FFFFFFFF" } },
          };
        });
      };
      const estiloDatos = (row, alterna = false) => {
        row.height = 20;
        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.font = { ...cell.font, name: "Arial", size: 10 };
          if (alterna) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
          cell.alignment = { vertical: "middle", wrapText: true };
          cell.border = {
            bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
          };
        });
      };

      hoja.mergeCells("A1:F1");
      hoja.getCell("A1").value = "CONTROL DE CAJA";
      estiloTitulo(hoja.getRow(1));
      hoja.addRow([]);
      const encabezadoGastos = hoja.addRow([
        "Fecha", "Usuario", "Producto", "Documento", "Valor", "Evidencia",
      ]);
      estiloTitulo(encabezadoGastos);
      gastos.forEach((item, index) => {
        const evidencia = item.evidencia ? `${API_URL}${item.evidencia}` : "";
        const row = hoja.addRow([
          item.fechaGasto || "",
          item.usuario || "",
          item.producto || "",
          item.documento || "",
          Number(item.valor || 0),
          evidencia ? { text: "Ver evidencia", hyperlink: evidencia } : "Sin evidencia",
        ]);
        row.getCell(5).numFmt = "$#,##0.00;[Red]-$#,##0.00";
        if (evidencia) row.getCell(6).font = { name: "Arial", size: 10, color: { argb: "FF0563C1" }, underline: true };
        estiloDatos(row, index % 2 === 1);
      });

      hoja.addRow([]);
      const filaTituloCaja = hoja.addRow(["CAJA RECIBIDA"]);
      hoja.mergeCells(filaTituloCaja.number, 1, filaTituloCaja.number, 6);
      estiloTitulo(filaTituloCaja);
      const encabezadoCaja = hoja.addRow([
        "Fecha que recibió caja", "Usuario", "Valor recibido", "Descontado", "Saldo",
      ]);
      estiloTitulo(encabezadoCaja);
      entregasCaja.forEach((item, index) => {
        const row = hoja.addRow([
          item.fechaRecepcion || "",
          item.usuario || "",
          Number(item.valorInicial || 0),
          Number(item.descontado || 0),
          Number(item.saldo || 0),
        ]);
        [3, 4, 5].forEach((columna) => {
          row.getCell(columna).numFmt = "$#,##0.00;[Red]-$#,##0.00";
        });
        if (Number(item.saldo || 0) < 0) row.getCell(5).font = { name: "Arial", size: 10, bold: true, color: { argb: "FFB91C1C" } };
        estiloDatos(row, index % 2 === 1);
      });

      hoja.autoFilter = { from: "A3", to: "F3" };
      hoja.headerFooter.oddFooter = "Página &P de &N";
      const buffer = await libro.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `control-caja-${fechaActual()}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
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

  const eliminarGasto = async (gasto) => {
    const confirmacion = await Swal.fire({
      icon: "warning",
      title: "¿Eliminar este gasto?",
      html: `<strong>${gasto.producto || "Gasto"}</strong><br>Esta acción es irreversible y también eliminará su evidencia.`,
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar definitivamente",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!confirmacion.isConfirmed) return;

    setEliminandoId(gasto.id);
    try {
      await api.delete(`/api/gastos-vendedores/control-caja/${gasto.id}`);
      if (data.gastos.length === 1 && pagina > 1) {
        setPagina((actual) => actual - 1);
      } else {
        setRefrescar((actual) => actual + 1);
      }
      await Swal.fire({
        icon: "success",
        title: "Gasto eliminado",
        text: "El registro y su evidencia fueron eliminados definitivamente.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (requestError) {
      await Swal.fire({
        icon: "error",
        title: "No se pudo eliminar",
        text:
          requestError.response?.data?.message ||
          "No se pudo eliminar el gasto.",
      });
    } finally {
      setEliminandoId(null);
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
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Usuario</span><Select inputId="usuario-recibe-caja-do" options={opcionesUsuarios} value={opcionesUsuarios.find((opcion) => opcion.value === String(caja.usuarioId)) || null} onChange={(opcion) => setCaja((actual) => ({ ...actual, usuarioId: opcion?.value || "" }))} placeholder="Escribe para buscar..." noOptionsMessage={() => "No se encontraron usuarios"} isClearable isSearchable styles={estilosSelectorUsuario} menuPortalTarget={document.body} /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Fecha que recibió caja</span><input required type="date" value={caja.fechaRecepcion} onChange={(event) => setCaja((actual) => ({ ...actual, fechaRecepcion: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Valor recibido</span><div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" value={caja.valor} onChange={(event) => cambiarDecimal(event.target.value, (valor) => setCaja((actual) => ({ ...actual, valor })))} className="w-full rounded-lg border border-slate-300 py-2.5 pl-8 pr-3 text-sm" /></div></label>
            <button type="submit" disabled={guardandoCaja} className="mt-5 inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white disabled:opacity-50">{guardandoCaja ? <RefreshCw size={17} className="animate-spin" /> : <Save size={17} />}{guardandoCaja ? "Guardando..." : "Registrar caja"}</button>
          </div>
          {mensajeCaja.texto && <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${mensajeCaja.tipo === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{mensajeCaja.texto}</p>}
        </form>

        <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Documento</span><select value={filtros.documento} onChange={(event) => cambiarFiltro("documento", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Todos</option>{TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Fecha del gasto desde</span><input type="date" value={filtros.fechaInicio} onChange={(event) => cambiarFiltro("fechaInicio", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Fecha del gasto hasta</span><input type="date" value={filtros.fechaFin} onChange={(event) => cambiarFiltro("fechaFin", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Usuario</span><Select inputId="filtro-usuario-control-caja" options={opcionesUsuarios} value={opcionesUsuarios.find((opcion) => opcion.value === String(filtros.usuarioId)) || null} onChange={(opcion) => cambiarFiltro("usuarioId", opcion?.value || "")} placeholder="Todos los usuarios" noOptionsMessage={() => "No se encontraron usuarios"} isClearable isSearchable styles={estilosSelectorUsuario} menuPortalTarget={document.body} /></label>
          </div>
        </section>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <section className="mb-4 grid gap-3 sm:grid-cols-3">
          {[["Caja recibida", data.resumenCaja?.recibido, "text-emerald-700"], ["Descontado", data.resumenCaja?.descontado, "text-amber-700"], ["Saldo disponible", data.resumenCaja?.saldo, Number(data.resumenCaja?.saldo) < 0 ? "text-red-700" : "text-blue-700"]].map(([label, value, color]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase text-slate-500">{label}</p><p className={`mt-1 text-2xl font-black ${color}`}>{dinero(value)}</p></div>)}
        </section>

        <section className="mb-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 px-4 py-3"><h2 className="font-bold text-slate-800">Historial de caja recibida</h2><p className="text-xs text-slate-500">Todos los gastos se descuentan de la última caja entregada según la fecha, sin importar qué usuario registró el gasto.</p></div>
          <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-sm"><thead className="bg-slate-100 text-left text-xs uppercase text-slate-600"><tr>{["Fecha que recibió caja", "Usuario", "Valor recibido", "Descontado", "Saldo"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{data.entregasCaja.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-4 py-3">{fecha(item.fechaRecepcion)}</td><td className="px-4 py-3 font-semibold">{item.usuario || "-"}</td><td className="px-4 py-3 font-bold">{dinero(item.valorInicial)}</td><td className="px-4 py-3 text-amber-700">{dinero(item.descontado)}</td><td className={`px-4 py-3 font-black ${Number(item.saldo) < 0 ? "text-red-700" : "text-emerald-700"}`}>{dinero(item.saldo)}</td></tr>)}{!loading && !data.entregasCaja.length && <tr><td colSpan="5" className="px-4 py-8 text-center text-slate-500">Todavía no hay valores de caja registrados.</td></tr>}</tbody></table></div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3"><span className="text-sm font-bold text-slate-700">{data.paginacion?.total || 0} facturas/gastos · Total página: {dinero(totalPagina)}</span>{loading && <RefreshCw size={17} className="animate-spin text-blue-600" />}</div>
          <div className="overflow-x-auto"><table className="w-full min-w-[950px] text-sm"><thead className="bg-slate-100 text-left text-xs uppercase text-slate-600"><tr>{["Fecha", "Usuario", "Producto", "Documento", "Valor", "Evidencia", "Acciones"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{data.gastos.map((gasto) => <tr key={gasto.id} className="border-t border-slate-100 hover:bg-slate-50"><td className="whitespace-nowrap px-4 py-3">{fecha(gasto.fechaGasto)}</td><td className="px-4 py-3 font-semibold">{gasto.usuario || "-"}</td><td className="px-4 py-3">{gasto.producto}</td><td className="px-4 py-3">{gasto.documento}</td><td className="px-4 py-3 font-bold tabular-nums">{dinero(gasto.valor)}</td><td className="px-4 py-3"><button type="button" onClick={() => abrirFoto(gasto)} className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline"><Eye size={15} /> Ver foto</button></td><td className="px-4 py-3"><div className="flex items-center gap-2"><button type="button" onClick={() => abrirEdicion(gasto)} disabled={eliminandoId === gasto.id} aria-label={`Editar ${gasto.producto || "gasto"}`} title="Editar" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:text-blue-700 disabled:opacity-40"><Pencil size={16} aria-hidden="true" /></button><button type="button" onClick={() => eliminarGasto(gasto)} disabled={eliminandoId !== null} aria-label={`Eliminar definitivamente ${gasto.producto || "gasto"}`} title="Eliminar definitivamente" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700 hover:border-red-400 hover:bg-red-100 disabled:opacity-40">{eliminandoId === gasto.id ? <RefreshCw size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}</button></div></td></tr>)}{!loading && !data.gastos.length && <tr><td colSpan="7" className="px-4 py-12 text-center text-slate-500">No hay facturas o gastos con los filtros seleccionados.</td></tr>}</tbody></table></div>
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3"><span className="text-xs text-slate-500">Página {pagina} de {data.paginacion?.totalPaginas || 1}</span><div className="flex gap-2"><button type="button" disabled={pagina <= 1 || loading} onClick={() => setPagina((actual) => actual - 1)} className="rounded border border-slate-300 p-2 disabled:opacity-40"><ChevronLeft size={16} /></button><button type="button" disabled={pagina >= (data.paginacion?.totalPaginas || 1) || loading} onClick={() => setPagina((actual) => actual + 1)} className="rounded border border-slate-300 p-2 disabled:opacity-40"><ChevronRight size={16} /></button></div></div>
        </section>
      </div>

      {foto && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-label="Evidencia del gasto"><div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3"><div><h2 className="font-bold text-slate-900">Evidencia</h2><p className="text-xs text-slate-500">{foto.producto} · {foto.usuario}</p></div><div className="flex items-center gap-2"><button type="button" title="Alejar" onClick={() => setZoom((actual) => Math.max(0.5, actual - 0.25))} className="rounded-lg border border-slate-300 p-2"><Minus size={18} /></button><span className="w-14 text-center text-xs font-bold text-slate-600">{Math.round(zoom * 100)}%</span><button type="button" title="Acercar" onClick={() => setZoom((actual) => Math.min(3, actual + 0.25))} className="rounded-lg border border-slate-300 p-2"><Plus size={18} /></button><button type="button" title="Rotar a la izquierda" onClick={() => setRotacion((actual) => actual - 90)} className="rounded-lg border border-slate-300 p-2"><RotateCcw size={18} /></button><button type="button" title="Rotar a la derecha" onClick={() => setRotacion((actual) => actual + 90)} className="rounded-lg border border-slate-300 p-2"><RotateCw size={18} /></button><button type="button" title="Cerrar" onClick={() => setFoto(null)} className="rounded-lg bg-slate-100 p-2 text-slate-700"><X size={20} /></button></div></div><div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-slate-900 p-8"><img src={`${API_URL}${foto.evidencia}`} alt={`Evidencia de ${foto.producto}`} className="max-h-[72vh] max-w-full object-contain transition-transform duration-200" style={{ transform: `scale(${zoom}) rotate(${rotacion}deg)` }} /></div></div></div>}

      {editando && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-label="Editar gasto"><form onSubmit={guardarEdicion} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><div className="mb-5 flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Editar gasto</h2><p className="mt-1 text-sm text-slate-500">Usuario: {editando.usuario}</p></div><button type="button" onClick={() => setEditando(null)} className="rounded-lg bg-slate-100 p-2 text-slate-600"><X size={20} /></button></div><div className="space-y-4"><label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Producto</span><input required maxLength={200} value={formEdicion.producto} onChange={(event) => setFormEdicion((actual) => ({ ...actual, producto: event.target.value }))} className="w-full rounded-lg border border-slate-300 px-3 py-2.5" /></label><label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Documento</span><select required value={formEdicion.documento} onChange={(event) => setFormEdicion((actual) => ({ ...actual, documento: event.target.value }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"><option value="">Selecciona</option>{TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}</select></label><label className="block"><span className="mb-1 block text-sm font-semibold text-slate-700">Valor</span><div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" maxLength={13} value={formEdicion.valor} onChange={(event) => cambiarDecimal(event.target.value, (valor) => setFormEdicion((actual) => ({ ...actual, valor })))} className="w-full rounded-lg border border-slate-300 py-2.5 pl-8 pr-3" /></div></label></div>{errorEdicion && <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errorEdicion}</div>}<div className="mt-6 flex justify-end gap-3"><button type="button" disabled={guardando} onClick={() => setEditando(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-semibold text-slate-700">Cancelar</button><button type="submit" disabled={guardando} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 font-bold text-white disabled:opacity-50">{guardando ? <RefreshCw size={17} className="animate-spin" /> : <Save size={17} />}{guardando ? "Guardando..." : "Guardar"}</button></div></form></div>}
    </main>
  );
}

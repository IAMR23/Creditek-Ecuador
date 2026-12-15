import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CalendarDays,
  ClipboardPaste,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  ImageUp,
  Pencil,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  Search,
  Trash2,
  Upload,
  WalletCards,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Swal from "sweetalert2";
import Select from "react-select";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../../api/client";
import { esMontoFacturaValido, normalizarEntradaMonto } from "../../utils/facturaMonto";
import { optimizarImagenFactura } from "../../utils/optimizarImagenFactura";

const API_BASE = "/api/gerencia/facturas";
const FECHA_FACTURA_STORAGE_KEY = "rve.gerencia.facturas.fechaFactura";
const MAX_SOURCE_IMAGE_BYTES = 10 * 1024 * 1024;
const DEPARTAMENTOS = ["LOGISTICA", "COMERCIAL", "SISTEMAS"];
const TIPOS_DOCUMENTO_FOTO = ["Factura", "Nota de Venta", "Otros"];
const FORMAS_PAGO_FOTO = ["Efectivo", "Transferencia", "Tarjeta"];
const CATEGORIAS_FACTURA = [
  ["INDRIVE", "Indrive"],
  ["ENVIO_MERCADERIA", "Envío de mercadería"],
  ["PEAJE", "Peaje"],
  ["GASOLINA", "Gasolina"],
  ["COMIDA", "Comida"],
  ["MANTENIMIENTO_REPUESTOS", "Mantenimiento y repuestos"],
  ["PAPELERIA", "Papelería"],
  ["VARIOS", "Varios"],
];
const ETIQUETAS_CATEGORIA = Object.fromEntries(CATEGORIAS_FACTURA);
const crearFiltrosIniciales = () => ({
    busqueda: "",
    estado: "",
    tipo: "",
    formaPago: "",
    departamento: "",
    cargadoPorId: "",
    fechaInicio: "",
    fechaFin: "",
});
const edicionInicial = {
  fechaFactura: "",
  proveedor: "",
  identificacionProveedor: "",
  numeroFactura: "",
  subtotal: "",
  iva: "",
  total: "",
  formaPago: "",
  estado: "",
  observaciones: "",
  tipo: "",
  departamento: "LOGISTICA",
  categoria: "",
};

const crearEdicionDesdeFactura = (factura = {}) => ({
  fechaFactura: factura.fechaFactura || "",
  proveedor: factura.proveedor || "",
  identificacionProveedor: factura.identificacionProveedor || "",
  numeroFactura: factura.numeroFactura || "",
  subtotal: factura.subtotal ?? "",
  iva: factura.iva ?? "",
  total: factura.total ?? "",
  formaPago: factura.formaPago || "",
  estado: factura.estado || "",
  observaciones: factura.observaciones || "",
  tipo: factura.tipo || "",
  departamento: factura.departamento || "LOGISTICA",
  categoria: factura.categoria || "",
});

const money = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

const formatoMonto = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const number = Number(value);
  return Number.isFinite(number) ? money.format(number) : "-";
};

const formatoFecha = (value, includeTime = false) => {
  if (!value) return "";
  const date = new Date(
    String(value).length === 10 ? `${value}T12:00:00` : value,
  );
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-EC", includeTime
    ? { dateStyle: "medium", timeStyle: "short" }
    : { dateStyle: "medium" });
};

const descargarPlantilla = () => {
  const plantilla = [
    {
      "Fecha de factura": "2026-10-19",
      Proveedor: "EMPRESA EJEMPLO CIA. LTDA.",
      "RUC / Cédula": "1790000000001",
      "N.º de factura": "001-001-000000001",
      Subtotal: 100,
      IVA: 15,
      Total: 115,
      "Forma de pago": "Transferencia",
      Estado: "Pagada",
      "Enlace a la foto": "https://example.com/factura.jpg",
      Observaciones: "Factura cargada desde la plantilla",
      TIPO: "Compra",
      Departamento: "LOGISTICA",
    },
  ];
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(plantilla, null, 2)], {
      type: "application/json;charset=utf-8",
    }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "plantilla_facturas.json";
  anchor.click();
  URL.revokeObjectURL(url);
};

const mensajeError = (error) =>
  error.response?.data?.message || error.message || "Ocurrió un error inesperado.";

const resolverEnlaceFoto = (value) => {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  const base = String(api.defaults.baseURL || "").replace(/\/$/, "");
  const path = String(value).startsWith("/") ? value : `/${value}`;
  return `${base}${path}`;
};

const cargarImagenDesdeBlob = (blob) => new Promise((resolve, reject) => {
  const objectUrl = URL.createObjectURL(blob);
  const image = new Image();
  image.onload = () => {
    URL.revokeObjectURL(objectUrl);
    resolve(image);
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    reject(new Error("No se pudo preparar la imagen para girarla."));
  };
  image.src = objectUrl;
});

const convertirCanvasABlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("No se pudo guardar la imagen girada.")),
    "image/webp",
    0.9,
  );
});

const mesActual = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
};

const fechaActual = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const obtenerFechaFacturaGuardada = () => {
  try {
    const fecha = window.localStorage.getItem(FECHA_FACTURA_STORAGE_KEY);
    return /^\d{4}-\d{2}-\d{2}$/.test(fecha || "") ? fecha : fechaActual();
  } catch {
    return fechaActual();
  }
};

// El catálogo proviene del endpoint protegido de facturas y conserva una forma simple.
// eslint-disable-next-line react/prop-types
function DashboardFacturas({ catalogos = {} }) {
  const [periodo, setPeriodo] = useState("HOY");
  const [mes, setMes] = useState(mesActual);
  const [fechaInicio, setFechaInicio] = useState(fechaActual);
  const [fechaFin, setFechaFin] = useState(fechaActual);
  const [dashboard, setDashboard] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(true);
  const [errorDashboard, setErrorDashboard] = useState("");
  const [cargadoPorId, setCargadoPorId] = useState("");
  const [estado, setEstado] = useState("");
  const [tipo, setTipo] = useState("");
  const [formaPago, setFormaPago] = useState("");
  const [departamento, setDepartamento] = useState("");

  const cargarDashboard = useCallback(async () => {
    setLoadingDashboard(true);
    setErrorDashboard("");
    try {
      const { data } = await api.get(`${API_BASE}/dashboard-categorias`, {
        params: {
          periodo,
          cargadoPorId,
          estado,
          tipo,
          formaPago,
          departamento,
          ...(periodo === "MES" ? { mes } : {}),
          ...(periodo === "RANGO" ? { fechaInicio, fechaFin } : {}),
        },
      });
      setDashboard(data);
    } catch (error) {
      setDashboard(null);
      setErrorDashboard(mensajeError(error));
    } finally {
      setLoadingDashboard(false);
    }
  }, [cargadoPorId, departamento, estado, fechaFin, fechaInicio, formaPago, mes, periodo, tipo]);

  useEffect(() => {
    cargarDashboard();
  }, [cargarDashboard]);

  const categorias = (dashboard?.categorias || []).filter(
    (item) => item.categoria !== "SIN_CATEGORIA",
  );
  const sinCategoria = (dashboard?.categorias || []).find(
    (item) => item.categoria === "SIN_CATEGORIA",
  );
  const maximo = Math.max(1, ...categorias.map((item) => Number(item.monto || 0)));
  const datosGrafica = categorias.map((item) => ({
    categoria: ETIQUETAS_CATEGORIA[item.categoria] || item.categoria,
    monto: Number(item.monto || 0),
    cantidad: Number(item.cantidad || 0),
  }));
  const opcionesPeriodo = [
    ["HOY", "Hoy"],
    ["SEMANA", "Esta semana"],
    ["ULTIMOS_7_DIAS", "Últimos 7 días"],
    ["MES", "Seleccionar mes"],
    ["ANIO", "Este año"],
    ["RANGO", "Rango de fechas"],
  ];

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <CalendarDays size={18} className="text-teal-700" /> Período del dashboard
            </h2>
            <p className="mt-1 text-xs text-slate-500">Los períodos se calculan con la fecha de la factura.</p>
          </div>
          <button type="button" onClick={cargarDashboard} disabled={loadingDashboard} className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            <RefreshCw size={15} className={loadingDashboard ? "animate-spin" : ""} /> Actualizar
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {opcionesPeriodo.map(([value, label]) => (
            <button key={value} type="button" onClick={() => setPeriodo(value)} className={`h-9 rounded-md border px-3 text-xs font-bold ${periodo === value ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
              {label}
            </button>
          ))}
          <select value={estado} onChange={(event) => setEstado(event.target.value)} className="h-9 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-slate-800" aria-label="Filtrar dashboard por estado">
            <option value="">Todos los estados</option>
            {(catalogos.estados || []).map((value) => <option key={value}>{value}</option>)}
          </select>
          <select value={tipo} onChange={(event) => setTipo(event.target.value)} className="h-9 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-slate-800" aria-label="Filtrar dashboard por tipo">
            <option value="">Todos los tipos</option>
            {(catalogos.tipos || []).map((value) => <option key={value}>{value}</option>)}
          </select>
          <select value={formaPago} onChange={(event) => setFormaPago(event.target.value)} className="h-9 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-slate-800" aria-label="Filtrar dashboard por forma de pago">
            <option value="">Todas las formas de pago</option>
            {(catalogos.formasPago || []).map((value) => <option key={value}>{value}</option>)}
          </select>
          <select value={departamento} onChange={(event) => setDepartamento(event.target.value)} className="h-9 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-slate-800" aria-label="Filtrar dashboard por departamento">
            <option value="">Todos los departamentos</option>
            {(catalogos.departamentos || []).map((value) => <option key={value}>{value}</option>)}
          </select>
          <select
            value={cargadoPorId}
            onChange={(event) => setCargadoPorId(event.target.value)}
            className="h-9 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100"
            aria-label="Filtrar dashboard por usuario que subió"
          >
            <option value="">Todos los usuarios</option>
            {(catalogos.usuariosCarga || []).map((usuario) => (
              <option key={usuario.id} value={usuario.id}>{usuario.nombre || usuario.usuario}</option>
            ))}
          </select>
          {periodo === "MES" && (
            <input type="month" value={mes} onChange={(event) => setMes(event.target.value)} className="h-9 rounded-md border border-teal-300 bg-white px-3 text-xs font-semibold text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100" aria-label="Mes del dashboard" />
          )}
          {periodo === "RANGO" && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-teal-200 bg-teal-50 px-2 py-1">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                Desde
                <input type="date" value={fechaInicio} max={fechaFin} onChange={(event) => setFechaInicio(event.target.value)} className="h-8 rounded border border-slate-300 bg-white px-2 outline-none focus:border-teal-600" />
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                Hasta
                <input type="date" value={fechaFin} min={fechaInicio} onChange={(event) => setFechaFin(event.target.value)} className="h-8 rounded border border-slate-300 bg-white px-2 outline-none focus:border-teal-600" />
              </label>
            </div>
          )}
        </div>
      </section>

      {errorDashboard ? (
        <section className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
          <p className="font-bold">No se pudo cargar el dashboard</p>
          <p className="mt-1">{errorDashboard}</p>
        </section>
      ) : loadingDashboard && !dashboard ? (
        <section className="flex min-h-64 items-center justify-center rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-500 shadow-sm">
          <RefreshCw size={18} className="mr-2 animate-spin" /> Calculando montos...
        </section>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-teal-200 bg-teal-700 p-5 text-white shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-wider text-teal-100">Monto total</p>
              <p className="mt-2 text-3xl font-black">{formatoMonto(dashboard?.montoTotal || 0)}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Facturas</p>
              <p className="mt-2 text-3xl font-black text-slate-950">{dashboard?.totalFacturas || 0}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Rango consultado</p>
              <p className="mt-2 text-sm font-extrabold text-slate-900">{dashboard?.fechaInicio} — {dashboard?.fechaFin}</p>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><BarChart3 size={19} className="text-teal-700" /> Monto por categoría</h2>
            <div className="mt-4 h-[360px] w-full rounded-lg border border-slate-100 bg-slate-50/60 p-2 sm:p-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={datosGrafica} margin={{ top: 12, right: 12, left: 4, bottom: 72 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" vertical={false} />
                  <XAxis
                    dataKey="categoria"
                    interval={0}
                    angle={-28}
                    textAnchor="end"
                    height={86}
                    tick={{ fill: "#475569", fontSize: 11 }}
                  />
                  <YAxis
                    tick={{ fill: "#64748b", fontSize: 11 }}
                    tickFormatter={(value) => `$${Number(value).toLocaleString("es-EC", { maximumFractionDigits: 0 })}`}
                    width={72}
                  />
                  <Tooltip
                    cursor={{ fill: "#ccfbf1", opacity: 0.55 }}
                    formatter={(value, name, item) => [
                      formatoMonto(value),
                      `Monto · ${item?.payload?.cantidad || 0} factura(s)`,
                    ]}
                    labelStyle={{ color: "#0f172a", fontWeight: 700 }}
                    contentStyle={{ borderRadius: 8, borderColor: "#99f6e4" }}
                  />
                  <Bar dataKey="monto" name="Monto" fill="#0f766e" radius={[6, 6, 0, 0]} maxBarSize={72} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {categorias.map((item) => {
                const porcentaje = Math.max(0, Math.min(100, (Number(item.monto || 0) / maximo) * 100));
                return (
                  <article key={item.categoria} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{ETIQUETAS_CATEGORIA[item.categoria] || item.categoria}</p>
                        <p className="mt-1 text-xs text-slate-500">{item.cantidad} factura(s)</p>
                      </div>
                      <p className="text-lg font-black text-teal-800">{formatoMonto(item.monto)}</p>
                    </div>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-teal-600 transition-all" style={{ width: `${porcentaje}%` }} />
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {Number(sinCategoria?.cantidad || 0) > 0 && (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900 shadow-sm">
              <p className="font-bold">Facturas sin categoría: {sinCategoria.cantidad}</p>
              <p className="mt-1 text-sm">Monto: {formatoMonto(sinCategoria.monto)}. Puedes categorizarlas desde la pestaña Listado usando Editar.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function Facturas() {
  const [tabActiva, setTabActiva] = useState("LISTADO");
  const [facturas, setFacturas] = useState([]);
  const [resumen, setResumen] = useState({ cantidad: 0, subtotal: 0, iva: 0, total: 0 });
  const [catalogos, setCatalogos] = useState({ estados: [], tipos: [], formasPago: [], departamentos: DEPARTAMENTOS, usuariosCarga: [] });
  const [paginacion, setPaginacion] = useState({ page: 1, limit: 25, totalPaginas: 1 });
  const [filtros, setFiltros] = useState(crearFiltrosIniciales);
  const [filtrosAplicados, setFiltrosAplicados] = useState(crearFiltrosIniciales);
  const [loading, setLoading] = useState(true);
  const [modalCarga, setModalCarga] = useState(false);
  const [modoCarga, setModoCarga] = useState("archivo");
  const [archivo, setArchivo] = useState(null);
  const [archivoExcel, setArchivoExcel] = useState(null);
  const [contenidoJson, setContenidoJson] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [fotoSubiendoId, setFotoSubiendoId] = useState(null);
  const [fotoFactura, setFotoFactura] = useState(null);
  const [modoFoto, setModoFoto] = useState("archivo");
  const [fotoArchivo, setFotoArchivo] = useState(null);
  const [tipoDocumentoFoto, setTipoDocumentoFoto] = useState("");
  const [categoriaFoto, setCategoriaFoto] = useState("");
  const [totalFoto, setTotalFoto] = useState("");
  const [fechaFoto, setFechaFoto] = useState(obtenerFechaFacturaGuardada);
  const [formaPagoFoto, setFormaPagoFoto] = useState("");
  const [fotoVista, setFotoVista] = useState(null);
  const [zoomFoto, setZoomFoto] = useState(1);
  const [rotacionFoto, setRotacionFoto] = useState(0);
  const [guardandoRotacion, setGuardandoRotacion] = useState(false);
  const [cambiandoRevisionId, setCambiandoRevisionId] = useState(null);
  const [facturaEditando, setFacturaEditando] = useState(null);
  const [edicion, setEdicion] = useState(edicionInicial);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [subiendoJsonEdicion, setSubiendoJsonEdicion] = useState(false);
  const [nombreJsonEdicion, setNombreJsonEdicion] = useState("");
  const [modoJsonEdicion, setModoJsonEdicion] = useState("archivo");
  const [contenidoJsonEdicion, setContenidoJsonEdicion] = useState("");
  const [eliminandoId, setEliminandoId] = useState(null);
  const [exportando, setExportando] = useState(false);
  const [usuariosCaja, setUsuariosCaja] = useState([]);
  const [controlCaja, setControlCaja] = useState({
    entregasCaja: [],
    resumenCaja: { recibido: 0, descontado: 0, saldo: 0 },
  });
  const [formCaja, setFormCaja] = useState({
    usuarioId: "",
    fechaRecepcion: fechaActual(),
    valor: "",
  });
  const [guardandoCaja, setGuardandoCaja] = useState(false);
  const [mensajeCaja, setMensajeCaja] = useState({ tipo: "", texto: "" });

  const opcionesUsuariosCaja = useMemo(() => usuariosCaja.map((usuario) => ({
    value: String(usuario.id),
    label: usuario.nombre || usuario.usuario || `Usuario ${usuario.id}`,
  })), [usuariosCaja]);

  const fotoPreview = useMemo(
    () => (fotoArchivo ? URL.createObjectURL(fotoArchivo) : ""),
    [fotoArchivo],
  );

  useEffect(() => () => {
    if (fotoPreview) URL.revokeObjectURL(fotoPreview);
  }, [fotoPreview]);

  useEffect(() => {
    api.get("/usuarios")
      .then(({ data }) => setUsuariosCaja(Array.isArray(data) ? data : []))
      .catch(() => setUsuariosCaja([]));
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFiltrosAplicados(filtros);
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [filtros]);

  const cargar = useCallback(async ({ page = 1, silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const { data } = await api.get(API_BASE, {
        params: { ...filtrosAplicados, page, limit: paginacion.limit },
      });
      setFacturas(data.facturas || []);
      setResumen(data.resumen || { cantidad: 0, subtotal: 0, iva: 0, total: 0 });
      setCatalogos({
        estados: [],
        tipos: [],
        formasPago: [],
        departamentos: DEPARTAMENTOS,
        usuariosCarga: [],
        ...(data.catalogos || {}),
      });
      setPaginacion((current) => ({ ...current, ...(data.paginacion || {}) }));
    } catch (error) {
      await Swal.fire("No se pudieron cargar las facturas", mensajeError(error), "error");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [filtrosAplicados, paginacion.limit]);

  const cargarControlCaja = useCallback(async () => {
    try {
      const { data } = await api.get(`${API_BASE}/control-caja`, {
        params: filtrosAplicados,
      });
      setControlCaja({
        entregasCaja: data.entregasCaja || [],
        resumenCaja: data.resumenCaja || { recibido: 0, descontado: 0, saldo: 0 },
      });
    } catch {
      setControlCaja({ entregasCaja: [], resumenCaja: { recibido: 0, descontado: 0, saldo: 0 } });
    }
  }, [filtrosAplicados]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    cargarControlCaja();
  }, [cargarControlCaja]);

  const limpiarFiltros = () => {
    const filtrosDefault = crearFiltrosIniciales();
    setFiltros(filtrosDefault);
    setFiltrosAplicados(filtrosDefault);
  };

  const cambiarValorCaja = (value) => {
    const normalizado = value.replace(",", ".");
    if (/^\d{0,10}(\.\d{0,2})?$/.test(normalizado)) {
      setFormCaja((actual) => ({ ...actual, valor: normalizado }));
    }
  };

  const registrarCaja = async (event) => {
    event.preventDefault();
    if (!formCaja.usuarioId || !formCaja.fechaRecepcion || !/^\d{1,10}(\.\d{1,2})?$/.test(formCaja.valor) || Number(formCaja.valor) <= 0) {
      setMensajeCaja({ tipo: "error", texto: "Selecciona el usuario, la fecha e ingresa un valor mayor a cero." });
      return;
    }
    setGuardandoCaja(true);
    setMensajeCaja({ tipo: "", texto: "" });
    try {
      const { data } = await api.post(`${API_BASE}/control-caja`, formCaja);
      setFormCaja((actual) => ({ ...actual, valor: "" }));
      setMensajeCaja({ tipo: "ok", texto: data.message || "Caja registrada correctamente." });
      await cargarControlCaja();
    } catch (error) {
      setMensajeCaja({ tipo: "error", texto: mensajeError(error) });
    } finally {
      setGuardandoCaja(false);
    }
  };

  const descargarExcel = async () => {
    setExportando(true);
    try {
      const registros = [];
      let paginaExcel = 1;
      let totalPaginas = 1;
      do {
        const { data } = await api.get(API_BASE, {
          params: { ...filtrosAplicados, page: paginaExcel, limit: 100 },
        });
        registros.push(...(data.facturas || []));
        totalPaginas = data.paginacion?.totalPaginas || 1;
        paginaExcel += 1;
      } while (paginaExcel <= totalPaginas);

      const { data: cajaExcel } = await api.get(`${API_BASE}/control-caja`, {
        params: filtrosAplicados,
      });
      const { default: ExcelJS } = await import("exceljs");
      const libro = new ExcelJS.Workbook();
      libro.creator = "Creditek Ecuador";
      libro.created = new Date();
      const hoja = libro.addWorksheet("Facturas y caja", {
        views: [{ state: "frozen", ySplit: 3 }],
      });
      hoja.columns = [
        { width: 10 }, { width: 18 }, { width: 28 }, { width: 16 }, { width: 20 },
        { width: 18 }, { width: 24 }, { width: 42 }, { width: 14 }, { width: 18 },
      ];

      const estiloTitulo = (row) => {
        row.height = 24;
        row.eachCell({ includeEmpty: true }, (cell) => {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF000000" } };
          cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
          cell.alignment = { vertical: "middle", horizontal: "center" };
          cell.border = {
            top: { style: "thin", color: { argb: "FF000000" } },
            left: { style: "thin", color: { argb: "FF000000" } },
            bottom: { style: "thin", color: { argb: "FF000000" } },
            right: { style: "thin", color: { argb: "FF000000" } },
          };
        });
      };
      const estiloDatos = (row, alterna = false) => {
        row.eachCell({ includeEmpty: true }, (cell) => {
          if (alterna) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
          cell.alignment = { vertical: "middle", wrapText: true };
          cell.border = {
            top: { style: "thin", color: { argb: "FFD1D5DB" } },
            left: { style: "thin", color: { argb: "FFD1D5DB" } },
            bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
            right: { style: "thin", color: { argb: "FFD1D5DB" } },
          };
        });
      };

      hoja.mergeCells("A1:J1");
      hoja.getCell("A1").value = "INFORME DE FACTURAS Y CAJA";
      estiloTitulo(hoja.getRow(1));

      hoja.addRow([]);
      const encabezadoFacturas = hoja.addRow([
        "ID", "Fecha de factura", "Usuario que subió", "Total", "Forma de pago",
        "Departamento", "Categoría", "Foto / nota de venta", "Revisión", "Tipo",
      ]);
      estiloTitulo(encabezadoFacturas);

      registros.forEach((factura, index) => {
        const enlaceFoto = factura.enlaceFoto ? resolverEnlaceFoto(factura.enlaceFoto) : "";
        const row = hoja.addRow([
          factura.id,
          factura.fechaFactura || "",
          factura.cargadoPor?.nombre || factura.cargadoPor?.usuario || "",
          Number(factura.total || 0),
          factura.formaPago || "",
          factura.departamento || "",
          ETIQUETAS_CATEGORIA[factura.categoria] || "Sin categoría",
          enlaceFoto ? { text: "Ver foto", hyperlink: enlaceFoto } : "Sin foto",
          factura.enlaceFoto ? (factura.revisada ? "Revisada" : "Pendiente") : "-",
          factura.tipo || "",
        ]);
        row.getCell(4).numFmt = "$#,##0.00;[Red]-$#,##0.00";
        if (enlaceFoto) row.getCell(8).font = { color: { argb: "FF0563C1" }, underline: true };
        estiloDatos(row, index % 2 === 1);
      });

      hoja.addRow([]);
      const filaTituloCaja = hoja.addRow(["CAJA RECIBIDA"]);
      hoja.mergeCells(filaTituloCaja.number, 1, filaTituloCaja.number, 10);
      estiloTitulo(filaTituloCaja);
      const encabezadoCaja = hoja.addRow([
        "Fecha que recibió", "Usuario", "Valor recibido", "Descontado", "Saldo",
      ]);
      estiloTitulo(encabezadoCaja);
      (cajaExcel.entregasCaja || []).forEach((item, index) => {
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
        if (Number(item.saldo || 0) < 0) row.getCell(5).font = { bold: true, color: { argb: "FFB91C1C" } };
        estiloDatos(row, index % 2 === 1);
      });

      hoja.autoFilter = { from: "A3", to: "J3" };
      const buffer = await libro.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `facturas-${fechaActual()}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      await Swal.fire("No se pudo generar el Excel", mensajeError(error), "error");
    } finally {
      setExportando(false);
    }
  };

  const subirArchivo = async () => {
    if (!archivo) return;
    setSubiendo(true);
    try {
      const formData = new FormData();
      formData.append("archivo", archivo);
      const { data } = await api.post(`${API_BASE}/carga-json`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setModalCarga(false);
      setArchivo(null);
      const filtrosDefault = crearFiltrosIniciales();
      setFiltros(filtrosDefault);
      setFiltrosAplicados(filtrosDefault);
      await Swal.fire({
        title: "Carga completada",
        text: data.message,
        icon: "success",
        timer: 2200,
        showConfirmButton: false,
      });
      await cargar({ page: 1, silent: true });
    } catch (error) {
      await Swal.fire("No se pudo cargar el JSON", mensajeError(error), "error");
    } finally {
      setSubiendo(false);
    }
  };

  const procesarContenidoJson = async () => {
    const contenido = contenidoJson.trim();
    if (!contenido) return;

    try {
      JSON.parse(contenido);
    } catch {
      await Swal.fire(
        "JSON inválido",
        "Corrige la estructura del contenido antes de procesarlo.",
        "error",
      );
      return;
    }

    setSubiendo(true);
    try {
      const formData = new FormData();
      formData.append("contenido", contenido);
      const { data } = await api.post(`${API_BASE}/carga-json-texto`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setModalCarga(false);
      setContenidoJson("");
      const filtrosDefault = crearFiltrosIniciales();
      setFiltros(filtrosDefault);
      setFiltrosAplicados(filtrosDefault);
      await Swal.fire({
        title: "Contenido procesado",
        text: data.message,
        icon: "success",
        timer: 2200,
        showConfirmButton: false,
      });
      await cargar({ page: 1, silent: true });
    } catch (error) {
      await Swal.fire("No se pudo procesar el JSON", mensajeError(error), "error");
    } finally {
      setSubiendo(false);
    }
  };

  const subirExcel = async () => {
    if (!archivoExcel) return;
    setSubiendo(true);
    try {
      const formData = new FormData();
      formData.append("archivo", archivoExcel);
      const { data } = await api.post(`${API_BASE}/carga-excel`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setModalCarga(false);
      setArchivoExcel(null);
      const filtrosDefault = crearFiltrosIniciales();
      setFiltros(filtrosDefault);
      setFiltrosAplicados(filtrosDefault);
      await Swal.fire({
        title: "Excel procesado",
        text: data.message,
        icon: "success",
        timer: 2200,
        showConfirmButton: false,
      });
      await cargar({ page: 1, silent: true });
    } catch (error) {
      await Swal.fire("No se pudo procesar el Excel", mensajeError(error), "error");
    } finally {
      setSubiendo(false);
    }
  };

  const cargarFotoFactura = async (facturaId, file) => {
    if (!tipoDocumentoFoto) {
      await Swal.fire(
        "Selecciona el tipo de documento",
        "Indica si la foto corresponde a una factura, nota de venta u otro documento.",
        "warning",
      );
      return;
    }
    if (!categoriaFoto) {
      await Swal.fire(
        "Selecciona la categoría",
        "Indica a qué categoría pertenece esta factura.",
        "warning",
      );
      return;
    }
    if (!fechaFoto) {
      await Swal.fire("Selecciona la fecha", "Indica la fecha de la factura.", "warning");
      return;
    }
    if (!FORMAS_PAGO_FOTO.includes(formaPagoFoto)) {
      await Swal.fire("Selecciona la forma de pago", "Elige Efectivo, Transferencia o Tarjeta.", "warning");
      return;
    }
    if (!esMontoFacturaValido(totalFoto)) {
      await Swal.fire(
        "Ingresa el total",
        "El total es obligatorio y debe tener solo numeros con maximo dos decimales.",
        "warning",
      );
      return;
    }
    if (!file) return;
    if (!(["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      await Swal.fire("Formato no válido", "Selecciona una imagen JPG, PNG o WEBP.", "info");
      return;
    }
    if (file.size > MAX_SOURCE_IMAGE_BYTES) {
      await Swal.fire("Imagen muy grande", "La imagen original no puede superar los 10 MB.", "info");
      return;
    }

    setFotoSubiendoId(facturaId);
    try {
      const processed = await optimizarImagenFactura(file);

      const lightweightFile = processed;
      const formData = new FormData();
      formData.append("foto", lightweightFile);
      formData.append("tipo", tipoDocumentoFoto);
      formData.append("categoria", categoriaFoto);
      formData.append("total", totalFoto);
      formData.append("fechaFactura", fechaFoto);
      formData.append("formaPago", formaPagoFoto);
      const { data } = await api.post(`${API_BASE}/${facturaId}/foto`, formData);
      setFacturas((current) =>
        current.map((factura) =>
          factura.id === facturaId ? { ...factura, ...data.factura } : factura,
        ),
      );
      setFotoFactura(null);
      setFotoArchivo(null);
      setTipoDocumentoFoto("");
      setCategoriaFoto("");
      setTotalFoto("");
      setFechaFoto(obtenerFechaFacturaGuardada());
      setFormaPagoFoto("");
      await Swal.fire({
        title: "Foto guardada",
        text: `Imagen optimizada a ${(lightweightFile.size / 1024).toFixed(0)} KB.`,
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo cargar la foto", mensajeError(error), "error");
    } finally {
      setFotoSubiendoId(null);
    }
  };

  const abrirFoto = (factura) => {
    setFotoFactura(factura);
    setModoFoto("archivo");
    setFotoArchivo(null);
    setTipoDocumentoFoto("");
    setCategoriaFoto(factura.categoria || "");
    setTotalFoto(factura.total ?? "");
    setFechaFoto(factura.fechaFactura || obtenerFechaFacturaGuardada());
    setFormaPagoFoto(FORMAS_PAGO_FOTO.includes(factura.formaPago) ? factura.formaPago : "");
  };

  const verFoto = (factura) => {
    setZoomFoto(1);
    setRotacionFoto(0);
    setFotoVista({
      id: factura.id,
      tipo: factura.tipo,
      categoria: factura.categoria,
      total: factura.total,
      fechaFactura: factura.fechaFactura,
      formaPago: factura.formaPago,
      enlaceFoto: factura.enlaceFoto,
      url: resolverEnlaceFoto(factura.enlaceFoto),
      titulo: factura.numeroFactura ? `Factura ${factura.numeroFactura}` : `Factura #${factura.id}`,
    });
  };

  const alternarRevision = async (factura) => {
    if (!factura.enlaceFoto || cambiandoRevisionId !== null) return;
    setCambiandoRevisionId(factura.id);
    try {
      const { data } = await api.patch(`${API_BASE}/${factura.id}/revisada`);
      setFacturas((current) => current.map((item) =>
        item.id === factura.id ? { ...item, ...data.factura } : item));
    } catch (error) {
      await Swal.fire("No se pudo cambiar el estado de revisión", mensajeError(error), "warning");
    } finally {
      setCambiandoRevisionId(null);
    }
  };

  const cerrarVistaFoto = () => {
    if (guardandoRotacion) return;
    setFotoVista(null);
    setZoomFoto(1);
    setRotacionFoto(0);
  };

  const cambiarZoomFoto = (incremento) => {
    setZoomFoto((actual) => Math.min(3, Math.max(0.5, actual + incremento)));
  };

  const guardarRotacionFoto = async () => {
    const giro = ((rotacionFoto % 360) + 360) % 360;
    if (!fotoVista || giro === 0 || guardandoRotacion) return;

    let tipoDocumento = TIPOS_DOCUMENTO_FOTO.includes(fotoVista.tipo)
      ? fotoVista.tipo
      : "";
    if (!tipoDocumento) {
      const seleccion = await Swal.fire({
        title: "Selecciona el tipo de documento",
        text: "Es obligatorio para guardar la foto girada.",
        input: "select",
        inputOptions: Object.fromEntries(TIPOS_DOCUMENTO_FOTO.map((tipo) => [tipo, tipo])),
        inputPlaceholder: "Selecciona una opción",
        showCancelButton: true,
        confirmButtonText: "Continuar",
        cancelButtonText: "Cancelar",
        inputValidator: (value) => value ? undefined : "Selecciona el tipo de documento.",
      });
      if (!seleccion.isConfirmed) return;
      tipoDocumento = seleccion.value;
    }

    let categoria = fotoVista.categoria || "";
    if (!categoria) {
      const seleccion = await Swal.fire({
        title: "Selecciona la categoría",
        text: "Es obligatoria para guardar la foto girada.",
        input: "select",
        inputOptions: Object.fromEntries(CATEGORIAS_FACTURA),
        inputPlaceholder: "Selecciona una categoría",
        showCancelButton: true,
        confirmButtonText: "Continuar",
        cancelButtonText: "Cancelar",
        inputValidator: (value) => value ? undefined : "Selecciona la categoría.",
      });
      if (!seleccion.isConfirmed) return;
      categoria = seleccion.value;
    }

    let total = String(fotoVista.total ?? "");
    if (!esMontoFacturaValido(total)) {
      const seleccion = await Swal.fire({
        title: "Ingresa el total",
        text: "Es obligatorio para guardar la foto girada.",
        input: "text",
        inputPlaceholder: "0.00",
        inputAttributes: { inputmode: "decimal", maxlength: "15" },
        showCancelButton: true,
        confirmButtonText: "Continuar",
        cancelButtonText: "Cancelar",
        inputValidator: (value) => esMontoFacturaValido(normalizarEntradaMonto(value))
          ? undefined
          : "Ingresa solo numeros con maximo dos decimales.",
      });
      if (!seleccion.isConfirmed) return;
      total = normalizarEntradaMonto(seleccion.value);
    }

    let formaPago = FORMAS_PAGO_FOTO.includes(fotoVista.formaPago) ? fotoVista.formaPago : "";
    if (!formaPago) {
      const seleccion = await Swal.fire({
        title: "Selecciona la forma de pago",
        text: "Es obligatoria para guardar la foto girada.",
        input: "select",
        inputOptions: Object.fromEntries(FORMAS_PAGO_FOTO.map((value) => [value, value])),
        inputPlaceholder: "Selecciona una forma de pago",
        showCancelButton: true,
        confirmButtonText: "Continuar",
        cancelButtonText: "Cancelar",
        inputValidator: (value) => value ? undefined : "Selecciona la forma de pago.",
      });
      if (!seleccion.isConfirmed) return;
      formaPago = seleccion.value;
    }

    setGuardandoRotacion(true);
    try {
      let imagenBlob;
      if (String(fotoVista.enlaceFoto || "").startsWith("/uploads/facturas/")) {
        const response = await api.get(fotoVista.enlaceFoto, { responseType: "blob" });
        imagenBlob = response.data;
      } else {
        const response = await fetch(fotoVista.url, { credentials: "omit" });
        if (!response.ok) throw new Error("No se pudo descargar la imagen para girarla.");
        imagenBlob = await response.blob();
      }
      const image = await cargarImagenDesdeBlob(imagenBlob);
      const intercambiarDimensiones = giro === 90 || giro === 270;
      const canvas = document.createElement("canvas");
      canvas.width = intercambiarDimensiones ? image.naturalHeight : image.naturalWidth;
      canvas.height = intercambiarDimensiones ? image.naturalWidth : image.naturalHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("El navegador no permite procesar esta imagen.");

      context.translate(canvas.width / 2, canvas.height / 2);
      context.rotate((giro * Math.PI) / 180);
      context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);

      const blobGirado = await convertirCanvasABlob(canvas);
      const archivoGirado = new File(
        [blobGirado],
        `factura-${fotoVista.id}-girada.webp`,
        { type: "image/webp" },
      );
      const archivoOptimizado = await optimizarImagenFactura(archivoGirado);

      const formData = new FormData();
      formData.append("foto", archivoOptimizado);
      formData.append("tipo", tipoDocumento);
      formData.append("categoria", categoria);
      formData.append("total", total);
      formData.append("fechaFactura", fotoVista.fechaFactura || fechaActual());
      formData.append("formaPago", formaPago);
      const { data } = await api.post(`${API_BASE}/${fotoVista.id}/foto`, formData);

      setFacturas((actuales) => actuales.map((factura) =>
        factura.id === fotoVista.id ? { ...factura, ...data.factura } : factura));
      setFotoVista((actual) => ({
        ...actual,
        tipo: data.factura.tipo,
        categoria: data.factura.categoria,
        total: data.factura.total,
        fechaFactura: data.factura.fechaFactura,
        formaPago: data.factura.formaPago,
        enlaceFoto: data.factura.enlaceFoto,
        url: resolverEnlaceFoto(data.factura.enlaceFoto),
      }));
      setRotacionFoto(0);
      setZoomFoto(1);
      await Swal.fire({
        title: "Giro guardado",
        text: "La foto conservará esta orientación.",
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo guardar el giro", mensajeError(error), "error");
    } finally {
      setGuardandoRotacion(false);
    }
  };

  const cerrarFoto = () => {
    if (fotoSubiendoId !== null) return;
    setFotoFactura(null);
    setFotoArchivo(null);
    setTipoDocumentoFoto("");
    setCategoriaFoto("");
    setTotalFoto("");
    setFechaFoto(obtenerFechaFacturaGuardada());
    setFormaPagoFoto("");
  };

  const recibirImagenPegada = (event) => {
    const itemImagen = Array.from(event.clipboardData?.items || [])
      .find((item) => item.kind === "file" && item.type.startsWith("image/"));
    const file = itemImagen?.getAsFile();
    if (!file) return;
    event.preventDefault();
    setFotoArchivo(file);
  };

  const abrirModal = () => {
    setModoCarga("archivo");
    setArchivo(null);
    setArchivoExcel(null);
    setContenidoJson("");
    setModalCarga(true);
  };

  const abrirEdicion = (factura) => {
    setFacturaEditando(factura);
    setEdicion(crearEdicionDesdeFactura(factura));
    setNombreJsonEdicion("");
    setModoJsonEdicion("archivo");
    setContenidoJsonEdicion("");
  };

  const cerrarEdicion = () => {
    if (guardandoEdicion || subiendoJsonEdicion) return;
    setFacturaEditando(null);
    setEdicion(edicionInicial);
    setNombreJsonEdicion("");
    setModoJsonEdicion("archivo");
    setContenidoJsonEdicion("");
  };

  const actualizarCampoEdicion = (campo, value) => {
    setEdicion((current) => ({ ...current, [campo]: value }));
  };

  const guardarEdicion = async (event) => {
    event.preventDefault();
    if (!facturaEditando || guardandoEdicion || subiendoJsonEdicion) return;

    setGuardandoEdicion(true);
    try {
      const { data } = await api.patch(`${API_BASE}/${facturaEditando.id}`, edicion);
      setFacturaEditando(null);
      setEdicion(edicionInicial);
      await cargar({ page: paginacion.page, silent: true });
      await Swal.fire({
        title: "Factura actualizada",
        text: data.message,
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo actualizar la factura", mensajeError(error), "error");
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const actualizarDesdeArchivoJson = async (file) => {
    if (!file || !facturaEditando || subiendoJsonEdicion) return;

    setSubiendoJsonEdicion(true);
    setNombreJsonEdicion(file.name);
    try {
      const formData = new FormData();
      formData.append("archivo", file);
      const { data } = await api.patch(
        `${API_BASE}/${facturaEditando.id}/carga-json`,
        formData,
        { headers: { "Content-Type": "multipart/form-data" } },
      );
      setFacturaEditando(data.factura);
      setEdicion(crearEdicionDesdeFactura(data.factura));
      setContenidoJsonEdicion("");
      await cargar({ page: paginacion.page, silent: true });
      await Swal.fire({
        title: "JSON cargado",
        text: data.message,
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      setNombreJsonEdicion("");
      await Swal.fire("No se pudo actualizar desde el JSON", mensajeError(error), "error");
    } finally {
      setSubiendoJsonEdicion(false);
    }
  };

  const subirJsonEdicion = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    await actualizarDesdeArchivoJson(file);
  };

  const procesarJsonPegadoEdicion = async () => {
    const contenido = contenidoJsonEdicion.trim();
    if (!contenido || subiendoJsonEdicion) return;
    try {
      JSON.parse(contenido);
    } catch {
      await Swal.fire(
        "JSON inválido",
        "Corrige la estructura del contenido pegado antes de procesarlo.",
        "error",
      );
      return;
    }

    await actualizarDesdeArchivoJson(new File(
      [contenido],
      "contenido-pegado.json",
      { type: "application/json" },
    ));
  };

  const eliminarRegistro = async (factura) => {
    const confirmacion = await Swal.fire({
      title: "¿Eliminar registro?",
      text: "Estos registros, una vez eliminados, ya no se pueden recuperar.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
    });
    if (!confirmacion.isConfirmed) return;

    setEliminandoId(factura.id);
    try {
      const { data } = await api.delete(`${API_BASE}/${factura.id}`);
      const paginaDestino = facturas.length === 1 && paginacion.page > 1
        ? paginacion.page - 1
        : paginacion.page;
      await cargar({ page: paginaDestino, silent: true });
      await Swal.fire({
        title: "Registro eliminado",
        text: data.message,
        icon: "success",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire("No se pudo eliminar el registro", mensajeError(error), "error");
    } finally {
      setEliminandoId(null);
    }
  };

  return (
    <main className="min-h-screen bg-slate-100 p-3 sm:p-5">
      <div className="mx-auto max-w-[1800px] space-y-4">
        <header className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-teal-100 p-2 text-teal-700">
              <ReceiptText size={24} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-950">Facturas</h1>
              <p className="mt-1 text-xs text-slate-500">
                Registro consolidado de facturas cargadas mediante archivos JSON.
              </p>
            </div>
          </div>
          {tabActiva === "LISTADO" && <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exportando}
              onClick={descargarExcel}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {exportando ? <RefreshCw size={15} className="animate-spin" /> : <Download size={15} />}
              {exportando ? "Generando..." : "Descargar Excel"}
            </button>
            <button
              type="button"
              onClick={() => cargar({ page: paginacion.page })}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw size={15} /> Actualizar
            </button>
            <button
              type="button"
              onClick={abrirModal}
              className="inline-flex h-9 items-center gap-2 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Upload size={15} /> Cargar JSON
            </button>
          </div>}
        </header>

        <nav className="flex gap-1 border-b border-slate-300" aria-label="Secciones de facturas">
          {[["LISTADO", "Listado"], ["DASHBOARD", "Dashboard"]].map(([value, label]) => (
            <button key={value} type="button" onClick={() => setTabActiva(value)} aria-current={tabActiva === value ? "page" : undefined} className={`border-b-2 px-5 py-3 text-sm font-bold ${tabActiva === value ? "border-teal-700 bg-white text-teal-800" : "border-transparent text-slate-600 hover:border-slate-300 hover:bg-white"}`}>
              {label}
            </button>
          ))}
        </nav>

        {tabActiva === "LISTADO" ? <>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Facturas", resumen.cantidad || 0],
            ["Subtotal", formatoMonto(resumen.subtotal)],
            ["IVA", formatoMonto(resumen.iva)],
            ["Total", formatoMonto(resumen.total)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-950">{value}</p>
            </div>
          ))}
        </section>

        <section className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center gap-2 text-emerald-800">
            <WalletCards size={21} />
            <div>
              <h2 className="font-bold">Caja recibida</h2>
              <p className="text-xs font-normal text-slate-500">Cada factura se descuenta de la última caja entregada según su fecha de ingreso, sin importar qué usuario la subió.</p>
            </div>
          </div>
          <form onSubmit={registrarCaja} className="grid gap-3 md:grid-cols-4">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Usuario que recibe</span>
              <Select
                inputId="usuario-recibe-caja"
                options={opcionesUsuariosCaja}
                value={opcionesUsuariosCaja.find((opcion) => opcion.value === String(formCaja.usuarioId)) || null}
                onChange={(opcion) => setFormCaja((actual) => ({ ...actual, usuarioId: opcion?.value || "" }))}
                placeholder="Escribe para buscar..."
                noOptionsMessage={() => "No se encontraron usuarios"}
                isClearable
                isSearchable
                styles={{
                  control: (base, state) => ({
                    ...base,
                    minHeight: "2.5rem",
                    borderColor: state.isFocused ? "#0f766e" : "#cbd5e1",
                    boxShadow: state.isFocused ? "0 0 0 1px #0f766e" : "none",
                    fontSize: "0.875rem",
                  }),
                  menuPortal: (base) => ({ ...base, zIndex: 60 }),
                }}
                menuPortalTarget={document.body}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Fecha que recibió caja</span>
              <input required type="date" value={formCaja.fechaRecepcion} onChange={(event) => setFormCaja((actual) => ({ ...actual, fechaRecepcion: event.target.value }))} className="h-10 w-full rounded-md border border-slate-300 px-3 text-sm" />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-slate-600">Valor recibido</span>
              <div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" value={formCaja.valor} onChange={(event) => cambiarValorCaja(event.target.value)} className="h-10 w-full rounded-md border border-slate-300 py-2 pl-8 pr-3 text-sm" /></div>
            </label>
            <button type="submit" disabled={guardandoCaja} className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
              {guardandoCaja ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
              {guardandoCaja ? "Guardando..." : "Registrar caja"}
            </button>
          </form>
          {mensajeCaja.texto && <p className={`mt-3 rounded-md px-3 py-2 text-sm ${mensajeCaja.tipo === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{mensajeCaja.texto}</p>}

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {[
              ["Caja recibida", controlCaja.resumenCaja?.recibido, "text-emerald-700"],
              ["Descontado en facturas", controlCaja.resumenCaja?.descontado, "text-amber-700"],
              ["Saldo disponible", controlCaja.resumenCaja?.saldo, Number(controlCaja.resumenCaja?.saldo) < 0 ? "text-red-700" : "text-blue-700"],
            ].map(([label, value, color]) => <div key={label} className="rounded-lg border border-slate-200 bg-slate-50 p-3"><p className="text-[10px] font-bold uppercase text-slate-500">{label}</p><p className={`mt-1 text-xl font-black ${color}`}>{formatoMonto(value)}</p></div>)}
          </div>

          {controlCaja.entregasCaja.length > 0 && <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200"><table className="w-full min-w-[680px] text-xs"><thead className="bg-slate-100 text-left uppercase text-slate-600"><tr>{["Fecha que recibió", "Usuario", "Valor recibido", "Descontado", "Saldo"].map((label) => <th key={label} className="px-3 py-2.5">{label}</th>)}</tr></thead><tbody>{controlCaja.entregasCaja.map((item) => <tr key={item.id} className="border-t border-slate-100"><td className="px-3 py-2.5">{formatoFecha(item.fechaRecepcion)}</td><td className="px-3 py-2.5 font-semibold">{item.usuario || "-"}</td><td className="px-3 py-2.5 font-bold">{formatoMonto(item.valorInicial)}</td><td className="px-3 py-2.5 text-amber-700">{formatoMonto(item.descontado)}</td><td className={`px-3 py-2.5 font-black ${Number(item.saldo) < 0 ? "text-red-700" : "text-emerald-700"}`}>{formatoMonto(item.saldo)}</td></tr>)}</tbody></table></div>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-5">
            <label className="relative">
              <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                value={filtros.busqueda}
                onChange={(event) => setFiltros((current) => ({ ...current, busqueda: event.target.value }))}
                placeholder="Proveedor, RUC, factura, departamento..."
                className="h-9 w-full rounded-md border border-slate-300 pl-9 pr-3 text-xs"
              />
            </label>
            <select value={filtros.estado} onChange={(event) => setFiltros((current) => ({ ...current, estado: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs">
              <option value="">Todos los estados</option>
              {catalogos.estados.map((value) => <option key={value}>{value}</option>)}
            </select>
            <select value={filtros.tipo} onChange={(event) => setFiltros((current) => ({ ...current, tipo: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs">
              <option value="">Todos los tipos</option>
              {catalogos.tipos.map((value) => <option key={value}>{value}</option>)}
            </select>
            <select value={filtros.formaPago} onChange={(event) => setFiltros((current) => ({ ...current, formaPago: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs">
              <option value="">Todas las formas de pago</option>
              {catalogos.formasPago.map((value) => <option key={value}>{value}</option>)}
            </select>
            <select value={filtros.departamento} onChange={(event) => setFiltros((current) => ({ ...current, departamento: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs">
              <option value="">Todos los departamentos</option>
              {catalogos.departamentos.map((value) => <option key={value}>{value}</option>)}
            </select>
            <select value={filtros.cargadoPorId} onChange={(event) => setFiltros((current) => ({ ...current, cargadoPorId: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs">
              <option value="">Todos los usuarios</option>
              {catalogos.usuariosCarga.map((usuario) => (
                <option key={usuario.id} value={usuario.id}>{usuario.nombre || usuario.usuario}</option>
              ))}
            </select>
            <label className="grid gap-1">
              <input type="date" aria-label="Factura desde" value={filtros.fechaInicio} max={filtros.fechaFin || undefined} onChange={(event) => setFiltros((current) => ({ ...current, fechaInicio: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs" />
              <span className="px-1 text-[10px] font-semibold text-slate-500">Factura desde</span>
            </label>
            <label className="grid gap-1">
              <input type="date" aria-label="Factura hasta" value={filtros.fechaFin} min={filtros.fechaInicio || undefined} onChange={(event) => setFiltros((current) => ({ ...current, fechaFin: event.target.value }))} className="h-9 rounded-md border border-slate-300 px-2 text-xs" />
              <span className="px-1 text-[10px] font-semibold text-slate-500">Factura hasta</span>
            </label>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-slate-500">
            <span>Los filtros se aplican automáticamente después de 450 ms.</span>
            <button type="button" onClick={limpiarFiltros} className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"><X size={14} /> Limpiar</button>
          </div>
        </section>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {loading ? (
            <div className="flex min-h-64 items-center justify-center text-sm text-slate-500">
              <RefreshCw className="mr-2 animate-spin" size={18} /> Cargando facturas...
            </div>
          ) : facturas.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center p-8 text-center">
              <FileJson size={44} className="text-slate-300" />
              <h2 className="mt-3 text-sm font-bold text-slate-800">No hay facturas para mostrar</h2>
              <p className="mt-1 text-xs text-slate-500">Carga un JSON o modifica los filtros aplicados.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1500px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                  <tr>
                    {[
                      "ID", "Fecha de factura", "Usuario que subio", "Proveedor", "RUC / Cédula",
                      "N.º de factura", "Subtotal", "IVA", "Total", "Forma de pago", "Estado",
                      "Departamento", "Categoría", "Foto / nota de venta", "Revision", "Observaciones", "Tipo", "Acciones",
                    ].map((label, index) => (
                      <th
                        key={label}
                        className={`${[3, 4, 5, 6, 7, 10, 15].includes(index) ? "hidden " : ""}whitespace-nowrap px-3 py-3`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {facturas.map((factura) => (
                    <tr key={factura.id} className="hover:bg-slate-50">
                      <td className="px-3 py-3 font-bold text-slate-700">{factura.id}</td>
                      <td className="whitespace-nowrap px-3 py-3">{formatoFecha(factura.fechaFactura)}</td>
                      <td className="max-w-52 px-3 py-3 font-semibold text-slate-700">{factura.cargadoPor?.nombre || factura.cargadoPor?.usuario || "-"}</td>
                      <td className="hidden max-w-64 px-3 py-3 font-semibold text-slate-900"><span className="line-clamp-2" title={factura.proveedor || ""}>{factura.proveedor || "-"}</span></td>
                      <td className="hidden whitespace-nowrap px-3 py-3">{factura.identificacionProveedor}</td>
                      <td className="hidden whitespace-nowrap px-3 py-3 font-medium">{factura.numeroFactura}</td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-right">{formatoMonto(factura.subtotal)}</td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-right">{formatoMonto(factura.iva)}</td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-bold text-slate-900">{formatoMonto(factura.total)}</td>
                      <td className="px-3 py-3">{factura.formaPago}</td>
                      <td className="hidden px-3 py-3"><span className="inline-flex rounded-full bg-blue-100 px-2 py-1 text-[10px] font-bold text-blue-700">{factura.estado}</span></td>
                      <td className="px-3 py-3"><span className="inline-flex rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">{factura.departamento || "LOGISTICA"}</span></td>
                      <td className="px-3 py-3"><span className="inline-flex rounded-full bg-violet-100 px-2 py-1 text-[10px] font-bold text-violet-800">{ETIQUETAS_CATEGORIA[factura.categoria] || "Sin categoría"}</span></td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          {factura.enlaceFoto ? (
                            <button
                              type="button"
                              onClick={() => verFoto(factura)}
                              className="font-semibold text-teal-700 hover:underline"
                            >
                              Ver
                            </button>
                          ) : <span className="text-slate-400">Sin foto</span>}
                          <button
                            type="button"
                            title={factura.enlaceFoto ? "Reemplazar foto" : "Cargar foto"}
                            disabled={fotoSubiendoId !== null}
                            onClick={() => abrirFoto(factura)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-[10px] font-semibold text-slate-600 hover:border-teal-400 hover:text-teal-700 disabled:cursor-wait disabled:opacity-60"
                          >
                            {fotoSubiendoId === factura.id ? <RefreshCw size={13} className="animate-spin" /> : <ImageUp size={14} />}
                            Subir / pegar
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {!factura.enlaceFoto ? (
                          <span className="text-slate-400">-</span>
                        ) : (
                          <button
                            type="button"
                            disabled={cambiandoRevisionId !== null}
                            onClick={() => alternarRevision(factura)}
                            aria-pressed={Boolean(factura.revisada)}
                            title={factura.revisada
                              ? `Cambiar a pendiente${factura.revisadaAt ? ` · Revisada ${formatoFecha(factura.revisadaAt, true)}` : ""}`
                              : "Cambiar a revisada"}
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold transition disabled:cursor-wait disabled:opacity-60 ${factura.revisada
                              ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                              : "bg-amber-100 text-amber-800 hover:bg-amber-200"}`}
                          >
                            {cambiandoRevisionId === factura.id
                              ? <RefreshCw size={12} className="animate-spin" />
                              : factura.revisada ? <CheckCircle2 size={12} /> : null}
                            {factura.revisada ? "Revisada" : "Pendiente"}
                          </button>
                        )}
                      </td>
                      <td className="hidden max-w-72 px-3 py-3 text-slate-600"><span className="line-clamp-2" title={factura.observaciones || ""}>{factura.observaciones || "-"}</span></td>
                      <td className="px-3 py-3"><span className="inline-flex rounded bg-teal-50 px-2 py-1 text-[10px] font-bold text-teal-700">{factura.tipo}</span></td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={eliminandoId !== null}
                            onClick={() => abrirEdicion(factura)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50"
                            title={`Editar factura ${factura.numeroFactura || `#${factura.id}`}`}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={eliminandoId !== null}
                            onClick={() => eliminarRegistro(factura)}
                            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 font-semibold text-red-700 hover:border-red-400 hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"
                            title={`Eliminar factura ${factura.numeroFactura || `#${factura.id}`}`}
                          >
                            {eliminandoId === factura.id ? <RefreshCw size={13} className="animate-spin" /> : <Trash2 size={13} />}
                            {eliminandoId === factura.id ? "Eliminando..." : "Eliminar"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && resumen.cantidad > 0 && (
            <div className="flex flex-col items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 sm:flex-row">
              <span>{paginacion.total} registro(s) · Página {paginacion.page} de {paginacion.totalPaginas}</span>
              <div className="flex gap-2">
                <button type="button" disabled={paginacion.page <= 1} onClick={() => cargar({ page: paginacion.page - 1 })} className="rounded border border-slate-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40">Anterior</button>
                <button type="button" disabled={paginacion.page >= paginacion.totalPaginas} onClick={() => cargar({ page: paginacion.page + 1 })} className="rounded border border-slate-300 bg-white px-3 py-1.5 font-semibold disabled:opacity-40">Siguiente</button>
              </div>
            </div>
          )}
        </section>
        </> : <DashboardFacturas catalogos={catalogos} />}
      </div>

      {modalCarga && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
          <div className="max-h-[94vh] w-full max-w-3xl overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Procesar facturas desde JSON</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">Sube un JSON, pega su contenido o carga una hoja de Excel.</p>
              </div>
              <button type="button" disabled={subiendo} onClick={() => setModalCarga(false)} className="text-slate-500"><X size={18} /></button>
            </div>
            <div className="max-h-[calc(94vh-124px)] space-y-4 overflow-y-auto p-4">
              <div className="grid grid-cols-3 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                <button type="button" onClick={() => setModoCarga("archivo")} className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 ${modoCarga === "archivo" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600"}`}>
                  <Upload size={14} /> Subir archivo
                </button>
                <button type="button" onClick={() => setModoCarga("texto")} className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 ${modoCarga === "texto" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600"}`}>
                  <ClipboardPaste size={14} /> Pegar contenido
                </button>
                <button type="button" onClick={() => setModoCarga("excel")} className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 ${modoCarga === "excel" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600"}`}>
                  <FileSpreadsheet size={14} /> Subir Excel
                </button>
              </div>

              {modoCarga === "archivo" ? (
                <>
                  <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-teal-300 bg-teal-50 p-5 text-center hover:bg-teal-100/70">
                    <FileJson size={38} className="text-teal-700" />
                    <span className="mt-2 text-sm font-bold text-teal-900">Seleccionar archivo JSON</span>
                    <span className="mt-1 text-xs text-teal-700">Arreglo, objeto con clave “facturas” o una factura individual</span>
                    <input type="file" accept="application/json,.json" className="hidden" onChange={(event) => setArchivo(event.target.files?.[0] || null)} />
                  </label>
                  {archivo && (
                    <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                      <span className="min-w-0 truncate font-semibold text-slate-700">{archivo.name}</span>
                      <span className="whitespace-nowrap text-slate-500">{(archivo.size / 1024).toFixed(1)} KB</span>
                    </div>
                  )}
                </>
              ) : modoCarga === "texto" ? (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-slate-700">Contenido JSON editable</span>
                  <textarea
                    value={contenidoJson}
                    onChange={(event) => setContenidoJson(event.target.value)}
                    disabled={subiendo}
                    spellCheck={false}
                    placeholder={'[{\n  "Fecha de factura": "2026-10-19",\n  "Proveedor": "EMPRESA EJEMPLO",\n  "N.º de factura": "001-001-000000001"\n}]'}
                    className="min-h-72 w-full resize-y rounded-lg border border-slate-300 bg-slate-950 p-3 font-mono text-xs leading-5 text-slate-100 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                  <span className="mt-1 block text-[10px] text-slate-500">Puedes corregir cualquier campo directamente aquí antes de procesar.</span>
                </label>
              ) : (
                <>
                  <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-emerald-300 bg-emerald-50 p-5 text-center hover:bg-emerald-100/70">
                    <FileSpreadsheet size={38} className="text-emerald-700" />
                    <span className="mt-2 text-sm font-bold text-emerald-900">Seleccionar archivo Excel</span>
                    <span className="mt-1 text-xs text-emerald-700">Formato .xlsx · primera hoja · encabezados en la primera fila</span>
                    <input
                      type="file"
                      accept="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx"
                      className="hidden"
                      onChange={(event) => setArchivoExcel(event.target.files?.[0] || null)}
                    />
                  </label>
                  {archivoExcel && (
                    <div className="flex items-center justify-between gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                      <span className="min-w-0 truncate font-semibold text-slate-700">{archivoExcel.name}</span>
                      <span className="whitespace-nowrap text-slate-500">{(archivoExcel.size / 1024).toFixed(1)} KB</span>
                    </div>
                  )}
                  <p className="text-[11px] text-slate-500">
                    Usa los encabezados de la plantilla: Fecha de factura, Proveedor, RUC / Cédula, N.º de factura, Subtotal, IVA, Total, Forma de pago, Estado, Enlace a la foto, Observaciones, TIPO y Departamento.
                  </p>
                </>
              )}

              <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <p>Todos los campos de cada factura son opcionales y pueden quedar vacíos. El ID y la fecha de carga se generan automáticamente. Máximo 1.000 facturas y 5 MB. Los números de factura repetidos están permitidos.</p>
              </div>
              <button type="button" onClick={descargarPlantilla} className="inline-flex items-center gap-2 text-xs font-semibold text-teal-700 hover:underline">
                <Download size={14} /> Descargar plantilla JSON
              </button>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
              <button type="button" disabled={subiendo} onClick={() => setModalCarga(false)} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold">Cancelar</button>
              <button
                type="button"
                disabled={subiendo || (modoCarga === "archivo" ? !archivo : modoCarga === "texto" ? !contenidoJson.trim() : !archivoExcel)}
                onClick={modoCarga === "archivo" ? subirArchivo : modoCarga === "texto" ? procesarContenidoJson : subirExcel}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white disabled:opacity-50"
              >
                {subiendo ? <RefreshCw size={15} className="animate-spin" /> : modoCarga === "archivo" ? <Upload size={15} /> : modoCarga === "texto" ? <ClipboardPaste size={15} /> : <FileSpreadsheet size={15} />}
                {subiendo ? "Procesando..." : modoCarga === "archivo" ? "Cargar facturas" : modoCarga === "texto" ? "Procesar contenido" : "Procesar Excel"}
              </button>
            </div>
          </div>
        </div>
      )}

      {fotoFactura && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="foto-factura-titulo"
          onClick={cerrarFoto}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h2 id="foto-factura-titulo" className="text-sm font-bold text-slate-900">
                  {fotoFactura.enlaceFoto ? "Reemplazar foto" : "Agregar foto"}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Factura {fotoFactura.numeroFactura || `#${fotoFactura.id}`}
                </p>
              </div>
              <button type="button" disabled={fotoSubiendoId !== null} onClick={cerrarFoto} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 p-4">
              <div>
                <label htmlFor="tipo-documento-foto" className="mb-1.5 block text-xs font-bold text-slate-800">
                  Tipo de documento <span className="text-red-600">*</span>
                </label>
                <select
                  id="tipo-documento-foto"
                  value={tipoDocumentoFoto}
                  disabled={fotoSubiendoId !== null}
                  onChange={(event) => setTipoDocumentoFoto(event.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
                  required
                >
                  <option value="">Selecciona una opción</option>
                  {TIPOS_DOCUMENTO_FOTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">Obligatorio para guardar la foto.</p>
              </div>

              <div>
                <label htmlFor="categoria-factura-foto" className="mb-1.5 block text-xs font-bold text-slate-800">
                  Categoría <span className="text-red-600">*</span>
                </label>
                <select
                  id="categoria-factura-foto"
                  value={categoriaFoto}
                  disabled={fotoSubiendoId !== null}
                  onChange={(event) => setCategoriaFoto(event.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
                  required
                >
                  <option value="">Selecciona una categoría</option>
                  {CATEGORIAS_FACTURA.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>

              <div>
                <label htmlFor="forma-pago-foto" className="mb-1.5 block text-xs font-bold text-slate-800">
                  Forma de pago <span className="text-red-600">*</span>
                </label>
                <select
                  id="forma-pago-foto"
                  value={formaPagoFoto}
                  disabled={fotoSubiendoId !== null}
                  onChange={(event) => setFormaPagoFoto(event.target.value)}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
                  required
                >
                  <option value="">Selecciona una forma de pago</option>
                  {FORMAS_PAGO_FOTO.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>
              </div>

              <div>
                <label htmlFor="fecha-factura-foto" className="mb-1.5 block text-xs font-bold text-slate-800">
                  Fecha de factura <span className="text-red-600">*</span>
                </label>
                <input
                  id="fecha-factura-foto"
                  type="date"
                  value={fechaFoto}
                  disabled={fotoSubiendoId !== null}
                  onChange={(event) => {
                    const fecha = event.target.value;
                    setFechaFoto(fecha);
                    try {
                      window.localStorage.setItem(FECHA_FACTURA_STORAGE_KEY, fecha);
                    } catch {
                      // El formulario sigue funcionando si el navegador bloquea localStorage.
                    }
                  }}
                  className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
                  required
                />
                <p className="mt-1 text-[11px] text-slate-500">Puedes cambiarla antes de guardar la foto.</p>
              </div>

              <div>
                <label htmlFor="total-factura-foto" className="mb-1.5 block text-xs font-bold text-slate-800">
                  Total <span className="text-red-600">*</span>
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-sm font-bold text-slate-500">$</span>
                  <input
                    id="total-factura-foto"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    maxLength={15}
                    value={totalFoto}
                    disabled={fotoSubiendoId !== null}
                    onChange={(event) => setTotalFoto(normalizarEntradaMonto(event.target.value))}
                    placeholder="0.00"
                    className="h-10 w-full rounded-md border border-slate-300 bg-white pl-8 pr-3 text-sm text-slate-900 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
                    required
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Solo números y máximo dos decimales.</p>
              </div>

              <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-xs font-semibold">
                <button type="button" onClick={() => { setModoFoto("archivo"); setFotoArchivo(null); }} className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 ${modoFoto === "archivo" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600"}`}>
                  <ImageUp size={14} /> Subir foto
                </button>
                <button type="button" onClick={() => { setModoFoto("pegar"); setFotoArchivo(null); }} className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 ${modoFoto === "pegar" ? "bg-white text-teal-700 shadow-sm" : "text-slate-600"}`}>
                  <ClipboardPaste size={14} /> Pegar con Ctrl+V
                </button>
              </div>

              {modoFoto === "archivo" ? (
                <label className="flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-teal-300 bg-teal-50 p-5 text-center hover:bg-teal-100/70">
                  <ImageUp size={38} className="text-teal-700" />
                  <span className="mt-2 text-sm font-bold text-teal-900">Seleccionar imagen</span>
                  <span className="mt-1 text-xs text-teal-700">JPG, PNG o WEBP · máximo 10 MB</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => setFotoArchivo(event.target.files?.[0] || null)} />
                </label>
              ) : (
                <div
                  tabIndex={0}
                  autoFocus
                  onPaste={recibirImagenPegada}
                  className="flex min-h-40 flex-col items-center justify-center rounded-lg border-2 border-dashed border-violet-300 bg-violet-50 p-5 text-center outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200"
                >
                  <ClipboardPaste size={38} className="text-violet-700" />
                  <span className="mt-2 text-sm font-bold text-violet-900">Haz clic aquí y presiona Ctrl+V</span>
                  <span className="mt-1 text-xs text-violet-700">La imagen copiada aparecerá para revisión antes de guardarla.</span>
                </div>
              )}

              {fotoPreview && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <img src={fotoPreview} alt="Vista previa de la factura" className="mx-auto max-h-64 max-w-full rounded object-contain" />
                  <div className="mt-2 flex justify-between gap-3 text-[11px] text-slate-600">
                    <span className="truncate font-semibold">{fotoArchivo.name || "imagen-pegada"}</span>
                    <span className="shrink-0">{(fotoArchivo.size / 1024).toFixed(0)} KB</span>
                  </div>
                </div>
              )}

              <p className="text-[11px] leading-5 text-slate-500">
                Antes de almacenarse, la imagen ajusta su resolución, se comprime y convierte a WebP (máximo 600 KB).
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
              <button type="button" disabled={fotoSubiendoId !== null} onClick={cerrarFoto} className="h-9 rounded-md border border-slate-300 px-3 text-xs font-semibold disabled:opacity-50">Cancelar</button>
              <button
                type="button"
                disabled={!fotoArchivo || !tipoDocumentoFoto || !categoriaFoto || !fechaFoto || !formaPagoFoto || !esMontoFacturaValido(totalFoto) || fotoSubiendoId !== null}
                onClick={() => cargarFotoFactura(fotoFactura.id, fotoArchivo)}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white disabled:opacity-50"
              >
                {fotoSubiendoId !== null ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                {fotoSubiendoId !== null ? "Optimizando..." : tipoDocumentoFoto && categoriaFoto && fechaFoto && formaPagoFoto && esMontoFacturaValido(totalFoto) ? "Guardar foto" : "Completa todos los campos"}
              </button>
            </div>
          </div>
        </div>
      )}

      {facturaEditando && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="editar-factura-titulo"
          onClick={cerrarEdicion}
        >
          <form
            onSubmit={guardarEdicion}
            className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-slate-200 px-4 py-3 sm:px-5">
              <div>
                <h2 id="editar-factura-titulo" className="text-sm font-bold text-slate-900">
                  Editar factura
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Registro #{facturaEditando.id} · cargado {formatoFecha(facturaEditando.fechaCarga, true)}
                </p>
              </div>
              <button
                type="button"
                disabled={guardandoEdicion || subiendoJsonEdicion}
                onClick={cerrarEdicion}
                aria-label="Cerrar edición"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
              >
                <X size={19} />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
              <div className="mb-4 rounded-lg border border-teal-200 bg-teal-50 p-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <p className="flex items-center gap-2 text-xs font-bold text-teal-900">
                      <FileJson size={16} /> Actualizar desde JSON
                    </p>
                    <p className="mt-1 text-[11px] text-teal-800">
                      Sube un archivo o pega un JSON con una sola factura. Se conservan la foto y los campos que no estén incluidos.
                    </p>
                    {nombreJsonEdicion && (
                      <p className="mt-1 text-[10px] font-semibold text-teal-700">Archivo: {nombreJsonEdicion}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <label className={`inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-xs font-semibold ${modoJsonEdicion === "archivo" ? "bg-teal-700 text-white" : "border border-teal-300 bg-white text-teal-800"} ${guardandoEdicion || subiendoJsonEdicion ? "cursor-wait opacity-60" : "cursor-pointer hover:bg-teal-800 hover:text-white"}`}>
                      {subiendoJsonEdicion && modoJsonEdicion === "archivo" ? <RefreshCw size={15} className="animate-spin" /> : <Upload size={15} />}
                      Subir JSON
                      <input
                        type="file"
                        accept="application/json,.json"
                        disabled={guardandoEdicion || subiendoJsonEdicion}
                        onClick={() => setModoJsonEdicion("archivo")}
                        onChange={subirJsonEdicion}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={guardandoEdicion || subiendoJsonEdicion}
                      onClick={() => setModoJsonEdicion("pegar")}
                      className={`inline-flex h-9 items-center justify-center gap-2 rounded-md px-3 text-xs font-semibold disabled:opacity-60 ${modoJsonEdicion === "pegar" ? "bg-teal-700 text-white" : "border border-teal-300 bg-white text-teal-800 hover:bg-teal-100"}`}
                    >
                      <ClipboardPaste size={15} /> Pegar JSON
                    </button>
                  </div>
                </div>
                {modoJsonEdicion === "pegar" && (
                  <div className="mt-3 space-y-2 border-t border-teal-200 pt-3">
                    <textarea
                      rows={6}
                      value={contenidoJsonEdicion}
                      disabled={guardandoEdicion || subiendoJsonEdicion}
                      onChange={(event) => setContenidoJsonEdicion(event.target.value)}
                      placeholder={'Pega aquí el JSON, por ejemplo: {"numeroFactura":"001-001-0001","total":25.50}'}
                      className="w-full resize-y rounded-md border border-teal-300 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-100"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={!contenidoJsonEdicion.trim() || guardandoEdicion || subiendoJsonEdicion}
                        onClick={procesarJsonPegadoEdicion}
                        className="inline-flex h-9 items-center gap-2 rounded-md bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {subiendoJsonEdicion ? <RefreshCw size={15} className="animate-spin" /> : <FileJson size={15} />}
                        {subiendoJsonEdicion ? "Procesando..." : "Procesar JSON pegado"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Fecha de factura
                  <input
                    type="date"
                    value={edicion.fechaFactura}
                    onChange={(event) => actualizarCampoEdicion("fechaFactura", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Número de factura
                  <input
                    type="text"
                    maxLength={100}
                    value={edicion.numeroFactura}
                    onChange={(event) => actualizarCampoEdicion("numeroFactura", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700 sm:col-span-2">
                  Proveedor
                  <input
                    type="text"
                    maxLength={255}
                    value={edicion.proveedor}
                    onChange={(event) => actualizarCampoEdicion("proveedor", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700 sm:col-span-2">
                  RUC / Cédula
                  <input
                    type="text"
                    maxLength={30}
                    value={edicion.identificacionProveedor}
                    onChange={(event) => actualizarCampoEdicion("identificacionProveedor", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                {[
                  ["subtotal", "Subtotal"],
                  ["iva", "IVA"],
                  ["total", "Total"],
                ].map(([campo, label]) => (
                  <label key={campo} className="grid gap-1.5 text-xs font-semibold text-slate-700">
                    {label}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={edicion[campo]}
                      onChange={(event) => actualizarCampoEdicion(campo, event.target.value)}
                      disabled={guardandoEdicion}
                      className="h-10 rounded-md border border-slate-300 px-3 text-right text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                    />
                  </label>
                ))}
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Forma de pago
                  <input
                    type="text"
                    list="formas-pago-facturas"
                    maxLength={120}
                    value={edicion.formaPago}
                    onChange={(event) => actualizarCampoEdicion("formaPago", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Estado
                  <input
                    type="text"
                    list="estados-facturas"
                    maxLength={80}
                    value={edicion.estado}
                    onChange={(event) => actualizarCampoEdicion("estado", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Tipo
                  <input
                    type="text"
                    list="tipos-facturas"
                    maxLength={100}
                    value={edicion.tipo}
                    onChange={(event) => actualizarCampoEdicion("tipo", event.target.value)}
                    disabled={guardandoEdicion}
                    className="h-10 rounded-md border border-slate-300 px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Departamento
                  <select
                    value={edicion.departamento}
                    onChange={(event) => actualizarCampoEdicion("departamento", event.target.value)}
                    disabled={guardandoEdicion}
                    required
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  >
                    {catalogos.departamentos.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
                  Categoría
                  <select
                    value={edicion.categoria}
                    onChange={(event) => actualizarCampoEdicion("categoria", event.target.value)}
                    disabled={guardandoEdicion}
                    required
                    className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  >
                    <option value="">Selecciona una categoría</option>
                    {CATEGORIAS_FACTURA.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                <label className="grid gap-1.5 text-xs font-semibold text-slate-700 sm:col-span-2">
                  Observaciones
                  <textarea
                    rows={4}
                    maxLength={5000}
                    value={edicion.observaciones}
                    onChange={(event) => actualizarCampoEdicion("observaciones", event.target.value)}
                    disabled={guardandoEdicion}
                    className="resize-y rounded-md border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
                  />
                </label>
              </div>

              <datalist id="formas-pago-facturas">
                {catalogos.formasPago.map((value) => <option key={value} value={value} />)}
              </datalist>
              <datalist id="estados-facturas">
                {catalogos.estados.map((value) => <option key={value} value={value} />)}
              </datalist>
              <datalist id="tipos-facturas">
                {catalogos.tipos.map((value) => <option key={value} value={value} />)}
              </datalist>

              <div className="mt-4 flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <p>La foto se administra desde la tabla. El ID y la fecha de carga no se modifican.</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3 sm:px-5">
              <button
                type="button"
                disabled={guardandoEdicion || subiendoJsonEdicion}
                onClick={cerrarEdicion}
                className="h-9 rounded-md border border-slate-300 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={guardandoEdicion || subiendoJsonEdicion}
                className="inline-flex h-9 items-center gap-2 rounded-md bg-teal-700 px-4 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
              >
                {guardandoEdicion ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
                {guardandoEdicion ? "Guardando..." : "Guardar cambios"}
              </button>
            </div>
          </form>
        </div>
      )}

      {fotoVista && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={fotoVista.titulo}
          onClick={cerrarVistaFoto}
        >
          <div
            className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">{fotoVista.titulo}</h2>
                <p className="mt-0.5 text-[11px] text-slate-500">Gira y guarda la orientación, o usa el zoom para revisar detalles.</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1">
                <button type="button" disabled={guardandoRotacion} onClick={() => setRotacionFoto((actual) => actual - 90)} aria-label="Girar foto a la izquierda" title="Girar a la izquierda" className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-wait disabled:opacity-40">
                  <RotateCcw size={18} />
                </button>
                <button type="button" disabled={guardandoRotacion} onClick={() => setRotacionFoto((actual) => actual + 90)} aria-label="Girar foto a la derecha" title="Girar a la derecha" className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-wait disabled:opacity-40">
                  <RotateCw size={18} />
                </button>
                <button type="button" disabled={((rotacionFoto % 360) + 360) % 360 === 0 || guardandoRotacion} onClick={guardarRotacionFoto} title="Guardar orientación" className="inline-flex h-[34px] items-center gap-1.5 rounded-md bg-teal-700 px-2.5 text-xs font-bold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-40">
                  {guardandoRotacion ? <RefreshCw size={16} className="animate-spin" /> : <Save size={16} />}
                  {guardandoRotacion ? "Guardando..." : "Guardar giro"}
                </button>
                <span className="mx-1 h-6 w-px bg-slate-200" aria-hidden="true" />
                <button type="button" disabled={zoomFoto <= 0.5 || guardandoRotacion} onClick={() => cambiarZoomFoto(-0.25)} aria-label="Alejar foto" title="Alejar" className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">
                  <ZoomOut size={18} />
                </button>
                <button type="button" disabled={guardandoRotacion} onClick={() => setZoomFoto(1)} title="Restablecer zoom" className="min-w-14 rounded-md border border-slate-300 px-2 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40">
                  {Math.round(zoomFoto * 100)}%
                </button>
                <button type="button" disabled={zoomFoto >= 3 || guardandoRotacion} onClick={() => cambiarZoomFoto(0.25)} aria-label="Acercar foto" title="Acercar" className="rounded-md border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40">
                  <ZoomIn size={18} />
                </button>
                <button type="button" disabled={guardandoRotacion} onClick={cerrarVistaFoto} aria-label="Cerrar imagen" className="ml-1 rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40">
                  <X size={19} />
                </button>
              </div>
            </div>
            <div className={`flex min-h-0 flex-1 overflow-auto bg-slate-100 p-3 sm:p-5 ${zoomFoto > 1 ? "items-start justify-start" : "items-center justify-center"}`}>
              <img
                src={fotoVista.url}
                alt={fotoVista.titulo}
                onDoubleClick={() => setZoomFoto((actual) => actual === 1 ? 2 : 1)}
                style={{ zoom: zoomFoto, transform: `rotate(${rotacionFoto}deg)` }}
                className={`max-h-[calc(94vh-100px)] max-w-full rounded-md object-contain shadow-sm ${zoomFoto === 1 ? "cursor-zoom-in" : "cursor-zoom-out"}`}
              />
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { API_URL } from "../../../config";
import { api } from "../../api/client";
import CollaboratorSearchInput from "../../components/CollaboratorSearchInput";
import { Link } from "react-router-dom";
import { jwtDecode } from "jwt-decode";
import * as XLSX from "xlsx";
import {
  AlertTriangle,
  ArrowRightLeft,
  Eye,
  FileText,
  FileSpreadsheet,
  Pencil,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Trash,
  Upload,
  X,
} from "lucide-react";
import Swal from "sweetalert2";

const STORAGE_KEY = "ventas_auditoria_filtros";

const getHoyLocal = () => new Date().toLocaleDateString("en-CA");

const TABLE_COLUMNS = [
  "ID Venta",
  "Contrato",
  "Fecha",
  "Fecha PDF",
  "Cedula",
  "Cliente",
  "Cliente PDF",
  "Similitud Cliente",
  "Agencia",
  "Vendedor",
  "Origen",
  "Dispositivo",
  "Modelo",
  "Codigo / IMEI PDF",
  "Precio Carga",
  "Precio Vendedor",
  "Costo",
  "Margen",
  "REPORTE UPH",
  "Diferencia",
  "Precio Unitario",
  "Forma Pago",
  "Entrada",
  "ENTRADA UPH",
  "Alcance",
  "Estado",
  "Observacion",
  "Observacion Detalle",
  "Comentario Auditoria",
  "Observacion Error",
];

const CAJA_EXPORT_COLUMNS = [
  "#",
  "Fecha",
  "Cliente venta",
  "Modelo",
  "Forma pago",
  "Valor venta",
  "Resultado",
  "Agencia caja",
  "Cliente caja",
  "Valor caja",
  "Diferencia",
  "Coincidencia",
  "Observacion",
];

const obtenerFiltrosGuardados = () => {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch (error) {
    console.error("Error leyendo filtros guardados:", error);
    return {};
  }
};

const toNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const toMoney = (value) => {
  if (value === null || value === undefined || value === "") return "";
  const number = Number(value);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : "";
};

const normalizarBusqueda = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const normalizarDecimalInput = (value) => String(value ?? "").replace(",", ".");

const esDecimalEditable = (value) => /^\d*\.?\d{0,2}$/.test(value);

const getModeloLabel = (modelo) =>
  modelo.dispositivoMarca?.marca?.nombre
    ? `${modelo.dispositivoMarca.marca.nombre} ${modelo.nombre}`
    : modelo.nombre;

const ordenarModelosActivos = (items) =>
  (Array.isArray(items) ? items : [])
    .filter((modelo) => modelo.activo === true)
    .sort((a, b) =>
      getModeloLabel(a).localeCompare(getModeloLabel(b), "es", {
        sensitivity: "base",
        numeric: true,
      }),
    );

const getVendedorDetalle = (usuario) => {
  const detalle = usuario.cargoComision || usuario.cargo || usuario.rol;
  return typeof detalle === "object" ? detalle?.nombre || "" : detalle || "";
};

const getModeloDetalle = (modelo) =>
  modelo.dispositivoMarca?.dispositivo?.nombre || "";

const getFilaEditableId = (fila) =>
  fila.detalleVentaId ? String(fila.detalleVentaId) : "";

const getPrecioVendedorClass = (precioVendedorValue, precioVentaValue) => {
  const precioVenta = Number(precioVentaValue);
  const precioVendedor = Number(precioVendedorValue);

  if (!Number.isFinite(precioVenta) || !Number.isFinite(precioVendedor)) {
    return "";
  }

  if (precioVendedor > precioVenta) return " text-green-600 font-bold";
  if (precioVendedor < precioVenta) return " text-red-600 font-bold";
  return " text-gray-700 font-semibold";
};

const getEstadoBadge = (estado) =>
  estado === "Activo"
    ? "bg-green-100 text-green-700 border-green-200"
    : estado === "Sin venta"
      ? "bg-slate-100 text-slate-700 border-slate-200"
      : "bg-red-100 text-red-700 border-red-200";

const getEstadoCajaBadge = (estado) => {
  const estilos = {
    COINCIDE_CAJA: "border-green-200 bg-green-50 text-green-700",
    MONTO_DIFERENTE_CAJA: "border-amber-200 bg-amber-50 text-amber-800",
    REVISAR_EN_BANCOS: "border-blue-200 bg-blue-50 text-blue-800",
    REVISAR_EN_TRANSFERENCIAS:
      "border-violet-200 bg-violet-50 text-violet-800",
    COINCIDENCIA_AMBIGUA_CAJA: "border-orange-200 bg-orange-50 text-orange-800",
    NO_EN_CAJA: "border-red-200 bg-red-50 text-red-700",
  };

  return estilos[estado] || "border-gray-200 bg-gray-50 text-gray-700";
};

const formatearDinero = (value) =>
  value === null || value === undefined || value === ""
    ? "-"
    : new Intl.NumberFormat("es-EC", {
        style: "currency",
        currency: "USD",
      }).format(Number(value) || 0);

const mapResultadoCajaExport = (resultado, index) => ({
  "#": index + 1,
  Fecha: resultado.fecha || "",
  "Cliente venta": resultado.clienteVenta || "",
  Modelo: resultado.modelo || "",
  "Forma pago": resultado.formaPagoVenta || "",
  "Valor venta": toMoney(resultado.montoVenta),
  Resultado: String(resultado.estado || "").replaceAll("_", " "),
  "Agencia caja": resultado.agenciaCaja || "",
  "Cliente caja": resultado.clienteCaja || "",
  "Valor caja": toMoney(resultado.montoCaja),
  Diferencia: toMoney(resultado.diferencia),
  Coincidencia: [
    resultado.tipoCoincidencia || "",
    resultado.similitudCliente !== null &&
    resultado.similitudCliente !== undefined
      ? `${resultado.similitudCliente}%`
      : "",
  ]
    .filter(Boolean)
    .join(" - "),
  Observacion: resultado.observacion || "",
});

const getResumenCajaExport = (resumen = {}) => [
  ["Ventas contado", resumen.totalVentasContado || 0],
  ["Coinciden en caja", resumen.coincidenCaja || 0],
  ["Sin registro", resumen.sinRegistroCaja || 0],
  ["Revisar bancos", resumen.revisarBancos || 0],
  ["Revisar transferencias", resumen.revisarTransferencias || 0],
  ["Monto diferente", resumen.montoDiferente || 0],
  ["Ambiguas", resumen.ambiguas || 0],
  ["Total ventas", toMoney(resumen.totalVenta)],
  ["Total caja coincidente", toMoney(resumen.totalCajaCoincidente)],
  ["Diferencia", toMoney(resumen.diferencia)],
];

const escaparHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const obtenerNombreSeleccionado = (items, id) =>
  items.find((item) => String(item.id) === String(id))?.nombre || "Todos";

const formatearDiferenciaPrecio = (value) => {
  const diferencia = Number(value);
  if (!Number.isFinite(diferencia) || diferencia === 0) return "-";
  return Number(Math.abs(diferencia).toFixed(2));
};

const getValorColumnaReporte = (fila, columna) =>
  columna === "Diferencia"
    ? formatearDiferenciaPrecio(fila[columna])
    : fila[columna] ?? "";

const esFilaConIncidencia = (fila) => {
  const observacion = String(fila["Observacion Error"] || "").trim().toUpperCase();
  const diferencia = toNumber(fila.Diferencia);

  return Boolean(
    (observacion && observacion !== "OK") || Math.abs(diferencia) >= 0.01,
  );
};

const agregarObservacionDiferenciaPrecio = ({
  observacionError,
  diferencia,
  precioVenta,
  precioVendedor,
}) => {
  const diferenciaNumerica = Number(diferencia);
  const observacionActual = String(observacionError || "").trim();

  if (!Number.isFinite(diferenciaNumerica) || Math.abs(diferenciaNumerica) < 0.01) {
    return observacionActual;
  }

  if (
    observacionActual
      .toUpperCase()
      .includes("DIFERENCIA_PRECIO_CARGA_VENDEDOR")
  ) {
    return observacionActual;
  }

  const observacionDiferencia = `DIFERENCIA_PRECIO_CARGA_VENDEDOR CARGA:${precioVenta} VENDEDOR:${precioVendedor} DIFERENCIA:${diferenciaNumerica}`;

  return !observacionActual || observacionActual.toUpperCase() === "OK"
    ? observacionDiferencia
    : `${observacionActual}; ${observacionDiferencia}`;
};

const coincideBusquedaCliente = (fila, busqueda) => {
  const termino = normalizarBusqueda(busqueda);
  if (!termino) return true;

  return ["Cliente", "Cliente PDF", "Cedula"].some((key) =>
    normalizarBusqueda(fila[key]).includes(termino),
  );
};

const mapVentaAuditoria = (
  venta,
  { auditoriaId = null, auditoriaResultadoIndex = null } = {},
) => {
  const precioVenta = toMoney(venta.precioVenta);
  const precioVendedor = toMoney(venta.precioVendedor);
  const diferencia =
    precioVenta !== "" || precioVendedor !== ""
      ? Number((toNumber(precioVenta) - toNumber(precioVendedor)).toFixed(2))
      : "";
  const observacionError = agregarObservacionDiferenciaPrecio({
    observacionError: venta.observacionError,
    diferencia,
    precioVenta,
    precioVendedor,
  });

  return {
    id: venta.id,
    usuarioAgenciaId: venta.usuarioAgenciaId ?? null,
    usuarioId: venta.usuarioId ?? null,
    agenciaId: venta.agenciaId ?? null,
    detalleVentaId: venta.detalleVentaId,
    auditoriaId,
    auditoriaResultadoIndex,
    "ID Venta": venta.id ?? "",
    Contrato: venta.contrato ?? "",
    modeloId: venta.modeloId ?? "",
    Fecha: venta.fecha ?? "",
    "Fecha PDF": venta.fechaPdf ?? "",
    Cedula: venta.cedula ?? "",
    Cliente: venta.nombre ?? "",
    "Cliente PDF": venta.clientePdf ?? "",
    "Similitud Cliente":
      venta.similitudCliente !== undefined && venta.similitudCliente !== null
        ? `${venta.similitudCliente}%`
        : "",
    Agencia: venta.local ?? "",
    Vendedor: venta.vendedor ?? "",
    Origen: venta.origen ?? "",
    Observacion: venta.observaciones ?? "",
    "Observacion Detalle": venta.observacionDetalle ?? "",
    "Comentario Auditoria": venta.comentarioAuditoria ?? "",
    Dispositivo: `${venta.tipo ?? ""}`.toUpperCase(),
    Modelo: `${venta.marca ?? ""} ${venta.modelo ?? ""}`.toUpperCase(),
    "Codigo / IMEI PDF": venta.referenciaPdf ?? "",
    "Precio Carga": precioVenta,
    "Precio Vendedor": precioVendedor,
    Costo: toMoney(venta.costo),
    Margen: toMoney(venta.margen),
    "REPORTE UPH": toMoney(venta.precioVendedorPdf),
    Diferencia: diferencia,
    "Precio Unitario":
      venta.precioVendedor != null
        ? Number((venta.precioVendedor / 1.15).toFixed(2))
        : "",
    "Forma Pago": venta.formaPago ?? "",
    Entrada: venta.entrada ?? "",
    "ENTRADA UPH": toMoney(venta.entradaPdf),
    Alcance: venta.alcance ?? "",
    Estado: venta.id ? (venta.activo ? "Activo" : "Desactivada") : "Sin venta",
    "Observacion Error": observacionError,
  };
};

const getComentarioAuditoriaKey = (fila) => {
  if (fila.id) return `venta:${fila.id}`;

  const auditoriaId = Number(fila.auditoriaId);
  const resultadoIndex = Number(fila.auditoriaResultadoIndex);

  return Number.isInteger(auditoriaId) &&
    auditoriaId > 0 &&
    Number.isInteger(resultadoIndex) &&
    resultadoIndex >= 0
    ? `auditoria:${auditoriaId}:resultado:${resultadoIndex}`
    : "";
};

export default function VentasAuditoria() {
  const filtrosGuardados = obtenerFiltrosGuardados();
  const hoyLocal = getHoyLocal();

  const [filas, setFilas] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fechaInicio, setFechaInicio] = useState(
    filtrosGuardados.fechaInicio || hoyLocal,
  );
  const [fechaFin, setFechaFin] = useState(filtrosGuardados.fechaFin || hoyLocal);
  const [error, setError] = useState("");
  const [usuarioInfo, setUsuarioInfo] = useState(null);
  const [agencias, setAgencias] = useState([]);
  const [agenciaId, setAgenciaId] = useState(filtrosGuardados.agenciaId || "");
  const [usuarios, setUsuarios] = useState([]);
  const [vendedorId, setVendedorId] = useState(
    filtrosGuardados.vendedorId || "",
  );
  const [vendedorBusqueda, setVendedorBusqueda] = useState("");
  const [vendedorSelectorOpen, setVendedorSelectorOpen] = useState(false);
  const [modelos, setModelos] = useState([]);
  const [modeloId, setModeloId] = useState(filtrosGuardados.modeloId || "");
  const [modeloBusqueda, setModeloBusqueda] = useState("");
  const [modeloSelectorOpen, setModeloSelectorOpen] = useState(false);
  const [origenes, setOrigenes] = useState([]);
  const [origenId, setOrigenId] = useState(filtrosGuardados.origenId || "");
  const [dispositivos, setDispositivos] = useState([]);
  const [dispositivoId, setDispositivoId] = useState(
    filtrosGuardados.dispositivoId || "",
  );
  const [cierreCaja, setCierreCaja] = useState(
    filtrosGuardados.cierreCaja || "",
  );
  const [estado, setEstado] = useState(filtrosGuardados.estado || "");
  const [modoPdfActivo, setModoPdfActivo] = useState(false);
  const [pdfTipo, setPdfTipo] = useState("TV");
  const [pdfFiles, setPdfFiles] = useState([]);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfResumen, setPdfResumen] = useState(null);
  const [auditoriaPrecargada, setAuditoriaPrecargada] = useState(null);
  const [fuenteResultados, setFuenteResultados] = useState("normal");
  const pdfInputRef = useRef(null);
  const [vistaResultados, setVistaResultados] = useState("todos");
  const [busquedaCliente, setBusquedaCliente] = useState("");
  const [filaEditandoId, setFilaEditandoId] = useState("");
  const [edicionFila, setEdicionFila] = useState({});
  const [guardandoFilaId, setGuardandoFilaId] = useState("");
  const [relacionesUsuarioAgencia, setRelacionesUsuarioAgencia] = useState([]);
  const [ventaRelacionId, setVentaRelacionId] = useState("");
  const [nuevaRelacionId, setNuevaRelacionId] = useState("");
  const [guardandoRelacion, setGuardandoRelacion] = useState(false);
  const [modalRelacionAbierto, setModalRelacionAbierto] = useState(false);

  useEffect(() => {
    const vendedorSeleccionado = usuarios.find(
      (usuario) => String(usuario.id) === String(vendedorId),
    );
    if (vendedorSeleccionado) {
      setVendedorBusqueda(vendedorSeleccionado.nombre || "");
    }
  }, [usuarios, vendedorId]);

  useEffect(() => {
    const modeloSeleccionado = modelos.find(
      (modelo) => String(modelo.id) === String(modeloId),
    );
    if (modeloSeleccionado) {
      setModeloBusqueda(getModeloLabel(modeloSeleccionado));
    }
  }, [modelos, modeloId]);

  const [comentariosEditados, setComentariosEditados] = useState({});
  const [comentariosGuardando, setComentariosGuardando] = useState({});
  const [auditoriaCaja, setAuditoriaCaja] = useState(null);
  const [auditoriaCajaLoading, setAuditoriaCajaLoading] = useState(false);
  const [auditoriaCajaError, setAuditoriaCajaError] = useState("");

  const filasFiltradasPorCliente = useMemo(
    () => filas.filter((fila) => coincideBusquedaCliente(fila, busquedaCliente)),
    [filas, busquedaCliente],
  );

  const filasVisibles = useMemo(
    () =>
      vistaResultados === "errores"
        ? filasFiltradasPorCliente.filter(esFilaConIncidencia)
        : filasFiltradasPorCliente,
    [filasFiltradasPorCliente, vistaResultados],
  );

  const ventasParaRelacion = useMemo(() => {
    const ventasUnicas = new Map();
    filas.forEach((fila) => {
      if (fila.id && !ventasUnicas.has(String(fila.id))) {
        ventasUnicas.set(String(fila.id), fila);
      }
    });
    return [...ventasUnicas.values()].sort((a, b) => Number(b.id) - Number(a.id));
  }, [filas]);

  useEffect(() => {
    const ventaSeleccionada = ventasParaRelacion.find(
      (fila) => String(fila.id) === String(ventaRelacionId),
    );
    setNuevaRelacionId(
      ventaSeleccionada?.usuarioAgenciaId
        ? String(ventaSeleccionada.usuarioAgenciaId)
        : "",
    );
  }, [ventaRelacionId, ventasParaRelacion]);

  const resumen = useMemo(() => {
    const totalVenta = filasVisibles.reduce(
      (acc, fila) => acc + toNumber(fila["Precio Vendedor"]),
      0,
    );
    const totalMargen = filasVisibles.reduce(
      (acc, fila) => acc + toNumber(fila.Margen),
      0,
    );
    const totalPrecioUnitario = filasVisibles.reduce(
      (acc, fila) => acc + toNumber(fila["Precio Unitario"]),
      0,
    );
    const diferenciasResumen = filasVisibles.reduce(
      (acc, fila) => {
        const diferencia = toNumber(fila.Diferencia);

        acc.total += Math.abs(diferencia);
        if (diferencia > 0) acc.enContra += Math.abs(diferencia);
        if (diferencia < 0) acc.aFavor += Math.abs(diferencia);

        return acc;
      },
      { total: 0, aFavor: 0, enContra: 0 },
    );
    const activas = filasVisibles.filter(
      (fila) => fila.Estado === "Activo",
    ).length;

    return {
      registros: filasVisibles.length,
      activas,
      desactivadas: filasVisibles.length - activas,
      totalVenta: Number(totalVenta.toFixed(2)),
      totalMargen: Number(totalMargen.toFixed(2)),
      totalPrecioUnitario: Number(totalPrecioUnitario.toFixed(2)),
      diferencias: Number(diferenciasResumen.total.toFixed(2)),
      aFavor: Number(diferenciasResumen.aFavor.toFixed(2)),
      enContra: Number(diferenciasResumen.enContra.toFixed(2)),
    };
  }, [filasVisibles]);

  const cargarUsuarios = async () => {
    try {
      const res = await axios.get(`${API_URL}/usuarios`, {
        params: { rol: "Vendedor" },
      });
      setUsuarios(res.data || []);
    } catch (error) {
      console.error("Error cargando usuarios:", error);
      setUsuarios([]);
    }
  };

  const cargarRelacionesUsuarioAgencia = async () => {
    try {
      const { data } = await api.get("/auditoria/ventas/usuario-agencias");
      setRelacionesUsuarioAgencia(data.relaciones || []);
    } catch (error) {
      console.error("Error cargando relaciones usuario-agencia:", error);
      setRelacionesUsuarioAgencia([]);
    }
  };

  const cargarAgencias = async () => {
    try {
      const res = await axios.get(`${API_URL}/agencias`);
      setAgencias(res.data || []);
    } catch (error) {
      console.error("Error cargando agencias:", error);
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudieron cargar las agencias.",
      });
      setAgencias([]);
    }
  };

  const cargarCatalogosFiltros = async () => {
    try {
      const [modelosRes, origenesRes, dispositivosRes] = await Promise.all([
        axios.get(`${API_URL}/modelos/activos`),
        axios.get(`${API_URL}/origen`),
        axios.get(`${API_URL}/dispositivos`),
      ]);

      setModelos(ordenarModelosActivos(modelosRes.data));
      setOrigenes(origenesRes.data || []);
      setDispositivos(dispositivosRes.data || []);
    } catch (error) {
      console.error("Error cargando catalogos de filtros:", error);
      setModelos([]);
      setOrigenes([]);
      setDispositivos([]);
    }
  };

  useEffect(() => {
    cargarAgencias();
    cargarUsuarios();
    cargarCatalogosFiltros();
    cargarRelacionesUsuarioAgencia();
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const decoded = jwtDecode(token);
        setUsuarioInfo(decoded.usuario);
      } catch (error) {
        console.error("Error decodificando token:", error);
      }
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        fechaInicio,
        fechaFin,
        agenciaId,
        vendedorId,
        modeloId,
        cierreCaja,
        origenId,
        dispositivoId,
        estado,
      }),
    );
  }, [
    fechaInicio,
    fechaFin,
    agenciaId,
    vendedorId,
    modeloId,
    cierreCaja,
    origenId,
    dispositivoId,
    estado,
  ]);

  const obtenerAuditoriaPrecargada = useCallback(async () => {
    if (!modoPdfActivo || !fechaInicio || !fechaFin) return null;

    try {
      const { data } = await axios.get(
        `${API_URL}/auditoria/ventas/auditorias-pdf/precargada`,
        {
          params: {
            tipo: pdfTipo,
            fechaInicio,
            fechaFin,
          },
        },
      );

      return data.ok ? data.auditoria : null;
    } catch (error) {
      console.error("Error cargando auditoria PDF precargada:", error);
      return null;
    }
  }, [fechaFin, fechaInicio, modoPdfActivo, pdfTipo]);

  const cargarAuditoriaCaja = useCallback(
    async ({ notificar = false } = {}) => {
      if (!fechaInicio || !fechaFin || fechaInicio > fechaFin) return null;

      setAuditoriaCajaLoading(true);
      setAuditoriaCajaError("");

      try {
        const params = {
          fechaInicio,
          fechaFin,
          ...(agenciaId && agenciaId !== "todas" ? { agenciaId } : {}),
          ...(vendedorId && vendedorId !== "todos" ? { vendedorId } : {}),
          ...(modeloId && modeloId !== "todos" ? { modeloId } : {}),
          ...(origenId && origenId !== "todos" ? { origenId } : {}),
          ...(dispositivoId && dispositivoId !== "todos"
            ? { dispositivoId }
            : {}),
          ...(estado && estado !== "todos" ? { estado } : {}),
        };
        const { data } = await api.get("/auditoria/ventas/control-caja", {
          params,
        });

        setAuditoriaCaja(data);
        if (notificar) {
          Swal.fire(
            "Control actualizado",
            `Coinciden: ${data.resumen?.coincidenCaja || 0} | Sin caja: ${data.resumen?.sinRegistroCaja || 0} | Revisar bancos: ${data.resumen?.revisarBancos || 0} | Revisar transferencias: ${data.resumen?.revisarTransferencias || 0}`,
            "success",
          );
        }
        return data;
      } catch (error) {
        const mensaje =
          error.response?.data?.message ||
          "No se pudo auditar las ventas al contado contra caja.";
        setAuditoriaCaja(null);
        setAuditoriaCajaError(mensaje);
        if (notificar) Swal.fire("Error", mensaje, "error");
        return null;
      } finally {
        setAuditoriaCajaLoading(false);
      }
    }, [
      agenciaId,
      dispositivoId,
      estado,
      fechaFin,
      fechaInicio,
      modeloId,
      origenId,
      vendedorId,
    ],
  );

  const fetchData = useCallback(async () => {
    if (fechaInicio && fechaFin && fechaInicio > fechaFin) {
      setError("La fecha de inicio no puede ser mayor que la fecha de fin");
      return;
    }

    setError("");
    setLoading(true);
    setAuditoriaPrecargada(null);

    try {
      const params = new URLSearchParams({
        fechaInicio,
        fechaFin,
      });

      if (agenciaId && agenciaId !== "todas") params.append("agenciaId", agenciaId);
      if (vendedorId && vendedorId !== "todos") params.append("vendedorId", vendedorId);
      if (modeloId && modeloId !== "todos") params.append("modeloId", modeloId);
      if (cierreCaja && cierreCaja !== "todos") params.append("cierreCaja", cierreCaja);
      if (origenId && origenId !== "todos") params.append("origenId", origenId);
      if (dispositivoId && dispositivoId !== "todos") {
        params.append("dispositivoId", dispositivoId);
      }
      if (estado && estado !== "todos") params.append("estado", estado);

      const url = `${API_URL}/auditoria/ventas?${params.toString()}`;
      const [{ data }, precarga] = await Promise.all([
        axios.get(url),
        modoPdfActivo
          ? obtenerAuditoriaPrecargada()
          : Promise.resolve(null),
      ]);

      if (!data.ok) return;

      const resultado = (data.ventas || []).map((venta) =>
        mapVentaAuditoria(venta),
      );

      setFilas(resultado);
      setFuenteResultados("normal");
      setAuditoriaPrecargada(modoPdfActivo ? precarga : null);
      setPdfResumen(null);
      setVistaResultados("todos");
      setFilaEditandoId("");
      setEdicionFila({});
      setComentariosEditados({});
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  }, [
    agenciaId,
    cierreCaja,
    dispositivoId,
    estado,
    fechaFin,
    fechaInicio,
    modeloId,
    modoPdfActivo,
    obtenerAuditoriaPrecargada,
    origenId,
    vendedorId,
  ]);

  const limpiarFiltros = () => {
    const hoy = getHoyLocal();

    setFechaInicio(hoy);
    setFechaFin(hoy);
    setAgenciaId("");
    setVendedorId("");
    setVendedorBusqueda("");
    setVendedorSelectorOpen(false);
    setModeloId("");
    setModeloBusqueda("");
    setModeloSelectorOpen(false);
    setCierreCaja("");
    setOrigenId("");
    setDispositivoId("");
    setEstado("");
    setBusquedaCliente("");
    setVistaResultados("todos");
    setPdfResumen(null);
    setAuditoriaPrecargada(null);
    setFuenteResultados("normal");
    setFilaEditandoId("");
    setEdicionFila({});
  };

  const actualizarDatos = async () => {
    if (!fechaInicio || !fechaFin || fechaInicio > fechaFin) return;
    await Promise.all([fetchData(), cargarAuditoriaCaja()]);
  };

  const cambiarRelacionVenta = async () => {
    const ventaSeleccionada = ventasParaRelacion.find(
      (fila) => String(fila.id) === String(ventaRelacionId),
    );
    const relacionSeleccionada = relacionesUsuarioAgencia.find(
      (relacion) => String(relacion.id) === String(nuevaRelacionId),
    );
    if (!ventaSeleccionada || !relacionSeleccionada) {
      Swal.fire("Datos incompletos", "Seleccione una venta y una relación de destino.", "warning");
      return;
    }
    if (String(ventaSeleccionada.usuarioAgenciaId) === String(nuevaRelacionId)) {
      Swal.fire("Sin cambios", "La venta ya pertenece a esa relación de usuario y agencia.", "info");
      return;
    }

    const confirmacion = await Swal.fire({
      icon: "warning",
      title: `Cambiar la venta #${ventaSeleccionada.id}`,
      html: `Se asignará a <strong>${relacionSeleccionada.usuario?.nombre || "Sin usuario"}</strong> en <strong>${relacionSeleccionada.agencia?.nombre || "Sin agencia"}</strong>.`,
      showCancelButton: true,
      confirmButtonText: "Cambiar relación",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#2563eb",
    });
    if (!confirmacion.isConfirmed) return;

    setGuardandoRelacion(true);
    try {
      const { data } = await api.patch(
        `/auditoria/ventas/${ventaSeleccionada.id}/usuario-agencia`,
        { usuarioAgenciaId: Number(nuevaRelacionId) },
      );
      setFilas((actuales) => actuales.map((fila) => (
        String(fila.id) === String(ventaSeleccionada.id)
          ? {
              ...fila,
              usuarioAgenciaId: data.venta.usuarioAgenciaId,
              usuarioId: data.venta.usuarioId,
              agenciaId: data.venta.agenciaId,
              Vendedor: data.venta.vendedor,
              Agencia: data.venta.agencia,
            }
          : fila
      )));
      setModalRelacionAbierto(false);
      Swal.fire("Venta actualizada", "Se cambió el vendedor y la agencia de la venta.", "success");
    } catch (error) {
      Swal.fire(
        "No se pudo actualizar",
        error.response?.data?.message || "No se pudo cambiar la relación de la venta.",
        "error",
      );
    } finally {
      setGuardandoRelacion(false);
    }
  };

  useEffect(() => {
    if (fechaInicio && fechaFin && usuarioInfo?.id) {
      fetchData();
    }
  }, [fechaFin, fechaInicio, fetchData, usuarioInfo?.id]);

  useEffect(() => {
    if (fechaInicio && fechaFin && usuarioInfo?.id) {
      cargarAuditoriaCaja();
    }
  }, [cargarAuditoriaCaja, fechaFin, fechaInicio, usuarioInfo?.id]);

  const cambiarModoAuditoriaPdf = () => {
    setModoPdfActivo((activo) => !activo);
    setPdfFiles([]);
    setPdfResumen(null);
    setAuditoriaPrecargada(null);
    setFuenteResultados("normal");
    setVistaResultados("todos");
    if (pdfInputRef.current) pdfInputRef.current.value = "";
  };

  const handlePdfFiles = (event) => {
    setPdfFiles(Array.from(event.target.files || []));
    setPdfResumen(null);
  };

  const auditarPdfs = async (event) => {
    event?.preventDefault();

    if (!modoPdfActivo) {
      return Swal.fire(
        "Auditoria PDF desactivada",
        "Activa el modo de auditoria PDF antes de procesar archivos.",
        "warning",
      );
    }

    if (!pdfFiles.length && !auditoriaPrecargada) {
      return Swal.fire("Atencion", "Selecciona al menos un PDF", "warning");
    }

    const filtrosAuditoria = {
      agenciaId: agenciaId || "",
      vendedorId: vendedorId || "",
      modeloId: modeloId || "",
      cierreCaja: cierreCaja || "",
      origenId: origenId || "",
      dispositivoId: dispositivoId || "",
      estado: estado || "",
    };

    try {
      setPdfLoading(true);
      let response;

      if (pdfFiles.length) {
        const formData = new FormData();
        formData.append("tipo", pdfTipo);
        formData.append("fechaInicio", fechaInicio || "");
        formData.append("fechaFin", fechaFin || "");
        Object.entries(filtrosAuditoria).forEach(([key, value]) => {
          formData.append(key, value);
        });
        pdfFiles.forEach((file) => formData.append("pdfs", file));

        response = await axios.post(
          `${API_URL}/auditoria/ventas/importar-pdf`,
          formData,
          {
            headers: {
              "Content-Type": "multipart/form-data",
            },
          },
        );
      } else {
        response = auditoriaPrecargada.fuenteControlFinanciero
          ? await axios.post(
              `${API_URL}/auditoria/ventas/auditorias-pdf/reauditar-control-financiero`,
              {
                ...filtrosAuditoria,
                tipo: pdfTipo,
                fechaInicio,
                fechaFin,
              },
            )
          : await axios.post(
              `${API_URL}/auditoria/ventas/auditorias-pdf/${auditoriaPrecargada.id}/auditar`,
              filtrosAuditoria,
            );
      }

      const { data } = response;

      if (!data.ok) return;

      const precargaActualizada = await obtenerAuditoriaPrecargada();
      const auditoriaId =
        data.auditoriaId || precargaActualizada?.id || auditoriaPrecargada?.id || null;

      setFilas(
        (data.ventas || []).map((venta, auditoriaResultadoIndex) =>
          mapVentaAuditoria(venta, {
            auditoriaId,
            auditoriaResultadoIndex,
          }),
        ),
      );
      setFuenteResultados("pdf");
      setPdfResumen(data.resumen || null);
      setComentariosEditados({});
      setVistaResultados(data.resumen?.erroresDetectados > 0 ? "errores" : "todos");
      setFilaEditandoId("");
      setEdicionFila({});
      setPdfFiles([]);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
      setAuditoriaPrecargada(precargaActualizada);
      await cargarAuditoriaCaja();

      Swal.fire(
        "Listo",
        `PDF: ${data.resumen?.dispositivosCreditoPdf ?? 0} | RVE credito: ${data.resumen?.dispositivosCreditoRve ?? 0} | Diferencia: ${data.resumen?.diferenciaCredito ?? 0}`,
        "success",
      );
    } catch (error) {
      Swal.fire(
        "Error",
        error.response?.data?.message || "No se pudieron auditar los PDFs",
        "error",
      );
    } finally {
      setPdfLoading(false);
    }
  };

  const reauditarPrecargaYCaja = async () => {
    if (modoPdfActivo && auditoriaPrecargada && !pdfFiles.length) {
      await auditarPdfs();
      return;
    }

    await cargarAuditoriaCaja({ notificar: true });
  };

  const generarReportePdf = () => {
    if (!filasVisibles.length) {
      Swal.fire({
        icon: "info",
        title: "Sin datos",
        text: "No hay ventas para generar el reporte con la vista seleccionada.",
      });
      return;
    }

    const filtros = [
      ["Fecha inicio", fechaInicio || "Todas"],
      ["Fecha fin", fechaFin || "Todas"],
      ["Agencia", obtenerNombreSeleccionado(agencias, agenciaId)],
      ["Vendedor", obtenerNombreSeleccionado(usuarios, vendedorId)],
      ["Modelo", obtenerNombreSeleccionado(modelos, modeloId)],
      ["Cierre de caja", cierreCaja || "Todos"],
      ["Origen", obtenerNombreSeleccionado(origenes, origenId)],
      ["Dispositivo", obtenerNombreSeleccionado(dispositivos, dispositivoId)],
      ["Cliente / Cedula", busquedaCliente.trim() || "Todos"],
      [
        "Estado",
        estado === "activo"
          ? "Activo"
          : estado === "desactivada"
            ? "Desactivada"
            : "Todos",
      ],
    ];

    const filasHtml = filasVisibles
      .map(
        (fila, index) => `
          <tr>
            <td>${index + 1}</td>
            ${TABLE_COLUMNS.map(
              (columna) =>
                `<td>${escaparHtml(getValorColumnaReporte(fila, columna))}</td>`,
            ).join("")}
          </tr>
        `,
      )
      .join("");

    const filtrosHtml = filtros
      .map(
        ([label, value]) =>
          `<div><strong>${escaparHtml(label)}:</strong> ${escaparHtml(value)}</div>`,
      )
      .join("");

    const resultadosCaja = auditoriaCaja?.resultados || [];
    const filasCajaExport = resultadosCaja.map(mapResultadoCajaExport);
    const resumenCajaHtml = getResumenCajaExport(auditoriaCaja?.resumen)
      .map(
        ([label, value]) =>
          `<div><strong>${escaparHtml(label)}:</strong> ${escaparHtml(
            label.includes("Total") || label === "Diferencia"
              ? formatearDinero(value)
              : value,
          )}</div>`,
      )
      .join("");
    const filasCajaHtml = filasCajaExport.length
      ? filasCajaExport
          .map(
            (fila) => `
              <tr>
                ${CAJA_EXPORT_COLUMNS.map(
                  (columna) =>
                    `<td>${escaparHtml(
                      ["Valor venta", "Valor caja", "Diferencia"].includes(
                        columna,
                      )
                        ? formatearDinero(fila[columna])
                        : fila[columna],
                    )}</td>`,
                ).join("")}
              </tr>
            `,
          )
          .join("")
      : `<tr><td colspan="${CAJA_EXPORT_COLUMNS.length}">No existen ventas al contado para los filtros seleccionados.</td></tr>`;

    const ventana = window.open("", "_blank");
    if (!ventana) {
      Swal.fire({
        icon: "error",
        title: "Ventana bloqueada",
        text: "Permite ventanas emergentes para generar el PDF.",
      });
      return;
    }

    ventana.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Reporte Ventas Auditoria</title>
          <style>
            @page { size: A4 landscape; margin: 10mm; }
            body { font-family: Arial, sans-serif; color: #111827; margin: 0; }
            h1 { font-size: 18px; margin: 0 0 6px; }
            .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 16px; font-size: 10px; margin: 10px 0 12px; }
            .summary { font-size: 11px; margin-bottom: 8px; }
            table { width: 100%; border-collapse: collapse; font-size: 8px; }
            th { background: #1f2937; color: white; }
            th, td { border: 1px solid #d1d5db; padding: 4px; text-align: left; vertical-align: top; }
            tr:nth-child(even) td { background: #f9fafb; }
            .caja-section { page-break-before: always; }
            .caja-section h2 { font-size: 16px; margin: 0 0 6px; }
            .caja-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 16px; font-size: 10px; margin: 10px 0 12px; }
          </style>
        </head>
        <body>
          <h1>Reporte Ventas Auditoria</h1>
          <div class="summary">
            Total de registros: ${filasVisibles.length} |
            Margen total: $${resumen.totalMargen.toFixed(2)} |
            Precio unitario total: $${resumen.totalPrecioUnitario.toFixed(2)} |
            Diferencia total: $${resumen.diferencias.toFixed(2)} |
            A favor: $${resumen.aFavor.toFixed(2)} |
            En contra: $${resumen.enContra.toFixed(2)}
          </div>
          <div class="meta">${filtrosHtml}</div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                ${TABLE_COLUMNS.map((columna) => `<th>${escaparHtml(columna)}</th>`).join("")}
              </tr>
            </thead>
            <tbody>${filasHtml}</tbody>
          </table>
          <section class="caja-section">
            <h2>Control de ventas al contado contra caja</h2>
            <div class="caja-summary">${resumenCajaHtml}</div>
            <table>
              <thead>
                <tr>
                  ${CAJA_EXPORT_COLUMNS.map(
                    (columna) => `<th>${escaparHtml(columna)}</th>`,
                  ).join("")}
                </tr>
              </thead>
              <tbody>${filasCajaHtml}</tbody>
            </table>
          </section>
          <script>
            window.onload = () => {
              window.focus();
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    ventana.document.close();
  };

  const exportarExcel = () => {
    if (!filasVisibles.length) {
      Swal.fire({
        icon: "info",
        title: "Sin datos",
        text: "No hay ventas para exportar con la vista seleccionada.",
      });
      return;
    }

    const filasExcel = filasVisibles.map((fila, index) => {
      const row = { "#": index + 1 };

      TABLE_COLUMNS.forEach((columna) => {
        row[columna] = getValorColumnaReporte(fila, columna);
      });

      return row;
    });

    const filtrosExcel = [
      ["Filtro", "Valor"],
      ["Fecha inicio", fechaInicio || "Todas"],
      ["Fecha fin", fechaFin || "Todas"],
      ["Agencia", obtenerNombreSeleccionado(agencias, agenciaId)],
      ["Vendedor", obtenerNombreSeleccionado(usuarios, vendedorId)],
      ["Modelo", obtenerNombreSeleccionado(modelos, modeloId)],
      ["Cierre de caja", cierreCaja || "Todos"],
      ["Origen", obtenerNombreSeleccionado(origenes, origenId)],
      ["Dispositivo", obtenerNombreSeleccionado(dispositivos, dispositivoId)],
      ["Cliente / Cedula", busquedaCliente.trim() || "Todos"],
      [
        "Estado",
        estado === "activo"
          ? "Activo"
          : estado === "desactivada"
            ? "Desactivada"
            : "Todos",
      ],
      ["Vista", vistaResultados === "errores" ? "Solo errores" : "Todos"],
      ["Registros exportados", filasVisibles.length],
      ["Margen total", resumen.totalMargen],
      ["Precio unitario total", resumen.totalPrecioUnitario],
      ["Diferencia total", resumen.diferencias],
      ["A favor", resumen.aFavor],
      ["En contra", resumen.enContra],
    ];

    const worksheet = XLSX.utils.json_to_sheet(filasExcel);
    worksheet["!cols"] = [
      { wch: 6 },
      ...TABLE_COLUMNS.map((columna) => ({
        wch: Math.max(14, Math.min(36, columna.length + 8)),
      })),
    ];

    const filtrosSheet = XLSX.utils.aoa_to_sheet(filtrosExcel);
    filtrosSheet["!cols"] = [{ wch: 22 }, { wch: 36 }];

    const filasCajaExcel = (auditoriaCaja?.resultados || []).map(
      mapResultadoCajaExport,
    );
    const controlCajaSheet = XLSX.utils.aoa_to_sheet([
      ["Control de ventas al contado contra caja"],
      ["Fecha inicio", fechaInicio || "Todas"],
      ["Fecha fin", fechaFin || "Todas"],
      [],
      ["Resumen", "Valor"],
      ...getResumenCajaExport(auditoriaCaja?.resumen),
      [],
      CAJA_EXPORT_COLUMNS,
      ...filasCajaExcel.map((fila) =>
        CAJA_EXPORT_COLUMNS.map((columna) => fila[columna] ?? ""),
      ),
    ]);
    controlCajaSheet["!cols"] = CAJA_EXPORT_COLUMNS.map((columna) => ({
      wch: Math.max(14, Math.min(38, columna.length + 12)),
    }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Ventas Auditoria");
    XLSX.utils.book_append_sheet(workbook, filtrosSheet, "Filtros");
    XLSX.utils.book_append_sheet(workbook, controlCajaSheet, "Control Caja");

    const desde = fechaInicio || "todas";
    const hasta = fechaFin || "todas";
    XLSX.writeFile(workbook, `Ventas_Auditoria_${desde}_a_${hasta}.xlsx`);
  };

  const desactivarVenta = async (id) => {
    const confirm = await Swal.fire({
      title: "Desactivar venta?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Si, desactivar",
    });

    if (!confirm.isConfirmed) return;

    try {
      await axios.put(`${API_URL}/ventas/${id}`, {
        activo: false,
      });

      setFilas((prev) =>
        prev.map((fila) =>
          fila.id === id ? { ...fila, Estado: "Desactivada" } : fila,
        ),
      );
      Swal.fire("Desactivada", "La venta fue desactivada correctamente", "success");
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "No se pudo desactivar la venta", "error");
    }
  };

  const activarVenta = async (id) => {
    const confirm = await Swal.fire({
      title: "¿Activar venta?",
      text: "La venta volverá a incluirse en los reportes activos.",
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, activar",
      cancelButtonText: "Cancelar",
    });

    if (!confirm.isConfirmed) return;

    try {
      await axios.put(`${API_URL}/ventas/${id}`, { activo: true });
      setFilas((prev) =>
        prev.map((fila) =>
          fila.id === id ? { ...fila, Estado: "Activo" } : fila,
        ),
      );
      Swal.fire("Activada", "La venta fue activada correctamente", "success");
    } catch (error) {
      console.error(error);
      Swal.fire("Error", "No se pudo activar la venta", "error");
    }
  };

  const iniciarEdicionFila = (fila) => {
    if (!fila.detalleVentaId) {
      Swal.fire("Sin venta", "Esta fila no tiene detalle de RVE para editar.", "info");
      return;
    }

    setFilaEditandoId(getFilaEditableId(fila));
    setEdicionFila({
      modeloId: fila.modeloId || "",
      precioVendedor: fila["Precio Vendedor"] ?? "",
      entrada: fila.Entrada ?? "",
      alcance: fila.Alcance ?? "",
      observacion: fila.Observacion ?? "",
    });
  };

  const cancelarEdicionFila = () => {
    setFilaEditandoId("");
    setEdicionFila({});
  };

  const actualizarCampoEdicion = (field, value) => {
    setEdicionFila((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const aplicarDetalleActualizado = (fila, data) => {
    const detalle = data.detalle || {};
    const precioVenta = toMoney(detalle.precioVenta);
    const precioVendedor = toMoney(detalle.precioVendedor);
    const modelo = `${detalle.marca ?? ""} ${detalle.modelo ?? ""}`.trim();

    return {
      ...fila,
      modeloId: detalle.modeloId ?? fila.modeloId,
      Modelo: modelo ? modelo.toUpperCase() : fila.Modelo,
      Dispositivo: detalle.dispositivo
        ? String(detalle.dispositivo).toUpperCase()
        : fila.Dispositivo,
      "Precio Carga": precioVenta,
      "Precio Vendedor": precioVendedor,
      Costo: toMoney(detalle.costo),
      Margen: toMoney(detalle.margen),
      Diferencia:
        precioVenta !== "" || precioVendedor !== ""
          ? Number((toNumber(precioVenta) - toNumber(precioVendedor)).toFixed(2))
          : "",
      "Precio Unitario":
        detalle.precioVendedor != null
          ? Number((Number(detalle.precioVendedor) / 1.15).toFixed(2))
          : fila["Precio Unitario"],
      Entrada: detalle.entrada ?? fila.Entrada,
      Alcance: detalle.alcance ?? fila.Alcance,
      Observacion: data.venta?.observacion ?? fila.Observacion,
    };
  };

  const guardarEdicionFila = async (fila) => {
    if (!fila.detalleVentaId) return;

    if (!edicionFila.modeloId) {
      Swal.fire("Modelo requerido", "Selecciona un modelo para guardar.", "warning");
      return;
    }

    const camposNumericos = ["precioVendedor", "entrada", "alcance"];
    const campoVacio = camposNumericos.find(
      (field) => edicionFila[field] === "" || edicionFila[field] === null,
    );

    if (campoVacio) {
      Swal.fire("Campos incompletos", "Precio vendedor, entrada y alcance son requeridos.", "warning");
      return;
    }

    const filaId = getFilaEditableId(fila);
    setGuardandoFilaId(filaId);

    try {
      const { data } = await axios.patch(
        `${API_URL}/auditoria/ventas/detalle/${fila.detalleVentaId}`,
        {
          modeloId: edicionFila.modeloId,
          precioVendedor: edicionFila.precioVendedor,
          entrada: edicionFila.entrada,
          alcance: edicionFila.alcance,
          observacion: edicionFila.observacion,
        },
      );

      if (!data.ok) return;

      setFilas((prev) =>
        prev.map((item) =>
          item.detalleVentaId === fila.detalleVentaId
            ? aplicarDetalleActualizado(item, data)
            : item,
        ),
      );
      cancelarEdicionFila();
      Swal.fire({
        icon: "success",
        title: "Fila actualizada",
        timer: 1400,
        showConfirmButton: false,
      });
    } catch (error) {
      Swal.fire(
        "Error",
        error.response?.data?.message || "No se pudo actualizar la fila.",
        "error",
      );
    } finally {
      setGuardandoFilaId("");
    }
  };

  const actualizarComentarioAuditoria = (fila, value) => {
    const comentarioKey = getComentarioAuditoriaKey(fila);
    if (!comentarioKey) return;

    setComentariosEditados((prev) => ({
      ...prev,
      [comentarioKey]: value,
    }));
  };

  const guardarComentarioAuditoria = async (fila) => {
    const comentarioKey = getComentarioAuditoriaKey(fila);
    if (!comentarioKey) return;

    const comentarioActual = Object.prototype.hasOwnProperty.call(
      comentariosEditados,
      comentarioKey,
    )
      ? comentariosEditados[comentarioKey]
      : fila["Comentario Auditoria"] || "";

    setComentariosGuardando((prev) => ({ ...prev, [comentarioKey]: true }));

    try {
      const { data } = fila.id
        ? await api.patch(`/auditoria/ventas/${fila.id}/comentario-auditoria`, {
            comentarioAuditoria: comentarioActual,
          })
        : await api.patch(
            `/auditoria/ventas/auditorias-pdf/${fila.auditoriaId}/resultados/${fila.auditoriaResultadoIndex}/comentario-auditoria`,
            { comentarioAuditoria: comentarioActual },
          );

      const comentarioGuardado =
        data.venta?.comentarioAuditoria ??
        data.resultado?.comentarioAuditoria ??
        "";
      setFilas((prev) =>
        prev.map((item) =>
          getComentarioAuditoriaKey(item) === comentarioKey
            ? { ...item, "Comentario Auditoria": comentarioGuardado }
            : item,
        ),
      );
      setComentariosEditados((prev) => {
        const siguiente = { ...prev };
        delete siguiente[comentarioKey];
        return siguiente;
      });
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Comentario guardado",
        showConfirmButton: false,
        timer: 1400,
      });
    } catch (error) {
      Swal.fire(
        "Error",
        error.response?.data?.message || "No se pudo guardar el comentario.",
        "error",
      );
    } finally {
      setComentariosGuardando((prev) => {
        const siguiente = { ...prev };
        delete siguiente[comentarioKey];
        return siguiente;
      });
    }
  };

  const renderCell = (fila, key) => {
    const val = fila[key];
    const editando = filaEditandoId === getFilaEditableId(fila);

    if (key === "Comentario Auditoria") {
      const comentarioKey = getComentarioAuditoriaKey(fila);
      if (!comentarioKey) return "-";

      const comentarioPersistido = String(val || "");
      const tieneEdicion = Object.prototype.hasOwnProperty.call(
        comentariosEditados,
        comentarioKey,
      );
      const comentarioActual = tieneEdicion
        ? comentariosEditados[comentarioKey]
        : comentarioPersistido;
      const guardando = Boolean(comentariosGuardando[comentarioKey]);
      const cambioPendiente = comentarioActual.trim() !== comentarioPersistido;

      return (
        <div className="flex w-64 min-w-64 items-center gap-1.5">
          <input
            type="text"
            value={comentarioActual}
            maxLength={2000}
            disabled={guardando}
            onChange={(event) =>
              actualizarComentarioAuditoria(fila, event.target.value)
            }
            onKeyDown={(event) => {
              if (event.key === "Enter" && !guardando) {
                event.preventDefault();
                guardarComentarioAuditoria(fila);
              }
            }}
            placeholder="Agregar comentario"
            aria-label={`Comentario de auditoria de ${
              fila.id ? `la venta ${fila.id}` : "la fila con error"
            }`}
            className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1.5 text-xs font-medium text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
          />
          <button
            type="button"
            onClick={() => guardarComentarioAuditoria(fila)}
            disabled={guardando}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded transition disabled:cursor-wait disabled:bg-gray-300 ${
              cambioPendiente
                ? "bg-emerald-600 text-white hover:bg-emerald-700"
                : "border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
            }`}
            title="Guardar comentario de auditoria"
            aria-label={`Guardar comentario de auditoria de ${
              fila.id ? `la venta ${fila.id}` : "la fila con error"
            }`}
          >
            {guardando ? (
              <RefreshCw className="animate-spin" size={15} />
            ) : (
              <Save size={15} />
            )}
          </button>
        </div>
      );
    }

    if (editando && key === "Modelo") {
      return (
        <select
          value={edicionFila.modeloId}
          onChange={(event) => actualizarCampoEdicion("modeloId", event.target.value)}
          className="min-w-64 rounded border border-blue-300 bg-white px-2 py-1 text-xs font-semibold text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          <option value="">Selecciona modelo</option>
          {modelos.map((modelo) => (
            <option key={modelo.id} value={modelo.id}>
              {getModeloLabel(modelo)}
            </option>
          ))}
        </select>
      );
    }

    if (editando && key === "Precio Vendedor") {
      return (
        <input
          type="text"
          value={edicionFila.precioVendedor}
          onChange={(event) => {
            const value = normalizarDecimalInput(event.target.value);
            if (esDecimalEditable(value)) {
              actualizarCampoEdicion("precioVendedor", value);
            }
          }}
          className="w-24 rounded border border-blue-300 px-2 py-1 text-right text-xs font-semibold outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      );
    }

    if (editando && key === "Entrada") {
      return (
        <input
          type="text"
          value={edicionFila.entrada}
          onChange={(event) => {
            const value = normalizarDecimalInput(event.target.value);
            if (esDecimalEditable(value)) {
              actualizarCampoEdicion("entrada", value);
            }
          }}
          className="w-24 rounded border border-blue-300 px-2 py-1 text-right text-xs font-semibold outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      );
    }

    if (editando && key === "Alcance") {
      return (
        <input
          type="text"
          value={edicionFila.alcance}
          onChange={(event) => {
            const value = normalizarDecimalInput(event.target.value);
            if (esDecimalEditable(value)) {
              actualizarCampoEdicion("alcance", value);
            }
          }}
          className="w-24 rounded border border-blue-300 px-2 py-1 text-right text-xs font-semibold outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      );
    }

    if (editando && key === "Observacion") {
      return (
        <input
          type="text"
          value={edicionFila.observacion}
          onChange={(event) => actualizarCampoEdicion("observacion", event.target.value)}
          className="min-w-56 rounded border border-blue-300 px-2 py-1 text-xs font-medium outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
      );
    }

    if (key === "Modelo") {
      return (
        <div className="min-w-44">
          <div className="font-semibold text-gray-900">{val || "-"}</div>
        </div>
      );
    }

    if (key === "Estado") {
      return (
        <span className={`inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${getEstadoBadge(val)}`}>
          {val}
        </span>
      );
    }

    if (key === "Observacion Error") {
      if (!val) return "-";

      const ok = val === "OK";
      return (
        <span
          className={`inline-flex rounded border px-2 py-1 text-xs font-semibold ${
            ok
              ? "border-green-200 bg-green-50 text-green-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {val}
        </span>
      );
    }

    if (key === "Diferencia") {
      return formatearDiferenciaPrecio(val);
    }

    return val || "-";
  };

  const getCellClass = (fila, key) => {
    let clase = "px-3 py-2 align-top text-gray-700";

    if (key === "Precio Carga") {
      clase += " bg-sky-50 text-right font-bold text-sky-800";
    }

    if (key === "Precio Vendedor") {
      clase += ` bg-amber-50${getPrecioVendedorClass(fila[key], fila["Precio Carga"])} text-right`;
    }

    if (key === "REPORTE UPH") {
      clase += " bg-violet-50 font-bold text-violet-800";
    }

    if (key === "Diferencia") {
      const diferencia = Number(fila[key]) || 0;
      clase += " text-right";
      if (diferencia !== 0) {
        clase += diferencia > 0 ? " text-red-600 font-bold" : " text-green-600 font-semibold";
      } else {
        clase += " text-gray-600 font-semibold";
      }
    }

    if (
      [
        "Precio Unitario",
        "Entrada",
        "ENTRADA UPH",
        "Alcance",
        "REPORTE UPH",
        "Costo",
        "Margen",
      ].includes(key)
    ) {
      clase += " text-right tabular-nums";
    }

    if (
      key === "Observacion" ||
      key === "Observacion Detalle" ||
      key === "Comentario Auditoria" ||
      key === "Observacion Error"
    ) {
      clase += " max-w-64 whitespace-normal";
    } else {
      clase += " whitespace-nowrap";
    }

    return clase;
  };

  const getHeaderClass = (key) => {
    const base = "border-b px-3 py-2";
    if (key === "Precio Carga") return `${base} bg-sky-700 text-white`;
    if (key === "Precio Vendedor") return `${base} bg-amber-500 text-white`;
    if (key === "REPORTE UPH") return `${base} bg-violet-700 text-white`;
    return `${base} border-gray-200`;
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Ventas Auditoria</h1>
          <p className="text-sm text-gray-600">
            Revision de ventas con precios, diferencias y referencias de PDF.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setVentaRelacionId("");
              setNuevaRelacionId("");
              setModalRelacionAbierto(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            <ArrowRightLeft size={18} />
            Cambiar venta
          </button>
          <button
            type="button"
            onClick={exportarExcel}
            className="inline-flex items-center justify-center gap-2 rounded bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800"
          >
            <FileSpreadsheet size={18} />
            Excel
          </button>

          <button
            type="button"
            onClick={generarReportePdf}
            className="inline-flex items-center justify-center gap-2 rounded bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
          >
            <FileText size={18} />
            PDF
          </button>
        </div>
      </div>

          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-8">
            <Metric label="Registros" value={resumen.registros} />
            <Metric label="Activas" value={resumen.activas} tone="green" />
            <Metric label="Desactivadas" value={resumen.desactivadas} tone="red" />
            <Metric label="Total Venta" value={`$${resumen.totalVenta.toFixed(2)}`} tone="blue" />
            <Metric label="Total Margen" value={`$${resumen.totalMargen.toFixed(2)}`} tone="green" />
            <Metric label="Total Precio Unitario" value={`$${resumen.totalPrecioUnitario.toFixed(2)}`} tone="slate" />


      </div>

      <section className="mb-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-gray-900">Filtros</h2>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={actualizarDatos}
              disabled={
                loading ||
                auditoriaCajaLoading ||
                !fechaInicio ||
                !fechaFin ||
                fechaInicio > fechaFin
              }
              className="inline-flex items-center justify-center gap-2 rounded border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                size={14}
                className={
                  loading || auditoriaCajaLoading ? "animate-spin" : ""
                }
              />
              {loading || auditoriaCajaLoading ? "Actualizando..." : "Actualizar"}
            </button>
            <button
              type="button"
              onClick={limpiarFiltros}
              disabled={loading || auditoriaCajaLoading}
              className="inline-flex items-center justify-center gap-2 rounded border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <X size={14} />
              Limpiar
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          <FiltroFecha label="Fecha Inicio" value={fechaInicio} onChange={setFechaInicio} />
          <FiltroFecha label="Fecha Fin" value={fechaFin} onChange={setFechaFin} />

          <FiltroSelect
            label="Agencia"
            value={agenciaId}
            onChange={setAgenciaId}
            options={agencias}
            emptyLabel="Todas"
          />

          <CollaboratorSearchInput
            options={usuarios}
            getOptionDetail={getVendedorDetalle}
            searchValue={vendedorBusqueda}
            selectedId={vendedorId}
            open={vendedorSelectorOpen}
            label="Vendedor"
            placeholder="Todos los vendedores"
            onOpenChange={setVendedorSelectorOpen}
            onSearchChange={(value) => {
              setVendedorBusqueda(value);
              setVendedorId("");
              setVendedorSelectorOpen(true);
            }}
            onShowAll={() => {
              setVendedorBusqueda("");
              setVendedorId("");
              setVendedorSelectorOpen(true);
            }}
            onSelect={(usuario) => {
              setVendedorId(String(usuario.id));
              setVendedorBusqueda(usuario.nombre || "");
              setVendedorSelectorOpen(false);
            }}
          />

          <CollaboratorSearchInput
            options={modelos}
            getOptionLabel={getModeloLabel}
            getOptionDetail={getModeloDetalle}
            searchValue={modeloBusqueda}
            selectedId={modeloId}
            open={modeloSelectorOpen}
            label="Modelo"
            placeholder="Todos los modelos"
            showAllTitle="Ver modelos"
            debounceMs={300}
            onOpenChange={setModeloSelectorOpen}
            onSearchChange={(value) => {
              setModeloBusqueda(value);
              setModeloId("");
              setModeloSelectorOpen(true);
            }}
            onShowAll={() => {
              setModeloBusqueda("");
              setModeloId("");
              setModeloSelectorOpen(true);
            }}
            onSelect={(modelo) => {
              setModeloId(String(modelo.id));
              setModeloBusqueda(getModeloLabel(modelo));
              setModeloSelectorOpen(false);
            }}
          />

          <label className="block">
            <span className="block text-sm font-medium text-gray-700">Cierre de caja</span>
            <select
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              value={cierreCaja}
              onChange={(e) => setCierreCaja(e.target.value)}
            >
              <option value="">Todos</option>
              <option value="CONTADO">Contado</option>
              <option value="CREDITV">CrediTV</option>
              <option value="UPHONE">Uphone</option>
            </select>
          </label>

          <FiltroSelect
            label="Origen"
            value={origenId}
            onChange={setOrigenId}
            options={origenes}
            emptyLabel="Todos"
          />

          <FiltroSelect
            label="Dispositivo"
            value={dispositivoId}
            onChange={setDispositivoId}
            options={dispositivos}
            emptyLabel="Todos"
          />

          <label className="block">
            <span className="block text-sm font-medium text-gray-700">Estado</span>
            <select
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
            >
              <option value="">Todos</option>
              <option value="activo">Activo</option>
              <option value="desactivada">Desactivada</option>
            </select>
          </label>
        </div>
      </section>

      <form
        onSubmit={auditarPdfs}
        className="mb-4 rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      >
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-amber-600" />
            <div>
              <h2 className="text-sm font-bold text-gray-900">
                Auditoria desde PDFs
              </h2>
              <p className="text-xs text-gray-500">
                Funciona de forma separada a los filtros normales de ventas.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={cambiarModoAuditoriaPdf}
            disabled={pdfLoading}
            aria-pressed={modoPdfActivo}
            className={`inline-flex items-center justify-center gap-2 rounded px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
              modoPdfActivo
                ? "bg-red-600 hover:bg-red-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            }`}
          >
            <Power size={16} />
            {modoPdfActivo
              ? "Desactivar auditoria PDF"
              : "Activar auditoria PDF"}
          </button>
        </div>

        {!modoPdfActivo ? (
          <div className="rounded border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
            La auditoria PDF esta desactivada. Los resultados mostrados usan
            exclusivamente los filtros normales de Ventas Auditoria.
          </div>
        ) : (
          <>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[180px_1fr_auto] lg:items-end">
          <label className="block">
            <span className="block text-sm font-medium text-gray-700">
              Tipo PDF
            </span>
            <select
              value={pdfTipo}
              onChange={(event) => {
                setPdfTipo(event.target.value);
                setPdfFiles([]);
                setPdfResumen(null);
                setAuditoriaPrecargada(null);
                if (pdfInputRef.current) pdfInputRef.current.value = "";
              }}
              disabled={pdfLoading}
              className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100"
            >
              <option value="TV">TV</option>
              <option value="CELULAR">Celular</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-gray-700">
              PDFs
            </span>
            <input
              ref={pdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={handlePdfFiles}
              disabled={pdfLoading}
              className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-gray-900 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white hover:file:bg-gray-800 disabled:bg-gray-100"
            />
          </label>

          {pdfFiles.length > 0 && (
            <button
              type="submit"
              disabled={loading || pdfLoading}
              className="inline-flex items-center justify-center gap-2 rounded bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pdfLoading ? (
                <RefreshCw className="animate-spin" size={16} />
              ) : (
                <Upload size={16} />
              )}
              {pdfLoading ? "Auditando..." : "Auditar PDFs"}
            </button>
          )}
        </div>

        {auditoriaPrecargada && !pdfFiles.length && (
          <div className="mt-3 rounded border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <p className="font-semibold">PDF procesado disponible</p>
            <p className="mt-0.5">
              {auditoriaPrecargada.tipo} · {auditoriaPrecargada.fechaInicio}
              {auditoriaPrecargada.fechaFin !== auditoriaPrecargada.fechaInicio
                ? ` a ${auditoriaPrecargada.fechaFin}`
                : ""}
              {` · ${auditoriaPrecargada.fuenteControlFinanciero ? "Control financiero" : "Carga manual"}`}
            </p>
            {auditoriaPrecargada.fuenteControlFinanciero && (
              <p className="mt-0.5 font-medium">
                {auditoriaPrecargada.fuenteControlFinanciero.registros} registros
                guardados en la carga de la fecha seleccionada.
              </p>
            )}
            <p className="mt-0.5">
              Puedes reauditar estos registros contra la informacion actual de RVE sin volver a subir el PDF.
            </p>
          </div>
        )}

        {pdfFiles.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {pdfFiles.map((file) => (
              <span
                key={`${file.name}-${file.size}-${file.lastModified}`}
                className="inline-flex max-w-full items-center gap-2 rounded border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-700"
              >
                <FileText size={14} className="shrink-0" />
                <span className="max-w-[280px] truncate">{file.name}</span>
              </span>
            ))}
          </div>
        )}

        {pdfResumen && (
          <div className="mt-3 grid grid-cols-2 gap-2 text-xs md:grid-cols-4 xl:grid-cols-8">
            <MiniStat label="PDFs" value={pdfResumen.pdfsProcesados} />
            <MiniStat label="Creditos PDF" value={pdfResumen.dispositivosCreditoPdf ?? pdfResumen.registrosPdf} tone="blue" />
            <MiniStat label="Creditos RVE" value={pdfResumen.dispositivosCreditoRve} tone="slate" />

            <MiniStat label="Validos PDF" value={pdfResumen.registrosPdfValidos ?? pdfResumen.registrosPdf} />
            <MiniStat label="Comparados" value={pdfResumen.ventasComparadas} />
            <MiniStat
              label="Errores"
              value={pdfResumen.erroresDetectados}
              tone="red"
              active={vistaResultados === "errores"}
              onClick={() => setVistaResultados("errores")}
            />
            <MiniStat label="Extraccion" value={pdfResumen.erroresExtraccion} tone="amber" />
          </div>
        )}
          </>
        )}
      </form>

      <section className="mb-4 rounded-lg border border-sky-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-sky-100 bg-sky-50 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-bold text-sky-950">
              Control de ventas al contado contra caja
            </h2>
            <p className="mt-1 text-xs text-sky-800">
              Incluye ventas al contado en efectivo, tarjeta y transferencia. Para tarjeta o transferencia, la observación indica revisar el grupo de transferencias.
            </p>
          </div>
          <button
            type="button"
            onClick={reauditarPrecargaYCaja}
            disabled={
              auditoriaCajaLoading ||
              pdfLoading ||
              pdfFiles.length > 0 ||
              !fechaInicio ||
              !fechaFin
            }
            className="inline-flex items-center justify-center gap-2 rounded bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-60"
          >
            <RefreshCw
              size={16}
              className={
                auditoriaCajaLoading || pdfLoading ? "animate-spin" : ""
              }
            />
            {auditoriaCajaLoading || pdfLoading
              ? "Reauditando..."
              : modoPdfActivo && auditoriaPrecargada
                ? "Reauditar precarga y caja"
                : "Reauditar caja"}
          </button>
        </div>

        {auditoriaCajaError && (
          <p className="border-b border-red-100 bg-red-50 px-4 py-2 text-sm font-semibold text-red-700">
            {auditoriaCajaError}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 border-b border-gray-100 p-4 text-xs md:grid-cols-4 xl:grid-cols-8">
          <MiniStat
            label="Ventas contado"
            value={auditoriaCaja?.resumen?.totalVentasContado || 0}
            tone="slate"
          />
          <MiniStat
            label="Coinciden en caja"
            value={auditoriaCaja?.resumen?.coincidenCaja || 0}
            tone="green"
          />
          <MiniStat
            label="Sin registro"
            value={auditoriaCaja?.resumen?.sinRegistroCaja || 0}
            tone="red"
          />
          <MiniStat
            label="Revisar bancos"
            value={auditoriaCaja?.resumen?.revisarBancos || 0}
            tone="blue"
          />
          <MiniStat
            label="Revisar transferencias"
            value={auditoriaCaja?.resumen?.revisarTransferencias || 0}
            tone="slate"
          />
          <MiniStat
            label="Monto diferente"
            value={auditoriaCaja?.resumen?.montoDiferente || 0}
            tone="amber"
          />
          <MiniStat
            label="Ambiguas"
            value={auditoriaCaja?.resumen?.ambiguas || 0}
            tone="amber"
          />
          <MiniStat
            label="Diferencia"
            value={formatearDinero(auditoriaCaja?.resumen?.diferencia || 0)}
            tone="slate"
          />
        </div>

        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[1650px] border-collapse text-xs">
            <thead className="bg-gray-100 text-left uppercase text-gray-600">
              <tr>
                <th className="border-b px-3 py-2">Fecha</th>
                <th className="border-b px-3 py-2">Cliente venta</th>
                <th className="border-b px-3 py-2">Modelo</th>
                <th className="border-b px-3 py-2">Forma pago</th>
                <th className="border-b px-3 py-2 text-right">Valor venta</th>
                <th className="border-b px-3 py-2">Resultado</th>
                <th className="border-b px-3 py-2">Agencia caja</th>
                <th className="border-b px-3 py-2">Cliente caja</th>
                <th className="border-b px-3 py-2 text-right">Valor caja</th>
                <th className="border-b px-3 py-2 text-right">Diferencia</th>
                <th className="border-b px-3 py-2">Coincidencia</th>
                <th className="border-b px-3 py-2">Observación</th>
              </tr>
            </thead>
            <tbody>
              {(auditoriaCaja?.resultados || []).map((resultado, index) => (
                <tr
                  key={`${resultado.detalleVentaId || resultado.ventaId || "venta"}-${index}`}
                  className="border-b border-gray-100 hover:bg-sky-50/40"
                >
                  <td className="whitespace-nowrap px-3 py-2">{resultado.fecha}</td>
                  <td className="max-w-64 whitespace-normal px-3 py-2 font-medium text-gray-900">
                    {resultado.clienteVenta || "-"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{resultado.modelo || "-"}</td>
                  <td className="whitespace-nowrap px-3 py-2">{resultado.formaPagoVenta || "-"}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {formatearDinero(resultado.montoVenta)}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-1 text-[11px] font-bold ${getEstadoCajaBadge(resultado.estado)}`}
                    >
                      {String(resultado.estado || "-").replaceAll("_", " ")}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">{resultado.agenciaCaja || "-"}</td>
                  <td className="max-w-64 whitespace-normal px-3 py-2">{resultado.clienteCaja || "-"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {formatearDinero(resultado.montoCaja)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">
                    {formatearDinero(resultado.diferencia)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {resultado.tipoCoincidencia || "-"}
                    {resultado.similitudCliente !== null &&
                    resultado.similitudCliente !== undefined
                      ? ` · ${resultado.similitudCliente}%`
                      : ""}
                  </td>
                  <td className="max-w-72 whitespace-normal px-3 py-2 font-medium">
                    {resultado.observacion || "-"}
                  </td>
                </tr>
              ))}
              {!auditoriaCajaLoading &&
                (auditoriaCaja?.resultados || []).length === 0 && (
                  <tr>
                    <td colSpan={12} className="px-4 py-8 text-center text-gray-500">
                      No existen ventas al contado en efectivo, transferencia o tarjeta para los filtros seleccionados.
                    </td>
                  </tr>
                )}
              {auditoriaCajaLoading && (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-sky-700">
                    Reauditando ventas contra caja...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

      </section>

      {error && <p className="mb-3 font-semibold text-red-500">{error}</p>}

      {loading ? (
        <div className="rounded border border-gray-200 bg-white p-8 text-center text-gray-500">
          Cargando ventas...
        </div>
      ) : (
        <section className="max-w-full overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-gray-200 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-gray-900">Resultados</h2>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                    fuenteResultados === "pdf"
                      ? "border-amber-200 bg-amber-50 text-amber-700"
                      : "border-emerald-200 bg-emerald-50 text-emerald-700"
                  }`}
                >
                  {fuenteResultados === "pdf"
                    ? "Auditoria PDF"
                    : "Filtros normales"}
                </span>
              </div>
              <span className="text-xs text-gray-500">
                {filasVisibles.length} de {filasFiltradasPorCliente.length} registros
                {busquedaCliente.trim() ? ` (${filas.length} total)` : ""}
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <label className="block text-xs font-semibold text-gray-600">
                <span className="mb-1 block">Cliente / Cedula</span>
                <div className="relative">
                  <Search
                    size={15}
                    className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-gray-400"
                  />
                  <input
                    type="search"
                    value={busquedaCliente}
                    onChange={(event) => setBusquedaCliente(event.target.value)}
                    placeholder="Nombre o cedula"
                    className="w-full rounded border border-gray-300 bg-white py-1.5 pl-8 pr-8 text-xs font-medium text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-72"
                  />
                  {busquedaCliente && (
                    <button
                      type="button"
                      onClick={() => setBusquedaCliente("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded text-gray-400 hover:text-gray-700"
                      aria-label="Limpiar busqueda"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </label>

              <label className="block text-xs font-semibold text-gray-600">
                <span className="mb-1 block">Vista</span>
                <select
                  value={vistaResultados}
                  onChange={(event) => setVistaResultados(event.target.value)}
                  className="w-full rounded border border-gray-300 bg-white px-2 py-1.5 text-xs font-semibold text-gray-700 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 sm:w-auto"
                >
                  <option value="todos">Todos</option>
                  <option value="errores">Solo errores</option>
                </select>
              </label>
            </div>
          </div>

          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[2750px] border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-gray-100 text-left uppercase text-gray-600">
                <tr>
                  <th className="sticky left-0 z-20 border-b border-gray-200 bg-gray-100 px-3 py-2 text-center">
                    #
                  </th>
                  {TABLE_COLUMNS.map((key) => (
                    <th key={key} className={getHeaderClass(key)}>
                      {key}
                    </th>
                  ))}
                  <th className="border-b border-gray-200 px-3 py-2 text-center">
                    Acciones
                  </th>
                </tr>
              </thead>

              <tbody>
                {filasVisibles.map((f, i) => (
                  <tr
                    key={`${f.id ?? "sin-venta"}-${f.detalleVentaId ?? i}`}
                    className={`border-b border-gray-100 hover:bg-blue-50/40 ${
                      filaEditandoId === getFilaEditableId(f) ? "bg-blue-50/60" : ""
                    }`}
                  >
                    <td className="sticky left-0 z-10 bg-white px-3 py-2 text-center font-semibold text-gray-700">
                      {i + 1}
                    </td>

                    {TABLE_COLUMNS.map((key) => (
                      <td key={key} className={getCellClass(f, key)}>
                        {renderCell(f, key)}
                      </td>
                    ))}

                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {f.id ? (
                          filaEditandoId === getFilaEditableId(f) ? (
                            <>
                              <button
                                type="button"
                                onClick={() => guardarEdicionFila(f)}
                                disabled={guardandoFilaId === getFilaEditableId(f)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded bg-green-600 text-white hover:bg-green-700 disabled:opacity-60"
                                title="Guardar cambios"
                              >
                                {guardandoFilaId === getFilaEditableId(f) ? (
                                  <RefreshCw className="animate-spin" size={16} />
                                ) : (
                                  <Save size={16} />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={cancelarEdicionFila}
                                disabled={guardandoFilaId === getFilaEditableId(f)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded bg-gray-500 text-white hover:bg-gray-600 disabled:opacity-60"
                                title="Cancelar edicion"
                              >
                                <X size={16} />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setVentaRelacionId(String(f.id));
                                  setModalRelacionAbierto(true);
                                }}
                                className="inline-flex h-8 w-8 items-center justify-center rounded bg-indigo-600 text-white hover:bg-indigo-700"
                                title="Cambiar vendedor y agencia"
                              >
                                <ArrowRightLeft size={16} />
                              </button>
                              <button
                                type="button"
                                onClick={() => iniciarEdicionFila(f)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded bg-amber-500 text-white hover:bg-amber-600"
                                title="Editar fila"
                              >
                                <Pencil size={16} />
                              </button>

                              <Link
                                to={`/ventas-auditoria/${f.id}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded bg-blue-600 text-white hover:bg-blue-700"
                                title="Ver detalle"
                              >
                                <Eye size={17} />
                              </Link>

                              {f.Estado === "Desactivada" ? (
                                <button
                                  type="button"
                                  onClick={() => activarVenta(f.id)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                  title="Activar venta"
                                >
                                  <RotateCcw size={17} />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => desactivarVenta(f.id)}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded bg-red-600 text-white hover:bg-red-700"
                                  title="Desactivar venta"
                                >
                                  <Trash size={17} />
                                </button>
                              )}
                            </>
                          )
                        ) : (
                          <span className="text-xs font-semibold text-gray-400">
                            Sin venta
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {filasVisibles.length === 0 && (
                  <tr>
                    <td
                      colSpan={TABLE_COLUMNS.length + 2}
                      className="px-3 py-10 text-center text-gray-500"
                    >
                      No hay registros para la vista seleccionada
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {modalRelacionAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="modal-relacion-title">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
              <div className="flex items-start gap-2">
                <ArrowRightLeft size={20} className="mt-0.5 text-blue-700" />
                <div>
                  <h2 id="modal-relacion-title" className="font-bold text-gray-900">Cambiar vendedor y agencia</h2>
                  <p className="text-xs text-gray-500">La venta se reasignará mediante una relación activa de usuario y agencia.</p>
                </div>
              </div>
              <button type="button" onClick={() => setModalRelacionAbierto(false)} disabled={guardandoRelacion} className="rounded p-1.5 text-gray-500 hover:bg-gray-100 disabled:opacity-50" aria-label="Cerrar modal"><X size={19} /></button>
            </div>

            <div className="space-y-4 p-5">
              <label className="block text-sm font-medium text-gray-700">
                Venta
                <select value={ventaRelacionId} onChange={(event) => setVentaRelacionId(event.target.value)} disabled={guardandoRelacion} className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100">
                  <option value="">Seleccione una venta</option>
                  {ventasParaRelacion.map((venta) => <option key={venta.id} value={venta.id}>#{venta.id} · {venta.Cliente || "Sin cliente"} · {venta.Vendedor || "Sin vendedor"} / {venta.Agencia || "Sin agencia"}</option>)}
                </select>
              </label>

              <label className="block text-sm font-medium text-gray-700">
                Nueva relación usuario–agencia
                <select value={nuevaRelacionId} onChange={(event) => setNuevaRelacionId(event.target.value)} disabled={!ventaRelacionId || guardandoRelacion} className="mt-1 w-full rounded border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-gray-100">
                  <option value="">Seleccione el destino</option>
                  {relacionesUsuarioAgencia.map((relacion) => <option key={relacion.id} value={relacion.id}>{relacion.agencia?.nombre || "Sin agencia"} · {relacion.usuario?.nombre || "Sin usuario"}</option>)}
                </select>
              </label>

              {ventaRelacionId && nuevaRelacionId && (
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
                  Revise el usuario y la agencia seleccionados antes de confirmar el cambio.
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t bg-gray-50 px-5 py-4">
              <button type="button" onClick={() => setModalRelacionAbierto(false)} disabled={guardandoRelacion} className="rounded border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-50">Cancelar</button>
              <button type="button" onClick={cambiarRelacionVenta} disabled={!ventaRelacionId || !nuevaRelacionId || guardandoRelacion} className="inline-flex items-center justify-center gap-2 rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">
                {guardandoRelacion ? <RefreshCw size={16} className="animate-spin" /> : <ArrowRightLeft size={16} />}
                {guardandoRelacion ? "Guardando..." : "Confirmar cambio"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FiltroFecha({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700">{label}</span>
      <input
        type="date"
        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function FiltroSelect({ label, value, onChange, options, emptyLabel }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium text-gray-700">{label}</span>
      <select
        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{emptyLabel}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}

function Metric({ label, value, tone = "gray" }) {
  const tones = {
    gray: "border-gray-200 bg-white text-gray-900",
    green: "border-green-200 bg-green-50 text-green-800",
    red: "border-red-200 bg-red-50 text-red-800",
    blue: "border-blue-200 bg-blue-50 text-blue-800",
    slate: "border-slate-200 bg-slate-50 text-slate-800",
  };

  return (
    <div className={`rounded-lg border p-3 shadow-sm ${tones[tone]}`}>
      <div className="text-xs font-semibold uppercase opacity-70">{label}</div>
      <div className="mt-1 text-xl font-bold">{value}</div>
    </div>
  );
}

function MiniStat({ label, value, tone = "gray", active = false, onClick }) {
  const tones = {
    gray: "border-gray-200 bg-gray-50 text-gray-800",
    red: "border-red-200 bg-red-50 text-red-700",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    green: "border-green-200 bg-green-50 text-green-700",
    blue: "border-blue-200 bg-blue-50 text-blue-700",
    slate: "border-slate-200 bg-slate-50 text-slate-700",
  };

  const className = `rounded border px-3 py-2 text-left transition ${
    tones[tone] || tones.gray
  } ${active ? "ring-2 ring-blue-400" : ""} ${
    onClick ? "cursor-pointer hover:brightness-95" : ""
  }`;

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        <div className="font-semibold uppercase opacity-70">{label}</div>
        <div className="mt-0.5 text-base font-bold">{value ?? 0}</div>
      </button>
    );
  }

  return (
    <div className={className}>
      <div className="font-semibold uppercase opacity-70">{label}</div>
      <div className="mt-0.5 text-base font-bold">{value ?? 0}</div>
    </div>
  );
}

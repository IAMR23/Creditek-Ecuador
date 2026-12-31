/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  DollarSign,
  Eye,
  FileSpreadsheet,
  Monitor,
  RefreshCw,
  Save,
  Search,
  Link2,
  Smartphone,
  Undo2,
  X,
} from "lucide-react";
import { saveAs } from "file-saver";
import Swal from "sweetalert2";
import { api } from "../../api/client";
import FiltroPeriodoRapido from "../../components/common/FiltroPeriodoRapido";
import {
  crearLibroControlFinanciero,
  crearNombreExcelControlFinanciero,
} from "../../utils/controlFinancieroExcel";
import {
  getHoyLocal,
  PERIODO_RAPIDO_ANIO,
  PERIODOS_RAPIDOS,
} from "../../utils/dateUtils";
import { FaFileExcel } from "react-icons/fa";

const money = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

const filtrosIniciales = {
  fechaInicio: "",
  fechaFin: "",
  estado: "ACTIVA",
};

const PERIODOS_CONTROL_FINANCIERO = [
  ...PERIODOS_RAPIDOS,
  PERIODO_RAPIDO_ANIO,
];

const registrosIniciales = {
  caja: [],
  ventasTv: [],
  ventasCelular: [],
};

const resumenConciliacionInicial = {
  totalDeclarado: 0,
  totalReal: 0,
  diferenciaTotal: 0,
  cuadrados: 0,
  diferencias: 0,
  soloCaja: 0,
  soloControl: 0,
  coincidenciasAmbiguas: 0,
  pendientesRevision: 0,
  totalResultados: 0,
};

const resumenConciliacionCajaInicial = {
  totalRegistrosReporte: 0,
  totalMovimientosCierre: 0,
  coinciden: 0,
  montoDiferente: 0,
  noEnCierre: 0,
  soloEnCierre: 0,
  pendienteRevision: 0,
  fechaInvalida: 0,
  montoTotalReporte: 0,
  montoTotalCierre: 0,
  diferenciaTotal: 0,
};

const AGENCIAS_CAJA = ["NUEVA AURORA", "CAUPICHO", "SANGOLQUI", "OTROS"];
const PRODUCTOS_CAJA = ["CREDITV", "UPHONE"];

const tabs = [
  { id: "caja", label: "Caja", icon: DollarSign },
  { id: "ventasTv", label: "Ventas TV", icon: Monitor },
  { id: "ventasCelular", label: "Ventas celular", icon: Smartphone },
  {
    id: "conciliacionEntradas",
    label: "Conciliación de entradas",
    icon: ClipboardCheck,
  },
  {
    id: "conciliacionCaja",
    label: "Conciliación de caja",
    icon: DollarSign,
  },
];

const formatFechaHora = (value) => {
  if (!value) return "-";
  const fecha = new Date(value);
  if (Number.isNaN(fecha.getTime())) return String(value);
  return fecha.toLocaleString("es-EC", {
    dateStyle: "medium",
    timeStyle: "short",
  });
};

const formatFechaReporte = (value) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "Fecha del PDF no disponible";
  const [, anio, mes, dia] = match;
  return new Date(Number(anio), Number(mes) - 1, Number(dia)).toLocaleDateString(
    "es-EC",
    { dateStyle: "long" },
  );
};

const getErrorMessage = (error, fallback) =>
  error.response?.data?.message || fallback;

const formatFechaCorta = (value) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "-";
};

const formatFechasCarga = (carga) => {
  const fechas = carga.fechasRegistros;
  if (!fechas) return formatFechaReporte(carga.fechaReporte);
  if (!fechas.desde) return "Fecha del PDF no disponible";
  return fechas.desde === fechas.hasta
    ? formatFechaReporte(fechas.desde)
    : `${formatFechaCorta(fechas.desde)} al ${formatFechaCorta(fechas.hasta)}`;
};

const redondearMoneda = (value) =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

const esTabVentas = (tipo) => ["ventasTv", "ventasCelular"].includes(tipo);

const filtrarRegistrosConEntrada = (items = []) =>
  items.filter((registro) => Number(registro.entradas || 0) > 0);

const crearResumenCaja = (registros) => {
  const acumulados = Object.fromEntries(
    AGENCIAS_CAJA.map((agencia) => [agencia, { uphone: 0, creditv: 0 }]),
  );

  registros.forEach((registro) => {
    const agencia = AGENCIAS_CAJA.includes(registro.agencia)
      ? registro.agencia
      : "OTROS";
    const producto = String(registro.producto || "").toUpperCase();
    const valor = Number(registro.pagosCuotas || 0);

    if (!Number.isFinite(valor)) return;
    if (producto === "UPHONE") acumulados[agencia].uphone += valor;
    if (producto === "CREDITV") acumulados[agencia].creditv += valor;
  });

  const filas = AGENCIAS_CAJA.map((agencia) => {
    const uphone = redondearMoneda(acumulados[agencia].uphone);
    const creditv = redondearMoneda(acumulados[agencia].creditv);
    return {
      agencia,
      uphone,
      creditv,
      total: redondearMoneda(uphone + creditv),
    };
  });

  const totalUphone = redondearMoneda(
    filas.reduce((total, fila) => total + fila.uphone, 0),
  );
  const totalCreditv = redondearMoneda(
    filas.reduce((total, fila) => total + fila.creditv, 0),
  );

  return {
    filas,
    total: {
      agencia: "TOTAL",
      uphone: totalUphone,
      creditv: totalCreditv,
      total: redondearMoneda(totalUphone + totalCreditv),
    },
  };
};

function StatCard({ label, value, icon, tone = "green" }) {
  const tones = {
    green: "bg-green-50 text-green-700",
    blue: "bg-blue-50 text-blue-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
    cyan: "bg-cyan-50 text-cyan-700",
    red: "bg-red-50 text-red-700",
    slate: "bg-slate-100 text-slate-700",
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {label}
          </p>
          <p className="mt-1 text-xl font-bold ">{value}</p>
        </div>
        <div className={`rounded-lg p-2.5 ${tones[tone] || tones.green}`}>
          {icon}
        </div>
      </div>
    </div>
  );
}

function EstadoBadge({ estado }) {
  const estadoNormalizado = String(estado || "ACTIVA").toUpperCase();
  const estilos = {
    ACTIVA: "border-green-200 bg-green-50 text-green-700",
    ANULADA: "border-red-200 bg-red-50 text-red-700",
    REEMPLAZADA: "border-amber-200 bg-amber-50 text-amber-700",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${
        estilos[estadoNormalizado] || estilos.ACTIVA
      }`}
    >
      {estadoNormalizado}
    </span>
  );
}

function EstadoConciliacionBadge({ estado }) {
  const estilos = {
    CUADRADO: "border-green-200 bg-green-50 text-green-700",
    DIFERENCIA: "border-red-200 bg-red-50 text-red-700",
    SOLO_EN_CAJA: "border-blue-200 bg-blue-50 text-blue-700",
    SOLO_EN_CONTROL: "border-violet-200 bg-violet-50 text-violet-700",
    COINCIDENCIA_AMBIGUA:
      "border-amber-200 bg-amber-50 text-amber-800",
    PENDIENTE_REVISION:
      "border-orange-200 bg-orange-50 text-orange-800",
    COINCIDE: "border-green-200 bg-green-50 text-green-700",
    MONTO_DIFERENTE: "border-red-200 bg-red-50 text-red-700",
    NO_EN_CIERRE: "border-blue-200 bg-blue-50 text-blue-700",
    SOLO_EN_CIERRE: "border-violet-200 bg-violet-50 text-violet-700",
    FECHA_INVALIDA: "border-orange-200 bg-orange-50 text-orange-800",
  };
  const estadoNormalizado = String(estado || "PENDIENTE_REVISION").toUpperCase();

  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold ${
        estilos[estadoNormalizado] ||
        "border-slate-200 bg-slate-50 text-slate-700"
      }`}
    >
      {estadoNormalizado.replaceAll("_", " ")}
    </span>
  );
}

function VistaConciliacionEntradas({
  conciliacion,
  error,
  resultados,
  onRevisar,
  onReconciliar,
  reconciliando,
  revisandoId,
}) {
  if (!conciliacion) {
    return (
      <div className="p-10 text-center">
        <ClipboardCheck className="mx-auto text-slate-400" size={36} />
        <h3 className="mt-3 font-semibold ">
          Conciliación aún no ejecutada
        </h3>
        <p className="mx-auto mt-1 max-w-xl text-sm text-slate-500">
          {error ||
            "Ejecuta la conciliación para comparar las entradas declaradas con los registros reales de este reporte."}
        </p>
        <button
          type="button"
          onClick={onReconciliar}
          disabled={reconciliando}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
        >
          <RefreshCw
            size={16}
            className={reconciliando ? "animate-spin" : ""}
          />
          {reconciliando ? "Conciliando..." : "Ejecutar conciliación"}
        </button>
      </div>
    );
  }

  const resumen = {
    ...resumenConciliacionInicial,
    ...(conciliacion.resumen || {}),
  };

  return (
    <div className="space-y-5 p-4">
      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold ">
            Última ejecución: {formatFechaHora(conciliacion.createdAt)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Origen: {conciliacion.origen || "MANUAL"} · Se conserva cada
            ejecución como evidencia histórica.
          </p>
        </div>
        <button
          type="button"
          onClick={onReconciliar}
          disabled={reconciliando}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-green-200 bg-white px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
        >
          <RefreshCw
            size={16}
            className={reconciliando ? "animate-spin" : ""}
          />
          {reconciliando ? "Conciliando..." : "Volver a conciliar"}
        </button>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
        <StatCard
          label="Total declarado"
          value={money.format(resumen.totalDeclarado)}
          icon={<DollarSign size={19} />}
        />
        <StatCard
          label="Total real"
          value={money.format(resumen.totalReal)}
          icon={<DollarSign size={19} />}
          tone="blue"
        />
        <StatCard
          label="Diferencia total"
          value={money.format(resumen.diferenciaTotal)}
          icon={<AlertTriangle size={19} />}
          tone={Math.abs(Number(resumen.diferenciaTotal)) <= 0.01 ? "green" : "red"}
        />
        <StatCard
          label="Cuadrados"
          value={resumen.cuadrados}
          icon={<CheckCircle2 size={19} />}
        />
        <StatCard
          label="Diferencias"
          value={resumen.diferencias}
          icon={<AlertTriangle size={19} />}
          tone="red"
        />
        <StatCard
          label="Solo caja"
          value={resumen.soloCaja}
          icon={<DollarSign size={19} />}
          tone="slate"
        />
        <StatCard
          label="Solo control"
          value={resumen.soloControl}
          icon={<DollarSign size={19} />}
          tone="violet"
        />
      </section>

      {(resumen.pendientesRevision > 0 ||
        resumen.coincidenciasAmbiguas > 0) && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Hay {resumen.pendientesRevision} coincidencia(s) pendiente(s) y{" "}
          {resumen.coincidenciasAmbiguas} ambigua(s). Ninguna coincidencia
          parcial se confirma automáticamente.
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-100 text-left text-xs uppercase tracking-wide ">
            <tr>
              <th className="min-w-52 px-3 py-3 font-semibold">
                Cliente de caja
              </th>
              <th className="min-w-64 px-3 py-3 font-semibold">
                Cliente de Control Financiero
              </th>
              <th className="min-w-40 px-3 py-3 font-semibold">Contratos</th>
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                Entrada declarada
              </th>
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                Entrada real
              </th>
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                Diferencia
              </th>
              <th className="whitespace-nowrap px-3 py-3 font-semibold">
                Estado
              </th>
              <th className="whitespace-nowrap px-3 py-3 font-semibold">
                Acción
              </th>
            </tr>
          </thead>
          <tbody>
            {resultados.length ? (
              resultados.map((resultado) => {
                const clientesCandidatos = (
                  resultado.candidatosControl || []
                )
                  .map((candidato) => candidato.clienteControl)
                  .filter(Boolean)
                  .join(" / ");
                return (
                  <tr
                    key={resultado.id}
                    className="border-t border-slate-100 align-top hover:bg-slate-50"
                  >
                    <td className="px-3 py-3 font-medium ">
                      {resultado.clienteCaja || "-"}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {resultado.clienteControl ||
                        clientesCandidatos ||
                        "-"}
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {(resultado.contratos || []).join(", ") || "-"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-medium ">
                      {money.format(Number(resultado.entradaCaja || 0))}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-medium ">
                      {money.format(Number(resultado.entradaReal || 0))}
                    </td>
                    <td
                      className={`whitespace-nowrap px-3 py-3 text-right font-bold ${
                        Math.abs(Number(resultado.diferencia || 0)) <= 0.01
                          ? "text-green-700"
                          : "text-red-700"
                      }`}
                    >
                      {money.format(Number(resultado.diferencia || 0))}
                    </td>
                    <td className="px-3 py-3">
                      <EstadoConciliacionBadge estado={resultado.estado} />
                    </td>
                    <td className="px-3 py-3">
                      <button
                        type="button"
                        onClick={() => onRevisar(resultado)}
                        disabled={revisandoId === resultado.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-green-300 hover:text-green-700 disabled:opacity-50"
                      >
                        <Eye size={15} />
                        {revisandoId === resultado.id
                          ? "Guardando..."
                          : "Revisar"}
                      </button>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td
                  colSpan={8}
                  className="px-3 py-8 text-center text-slate-500"
                >
                  No existen entradas de caja ni de Control Financiero para
                  esta fecha.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const filtrosConciliacionCaja = [
  { id: "TODOS", label: "Todos" },
  { id: "COINCIDE", label: "Coinciden" },
  { id: "DIFERENCIAS", label: "Con diferencias" },
  { id: "NO_EN_CIERRE", label: "No registrados" },
  { id: "SOLO_EN_CIERRE", label: "Solo en cierre" },
  { id: "PENDIENTES", label: "Pendientes de revisión" },
];

function GestionCajaNoEnCierre({
  editable,
  guardando,
  onGuardar,
  registro,
  resultado,
  usuariosResponsables,
}) {
  const [responsableId, setResponsableId] = useState(
    registro?.responsablePagoEntradaId
      ? String(registro.responsablePagoEntradaId)
      : "",
  );
  const [observacion, setObservacion] = useState(
    registro?.observacionPagoEntrada || "",
  );
  const [guardado, setGuardado] = useState(false);
  const responsableActual = registro?.responsablePagoEntrada;
  const responsables =
    responsableActual &&
    !usuariosResponsables.some(
      (usuario) => Number(usuario.id) === Number(responsableActual.id),
    )
      ? [responsableActual, ...usuariosResponsables]
      : usuariosResponsables;
  const cambioPendiente =
    responsableId !==
      (registro?.responsablePagoEntradaId
        ? String(registro.responsablePagoEntradaId)
        : "") || observacion !== (registro?.observacionPagoEntrada || "");

  useEffect(() => {
    setResponsableId(
      registro?.responsablePagoEntradaId
        ? String(registro.responsablePagoEntradaId)
        : "",
    );
    setObservacion(registro?.observacionPagoEntrada || "");
    setGuardado(false);
  }, [registro]);

  const guardar = async () => {
    if (!responsableId || !registro?.id || !cambioPendiente || guardando) {
      return;
    }
    setGuardado(false);
    try {
      await onGuardar(registro.id, {
        responsableUsuarioId: Number(responsableId),
        observacion,
      });
      setGuardado(true);
    } catch {
      setGuardado(false);
    }
  };

  if (!registro) {
    return (
      <span className="text-xs font-semibold text-amber-700">
        Registro #{resultado.controlFinancieroRegistroId} no cargado
      </span>
    );
  }

  return (
    <div className="grid min-w-72 gap-2">
      <select
        value={responsableId}
        onChange={(event) => {
          setResponsableId(event.target.value);
          setGuardado(false);
        }}
        disabled={!editable || guardando}
        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-green-400 disabled:cursor-not-allowed disabled:bg-slate-50"
      >
        <option value="">Seleccionar usuario</option>
        {responsables.map((usuario) => (
          <option
            key={usuario.id}
            value={usuario.id}
            disabled={usuario.activo === false}
          >
            {usuario.nombre}
            {usuario.activo === false ? " (inactivo)" : ""}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <input
          type="text"
          value={observacion}
          onChange={(event) => {
            setObservacion(event.target.value);
            setGuardado(false);
          }}
          disabled={!editable || guardando}
          maxLength={1000}
          placeholder="Observacion"
          className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-green-400 disabled:cursor-not-allowed disabled:bg-slate-50"
        />
        <button
          type="button"
          onClick={guardar}
          disabled={!editable || guardando || !responsableId || !cambioPendiente}
          title="Guardar gestion de caja"
          aria-label="Guardar gestion de caja"
          className={`inline-flex size-8 shrink-0 items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40 ${
            guardado && !cambioPendiente
              ? "border-green-200 bg-green-50 text-green-700"
              : "border-slate-200 bg-white hover:border-green-300 hover:text-green-700"
          }`}
        >
          {guardando ? (
            <RefreshCw size={15} className="animate-spin" />
          ) : guardado && !cambioPendiente ? (
            <CheckCircle2 size={16} />
          ) : (
            <Save size={15} />
          )}
        </button>
      </div>
    </div>
  );
}

const getItemConciliacionKey = (item) =>
  item?.origen === "CIERRE"
    ? `CIERRE-${item.movimientoCajaId}`
    : `REPORTE-${item?.registroReporteId}`;

const itemContieneBusqueda = (item, busqueda) => {
  const termino = busqueda.trim().toLocaleLowerCase("es");
  if (!termino) return true;
  return [
    item.cliente,
    item.monto,
    item.fecha,
    item.recibo,
    item.cierreId,
    item.contrato,
    item.agencia,
    item.agenciaId,
    item.formaPago,
    item.responsable,
    item.archivoOrigen,
  ].some((value) =>
    String(value || "")
      .toLocaleLowerCase("es")
      .includes(termino),
  );
};

function ResumenItemConciliacionManual({ item }) {
  if (!item) return null;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-bold uppercase text-slate-500">
            {item.origen === "CIERRE" ? "CIERRE" : "REPORTE"}
          </p>
          <p className="mt-1 font-semibold text-slate-900">
            {item.cliente || "-"}
          </p>
        </div>
        <p className="text-sm font-bold text-slate-900">
          {money.format(Number(item.monto || 0))}
        </p>
      </div>
      <div className="mt-2 grid gap-1 text-xs text-slate-600 sm:grid-cols-2">
        <span>Fecha: {formatFechaCorta(item.fecha)}</span>
        {item.cierreId && <span>Cierre: {item.cierreId}</span>}
        {item.formaPago && <span>Forma de pago: {item.formaPago}</span>}
        {item.recibo && <span>Recibo: {item.recibo}</span>}
        {item.agencia && <span>Agencia: {item.agencia}</span>}
        {item.agenciaId && <span>Agencia ID: {item.agenciaId}</span>}
        {item.contrato && <span>Contrato: {item.contrato}</span>}
        {item.responsable && <span>Responsable: {item.responsable}</span>}
        {item.cobrador && <span>Cobrador: {item.cobrador}</span>}
        {item.archivoOrigen && <span>Archivo: {item.archivoOrigen}</span>}
      </div>
    </div>
  );
}

function ConciliacionManualCajaModal({
  abierto,
  cargando,
  confirmando,
  data,
  onCerrar,
  onConfirmar,
}) {
  const [busqueda, setBusqueda] = useState("");
  const [registroReporteIds, setRegistroReporteIds] = useState([]);
  const [movimientoCajaIds, setMovimientoCajaIds] = useState([]);
  const [observacion, setObservacion] = useState("");

  useEffect(() => {
    setBusqueda("");
    setRegistroReporteIds(data?.seleccionInicial?.registroReporteIds || []);
    setMovimientoCajaIds(data?.seleccionInicial?.movimientoCajaIds || []);
    setObservacion("");
  }, [data]);

  if (!abierto) return null;

  const seleccionado = data?.seleccionado || null;
  const registrosReporte = (data?.registrosReporte || []).filter((item) =>
    itemContieneBusqueda(item, busqueda),
  );
  const movimientosCierre = (data?.movimientosCierre || []).filter((item) =>
    itemContieneBusqueda(item, busqueda),
  );
  const registrosPorId = new Map(
    (data?.registrosReporte || []).map((item) => [
      Number(item.registroReporteId),
      item,
    ]),
  );
  const movimientosPorId = new Map(
    (data?.movimientosCierre || []).map((item) => [
      Number(item.movimientoCajaId),
      item,
    ]),
  );
  const totalReporte = registroReporteIds.reduce(
    (total, id) => total + Number(registrosPorId.get(Number(id))?.monto || 0),
    0,
  );
  const totalCierre = movimientoCajaIds.reduce(
    (total, id) => total + Number(movimientosPorId.get(Number(id))?.monto || 0),
    0,
  );
  const diferencia = totalReporte - totalCierre;

  const toggleId = (id, values, setter) => {
    const numericId = Number(id);
    setter(
      values.includes(numericId)
        ? values.filter((item) => item !== numericId)
        : [...values, numericId],
    );
  };

  const aplicarSugerencia = (sugerencia) => {
    if (sugerencia.lado === "REPORTE") {
      setRegistroReporteIds([
        ...new Set([
          ...registroReporteIds,
          ...sugerencia.items.map((item) => Number(item.registroReporteId)),
        ]),
      ]);
    }
    if (sugerencia.lado === "CIERRE") {
      setMovimientoCajaIds([
        ...new Set([
          ...movimientoCajaIds,
          ...sugerencia.items.map((item) => Number(item.movimientoCajaId)),
        ]),
      ]);
    }
  };

  const renderFila = (item, checked, onToggle) => {
    const key = getItemConciliacionKey(item);
    const similitud = Math.round(Number(item.score?.similitudNombre || 0) * 100);
    return (
      <label
        key={key}
        className="flex cursor-pointer gap-3 px-3 py-3 hover:bg-slate-50"
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={onToggle}
          className="mt-1"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">{item.cliente || "-"}</p>
            <p className="font-bold">{money.format(Number(item.monto || 0))}</p>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span>Fecha: {formatFechaCorta(item.fecha)}</span>
            {item.score && <span>Similitud: {similitud}%</span>}
            {item.score?.mismoMonto && (
              <span className="font-semibold text-green-700">Mismo monto</span>
            )}
            {item.cierreId && <span>Cierre: {item.cierreId}</span>}
            {item.recibo && <span>Recibo: {item.recibo}</span>}
            {item.formaPago && <span>{item.formaPago}</span>}
            {(item.agencia || item.agenciaId) && (
              <span>Agencia: {item.agencia || item.agenciaId}</span>
            )}
            {item.contrato && <span>Contrato: {item.contrato}</span>}
          </div>
        </div>
      </label>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <div className="max-h-[90vh] w-full max-w-6xl overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Conciliación manual de caja
            </h2>
            <p className="text-xs text-slate-500">
              Agrupa registros del reporte y movimientos del cierre.
            </p>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="inline-flex size-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:text-slate-800"
            aria-label="Cerrar conciliación manual"
          >
            <X size={16} />
          </button>
        </div>

        {cargando ? (
          <div className="flex min-h-72 items-center justify-center gap-2 text-sm text-slate-500">
            <RefreshCw size={17} className="animate-spin" />
            Cargando posibles coincidencias...
          </div>
        ) : (
          <div className="max-h-[calc(90vh-80px)] overflow-y-auto p-5">
            <div className="grid gap-3 lg:grid-cols-3">
              <ResumenItemConciliacionManual item={seleccionado} />
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] font-bold uppercase text-slate-500">
                  Total reporte
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {money.format(totalReporte)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200 p-3">
                <p className="text-[11px] font-bold uppercase text-slate-500">
                  Total cierre
                </p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {money.format(totalCierre)}
                </p>
                <p
                  className={`mt-1 text-sm font-bold ${
                    Math.abs(diferencia) <= 0.01
                      ? "text-green-700"
                      : "text-red-700"
                  }`}
                >
                  Diferencia: {money.format(diferencia)}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-semibold text-slate-800">
                Componentes
              </p>
              <label className="relative block sm:w-80">
                <Search
                  size={15}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(event) => setBusqueda(event.target.value)}
                  placeholder="Buscar nombre, monto, recibo o fecha"
                  className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-green-400"
                />
              </label>
            </div>

            {data?.sugerenciasCombinaciones?.length ? (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-bold uppercase text-amber-700">
                  Sugerencias
                </p>
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {data.sugerenciasCombinaciones.map((sugerencia, index) => (
                    <button
                      key={`${sugerencia.lado}-${index}`}
                      type="button"
                      onClick={() => aplicarSugerencia(sugerencia)}
                      className="rounded-lg border border-amber-200 bg-white p-3 text-left text-xs hover:bg-amber-100"
                    >
                      <p className="font-bold text-slate-800">
                        {sugerencia.lado === "REPORTE"
                          ? "CombinaciÃ³n reporte"
                          : "CombinaciÃ³n cierre"}{" "}
                        {money.format(Number(sugerencia.total || 0))}
                      </p>
                      <ul className="mt-1 space-y-1 text-slate-600">
                        {sugerencia.items.map((item) => (
                          <li key={getItemConciliacionKey(item)}>
                            {item.cliente || "-"} -{" "}
                            {money.format(Number(item.monto || 0))}
                          </li>
                        ))}
                      </ul>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              <div className="overflow-hidden rounded-lg border border-slate-200">
                <div className="flex items-center justify-between bg-slate-50 px-3 py-2">
                  <p className="text-xs font-bold uppercase text-slate-600">
                    Registros reporte
                  </p>
                  <p className="text-xs font-bold text-slate-800">
                    {money.format(totalReporte)}
                  </p>
                </div>
                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {registrosReporte.length ? (
                    registrosReporte.map((item) =>
                      renderFila(
                        item,
                        registroReporteIds.includes(
                          Number(item.registroReporteId),
                        ),
                        () =>
                          toggleId(
                            item.registroReporteId,
                            registroReporteIds,
                            setRegistroReporteIds,
                          ),
                      ),
                    )
                  ) : (
                    <p className="px-3 py-8 text-center text-sm text-slate-500">
                      No hay registros disponibles.
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200">
                <div className="flex items-center justify-between bg-slate-50 px-3 py-2">
                  <p className="text-xs font-bold uppercase text-slate-600">
                    Movimientos cierre
                  </p>
                  <p className="text-xs font-bold text-slate-800">
                    {money.format(totalCierre)}
                  </p>
                </div>
                <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {movimientosCierre.length ? (
                    movimientosCierre.map((item) =>
                      renderFila(
                        item,
                        movimientoCajaIds.includes(Number(item.movimientoCajaId)),
                        () =>
                          toggleId(
                            item.movimientoCajaId,
                            movimientoCajaIds,
                            setMovimientoCajaIds,
                          ),
                      ),
                    )
                  ) : (
                    <p className="px-3 py-8 text-center text-sm text-slate-500">
                      No hay movimientos disponibles.
                    </p>
                  )}
                </div>
              </div>
            </div>

            <label className="mt-4 grid gap-1 text-xs font-semibold text-slate-600">
              Observación opcional
              <textarea
                value={observacion}
                onChange={(event) => setObservacion(event.target.value)}
                maxLength={1000}
                rows={3}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-normal text-slate-700 outline-none focus:border-green-400"
              />
            </label>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onCerrar}
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() =>
                  onConfirmar({
                    registroReporteIds,
                    movimientoCajaIds,
                    observacion,
                  })
                }
                disabled={
                  confirmando ||
                  !registroReporteIds.length ||
                  !movimientoCajaIds.length
                }
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Link2 size={16} />
                {confirmando
                  ? "Confirmando..."
                  : "Confirmar conciliación manual"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function VistaConciliacionCaja({
  conciliacion,
  error,
  resultados,
  registrosCaja,
  onReconciliar,
  onGuardarGestionCaja,
  onAbrirConciliacionManual,
  onDeshacerConciliacionManual,
  reconciliando,
  guardandoGestionId,
  deshaciendoRelacionId,
  usuariosResponsables,
  editable,
}) {
  const [filtro, setFiltro] = useState("TODOS");
  const registrosCajaPorId = useMemo(
    () =>
      new Map(
        (registrosCaja || []).map((registro) => [Number(registro.id), registro]),
      ),
    [registrosCaja],
  );

  if (!conciliacion) {
    return (
      <div className="p-10 text-center">
        <DollarSign className="mx-auto text-slate-400" size={36} />
        <h3 className="mt-3 font-semibold ">
          Conciliación de caja no ejecutada
        </h3>
        <p className="mx-auto mt-1 max-w-2xl text-sm text-slate-500">
          {error ||
            "Compara los pagos del reporte con movimientos CUOTA del mismo dia y cliente, incluyendo pagos agrupados que cubren varias cuotas."}
        </p>
        <button
          type="button"
          onClick={onReconciliar}
          disabled={reconciliando}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
        >
          <RefreshCw size={16} className={reconciliando ? "animate-spin" : ""} />
          {reconciliando ? "Conciliando..." : "Reconciliar caja"}
        </button>
      </div>
    );
  }

  const resumen = {
    ...resumenConciliacionCajaInicial,
    ...(conciliacion.resumen || {}),
  };
  const pendientes = resumen.pendienteRevision + resumen.fechaInvalida;
  const visibles = resultados.filter((resultado) => {
    if (filtro === "TODOS") return true;
    if (filtro === "DIFERENCIAS") {
      return ["MONTO_DIFERENTE", "NO_EN_CIERRE", "SOLO_EN_CIERRE"].includes(
        resultado.estado,
      );
    }
    if (filtro === "PENDIENTES") {
      return ["PENDIENTE_REVISION", "FECHA_INVALIDA"].includes(
        resultado.estado,
      );
    }
    return resultado.estado === filtro;
  });

  return (
    <div className="space-y-5 p-4">
      <div className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-emerald-950">
            Conciliación de caja - Última ejecución:{" "}
            {formatFechaHora(conciliacion.createdAt)}
          </p>
          <p className="mt-1 text-xs text-emerald-800">
            Origen: {conciliacion.origen || "MANUAL"} - Fechas:{" "}
            {(conciliacion.fechas || []).map(formatFechaCorta).join(", ") ||
              "sin fechas válidas"}
          </p>
          <p className="mt-1 text-xs text-emerald-800">
            Regla automática: fecha + cliente exacto, con al menos 90% de
            similitud o abreviado al final + monto exacto o suma exacta de
            varias cuotas. La agencia no participa.
          </p>
        </div>
        <button
          type="button"
          onClick={onReconciliar}
          disabled={reconciliando}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
        >
          <RefreshCw size={16} className={reconciliando ? "animate-spin" : ""} />
          {reconciliando ? "Conciliando..." : "Reconciliar caja"}
        </button>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Pagos reporte" value={resumen.totalRegistrosReporte} icon={<DollarSign size={19} />} />
        <StatCard label="Coinciden" value={resumen.coinciden} icon={<CheckCircle2 size={19} />} />
        <StatCard label="Monto diferente" value={resumen.montoDiferente} icon={<AlertTriangle size={19} />} tone="red" />
        <StatCard label="No registrados" value={resumen.noEnCierre} icon={<AlertTriangle size={19} />} tone="blue" />
        <StatCard label="Solo en cierre" value={resumen.soloEnCierre} icon={<DollarSign size={19} />} tone="violet" />
        <StatCard label="Pendientes" value={pendientes} icon={<AlertTriangle size={19} />} tone="amber" />
      </section>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
        <div><p className="text-xs font-semibold uppercase text-slate-500">Monto reporte</p><p className="font-bold">{money.format(resumen.montoTotalReporte)}</p></div>
        <div><p className="text-xs font-semibold uppercase text-slate-500">Monto cierre</p><p className="font-bold">{money.format(resumen.montoTotalCierre)}</p></div>
        <div><p className="text-xs font-semibold uppercase text-slate-500">Diferencia total</p><p className={`font-bold ${Math.abs(resumen.diferenciaTotal) <= 0.01 ? "text-green-700" : "text-red-700"}`}>{money.format(resumen.diferenciaTotal)}</p></div>
      </div>

      <div className="flex flex-wrap gap-2">
        {filtrosConciliacionCaja.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFiltro(item.id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              filtro === item.id
                ? "border-green-600 bg-green-600 text-white"
                : "border-slate-200 bg-white text-slate-600 hover:border-green-300"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-100 text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="whitespace-nowrap px-3 py-3 font-semibold">Fecha</th>
              <th className="min-w-60 px-3 py-3 font-semibold">Cliente</th>
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">Reporte</th>
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">Cierre</th>
              <th className="whitespace-nowrap px-3 py-3 text-right font-semibold">Diferencia</th>
              <th className="whitespace-nowrap px-3 py-3 font-semibold">Estado</th>
              <th className="min-w-72 px-3 py-3 font-semibold">Gestion</th>
              <th className="whitespace-nowrap px-3 py-3 font-semibold">Auditoría</th>
            </tr>
          </thead>
          <tbody>
            {visibles.length ? visibles.map((resultado) => {
              const reporte = resultado.auditoria?.reporte;
              const cierre = resultado.auditoria?.cierre;
              const tipoCoincidencia = resultado.tipoCoincidencia || "";
              const esCoincidenciaAgrupada =
                tipoCoincidencia.includes("CUOTAS_AGRUPADAS");
              const tipoNombreCompatible = tipoCoincidencia.replace(
                "_CUOTAS_AGRUPADAS",
                "",
              );
              const mostrarObservacionNombre = [
                "NOMBRE_SIMILAR",
                "NOMBRE_TRUNCADO",
                "NOMBRE_PARCIAL",
              ].includes(tipoNombreCompatible);
              const observacionNombre =
                tipoNombreCompatible === "NOMBRE_TRUNCADO"
                  ? "Nombre abreviado compatible"
                  : tipoNombreCompatible === "NOMBRE_PARCIAL"
                    ? "Nombre parcial en cierre"
                    : `Nombre similar: ${Math.round(
                        Number(resultado.similitudCliente || 0) * 100,
                      )}%`;
              const registroCaja = registrosCajaPorId.get(
                Number(resultado.controlFinancieroRegistroId),
              );
              const registrosManual = Array.isArray(resultado.registrosReporte)
                ? resultado.registrosReporte
                : [];
              const movimientosManual = Array.isArray(resultado.movimientosCierre)
                ? resultado.movimientosCierre
                : [];
              const esManual =
                resultado.tipoCoincidencia === "MANUAL" ||
                Boolean(
                  resultado.conciliacionManualId ||
                    resultado.conciliacionManual?.id,
                );
              const conciliacionManualId =
                resultado.conciliacionManualId || resultado.conciliacionManual?.id;
              const puedeConciliarManual =
                editable &&
                ((resultado.estado === "NO_EN_CIERRE" &&
                  resultado.controlFinancieroRegistroId) ||
                  (resultado.estado === "SOLO_EN_CIERRE" &&
                    resultado.movimientoCajaId));
              return (
                <tr key={resultado.id} className="border-t border-slate-100 align-top hover:bg-slate-50">
                  <td className="whitespace-nowrap px-3 py-3">{formatFechaCorta(resultado.fechaReporteRegistro || resultado.fechaCierre)}</td>
                  <td className="px-3 py-3">
                    <p className="font-medium">{resultado.clienteReporte || resultado.clienteCierre || resultado.entidadCierre || "-"}</p>
                    {mostrarObservacionNombre && (
                      <p className="mt-1 text-xs font-semibold text-amber-700">
                        {observacionNombre}
                        </p>
                    )}
                    {esCoincidenciaAgrupada && (
                      <p className="mt-1 text-xs font-semibold text-emerald-700">
                        Pago agrupado:{" "}
                        {resultado.agrupacionCaja?.totalRegistrosAgrupados ||
                          0}{" "}
                        cuotas
                      </p>
                    )}
                    {resultado.clienteReporte && resultado.clienteCierre && resultado.clienteReporte !== resultado.clienteCierre && (
                      <p className="mt-1 text-xs text-slate-500">Cierre: {resultado.clienteCierre}</p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-medium">{resultado.controlFinancieroRegistroId ? money.format(resultado.montoReporte) : "-"}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-medium">{resultado.movimientoCajaId ? money.format(resultado.montoCierre) : "-"}</td>
                  <td className={`whitespace-nowrap px-3 py-3 text-right font-bold ${Math.abs(resultado.diferencia) <= 0.01 ? "text-green-700" : "text-red-700"}`}>{money.format(resultado.diferencia)}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <EstadoConciliacionBadge estado={resultado.estado} />
                      {esManual && (
                        <span className="inline-flex rounded-full border border-cyan-200 bg-cyan-50 px-2 py-1 text-[10px] font-bold text-cyan-700">
                          MANUAL
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="grid gap-2">
                      {resultado.estado === "NO_EN_CIERRE" &&
                      resultado.controlFinancieroRegistroId ? (
                        <GestionCajaNoEnCierre
                          editable={editable}
                          guardando={
                            guardandoGestionId ===
                            resultado.controlFinancieroRegistroId
                          }
                          onGuardar={onGuardarGestionCaja}
                          registro={registroCaja}
                          resultado={resultado}
                          usuariosResponsables={usuariosResponsables}
                        />
                      ) : null}
                      {puedeConciliarManual && (
                        <button
                          type="button"
                          onClick={() => onAbrirConciliacionManual(resultado)}
                          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50"
                        >
                          <Link2 size={15} />
                          Conciliar manualmente
                        </button>
                      )}
                      {esManual && conciliacionManualId && (
                        <button
                          type="button"
                          onClick={() =>
                            onDeshacerConciliacionManual(
                              conciliacionManualId,
                            )
                          }
                          disabled={
                            deshaciendoRelacionId ===
                            conciliacionManualId
                          }
                          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Undo2 size={15} />
                          {deshaciendoRelacionId ===
                          conciliacionManualId
                            ? "Deshaciendo..."
                            : "Deshacer conciliación manual"}
                        </button>
                      )}
                      {!puedeConciliarManual && !esManual && (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <details className="min-w-56 text-xs text-slate-600">
                      <summary className="cursor-pointer font-semibold text-green-700">Ver detalle</summary>
                      <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                        <div>
                          <p className="font-bold text-slate-800">REPORTE</p>
                          {registrosManual.length ? (
                            <div className="mt-1 space-y-1">
                              {registrosManual.map((item) => (
                                <div
                                  key={item.registroReporteId}
                                  className="rounded border border-slate-100 p-2"
                                >
                                  <p className="font-semibold text-slate-700">
                                    {money.format(Number(item.monto || 0))} -{" "}
                                    {item.cliente || "-"}
                                  </p>
                                  <p>Registro: {item.registroReporteId || "-"}</p>
                                  <p>Fecha original: {item.fechaOriginal || "-"}</p>
                                  <p>Contrato: {item.contrato || "-"}</p>
                                  <p>Cobrador: {item.usuarioCobrador || "-"}</p>
                                  <p>Agencia: {item.agencia || "-"}</p>
                                  <p>Archivo: {item.archivoOrigen || "-"}</p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <>
                              <p>Registro: {resultado.controlFinancieroRegistroId || "-"}</p>
                              <p>Fecha original: {reporte?.fechaOriginal || "-"}</p>
                              <p>Contrato: {reporte?.contrato || "-"}</p>
                              <p>Cobrador: {reporte?.usuarioCobrador || "-"}</p>
                              <p>Agencia: {reporte?.agencia || "-"}</p>
                              <p>Archivo: {reporte?.archivoOrigen || "-"}</p>
                            </>
                          )}
                        </div>
                        <div className="border-t border-slate-100 pt-2">
                          <p className="font-bold text-slate-800">CIERRE</p>
                          {movimientosManual.length ? (
                            <div className="mt-1 space-y-1">
                              {movimientosManual.map((item) => (
                                <div
                                  key={item.movimientoCajaId}
                                  className="rounded border border-slate-100 p-2"
                                >
                                  <p className="font-semibold text-slate-700">
                                    {money.format(Number(item.monto || 0))} -{" "}
                                    {item.cliente || item.entidad || "-"}
                                  </p>
                                  <p>Cierre: {item.cierreId || "-"}</p>
                                  <p>Movimiento: {item.movimientoCajaId || "-"}</p>
                                  <p>Cliente ID: {item.clienteId || "-"}</p>
                                  <p>Entidad: {item.entidad || "-"}</p>
                                  <p>Responsable: {item.responsable || "-"}</p>
                                  <p>Forma de pago: {item.formaPago || "-"}</p>
                                  <p>Agencia ID: {item.agenciaId || "-"}</p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <>
                              <p>Cierre: {resultado.cierreId || "-"}</p>
                              <p>Movimiento: {resultado.movimientoCajaId || "-"}</p>
                              <p>Cliente ID: {resultado.clienteId || "-"}</p>
                              <p>Entidad: {cierre?.entidad || "-"}</p>
                              <p>Responsable: {cierre?.responsable || "-"}</p>
                              <p>Forma de pago: {cierre?.formaPago || "-"}</p>
                              <p>Agencia ID: {cierre?.agenciaId || "-"}</p>
                            </>
                          )}
                        </div>
                      </div>
                    </details>
                  </td>
                </tr>
              );
            }) : (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">No hay resultados para los filtros seleccionados.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TablaResumenCaja({
  filas,
  total,
  agenciaSeleccionada,
  onSeleccionarAgencia,
}) {
  return (
    <div>
      <div className="flex flex-col gap-1 bg-green-600 px-4 py-2 text-white sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm font-bold uppercase">Resumen general</span>
        <span className="text-xs text-green-50">
          Selecciona una agencia para filtrar sus cuotas
        </span>
      </div>
      <div className="w-full">
        <table className="w-full table-fixed text-xs sm:text-sm">
          <thead className="bg-slate-100 text-left text-xs uppercase tracking-wide ">
            <tr>
              <th className="w-[34%] px-2 py-2 font-semibold sm:px-3">Agencia</th>
              <th className="w-[22%] px-1 py-2 text-right font-semibold sm:px-3">
                Uphone
              </th>
              <th className="w-[22%] px-1 py-2 text-right font-semibold sm:px-3">
                CrediTV
              </th>
              <th className="w-[22%] px-1 py-2 text-right font-semibold sm:px-3">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => {
              const seleccionada = agenciaSeleccionada === fila.agencia;
              const seleccionar = () => onSeleccionarAgencia(fila.agencia);

              return (
                <tr
                  key={fila.agencia}
                  role="button"
                  tabIndex={0}
                  aria-pressed={seleccionada}
                  onClick={seleccionar}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      seleccionar();
                    }
                  }}
                  className={`cursor-pointer border-t transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-green-400 ${
                    seleccionada
                      ? "border-green-200 bg-green-100"
                      : "border-slate-100 hover:bg-green-50"
                  }`}
                >
                  <td className="break-words px-2 py-2 font-medium  sm:px-3">
                    {fila.agencia}
                  </td>
                  <td className="break-all px-1 py-2 text-right text-slate-700 sm:px-3">
                    {money.format(fila.uphone)}
                  </td>
                  <td className="break-all px-1 py-2 text-right text-slate-700 sm:px-3">
                    {money.format(fila.creditv)}
                  </td>
                  <td className="break-all px-1 py-2 text-right font-semibold  sm:px-3">
                    {money.format(fila.total)}
                  </td>
                </tr>
              );
            })}
            <tr className="border-t-2 border-slate-300 bg-green-50 font-bold ">
              <td className="px-2 py-2 sm:px-3">{total.agencia}</td>
              <td className="break-all px-1 py-2 text-right sm:px-3">
                {money.format(total.uphone)}
              </td>
              <td className="break-all px-1 py-2 text-right sm:px-3">
                {money.format(total.creditv)}
              </td>
              <td className="break-all px-1 py-2 text-right sm:px-3">
                {money.format(total.total)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TablaCuotasCaja({ producto, registros }) {
  const total = redondearMoneda(
    registros.reduce(
      (acumulado, registro) => acumulado + Number(registro.pagosCuotas || 0),
      0,
    ),
  );

  return (
    <section>
      <div className="bg-green-600 px-4 py-2 text-sm font-bold uppercase text-white">
        {producto}
      </div>
      <div className="divide-y divide-slate-100">
        <div className="hidden bg-slate-700 px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-white xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1.15fr)] xl:gap-3">
          <span>Operacion</span>
          <span>Cliente y vendedor</span>
          <span>Cobro</span>
          <span className="text-right">Valor y archivo</span>
        </div>
        {registros.length ? (
          registros.map((registro) => (
            <article
              key={registro.id}
              className="grid min-w-0 gap-3 px-3 py-3 text-xs hover:bg-slate-50 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_minmax(0,1fr)_minmax(0,1.15fr)]"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
                  Operacion
                </p>
                <p className="break-words font-semibold ">
                  {registro.contrato || "-"}
                </p>
                <p className="mt-1 break-words ">
                  {registro.fecha || "-"} · {registro.agencia || "-"}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
                  Cliente y vendedor
                </p>
                <p className="break-words font-medium text-slate-800">
                  {registro.cliente || "-"}
                </p>
                <p className="mt-1 break-words ">
                  {registro.vendedor || "-"}
                </p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
                  Cobro
                </p>
                <p className="break-words text-slate-700">
                  {registro.usuarioCobrador || "-"}
                </p>
                <p className="mt-1 break-words text-slate-500">
                  Cuotas: {registro.numeroCuotas || "-"}
                </p>
              </div>
              <div className="min-w-0 sm:text-right">
                <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
                  Valor y archivo
                </p>
                <p className="font-semibold ">
                  {money.format(Number(registro.pagosCuotas || 0))}
                </p>
                <p className="mt-1 break-all text-[11px] text-slate-500">
                  {registro.archivoOrigen || "-"}
                </p>
              </div>
            </article>
          ))
        ) : (
          <p className="px-3 py-6 text-center text-sm text-slate-500">
            No existen cuotas de {producto} para este reporte.
          </p>
        )}
        <div className="flex items-center justify-end gap-3 border-t-2 border-slate-300 bg-slate-50 px-3 py-3 text-sm font-bold ">
          <span>TOTAL</span>
          <span>{money.format(total)}</span>
        </div>
      </div>
    </section>
  );
}

function VistaCaja({ resumen, registros }) {
  const [agenciaSeleccionada, setAgenciaSeleccionada] = useState(null);
  const registrosFiltrados = agenciaSeleccionada
    ? registros.filter(
        (registro) =>
          String(registro.agencia || "").toUpperCase() === agenciaSeleccionada,
      )
    : registros;

  const seleccionarAgencia = (agencia) => {
    setAgenciaSeleccionada((actual) => (actual === agencia ? null : agencia));
  };

  return (
    <div className="space-y-8 pb-6">
      <TablaResumenCaja
        filas={resumen.filas}
        total={resumen.total}
        agenciaSeleccionada={agenciaSeleccionada}
        onSeleccionarAgencia={seleccionarAgencia}
      />
      {agenciaSeleccionada && (
        <div className="mx-4 flex flex-col gap-2 rounded-lg border border-green-200 bg-green-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-green-800">
            Mostrando cuotas de: {agenciaSeleccionada}
          </p>
          <button
            type="button"
            onClick={() => setAgenciaSeleccionada(null)}
            className="text-left text-sm font-semibold text-green-700 hover:text-green-900 sm:text-right"
          >
            Quitar filtro
          </button>
        </div>
      )}
      {PRODUCTOS_CAJA.map((producto) => (
        <TablaCuotasCaja
          key={producto}
          producto={producto}
          registros={registrosFiltrados.filter(
            (registro) =>
              String(registro.producto || "").toUpperCase() === producto,
          )}
        />
      ))}
    </div>
  );
}

function FilaRegistroVenta({
  editable,
  guardando,
  onGuardar,
  registro,
  tipo,
  usuariosResponsables,
}) {
  const [estado, setEstado] = useState(
    registro.estadoPagoEntrada || "PENDIENTE",
  );
  const [responsableId, setResponsableId] = useState(
    registro.responsablePagoEntradaId
      ? String(registro.responsablePagoEntradaId)
      : "",
  );
  const [observacion, setObservacion] = useState(
    registro.observacionPagoEntrada || "",
  );
  const [guardado, setGuardado] = useState(false);
  const tieneEntrada = Number(registro.entradas || 0) > 0;
  const esCelular = tipo === "ventasCelular";
  const responsableActual = registro.responsablePagoEntrada;
  const responsables =
    responsableActual &&
    !usuariosResponsables.some(
      (usuario) => Number(usuario.id) === Number(responsableActual.id),
    )
      ? [responsableActual, ...usuariosResponsables]
      : usuariosResponsables;
  const cambioPendiente =
    estado !== (registro.estadoPagoEntrada || "PENDIENTE") ||
    responsableId !==
      (registro.responsablePagoEntradaId
        ? String(registro.responsablePagoEntradaId)
        : "") ||
    observacion !== (registro.observacionPagoEntrada || "");

  useEffect(() => {
    setEstado(registro.estadoPagoEntrada || "PENDIENTE");
    setResponsableId(
      registro.responsablePagoEntradaId
        ? String(registro.responsablePagoEntradaId)
        : "",
    );
    setObservacion(registro.observacionPagoEntrada || "");
  }, [registro]);

  const guardar = async () => {
    if (!responsableId || !cambioPendiente || guardando) return;
    setGuardado(false);
    try {
      await onGuardar(registro.id, {
        estado,
        responsableUsuarioId: Number(responsableId),
        observacion,
      });
      setGuardado(true);
    } catch {
      setGuardado(false);
    }
  };

  return (
    <article className="grid min-w-0 gap-3 px-3 py-3 text-xs hover:bg-slate-50 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_2.25rem] xl:items-start xl:gap-2">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
          Operacion
        </p>
        <p className="break-words font-semibold ">
          {registro.contrato || "-"}
        </p>
        <p className="mt-1 break-words text-slate-500">
          {registro.fecha || "-"}
        </p>
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
          Cliente y vendedor
        </p>
        <p className="break-words font-medium text-slate-800">
          {registro.cliente || "-"}
        </p>
        <p className="mt-1 break-words text-slate-500">
          {registro.vendedor || "-"}
        </p>
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
          Equipo
        </p>
        <p className="break-words text-slate-700">{registro.modelo || "-"}</p>
        {esCelular && (
          <p className="mt-1 break-all font-medium text-slate-500">
            IMEI: {registro.imei || "-"}
          </p>
        )}
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
          Valores
        </p>
        <p className="font-semibold ">
          {money.format(Number(registro.ventas || 0))}
        </p>
        <p className="mt-1 font-medium text-green-700">
          Entrada: {money.format(Number(registro.entradas || 0))}
        </p>
      </div>
      {tieneEntrada ? (
        <>
          <div className="min-w-0">
            <p className="mb-1 text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
              Estado
            </p>
            <select
              value={estado}
              onChange={(event) => {
                setEstado(event.target.value);
                setGuardado(false);
              }}
              disabled={!editable || guardando}
              className={`w-full min-w-0 rounded-md border px-2 py-1.5 text-[11px] font-semibold outline-none focus:border-green-400 disabled:cursor-not-allowed disabled:opacity-70 ${
                estado === "PAGADO"
                  ? "border-green-200 bg-green-50 text-green-700"
                  : "border-amber-200 bg-amber-50 text-amber-700"
              }`}
              aria-label={`Estado del pago del contrato ${registro.contrato || registro.id}`}
            >
              <option value="PENDIENTE">PENDIENTE</option>
              <option value="PAGADO">PAGADO</option>
            </select>
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
              Responsable
            </p>
            <select
              value={responsableId}
              onChange={(event) => {
                setResponsableId(event.target.value);
                setGuardado(false);
              }}
              disabled={!editable || guardando}
              className="w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-green-400 disabled:cursor-not-allowed disabled:bg-slate-50"
              aria-label={`Responsable del pago del contrato ${registro.contrato || registro.id}`}
            >
              <option value="">Seleccionar usuario</option>
              {responsables.map((usuario) => (
                <option
                  key={usuario.id}
                  value={usuario.id}
                  disabled={usuario.activo === false}
                >
                  {usuario.nombre}
                  {usuario.activo === false ? " (inactivo)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0 sm:col-span-2 xl:col-span-1">
            <p className="mb-1 text-[10px] font-semibold uppercase text-slate-400 xl:hidden">
              Observacion
            </p>
            <input
              type="text"
              value={observacion}
              onChange={(event) => {
                setObservacion(event.target.value);
                setGuardado(false);
              }}
              disabled={!editable || guardando}
              maxLength={1000}
              placeholder="Observacion del pago"
              className="w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-green-400 disabled:cursor-not-allowed disabled:bg-slate-50"
              aria-label={`Observacion del pago del contrato ${registro.contrato || registro.id}`}
            />
          </div>
          <div className="flex min-w-0 items-end justify-end sm:col-span-2 xl:col-span-1">
            <button
              type="button"
              onClick={guardar}
              disabled={
                !editable || guardando || !responsableId || !cambioPendiente
              }
              title={
                !editable
                  ? "El reporte no est? activo"
                  : !responsableId
                    ? "Selecciona un responsable"
                    : "Guardar gestion del pago"
              }
              aria-label="Guardar gestion del pago"
              className={`inline-flex size-8 items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40 ${
                guardado && !cambioPendiente
                  ? "border-green-200 bg-green-50 text-green-700"
                  : "border-slate-200 bg-white  hover:border-green-300 hover:text-green-700"
              }`}
            >
              {guardando ? (
                <RefreshCw size={15} className="animate-spin" />
              ) : guardado && !cambioPendiente ? (
                <CheckCircle2 size={16} />
              ) : (
                <Save size={15} />
              )}
            </button>
          </div>
        </>
      ) : (
        <div className="flex min-h-8 items-center text-slate-400 sm:col-span-2 xl:col-span-4">
          Sin valor de entrada
        </div>
      )}
    </article>
  );
}

function TablaRegistros({
  tipo,
  registros,
  usuariosResponsables,
  onGuardarPago,
  guardandoPagoId,
  editable,
}) {
  if (!registros.length) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        No existen registros para la sección seleccionada.
      </div>
    );
  }

  return (
    <div className="min-w-0 divide-y divide-slate-100">
      <div className="hidden bg-slate-100 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide  xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,0.85fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_2.25rem] xl:gap-2">
        <span>Operacion</span>
        <span>Cliente y vendedor</span>
        <span>Equipo</span>
        <span>Valores</span>
        <span>Estado</span>
        <span>Responsable</span>
        <span>Observacion</span>
        <span />
      </div>
      {registros.map((registro) => (
        <FilaRegistroVenta
          key={registro.id}
          editable={editable}
          guardando={guardandoPagoId === registro.id}
          onGuardar={onGuardarPago}
          registro={registro}
          tipo={tipo}
          usuariosResponsables={usuariosResponsables}
        />
      ))}
    </div>
  );
}

export default function ControlFinanciero() {
  const [cargas, setCargas] = useState([]);
  const [cargaSeleccionada, setCargaSeleccionada] = useState(null);
  const [registros, setRegistros] = useState(registrosIniciales);
  const [filtros, setFiltros] = useState(filtrosIniciales);
  const [filtrosAplicados, setFiltrosAplicados] = useState(filtrosIniciales);
  const [pagina, setPagina] = useState(1);
  const [paginacion, setPaginacion] = useState({
    pagina: 1,
    total: 0,
    totalPaginas: 1,
  });
  const [tabActivo, setTabActivo] = useState("caja");
  const [busqueda, setBusqueda] = useState("");
  const [soloConEntrada, setSoloConEntrada] = useState(false);
  const [loadingCargas, setLoadingCargas] = useState(true);
  const [loadingDetalle, setLoadingDetalle] = useState(false);
  const [anulandoCarga, setAnulandoCarga] = useState(null);
  const [consolidadoVentas, setConsolidadoVentas] = useState(null);
  const [exportandoExcel, setExportandoExcel] = useState(false);
  const [usuariosResponsables, setUsuariosResponsables] = useState([]);
  const [guardandoPagoId, setGuardandoPagoId] = useState(null);
  const [conciliacionEntradas, setConciliacionEntradas] = useState(null);
  const [errorConciliacion, setErrorConciliacion] = useState("");
  const [reconciliandoEntradas, setReconciliandoEntradas] = useState(false);
  const [revisandoConciliacionId, setRevisandoConciliacionId] =
    useState(null);
  const [conciliacionCaja, setConciliacionCaja] = useState(null);
  const [errorConciliacionCaja, setErrorConciliacionCaja] = useState("");
  const [reconciliandoCaja, setReconciliandoCaja] = useState(false);
  const [modalConciliacionManualCaja, setModalConciliacionManualCaja] =
    useState({
      abierto: false,
      cargando: false,
      data: null,
    });
  const [confirmandoConciliacionManualCaja, setConfirmandoConciliacionManualCaja] =
    useState(false);
  const [deshaciendoConciliacionManualCajaId, setDeshaciendoConciliacionManualCajaId] =
    useState(null);

  const cargarConciliacionEntradas = useCallback(async (cargaId, signal) => {
    if (!cargaId) {
      setConciliacionEntradas(null);
      setErrorConciliacion("");
      return;
    }

    try {
      const { data } = await api.get(
        `/api/contabilidad/control-financiero/cargas/${cargaId}/conciliacion-entradas`,
        { signal },
      );
      if (signal?.aborted) return;
      setConciliacionEntradas(data.conciliacion || null);
      setErrorConciliacion(data.conciliacion ? "" : data.message || "");
    } catch (error) {
      if (signal?.aborted) return;
      setConciliacionEntradas(null);
      setErrorConciliacion(
        getErrorMessage(
          error,
          "No se pudo consultar la conciliación de entradas.",
        ),
      );
    }
  }, []);

  const cargarConciliacionCaja = useCallback(async (cargaId, signal) => {
    if (!cargaId) {
      setConciliacionCaja(null);
      setErrorConciliacionCaja("");
      return;
    }

    try {
      const { data } = await api.get(
        `/api/contabilidad/control-financiero/cargas/${cargaId}/conciliacion-caja`,
        { signal },
      );
      if (signal?.aborted) return;
      setConciliacionCaja(data.conciliacion || null);
      setErrorConciliacionCaja(data.conciliacion ? "" : data.message || "");
    } catch (error) {
      if (signal?.aborted) return;
      setConciliacionCaja(null);
      setErrorConciliacionCaja(
        getErrorMessage(error, "No se pudo consultar la conciliacion de caja."),
      );
    }
  }, []);

  const cargarDetalle = useCallback(async (id, signal) => {
    if (!id) {
      setLoadingDetalle(false);
      setConsolidadoVentas(null);
      setCargaSeleccionada(null);
      setRegistros(registrosIniciales);
      setConciliacionEntradas(null);
      setErrorConciliacion("");
      setConciliacionCaja(null);
      setErrorConciliacionCaja("");
      return;
    }

    try {
      setLoadingDetalle(true);
      const { data } = await api.get(
        `/api/contabilidad/control-financiero/cargas/${id}`,
        { signal },
      );
      if (signal?.aborted) return;
      setConsolidadoVentas(null);
      setCargaSeleccionada(data.carga || null);
      setRegistros(data.registros || registrosIniciales);
      await Promise.all([
        cargarConciliacionEntradas(id, signal),
        cargarConciliacionCaja(id, signal),
      ]);
    } catch (error) {
      if (signal?.aborted) return;
      setCargaSeleccionada(null);
      setRegistros(registrosIniciales);
      setConciliacionEntradas(null);
      setConciliacionCaja(null);
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo cargar el detalle financiero."),
        "error",
      );
    } finally {
      if (!signal?.aborted) setLoadingDetalle(false);
    }
  }, [cargarConciliacionCaja, cargarConciliacionEntradas]);

  const cargarConsolidadoVentas = useCallback(async (filtrosConsulta, signal) => {
    if (filtrosConsulta.estado !== "ACTIVA") return;

    try {
      setLoadingDetalle(true);
      const params = Object.fromEntries(
        Object.entries({
          fechaInicio: filtrosConsulta.fechaInicio,
          fechaFin: filtrosConsulta.fechaFin,
        }).filter(([, value]) => value),
      );
      const { data } = await api.get(
        "/api/contabilidad/control-financiero/cargas/consolidado-ventas",
        { params, signal },
      );
      if (signal?.aborted) return;

      setConsolidadoVentas(data.resumen || null);
      setCargaSeleccionada(null);
      setConciliacionEntradas(null);
      setErrorConciliacion("");
      setConciliacionCaja(null);
      setErrorConciliacionCaja("");
      setRegistros({
        caja: [],
        ventasTv: data.registros?.ventasTv || [],
        ventasCelular: data.registros?.ventasCelular || [],
      });
      setTabActivo("ventasTv");
      setBusqueda("");
    } catch (error) {
      if (signal?.aborted) return;
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo consolidar las cargas activas."),
        "error",
      );
    } finally {
      if (!signal?.aborted) setLoadingDetalle(false);
    }
  }, []);

  const cargarCargas = useCallback(async (signal) => {
    try {
      setLoadingCargas(true);
      const params = {
        pagina,
        limite: 20,
        ...Object.fromEntries(
          Object.entries(filtrosAplicados).filter(([, value]) => value),
        ),
      };
      const { data } = await api.get(
        "/api/contabilidad/control-financiero/cargas",
        { params, signal },
      );
      if (signal?.aborted) return;
      const nuevasCargas = data.cargas || [];
      setCargas(nuevasCargas);
      setPaginacion(
        data.paginacion || { pagina, total: 0, totalPaginas: 1 },
      );

      if (nuevasCargas.length && filtrosAplicados.estado === "ACTIVA" && (filtrosAplicados.fechaInicio || filtrosAplicados.fechaFin)) {
        await cargarConsolidadoVentas(filtrosAplicados, signal);
      } else {
        await cargarDetalle(nuevasCargas[0]?.id || null, signal);
      }
    } catch (error) {
      if (signal?.aborted) return;
      setCargas([]);
      setConsolidadoVentas(null);
      setCargaSeleccionada(null);
      setRegistros(registrosIniciales);
      setConciliacionEntradas(null);
      setErrorConciliacion("");
      setConciliacionCaja(null);
      setErrorConciliacionCaja("");
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo cargar el control financiero."),
        "error",
      );
    } finally {
      if (!signal?.aborted) setLoadingCargas(false);
    }
  }, [cargarConsolidadoVentas, cargarDetalle, filtrosAplicados, pagina]);

  useEffect(() => {
    const controller = new AbortController();
    cargarCargas(controller.signal);
    return () => controller.abort();
  }, [cargarCargas]);

  useEffect(() => {
    if (filtros.fechaInicio && filtros.fechaFin && filtros.fechaInicio > filtros.fechaFin) return;
    const timeout = window.setTimeout(() => {
      setPagina(1);
      setFiltrosAplicados(filtros);
    }, 400);
    return () => window.clearTimeout(timeout);
  }, [filtros]);

  useEffect(() => {
    const cargarResponsables = async () => {
      try {
        const { data } = await api.get(
          "/api/contabilidad/control-financiero/responsables-pago",
        );
        setUsuariosResponsables(data.usuarios || []);
      } catch (error) {
        console.error("Error cargando responsables de pago:", error);
        setUsuariosResponsables([]);
      }
    };

    cargarResponsables();
  }, []);

  const guardarPagoEntrada = async (registroId, payload) => {
    try {
      setGuardandoPagoId(registroId);
      const { data } = await api.patch(
        `/api/contabilidad/control-financiero/registros/${registroId}/pago-entrada`,
        payload,
      );
      const registroActualizado = data.registro;
      setRegistros((actuales) => ({
        ...actuales,
        ventasTv: actuales.ventasTv.map((registro) =>
          registro.id === registroId ? registroActualizado : registro,
        ),
        ventasCelular: actuales.ventasCelular.map((registro) =>
          registro.id === registroId ? registroActualizado : registro,
        ),
      }));
      return registroActualizado;
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo guardar la gestion del pago."),
        "error",
      );
      throw error;
    } finally {
      setGuardandoPagoId(null);
    }
  };

  const guardarGestionCaja = async (registroId, payload) => {
    try {
      setGuardandoPagoId(registroId);
      const { data } = await api.patch(
        `/api/contabilidad/control-financiero/registros/${registroId}/gestion-caja-no-en-cierre`,
        payload,
      );
      const registroActualizado = data.registro;
      setRegistros((actuales) => ({
        ...actuales,
        caja: actuales.caja.map((registro) =>
          registro.id === registroId ? registroActualizado : registro,
        ),
      }));
      return registroActualizado;
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo guardar la gestion de caja."),
        "error",
      );
      throw error;
    } finally {
      setGuardandoPagoId(null);
    }
  };

  const anularCarga = async (carga) => {
    if (
      !carga ||
      carga.estado !== "ACTIVA" ||
      anulandoCarga
    ) {
      return;
    }

    const confirmacion = await Swal.fire({
      title: `¿Anular carga #${cargaSeleccionada.id}?`,
      text: "Esta carga dejará de considerarse en los totales activos, pero sus registros se conservarán como historial.",
      icon: "warning",
      input: "textarea",
      inputLabel: "Motivo de anulación",
      inputPlaceholder: "Escribe el motivo de la anulación...",
      inputAttributes: {
        maxlength: "1000",
        "aria-label": "Motivo de anulación",
      },
      inputValidator: (value) =>
        String(value || "").trim()
          ? undefined
          : "El motivo de anulación es obligatorio.",
      showCancelButton: true,
      confirmButtonText: "Sí, anular",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#d97706",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
    });

    if (!confirmacion.isConfirmed) return;

    try {
      setAnulandoCarga(carga.id);
      await api.patch(
        `/api/contabilidad/control-financiero/cargas/${carga.id}/anular`,
        { motivo: String(confirmacion.value || "").trim() },
      );

      await Swal.fire(
        "Reporte anulado",
        "El reporte fue anulado y todos sus registros se conservaron como historial.",
        "success",
      );

      if (
        filtrosAplicados.estado === "ACTIVA" &&
        cargas.length === 1 &&
        pagina > 1
      ) {
        setPagina((actual) => Math.max(1, actual - 1));
      } else {
        await cargarCargas();
      }
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo anular el reporte."),
        "error",
      );
    } finally {
      setAnulandoCarga(null);
    }
  };

  const reconciliarEntradas = async () => {
    if (!cargaSeleccionada?.id || reconciliandoEntradas) return;

    try {
      setReconciliandoEntradas(true);
      const { data } = await api.post(
        `/api/contabilidad/control-financiero/cargas/${cargaSeleccionada.id}/conciliacion-entradas/reconciliar`,
      );
      setConciliacionEntradas(data.conciliacion || null);
      setErrorConciliacion("");
      await Swal.fire(
        "Conciliación completada",
        "Se generó una nueva ejecución histórica sin modificar los valores declarados.",
        "success",
      );
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo ejecutar la conciliación."),
        "error",
      );
    } finally {
      setReconciliandoEntradas(false);
    }
  };

  const reconciliarCaja = async () => {
    if (!cargaSeleccionada?.id || reconciliandoCaja) return;

    try {
      setReconciliandoCaja(true);
      const { data } = await api.post(
        `/api/contabilidad/control-financiero/cargas/${cargaSeleccionada.id}/reconciliar-caja`,
      );
      setConciliacionCaja(data.conciliacion || null);
      setErrorConciliacionCaja("");
      await Swal.fire(
        "Conciliacion de caja completada",
        "Se creo una nueva ejecucion historica sin modificar el reporte ni los cierres.",
        "success",
      );
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo reconciliar la caja."),
        "error",
      );
    } finally {
      setReconciliandoCaja(false);
    }
  };

  const cerrarModalConciliacionManualCaja = () => {
    if (confirmandoConciliacionManualCaja) return;
    setModalConciliacionManualCaja({
      abierto: false,
      cargando: false,
      data: null,
    });
  };

  const abrirConciliacionManualCaja = async (resultado) => {
    if (!cargaSeleccionada?.id) return;
    const esReporte = resultado.estado === "NO_EN_CIERRE";
    const esCierre = resultado.estado === "SOLO_EN_CIERRE";
    if (!esReporte && !esCierre) return;

    setModalConciliacionManualCaja({
      abierto: true,
      cargando: true,
      data: null,
    });

    try {
      const params = esReporte
        ? {
            origen: "REPORTE",
            registroReporteId: resultado.controlFinancieroRegistroId,
          }
        : {
            origen: "CIERRE",
            movimientoCajaId: resultado.movimientoCajaId,
          };
      const { data } = await api.get(
        `/api/contabilidad/control-financiero/cargas/${cargaSeleccionada.id}/conciliacion-caja/manual/sugerencias`,
        { params },
      );
      setModalConciliacionManualCaja({
        abierto: true,
        cargando: false,
        data,
      });
    } catch (error) {
      setModalConciliacionManualCaja({
        abierto: false,
        cargando: false,
        data: null,
      });
      Swal.fire(
        "Error",
        getErrorMessage(
          error,
          "No se pudieron cargar las sugerencias de conciliación manual.",
        ),
        "error",
      );
    }
  };

  const confirmarConciliacionManualCaja = async ({
    registroReporteIds,
    movimientoCajaIds,
    observacion,
  }) => {
    if (
      !cargaSeleccionada?.id ||
      !registroReporteIds?.length ||
      !movimientoCajaIds?.length ||
      confirmandoConciliacionManualCaja
    ) {
      return;
    }

    try {
      setConfirmandoConciliacionManualCaja(true);
      const { data } = await api.post(
        `/api/contabilidad/control-financiero/cargas/${cargaSeleccionada.id}/conciliacion-caja/manual`,
        {
          registroReporteIds,
          movimientoCajaIds,
          observacion: String(observacion || "").trim(),
        },
      );
      setConciliacionCaja(data.conciliacion || null);
      setErrorConciliacionCaja("");
      setModalConciliacionManualCaja({
        abierto: false,
        cargando: false,
        data: null,
      });
      await Swal.fire(
        "Conciliación manual confirmada",
        "Se generó una nueva ejecución de conciliación de caja.",
        "success",
      );
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(
          error,
          "No se pudo confirmar la conciliación manual de caja.",
        ),
        "error",
      );
    } finally {
      setConfirmandoConciliacionManualCaja(false);
    }
  };

  const deshacerConciliacionManualCaja = async (conciliacionManualId) => {
    if (!cargaSeleccionada?.id || !conciliacionManualId) return;

    const confirmacion = await Swal.fire({
      title: "Deshacer conciliación manual",
      icon: "warning",
      input: "textarea",
      inputLabel: "Motivo de deshacer",
      inputPlaceholder: "Indica por qué se deshace esta conciliación...",
      inputAttributes: {
        maxlength: "1000",
        "aria-label": "Motivo de deshacer conciliación manual",
      },
      inputValidator: (value) =>
        String(value || "").trim()
          ? undefined
          : "El motivo de deshacer es obligatorio.",
      showCancelButton: true,
      confirmButtonText: "Deshacer conciliación manual",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
    });
    if (!confirmacion.isConfirmed) return;

    try {
      setDeshaciendoConciliacionManualCajaId(conciliacionManualId);
      const { data } = await api.patch(
        `/api/contabilidad/control-financiero/cargas/${cargaSeleccionada.id}/conciliacion-caja/manual/${conciliacionManualId}/deshacer`,
        { motivo: String(confirmacion.value || "").trim() },
      );
      setConciliacionCaja(data.conciliacion || null);
      setErrorConciliacionCaja("");
      await Swal.fire(
        "Conciliación manual deshecha",
        "Los registros volvieron al algoritmo normal de conciliación.",
        "success",
      );
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(
          error,
          "No se pudo deshacer la conciliación manual de caja.",
        ),
        "error",
      );
    } finally {
      setDeshaciendoConciliacionManualCajaId(null);
    }
  };

  const revisarResultadoConciliacion = async (resultado) => {
    const candidatos = resultado.candidatosControl || [];
    const requiereConfirmacion = [
      "PENDIENTE_REVISION",
      "COINCIDENCIA_AMBIGUA",
    ].includes(resultado.estado);

    if (!requiereConfirmacion || !candidatos.length) {
      const contratos = (resultado.contratos || []).join(", ") || "Ninguno";
      await Swal.fire({
        title: "Evidencia de conciliación",
        icon: resultado.estado === "CUADRADO" ? "success" : "info",
        text: [
          `Caja: ${resultado.clienteCaja || "Sin registro"}`,
          `Control Financiero: ${
            resultado.clienteControl || "Sin coincidencia confirmada"
          }`,
          `Contratos: ${contratos}`,
          `Declarado: ${money.format(Number(resultado.entradaCaja || 0))}`,
          `Real: ${money.format(Number(resultado.entradaReal || 0))}`,
          `Diferencia: ${money.format(Number(resultado.diferencia || 0))}`,
        ].join("\n"),
        confirmButtonText: "Cerrar",
        confirmButtonColor: "#16a34a",
      });
      return;
    }

    const opciones = Object.fromEntries(
      candidatos.map((candidato) => [
        candidato.clienteControlNormalizado,
        `${candidato.clienteControl || "Cliente sin nombre"} · ${
          (candidato.contratos || []).join(", ") || "sin contrato"
        } · ${money.format(Number(candidato.entradaReal || 0))}`,
      ]),
    );
    const seleccion = await Swal.fire({
      title: "Revisar coincidencia",
      text: `Cliente declarado: ${resultado.clienteCaja || "-"}`,
      icon: "warning",
      input: "select",
      inputOptions: opciones,
      inputPlaceholder: "Selecciona el cliente verificado",
      showCancelButton: true,
      confirmButtonText: "Continuar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#16a34a",
      inputValidator: (value) =>
        value ? undefined : "Selecciona una coincidencia.",
    });
    if (!seleccion.isConfirmed) return;

    const candidato = candidatos.find(
      (item) =>
        item.clienteControlNormalizado === seleccion.value,
    );
    const confirmacion = await Swal.fire({
      title: "Confirmar coincidencia manual",
      text: `${resultado.clienteCaja || "-"} ↔ ${
        candidato?.clienteControl || "-"
      }. Esta decisión quedará como evidencia histórica.`,
      icon: "question",
      input: "textarea",
      inputLabel: "Observación de revisión (opcional)",
      inputAttributes: { maxlength: "1000" },
      showCancelButton: true,
      confirmButtonText: "Confirmar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#16a34a",
    });
    if (!confirmacion.isConfirmed) return;

    try {
      setRevisandoConciliacionId(resultado.id);
      const { data } = await api.post(
        `/api/contabilidad/control-financiero/cargas/${cargaSeleccionada.id}/conciliacion-entradas/${resultado.id}/confirmar`,
        {
          clienteControlNormalizado: seleccion.value,
          observacion: String(confirmacion.value || "").trim(),
        },
      );
      setConciliacionEntradas(data.conciliacion || null);
      setErrorConciliacion("");
      await Swal.fire(
        "Coincidencia confirmada",
        "Se creó una nueva ejecución de conciliación con la revisión manual.",
        "success",
      );
    } catch (error) {
      Swal.fire(
        "Error",
        getErrorMessage(error, "No se pudo confirmar la coincidencia."),
        "error",
      );
    } finally {
      setRevisandoConciliacionId(null);
    }
  };

  const aplicarPeriodoRapido = (rango) => {
    setFiltros((actual) => ({ ...actual, ...rango }));
  };

  const resumenCaja = useMemo(
    () => crearResumenCaja(registros.caja || []),
    [registros.caja],
  );
  const modoConsolidado = Boolean(consolidadoVentas);
  const requiereReporteIndividual = modoConsolidado && !esTabVentas(tabActivo);
  const tabVentasActivo = esTabVentas(tabActivo);
  const totalRegistrosConEntrada = tabVentasActivo
    ? filtrarRegistrosConEntrada(registros[tabActivo] || []).length
    : 0;
  const registrosExportablesActuales =
    soloConEntrada && tabVentasActivo
      ? filtrarRegistrosConEntrada(registros[tabActivo] || [])
      : registros[tabActivo] || [];

  const exportarSeccionExcel = async () => {
    const registrosExportar = registrosExportablesActuales;
    if (!registrosExportar.length || exportandoExcel) {
      if (!registrosExportar.length) {
        Swal.fire(
          "Sin datos",
          "No existen registros en esta sección para exportar.",
          "info",
        );
      }
      return;
    }

    try {
      setExportandoExcel(true);
      const contexto = modoConsolidado
        ? `Consolidado de ${consolidadoVentas.cargas} reportes activos`
        : `Reporte financiero - ${formatFechaReporte(
            cargaSeleccionada.fechaReporte,
          )}`;
      const workbook = crearLibroControlFinanciero({
        tipo: tabActivo,
        registros: registrosExportar,
        resumenCaja,
        contexto,
      });
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const nombreArchivo = crearNombreExcelControlFinanciero({
        tipo: tabActivo,
        carga: cargaSeleccionada,
        consolidado: modoConsolidado,
        filtros: filtrosAplicados,
      });
      saveAs(blob, nombreArchivo);
    } catch (error) {
      console.error("Error exportando control financiero:", error);
      Swal.fire("Error", "No se pudo generar el archivo Excel.", "error");
    } finally {
      setExportandoExcel(false);
    }
  };

  const registrosVisibles = useMemo(() => {
    const termino = busqueda.trim().toLocaleLowerCase("es");
    const actuales = registros[tabActivo] || [];
    const base =
      soloConEntrada && esTabVentas(tabActivo)
        ? filtrarRegistrosConEntrada(actuales)
        : actuales;
    if (!termino) return base;

    return base.filter((registro) =>
      [
        registro.contrato,
        registro.fecha,
        registro.vendedor,
        registro.usuarioCobrador,
        registro.cliente,
        registro.modelo,
        registro.imei,
        registro.producto,
        registro.agencia,
        registro.estadoPagoEntrada,
        registro.responsablePagoEntrada?.nombre,
        registro.observacionPagoEntrada,
      ].some((value) =>
        String(value || "")
          .toLocaleLowerCase("es")
          .includes(termino),
      ),
    );
  }, [busqueda, registros, soloConEntrada, tabActivo]);

  const resultadosConciliacionVisibles = useMemo(() => {
    const resultados = conciliacionEntradas?.resultados || [];
    const termino = busqueda.trim().toLocaleLowerCase("es");
    if (!termino) return resultados;

    return resultados.filter((resultado) =>
      [
        resultado.clienteCaja,
        resultado.clienteControl,
        resultado.estado,
        resultado.tipoCoincidencia,
        ...(resultado.contratos || []),
        ...(resultado.candidatosControl || []).flatMap((candidato) => [
          candidato.clienteControl,
          ...(candidato.contratos || []),
        ]),
      ].some((value) =>
        String(value || "")
          .toLocaleLowerCase("es")
          .includes(termino),
      ),
    );
  }, [busqueda, conciliacionEntradas]);

  const resultadosConciliacionCajaVisibles = useMemo(() => {
    const resultados = conciliacionCaja?.resultados || [];
    const termino = busqueda.trim().toLocaleLowerCase("es");
    if (!termino) return resultados;

    return resultados.filter((resultado) =>
      [
        resultado.fechaReporteRegistro,
        resultado.fechaCierre,
        resultado.clienteReporte,
        resultado.clienteCierre,
        resultado.entidadCierre,
        resultado.estado,
        resultado.controlFinancieroRegistroId,
        resultado.movimientoCajaId,
        resultado.auditoria?.reporte?.contrato,
        resultado.auditoria?.reporte?.archivoOrigen,
      ].some((value) =>
        String(value || "")
          .toLocaleLowerCase("es")
          .includes(termino),
      ),
    );
  }, [busqueda, conciliacionCaja]);

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-[1600px] space-y-5">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-green-700">
                <BarChart3 size={18} /> Contabilidad
              </p>
              <h1 className="mt-1 text-2xl font-bold ">Control financiero</h1>
              <p className="mt-1 text-sm ">
                Historial persistente de los reportes de caja y ventas procesados.
              </p>
            </div>

            <div className="grid w-full gap-2 lg:w-auto">
              <label className="grid gap-1 text-xs font-semibold text-slate-700 sm:justify-self-end">
                Mes del reporte
                <input
                  type="month"
                  max={getHoyLocal().slice(0, 7)}
                  value={filtros.fechaInicio.endsWith("-01") && filtros.fechaInicio.slice(0, 7) === filtros.fechaFin.slice(0, 7) && (filtros.fechaFin === getHoyLocal() || new Date(Number(filtros.fechaFin.slice(0, 4)), Number(filtros.fechaFin.slice(5, 7)), 0).getDate() === Number(filtros.fechaFin.slice(8, 10))) ? filtros.fechaInicio.slice(0, 7) : ""}
                  onChange={(event) => {
                    const mes = event.target.value;
                    if (!mes) {
                      setFiltros((actual) => ({ ...actual, fechaInicio: "", fechaFin: "" }));
                      return;
                    }
                    const [anio, numeroMes] = mes.split("-").map(Number);
                    const ultimoDia = new Date(anio, numeroMes, 0).getDate();
                    const fin = `${mes}-${String(ultimoDia).padStart(2, "0")}`;
                    setFiltros((actual) => ({ ...actual, fechaInicio: `${mes}-01`, fechaFin: fin > getHoyLocal() ? getHoyLocal() : fin }));
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800"
                />
              </label>
              <FiltroPeriodoRapido
                fechaInicio={filtros.fechaInicio}
                fechaFin={filtros.fechaFin}
                onChange={aplicarPeriodoRapido}
                periodos={PERIODOS_CONTROL_FINANCIERO}
                activeClassName="bg-green-600 text-white shadow-sm"
              />
              <div className="grid gap-3 sm:grid-cols-[150px_150px_160px] sm:items-end">
                <label className="grid gap-1 text-xs font-semibold ">
                  Reporte desde
                  <input
                    type="date"
                    max={getHoyLocal()}
                    value={filtros.fechaInicio}
                    onChange={(event) =>
                      setFiltros((actual) => ({
                        ...actual,
                        fechaInicio: event.target.value,
                      }))
                    }
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold ">
                  Reporte hasta
                  <input
                    type="date"
                    max={getHoyLocal()}
                    value={filtros.fechaFin}
                    onChange={(event) =>
                      setFiltros((actual) => ({
                        ...actual,
                        fechaFin: event.target.value,
                      }))
                    }
                    className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold ">
                  Estado
                  <select
                    value={filtros.estado}
                    onChange={(event) =>
                      setFiltros((actual) => ({
                        ...actual,
                        estado: event.target.value,
                      }))
                    }
                    className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
                  >
                    <option value="ACTIVA">Activas</option>
                    <option value="ANULADA">Anuladas</option>
                    <option value="TODAS">Todas</option>
                  </select>
                </label>
              </div>
              {filtros.fechaInicio && filtros.fechaFin && filtros.fechaInicio > filtros.fechaFin && (
                <p className="text-xs text-red-600" role="alert">La fecha inicial no puede ser mayor que la fecha final.</p>
              )}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 p-4">
            <div>
              <h2 className="font-semibold text-slate-900">Reportes financieros</h2>
              <p className="text-sm text-slate-500">{paginacion.total} reportes disponibles</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {filtrosAplicados.estado === "ACTIVA" && paginacion.total > 0 && (
                <button
                  type="button"
                  onClick={() => cargarConsolidadoVentas(filtrosAplicados)}
                  disabled={loadingCargas || loadingDetalle}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                    modoConsolidado
                      ? "border-green-500 bg-green-600 text-white"
                      : "border-green-200 bg-green-50 text-green-700 hover:bg-green-100"
                  }`}
                >
                  <FileSpreadsheet size={17} />
                  {modoConsolidado ? "Todas seleccionadas" : "Seleccionar todas"}
                </button>
              )}
              <button
                type="button"
                disabled={pagina <= 1 || loadingCargas}
                onClick={() => setPagina((actual) => Math.max(1, actual - 1))}
                className="rounded-lg border border-slate-200 p-2  disabled:opacity-40"
                aria-label="Página anterior"
              >
                <ChevronLeft size={17} />
              </button>
              <span className="text-sm ">
                {pagina} / {paginacion.totalPaginas}
              </span>
              <button
                type="button"
                disabled={pagina >= paginacion.totalPaginas || loadingCargas}
                onClick={() => setPagina((actual) => actual + 1)}
                className="rounded-lg border border-slate-200 p-2  disabled:opacity-40"
                aria-label="Página siguiente"
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>

          {loadingCargas ? (
            <p className="p-8 text-center text-sm text-slate-500">Cargando historial...</p>
          ) : cargas.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              Aún no existen cargas de control financiero para estos filtros.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-sm">
                <thead className="bg-green-50 text-left text-green-950">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">Fecha ? <span className="font-normal text-green-800">(seleccionar reporte)</span></th>
                    <th scope="col" className="px-5 py-3 text-center font-semibold">Caja</th>
                    <th scope="col" className="px-5 py-3 text-center font-semibold">TV</th>
                    <th scope="col" className="px-5 py-3 text-center font-semibold">Celular</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Estado</th>
                    <th scope="col" className="px-5 py-3 font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {cargas.map((carga) => {
                    const activa = carga.id === cargaSeleccionada?.id;
                    const caja = Number(carga.registrosCaja || 0);
                    const tv = Number(carga.registrosVentasTv || 0);
                    const celular = Number(carga.registrosVentasCelular || 0);
                    return (
                      <tr key={carga.id} className={activa ? "bg-green-50/70" : "bg-white hover:bg-slate-50"}>
                        <td className="px-5 py-3">
                          <button type="button" onClick={() => cargarDetalle(carga.id)} aria-pressed={activa} className="text-left font-semibold text-slate-900 underline-offset-4 hover:text-green-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-600">
                            {formatFechasCarga(carga)}
                          </button>
                        </td>
                        <td className="px-5 py-3 text-center text-slate-700">{caja || "Sin datos"}</td>
                        {[tv, celular].map((total, index) => (
                          <td key={index} className="px-5 py-3 text-center">
                            {total > 0 ? total : <span className="inline-flex items-center gap-1 font-semibold text-red-700"><AlertTriangle size={16} /> Faltante</span>}
                          </td>
                        ))}
                        <td className="px-5 py-3">
                          <span className={`inline-flex items-center gap-2 font-semibold ${carga.estado === "ACTIVA" ? "text-green-800" : "text-slate-600"}`}>
                            <span aria-hidden="true" className={`size-2.5 rounded-full ${carga.estado === "ACTIVA" ? "bg-green-600" : "bg-slate-400"}`} />
                            {carga.estado === "ACTIVA" ? "Activa" : "Anulada"}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          {carga.estado === "ACTIVA" && (
                            <button type="button" onClick={() => anularCarga(carga)} disabled={Boolean(anulandoCarga) || loadingCargas} className="inline-flex items-center gap-2 whitespace-nowrap text-slate-600 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-50">
                              <Ban size={17} />
                              {anulandoCarga === carga.id ? "Anulando..." : "Anular reporte"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="border-t border-slate-200 px-5 py-3 text-sm font-medium text-slate-500">{paginacion.total} reportes</p>
            </div>
          )}
        </section>

        {(cargaSeleccionada || consolidadoVentas) && (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {modoConsolidado ? (
                <StatCard
                  label="Reportes activos"
                  value={consolidadoVentas.cargas}
                  icon={<FileSpreadsheet size={20} />}
                />
              ) : (
                <StatCard
                  label="Pagos de caja"
                  value={money.format(cargaSeleccionada.totalPagosCaja)}
                  icon={<DollarSign size={20} />}
                />
              )}
              <StatCard
                label="Ventas TV"
                value={money.format(
                  modoConsolidado
                    ? consolidadoVentas.totalVentasTv
                    : cargaSeleccionada.totalVentasTv,
                )}
                icon={<Monitor size={20} />}
                tone="blue"
              />
              <StatCard
                label="Entradas TV"
                value={money.format(
                  modoConsolidado
                    ? consolidadoVentas.totalEntradasTv
                    : cargaSeleccionada.totalEntradasTv,
                )}
                icon={<DollarSign size={20} />}
                tone="amber"
              />
              <StatCard
                label="Ventas celular"
                value={money.format(
                  modoConsolidado
                    ? consolidadoVentas.totalVentasCelular
                    : cargaSeleccionada.totalVentasCelular,
                )}
                icon={<Smartphone size={20} />}
                tone="violet"
              />
              <StatCard
                label="Entradas celular"
                value={money.format(
                  modoConsolidado
                    ? consolidadoVentas.totalEntradasCelular
                    : cargaSeleccionada.totalEntradasCelular,
                )}
                icon={<DollarSign size={20} />}
                tone="cyan"
              />
            </section>

            {cargaSeleccionada?.estado === "ANULADA" && (
              <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900 shadow-sm">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <Ban size={18} />
                      <h2 className="font-bold">Carga anulada</h2>
                    </div>
                    <p className="mt-2 text-sm">
                      Este reporte se conserva como historial y no forma parte de
                      los totales activos.
                    </p>
                    <p className="mt-2 text-sm">
                      <span className="font-semibold">Motivo:</span>{" "}
                      {cargaSeleccionada.motivoAnulacion || "No disponible"}
                    </p>
                  </div>
                  <div className="text-sm sm:text-right">
                    <p className="font-semibold">
                      {cargaSeleccionada.usuarioAnulador?.nombre ||
                        "Usuario no disponible"}
                    </p>
                    <p>{formatFechaHora(cargaSeleccionada.anuladoEn)}</p>
                  </div>
                </div>
              </section>
            )}

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet size={19} className="text-green-600" />
                    <h2 className="truncate font-semibold ">
                      {modoConsolidado
                        ? "Consolidado de todos los reportes activos"
                        : cargaSeleccionada.archivoGenerado}
                    </h2>
                    {!modoConsolidado && (
                      <EstadoBadge estado={cargaSeleccionada.estado} />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {modoConsolidado
                      ? `${consolidadoVentas.cargas} reportes incluidos. Las cuotas no forman parte de este consolidado.`
                      : `Generado por ${
                          cargaSeleccionada.usuario?.nombre ||
                          "usuario no disponible"
                        }`}
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto">
                  <label className="relative block w-full lg:w-80">
                    <Search
                      size={17}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="search"
                      value={busqueda}
                      onChange={(event) => setBusqueda(event.target.value)}
                      placeholder="Buscar en la tabla..."
                      className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-green-400"
                    />
                  </label>
                  {!["conciliacionEntradas", "conciliacionCaja"].includes(
                    tabActivo,
                  ) && (
                    <>
                      {tabVentasActivo && (
                        <button
                          type="button"
                          onClick={() =>
                            setSoloConEntrada((actual) => !actual)
                          }
                          aria-pressed={soloConEntrada}
                          className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                            soloConEntrada
                              ? "border-amber-300 bg-amber-50 text-amber-700"
                              : "border-slate-200 bg-white text-slate-600 hover:border-amber-200 hover:text-amber-700"
                          }`}
                          title="Filtrar ventas con valor de entrada"
                        >
                          <DollarSign size={16} />
                          {soloConEntrada ? "Con entrada" : "Todas"}
                          <span className="rounded-full bg-white/80 px-2 py-0.5 text-xs">
                            {totalRegistrosConEntrada}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={exportarSeccionExcel}
                        aria-label={exportandoExcel ? "Generando Excel" : "Exportar a Excel"}
                        title={exportandoExcel ? "Generando Excel" : "Exportar a Excel"}
                        disabled={
                          exportandoExcel ||
                          !(registrosExportablesActuales.length > 0)
                        }
                        className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm font-semibold text-green-700 transition hover:bg-green-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <FaFileExcel size={18} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap border-b border-slate-200 px-2 sm:px-4">
                {tabs.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setTabActivo(id);
                      setBusqueda("");
                    }}
                    className={`inline-flex max-w-full items-center gap-2 border-b-2 px-3 py-3 text-left text-sm font-semibold ${
                      tabActivo === id
                        ? "border-green-500 text-green-700"
                        : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    <Icon size={17} />
                    {label}
                    {modoConsolidado && !esTabVentas(id) ? null : (
                      <span>({id === "conciliacionEntradas"
                        ? conciliacionEntradas?.resultados?.length || 0
                        : id === "conciliacionCaja"
                          ? conciliacionCaja?.resultados?.length || 0
                          : registros[id]?.length || 0})</span>
                    )}
                  </button>
                ))}
              </div>

              {loadingDetalle ? (
                <p className="p-10 text-center text-sm text-slate-500">
                  Cargando detalle...
                </p>
              ) : requiereReporteIndividual ? (
                <div className="p-10 text-center text-sm text-slate-600" role="status">
                  <p className="font-semibold text-slate-800">Selecciona un reporte para ver esta secci?n.</p>
                  <p className="mt-1">Haz clic en la fecha de un reporte en la tabla superior para consultar su caja y conciliaciones.</p>
                </div>
              ) : (
                tabActivo === "conciliacionEntradas" ? (
                  <VistaConciliacionEntradas
                    conciliacion={conciliacionEntradas}
                    error={errorConciliacion}
                    resultados={resultadosConciliacionVisibles}
                    onRevisar={revisarResultadoConciliacion}
                    onReconciliar={reconciliarEntradas}
                    reconciliando={reconciliandoEntradas}
                    revisandoId={revisandoConciliacionId}
                  />
                ) : tabActivo === "conciliacionCaja" ? (
                  <VistaConciliacionCaja
                    key={`${cargaSeleccionada?.id}-${conciliacionCaja?.id || "sin-ejecucion"}`}
                    conciliacion={conciliacionCaja}
                    error={errorConciliacionCaja}
                    resultados={resultadosConciliacionCajaVisibles}
                    registrosCaja={registros.caja}
                    onReconciliar={reconciliarCaja}
                    onGuardarGestionCaja={guardarGestionCaja}
                    onAbrirConciliacionManual={abrirConciliacionManualCaja}
                    onDeshacerConciliacionManual={
                      deshacerConciliacionManualCaja
                    }
                    reconciliando={reconciliandoCaja}
                    guardandoGestionId={guardandoPagoId}
                    deshaciendoRelacionId={
                      deshaciendoConciliacionManualCajaId
                    }
                    usuariosResponsables={usuariosResponsables}
                    editable={cargaSeleccionada?.estado === "ACTIVA"}
                  />
                ) : tabActivo === "caja" ? (
                  <VistaCaja
                    key={cargaSeleccionada?.id}
                    resumen={resumenCaja}
                    registros={registrosVisibles}
                  />
                ) : (
                  <TablaRegistros
                    tipo={tabActivo}
                    registros={registrosVisibles}
                    usuariosResponsables={usuariosResponsables}
                    onGuardarPago={guardarPagoEntrada}
                    guardandoPagoId={guardandoPagoId}
                    editable={
                      modoConsolidado || cargaSeleccionada?.estado === "ACTIVA"
                    }
                  />
                )
              )}
            </section>
          </>
        )}
      </div>
      <ConciliacionManualCajaModal
        abierto={modalConciliacionManualCaja.abierto}
        cargando={modalConciliacionManualCaja.cargando}
        confirmando={confirmandoConciliacionManualCaja}
        data={modalConciliacionManualCaja.data}
        onCerrar={cerrarModalConciliacionManualCaja}
        onConfirmar={confirmarConciliacionManualCaja}
      />
    </div>
  );
}

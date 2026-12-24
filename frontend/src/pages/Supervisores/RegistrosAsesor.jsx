/* eslint-disable react/prop-types */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCopy, RefreshCw } from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../../api/client";
import { getHoyLocal } from "../../utils/dateUtils";

const valorTexto = (valor, fallback = "N/A") =>
  valor === null || valor === undefined || valor === "" ? fallback : valor;

const textoObsequios = (obsequios = []) =>
  obsequios.length
    ? obsequios
        .map(
          (item) =>
            `- ${valorTexto(item.obsequio?.nombre, "Obsequio")} (Cantidad: ${valorTexto(
              item.cantidad,
              "1",
            )})`,
        )
        .join("\n")
    : "- Ninguno";

const textoDetalles = (detalles = []) =>
  detalles.length
    ? detalles
        .map(
          (item) => `- Dispositivo: ${valorTexto(
            item.dispositivoMarca?.dispositivo?.nombre,
          )}
- Marca: ${valorTexto(item.dispositivoMarca?.marca?.nombre)}
- Modelo: ${valorTexto(item.modelo?.nombre)}
- Forma de Pago: ${valorTexto(item.formaPago?.nombre)}
- Precio Venta : $${valorTexto(item.precioVendedor || item.precioUnitario, "0")}
- Cantidad: ${valorTexto(item.cantidad, "1")}
- Entrada : $${valorTexto(item.entrada, "0")}
- Alcance : $${valorTexto(item.alcance, "0")}
- Contrato: ${valorTexto(item.contrato)}
- Observacion del detalle: ${valorTexto(item.observacionDetalle)}`,
        )
        .join("\n")
    : "- Ninguno";

const construirPlantillaVenta = (venta, asesor) => `VENTA REGISTRADA ${venta.id}
Vendedor ${valorTexto(venta.usuarioAgencia?.usuario?.nombre || asesor?.nombre)}
Agencia: ${valorTexto(venta.usuarioAgencia?.agencia?.nombre || asesor?.agencia)}
Fecha: ${valorTexto(venta.fecha ? String(venta.fecha).slice(0, 10) : "")}
📍 Origen
- Origen : ${valorTexto(venta.origen?.nombre)}
- Observacion: ${valorTexto(venta.observacion)}
Detalle:
${textoDetalles(venta.detalleVenta)}
Obsequios:
${textoObsequios(venta.obsequiosVenta)}`;

const construirPlantillaEntrega = (data, asesor, entregaId) => {
  const entrega = data.entrega || {};
  const detalle = data.detalle || {};

  return `ENTREGA REGISTRADA ${entrega.id || entregaId || ""}
Vendedor ${valorTexto(asesor?.nombre)}
Agencia: ${valorTexto(asesor?.agencia)}
Fecha: ${valorTexto(entrega.fecha ? String(entrega.fecha).slice(0, 10) : "")}
📍 Origen
- Origen : ${valorTexto(entrega.origen?.nombre)}
- Observacion: ${valorTexto(entrega.observacion)}
Detalle:
${textoDetalles([detalle])}
- Proceso completo: ${entrega.procesoCompleto ? "Si" : "No"}
- Ubicacion del cliente: ${valorTexto(detalle.ubicacion)}
- Ubicacion del dispositivo: ${valorTexto(detalle.ubicacionDispositivo)}
Obsequios:
${textoObsequios(data.obsequios)}`;
};

const copiarAlPortapapeles = async (texto) => {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(texto);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = texto;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand("copy");
  document.body.removeChild(textarea);
};

export default function RegistrosAsesor({ tipo, asesor }) {
  const esVenta = tipo === "venta";
  const [filas, setFilas] = useState([]);
  const [cargando, setCargando] = useState(false);
  const [copiandoId, setCopiandoId] = useState(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fechaInicio, setFechaInicio] = useState(getHoyLocal());
  const [fechaFin, setFechaFin] = useState(getHoyLocal());
  const limit = 10;

  const cargarRegistros = useCallback(async () => {
    if (!asesor?.usuarioAgenciaId) {
      setFilas([]);
      return;
    }
    if (esVenta && fechaInicio && fechaFin && fechaInicio > fechaFin) {
      setError("La fecha de inicio no puede ser mayor que la fecha final.");
      return;
    }

    try {
      setCargando(true);
      setError("");
      const recurso = esVenta ? "ventas" : "entregas";
      const { data } = await api.get(
        `/api/supervisores/cargas/${recurso}/${asesor.usuarioAgenciaId}`,
        {
          params: {
            page,
            limit,
            ...(esVenta ? { fechaInicio, fechaFin } : {}),
          },
        },
      );
      const registros = esVenta ? data.ventas || [] : data.entrega || [];
      const unicos = Array.from(
        new Map(registros.map((registro) => [registro.id, registro])).values(),
      );
      setFilas(unicos);
      setTotalPages(data.totalPages || 1);
    } catch (requestError) {
      setFilas([]);
      setError(
        requestError.response?.data?.message ||
          `No se pudieron cargar las ${esVenta ? "ventas" : "entregas"}.`,
      );
    } finally {
      setCargando(false);
    }
  }, [asesor?.usuarioAgenciaId, esVenta, fechaFin, fechaInicio, page]);

  useEffect(() => {
    cargarRegistros();
  }, [cargarRegistros]);

  useEffect(() => {
    setPage(1);
  }, [asesor?.usuarioAgenciaId, fechaInicio, fechaFin, tipo]);

  const copiarPlantilla = async (registro) => {
    try {
      setCopiandoId(registro.id);
      const recurso = esVenta ? "ventas" : "entregas";
      const { data } = await api.get(
        `/api/supervisores/cargas/${recurso}/${asesor.usuarioAgenciaId}/${registro.id}`,
      );
      const texto = esVenta
        ? construirPlantillaVenta(data.venta, asesor)
        : construirPlantillaEntrega(data, asesor, registro.id);
      await copiarAlPortapapeles(texto);
      await Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Plantilla copiada",
        showConfirmButton: false,
        timer: 1800,
      });
    } catch (requestError) {
      Swal.fire(
        "No se pudo copiar",
        requestError.response?.data?.message ||
          "No se pudo obtener la informacion del registro.",
        "error",
      );
    } finally {
      setCopiandoId(null);
    }
  };

  const columnas = useMemo(
    () =>
      esVenta
        ? [
            ["fecha", "Fecha"],
            ["nombre", "Cliente"],
            ["modelo", "Modelo"],
            ["precioVendedor", "Precio"],
            ["formaPago", "Forma de pago"],
          ]
        : [
            ["fecha", "Fecha"],
            ["cliente", "Cliente"],
            ["modelo", "Modelo"],
            ["precioVendedor", "Precio"],
            ["estado", "Estado"],
          ],
    [esVenta],
  );

  if (!asesor) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        Selecciona un asesor para consultar sus registros.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {esVenta ? "Mis ventas" : "Mis entregas"} · {asesor.nombre}
          </h2>
          <p className="text-xs text-slate-500">{asesor.agencia}</p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          {esVenta && (
            <>
              <label className="text-xs font-semibold text-slate-600">
                Desde
                <input
                  type="date"
                  value={fechaInicio}
                  onChange={(event) => setFechaInicio(event.target.value)}
                  className="mt-1 block rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </label>
              <label className="text-xs font-semibold text-slate-600">
                Hasta
                <input
                  type="date"
                  value={fechaFin}
                  onChange={(event) => setFechaFin(event.target.value)}
                  className="mt-1 block rounded-lg border border-slate-300 px-2 py-2 text-sm"
                />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={cargarRegistros}
            disabled={cargando}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            <RefreshCw size={16} className={cargando ? "animate-spin" : ""} />
            Actualizar
          </button>
        </div>
      </div>

      {error && <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>}

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="min-w-[760px] w-full text-sm">
          <thead className="bg-slate-100 text-left text-slate-700">
            <tr>
              <th className="px-3 py-2">ID</th>
              {columnas.map(([, label]) => (
                <th key={label} className="px-3 py-2">{label}</th>
              ))}
              <th className="px-3 py-2 text-center">Accion</th>
            </tr>
          </thead>
          <tbody>
            {!cargando && filas.map((fila) => (
              <tr key={fila.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-3 py-2 font-semibold">{fila.id}</td>
                {columnas.map(([campo]) => (
                  <td key={campo} className="px-3 py-2">
                    {campo === "precioVendedor" && fila[campo] !== ""
                      ? `$${fila[campo]}`
                      : valorTexto(fila[campo], "-")}
                  </td>
                ))}
                <td className="px-3 py-2 text-center">
                  <button
                    type="button"
                    onClick={() => copiarPlantilla(fila)}
                    disabled={copiandoId === fila.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {copiandoId === fila.id ? (
                      <RefreshCw size={15} className="animate-spin" />
                    ) : (
                      <ClipboardCopy size={15} />
                    )}
                    Copiar plantilla
                  </button>
                </td>
              </tr>
            ))}
            {!cargando && filas.length === 0 && (
              <tr>
                <td colSpan={columnas.length + 2} className="px-4 py-10 text-center text-slate-500">
                  No hay registros activos para mostrar.
                </td>
              </tr>
            )}
            {cargando && (
              <tr>
                <td colSpan={columnas.length + 2} className="px-4 py-10 text-center text-slate-500">
                  Cargando registros...
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between">
        <button
          type="button"
          disabled={page <= 1 || cargando}
          onClick={() => setPage((actual) => Math.max(1, actual - 1))}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40"
        >
          Anterior
        </button>
        <span className="text-sm text-slate-600">Pagina {page} de {totalPages}</span>
        <button
          type="button"
          disabled={page >= totalPages || cargando}
          onClick={() => setPage((actual) => actual + 1)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-40"
        >
          Siguiente
        </button>
      </div>
    </div>
  );
}

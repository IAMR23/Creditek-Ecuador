import { useEffect, useMemo, useState } from "react";
import Select from "react-select";
import Swal from "sweetalert2";
import {
  FaPen,
  FaPlus,
  FaSave,
  FaSyncAlt,
  FaTimes,
  FaTrash,
} from "react-icons/fa";
import { api } from "../../api/client";
import { getHoyLocal } from "../../utils/dateUtils";

const emptyForm = {
  modeloId: "",
  precioCarga: "",
  precioContado: "",
  precioTarjetaCredito: "",
  costo: "",
  fechaCompra: "",
  nota: "",
};

const currencyFormatter = new Intl.NumberFormat("es-EC", {
  style: "currency",
  currency: "USD",
});

const formatCurrency = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  return currencyFormatter.format(Number(value)).replace("US$", "").trim();
};

const formatPercent = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  return `${Number(value).toFixed(2)}%`;
};

const parseNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(String(value).replace(",", "."));
  return Number.isNaN(number) ? null : number;
};

const calcularIndicadores = ({ precioCarga, costo }) => {
  const precioCargaNum = parseNumber(precioCarga);
  const costoNum = parseNumber(costo);

  if (precioCargaNum === null || costoNum === null) {
    return {
      margen: "",
      margenPorcentual: "",
      utilidadSobreCosto: "",
      rentabilidad: "",
    };
  }

  const margen = Number((precioCargaNum - costoNum).toFixed(2));
  const margenPorcentual =
    precioCargaNum > 0
      ? Number(((margen / precioCargaNum) * 100).toFixed(2))
      : "";
  const rentabilidad =
    costoNum > 0
      ? Number(((margen / costoNum) * 100).toFixed(2))
      : "";

  return {
    margen,
    margenPorcentual,
    utilidadSobreCosto: rentabilidad,
    rentabilidad,
  };
};

const hasExtraValues = (registro) =>
  registro?.precioCarga != null ||
  registro?.precioContado != null ||
  registro?.precioTarjetaCredito != null ||
  registro?.margen != null ||
  registro?.margenPorcentual != null ||
  registro?.utilidadSobreCosto != null ||
  registro?.rentabilidad != null;

const renderCostoDetalle = (registro) => {
  if (!registro) return <span>-</span>;

  if (!hasExtraValues(registro)) {
    return <span>{formatCurrency(registro.costo)}</span>;
  }

  const calculo = calcularIndicadores(registro);
  const margen = registro.margen ?? calculo.margen;
  const margenPorcentual =
    registro.margenPorcentual ?? calculo.margenPorcentual;
  const rentabilidad =
    registro.rentabilidad ??
    registro.utilidadSobreCosto ??
    calculo.rentabilidad;

  return (
    <div className="space-y-0.5 text-right leading-tight">
      <div>Precio Carga: {formatCurrency(registro.precioCarga)}</div>
      <div>Precio Contado: {formatCurrency(registro.precioContado)}</div>
      <div>
        Precio Tarjeta Credito: {formatCurrency(registro.precioTarjetaCredito)}
      </div>
      <div>Costo: {formatCurrency(registro.costo)}</div>
      <div>Margen: {formatCurrency(margen)}</div>
      <div>Margen sobre la venta: {formatPercent(margenPorcentual)}</div>
      <div>
        Rentabilidad (utilidad sobre el costo):{" "}
        {formatPercent(rentabilidad)}
      </div>
    </div>
  );
};

const buildCostMatrix = (costos, modelos) => {
  const fechas = [...new Set(costos.map((c) => c.fechaCompra))]
    .filter(Boolean)
    .sort((a, b) => new Date(a) - new Date(b));

  const costosPorModelo = costos.reduce((acc, costo) => {
    const modeloId = costo.modeloId;
    if (!acc[modeloId]) acc[modeloId] = [];
    acc[modeloId].push(costo);
    return acc;
  }, {});

  Object.values(costosPorModelo).forEach((historial) => {
    historial.sort((a, b) => new Date(a.fechaCompra) - new Date(b.fechaCompra));
  });

  const modelosConCostos = modelos
    .filter((modelo) => costosPorModelo[modelo.id]?.length)
    .sort((a, b) => a.nombre.localeCompare(b.nombre));

  return {
    fechas,
    filas: modelosConCostos.map((modelo) => {
      const historial = costosPorModelo[modelo.id] || [];
      let costoVigente = null;
      let historialIndex = 0;

      const valores = fechas.reduce((acc, fecha) => {
        let registroExacto = null;

        while (
          historialIndex < historial.length &&
          historial[historialIndex].fechaCompra <= fecha
        ) {
          costoVigente = historial[historialIndex];
          if (historial[historialIndex].fechaCompra === fecha) {
            registroExacto = historial[historialIndex];
          }
          historialIndex += 1;
        }

        acc[fecha] = {
          costo: costoVigente?.costo ?? null,
          vigente: costoVigente,
          registro: registroExacto,
          heredado: Boolean(costoVigente) && !registroExacto,
        };
        return acc;
      }, {});

      return { modelo, valores };
    }),
  };
};

export default function CostosHistoricosCRUD() {
  const [costos, setCostos] = useState([]);
  const [modelos, setModelos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filtro, setFiltro] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [editOriginal, setEditOriginal] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [reajustando, setReajustando] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [costosRes, modelosRes] = await Promise.all([
        api.get("/costos"),
        api.get("/modelos/activos"),
      ]);
      setCostos(costosRes.data);
      setModelos(modelosRes.data);
    } catch (error) {
      console.error(error);
      Swal.fire({
        icon: "error",
        title: "Error",
        text: "No se pudieron cargar los costos historicos",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filteredCostos = useMemo(() => {
    const filtroNormalizado = filtro.trim().toLowerCase();
    if (!filtroNormalizado) return costos;

    return costos.filter((c) =>
      c.modelo?.nombre?.toLowerCase().includes(filtroNormalizado),
    );
  }, [costos, filtro]);

  const matrizCostos = useMemo(
    () => buildCostMatrix(filteredCostos, modelos),
    [filteredCostos, modelos],
  );
  const calculoIndicadores = useMemo(
    () => calcularIndicadores(form),
    [form],
  );
  const opcionesModelo = useMemo(
    () =>
      modelos
        .map((modelo) => {
          const dispositivo = modelo.dispositivoMarca?.dispositivo?.nombre || "";
          const marca = modelo.dispositivoMarca?.marca?.nombre || "";
          const detalle = [dispositivo, marca].filter(Boolean).join(" · ");

          return {
            value: String(modelo.id),
            label: [modelo.nombre, detalle].filter(Boolean).join(" · "),
            nombre: modelo.nombre,
            detalle,
          };
        })
        .sort((a, b) => a.nombre.localeCompare(b.nombre)),
    [modelos],
  );
  const opcionModeloSeleccionada = useMemo(
    () =>
      opcionesModelo.find(
        (opcion) => opcion.value === String(form.modeloId),
      ) || null,
    [form.modeloId, opcionesModelo],
  );

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const openCreateModal = () => {
    setForm(emptyForm);
    setEditId(null);
    setEditOriginal(null);
    setIsModalOpen(true);
  };

  const openEditModal = (costo) => {
    const fechaCompra = costo.fechaCompra?.split("T")[0] || "";

    setForm({
      modeloId: costo.modeloId || "",
      precioCarga: costo.precioCarga ?? "",
      precioContado: costo.precioContado ?? "",
      precioTarjetaCredito: costo.precioTarjetaCredito ?? costo.precioContado ?? "",
      costo: costo.costo ?? "",
      fechaCompra,
      nota: costo.nota || "",
    });
    setEditId(costo.id);
    setEditOriginal({
      modeloId: String(costo.modeloId || ""),
      fechaCompra,
    });
    setIsModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;
    setIsModalOpen(false);
    setEditId(null);
    setEditOriginal(null);
  };

  const handleDelete = async (costo) => {
    const modeloNombre =
      costo.modelo?.nombre ||
      modelos.find((modelo) => Number(modelo.id) === Number(costo.modeloId))
        ?.nombre ||
      "este modelo";

    const confirmacion = await Swal.fire({
      icon: "warning",
      title: "¿Eliminar costo historico?",
      text: `Se eliminara el costo de ${modeloNombre} correspondiente a la fecha ${costo.fechaCompra}. Las ventas posteriores se recalcularan usando el costo historico que quede vigente. Esta accion no se puede deshacer.`,
      showCancelButton: true,
      confirmButtonText: "Si, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
      focusCancel: true,
    });

    if (!confirmacion.isConfirmed) return;

    try {
      setDeletingId(costo.id);
      const { data } = await api.delete(`/costos/${costo.id}`);
      setCostos((actuales) =>
        actuales.filter((registro) => registro.id !== costo.id),
      );
      const ventasRecalculadas = Number(data?.ventasRecalculadas || 0);
      await Swal.fire({
        icon: "success",
        title: "Costo historico eliminado",
        text: `${modeloNombre} - ${costo.fechaCompra}. Ventas recalculadas: ${ventasRecalculadas}.`,
        confirmButtonText: "Aceptar",
      });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: "No se pudo eliminar",
        text:
          error.response?.data?.message ||
          "Ocurrio un error al eliminar el costo historico.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleReajuste = async () => {
    const hoy = getHoyLocal();
    const primerDiaMes = `${hoy.slice(0, 8)}01`;
    const seleccion = await Swal.fire({
      icon: "question",
      title: "Reajustar ventas",
      html: `
        <div class="grid gap-3 text-left">
          <label class="grid gap-1 text-sm font-medium text-slate-700">
            Desde
            <input id="reajuste-fecha-desde" type="date" value="${primerDiaMes}" class="swal2-input !m-0 !w-full" />
          </label>
          <label class="grid gap-1 text-sm font-medium text-slate-700">
            Hasta
            <input id="reajuste-fecha-hasta" type="date" value="${hoy}" class="swal2-input !m-0 !w-full" />
          </label>
          <p class="text-sm text-slate-500">
            Se conservara el precio cobrado, alcance, entrada y contrato. Se recalcularan costo y margen con el historico vigente para cada fecha.
          </p>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: "Reajustar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#059669",
      focusCancel: true,
      preConfirm: () => {
        const popup = Swal.getPopup();
        const fechaDesde = popup
          ?.querySelector("#reajuste-fecha-desde")
          ?.value;
        const fechaHasta = popup
          ?.querySelector("#reajuste-fecha-hasta")
          ?.value;

        if (!fechaDesde || !fechaHasta) {
          Swal.showValidationMessage("Selecciona ambas fechas.");
          return false;
        }
        if (fechaDesde > fechaHasta) {
          Swal.showValidationMessage(
            "La fecha desde no puede ser posterior a la fecha hasta.",
          );
          return false;
        }
        return { fechaDesde, fechaHasta };
      },
    });

    if (!seleccion.isConfirmed) return;

    try {
      setReajustando(true);
      Swal.fire({
        title: "Reajustando ventas...",
        text: "Este proceso puede tardar según la cantidad de ventas.",
        allowOutsideClick: false,
        allowEscapeKey: false,
        didOpen: () => Swal.showLoading(),
      });
      const { data } = await api.post("/costos/reajustar", seleccion.value);
      await Swal.fire({
        icon: "success",
        title: "Reajuste completado",
        text: `Ventas reajustadas: ${data.ventasRecalculadas || 0}. Modelos procesados: ${data.modelosReajustados || 0}.`,
        confirmButtonText: "Aceptar",
      });
    } catch (error) {
      Swal.fire({
        icon: "error",
        title: "No se pudo completar el reajuste",
        text:
          error.response?.data?.message ||
          "Ocurrio un error al reajustar las ventas.",
      });
    } finally {
      setReajustando(false);
    }
  };

  const creaNuevoHistorico =
    Boolean(editId) &&
    Boolean(editOriginal) &&
    (String(form.modeloId) !== editOriginal.modeloId ||
      form.fechaCompra !== editOriginal.fechaCompra);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.modeloId) {
      Swal.fire({
        icon: "warning",
        title: "Seleccione un modelo",
        text: "Escriba y seleccione uno de los modelos activos.",
      });
      return;
    }

    setSaving(true);

    try {
      const payload = {
        modeloId: form.modeloId,
        precioCarga: form.precioCarga,
        precioContado: form.precioContado,
        precioTarjetaCredito: form.precioTarjetaCredito,
        costo: form.costo,
        fechaCompra: form.fechaCompra,
        nota: form.nota,
      };

      if (editId && !creaNuevoHistorico) {
        await api.put(`/costos/${editId}`, payload);
      } else {
        await api.post("/costos", payload);
      }

      setIsModalOpen(false);
      setEditId(null);
      setEditOriginal(null);
      await fetchData();
      Swal.fire({
        icon: "success",
        title: creaNuevoHistorico ? "Nuevo historico creado" : "Guardado",
        timer: 1200,
        showConfirmButton: false,
      });
    } catch (error) {
      const message = error.response?.data?.message || "Error al guardar";
      Swal.fire({ icon: "error", title: "Error", text: message });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6">Cargando costos historicos...</div>;

  return (
    <div className="p-6">
      <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Costos Historicos</h1>
          <p className="text-sm text-gray-600">
            Historial de costos por modelo y fecha, ordenado desde el registro mas reciente.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleReajuste}
            disabled={reajustando || deletingId !== null}
            className="inline-flex items-center justify-center gap-2 rounded border border-emerald-600 bg-white px-4 py-2 font-semibold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
          >
            <FaSyncAlt className={reajustando ? "animate-spin" : ""} />
            {reajustando ? "Reajustando..." : "Reajuste"}
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            disabled={reajustando}
            className="inline-flex items-center justify-center gap-2 rounded bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-60"
          >
            <FaPlus /> Nuevo
          </button>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="text"
          placeholder="Filtrar modelo..."
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          className="w-full rounded border px-3 py-2 sm:max-w-sm"
        />
        <span className="text-sm text-gray-600">
          {matrizCostos.filas.length} modelo{matrizCostos.filas.length === 1 ? "" : "s"}
        </span>
      </div>

      <div className="overflow-x-auto rounded border bg-white">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="bg-gray-800 text-white">
            <tr>
              <th className="sticky left-0 z-10 min-w-72 border border-gray-300 bg-gray-800 p-2 text-left">
                Modelo
              </th>
              {matrizCostos.fechas.map((fecha) => (
                <th key={fecha} className="min-w-56 border border-gray-300 p-2 text-right">
                  {fecha}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrizCostos.filas.length === 0 ? (
              <tr>
                <td className="p-6 text-center text-gray-500" colSpan={matrizCostos.fechas.length + 1}>
                  No hay costos historicos para mostrar.
                </td>
              </tr>
            ) : (
              matrizCostos.filas.map(({ modelo, valores }) => (
                <tr key={modelo.id} className="hover:bg-gray-50">
                  <td className="sticky left-0 z-10 border border-gray-300 bg-white p-2 font-medium text-gray-900">
                    {modelo.nombre}
                  </td>
                  {matrizCostos.fechas.map((fecha) => {
                    const celda = valores[fecha];
                    const contenido = renderCostoDetalle(celda?.vigente);

                    return (
                      <td
                        key={`${modelo.id}-${fecha}`}
                        className={`border border-gray-300 p-0 text-right align-top ${
                          celda?.heredado ? "bg-gray-50 text-gray-700" : "bg-white text-gray-900"
                        }`}
                      >
                        {celda?.registro ? (
                          <div className="flex w-full items-stretch">
                            <button
                              type="button"
                              onClick={() => openEditModal(celda.registro)}
                              disabled={deletingId === celda.registro.id}
                              className="flex min-w-0 flex-1 items-center justify-end gap-2 px-2 py-1 text-right font-semibold hover:bg-blue-50 disabled:opacity-60"
                              title="Editar costo de esta fecha"
                            >
                              <div>{contenido}</div>
                              <FaPen className="shrink-0 text-xs text-blue-600" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(celda.registro)}
                              disabled={deletingId !== null}
                              className="flex w-9 shrink-0 items-center justify-center border-l border-gray-200 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                              title="Eliminar costo historico"
                              aria-label={`Eliminar costo historico de ${modelo.nombre} para ${fecha}`}
                            >
                              <FaTrash className="text-xs" />
                            </button>
                          </div>
                        ) : (
                          <div className="block px-2 py-1 font-semibold">{contenido}</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="w-full max-w-2xl rounded bg-white p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">
                {editId ? "Editar" : "Nuevo"} Costo
              </h2>
              <button
                type="button"
                onClick={closeModal}
                className="inline-flex h-8 w-8 items-center justify-center rounded border text-gray-600 hover:bg-gray-100"
                title="Cerrar"
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3">
              {creaNuevoHistorico && (
                <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
                  Cambiaste el modelo o la fecha. Al guardar se creara un nuevo
                  registro historico y el registro anterior se conservara.
                </div>
              )}

              <div className="block">
                <label
                  htmlFor="costo-historico-modelo"
                  className="mb-1 block text-sm font-medium text-gray-700"
                >
                  Modelo
                </label>
                <Select
                  inputId="costo-historico-modelo"
                  name="modeloId"
                  options={opcionesModelo}
                  value={opcionModeloSeleccionada}
                  onChange={(opcion) =>
                    setForm((actual) => ({
                      ...actual,
                      modeloId: opcion?.value || "",
                    }))
                  }
                  isClearable
                  isSearchable
                  autoFocus={!editId}
                  placeholder="Escriba para buscar un modelo activo..."
                  noOptionsMessage={({ inputValue }) =>
                    inputValue
                      ? "No se encontraron modelos activos"
                      : "No hay modelos activos disponibles"
                  }
                  formatOptionLabel={(opcion) => (
                    <div>
                      <div className="font-medium text-gray-900">
                        {opcion.nombre}
                      </div>
                      {opcion.detalle && (
                        <div className="text-xs text-gray-500">
                          {opcion.detalle}
                        </div>
                      )}
                    </div>
                  )}
                  styles={{
                    control: (base, state) => ({
                      ...base,
                      minHeight: 42,
                      borderColor: state.isFocused ? "#16a34a" : "#d1d5db",
                      boxShadow: state.isFocused ? "0 0 0 1px #16a34a" : "none",
                      ":hover": {
                        borderColor: state.isFocused ? "#16a34a" : "#9ca3af",
                      },
                    }),
                    menu: (base) => ({ ...base, zIndex: 60 }),
                  }}
                />
                <p className="mt-1 text-xs text-gray-500">
                  Puede buscar por modelo, tipo de dispositivo o marca.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Precio Carga
                  </span>
                  <input
                    type="number"
                    name="precioCarga"
                    value={form.precioCarga}
                    onChange={handleChange}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    className="w-full rounded border p-2"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Precio Contado
                  </span>
                  <input
                    type="number"
                    name="precioContado"
                    value={form.precioContado}
                    onChange={handleChange}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    className="w-full rounded border p-2"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Precio Tarjeta Credito
                  </span>
                  <input
                    type="number"
                    name="precioTarjetaCredito"
                    value={form.precioTarjetaCredito}
                    onChange={handleChange}
                    placeholder="0.00"
                    min="0"
                    step="0.01"
                    className="w-full rounded border p-2"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">Costo</span>
                  <input
                    type="number"
                    name="costo"
                    value={form.costo}
                    onChange={handleChange}
                    placeholder="0.00"
                    min="0.01"
                    step="0.01"
                    className="w-full rounded border p-2"
                    required
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Margen
                  </span>
                  <input
                    type="number"
                    name="margen"
                    value={calculoIndicadores.margen}
                    placeholder="0.00"
                    step="0.01"
                    className="w-full rounded border bg-gray-100 p-2 text-gray-700"
                    readOnly
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Margen sobre la venta (%)
                  </span>
                  <input
                    type="number"
                    name="margenPorcentual"
                    value={calculoIndicadores.margenPorcentual}
                    placeholder="0.00"
                    step="0.01"
                    className="w-full rounded border bg-gray-100 p-2 text-gray-700"
                    readOnly
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    Rentabilidad (utilidad sobre el costo) (%)
                  </span>
                  <input
                    type="number"
                    name="rentabilidad"
                    value={calculoIndicadores.rentabilidad}
                    placeholder="0.00"
                    step="0.01"
                    className="w-full rounded border bg-gray-100 p-2 text-gray-700"
                    readOnly
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Fecha</span>
                <input
                  type="date"
                  name="fechaCompra"
                  value={form.fechaCompra}
                  onChange={handleChange}
                  className="w-full rounded border p-2"
                  required
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-sm font-medium text-gray-700">Nota</span>
                <textarea
                  name="nota"
                  value={form.nota}
                  onChange={handleChange}
                  placeholder="Observacion opcional"
                  className="min-h-24 w-full rounded border p-2"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded border px-4 py-2 text-gray-700 hover:bg-gray-100 disabled:opacity-60"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded bg-green-600 px-4 py-2 text-white hover:bg-green-700 disabled:opacity-60"
                >
                  <FaSave />{" "}
                  {saving
                    ? "Guardando..."
                    : creaNuevoHistorico
                      ? "Crear nuevo registro"
                      : "Guardar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

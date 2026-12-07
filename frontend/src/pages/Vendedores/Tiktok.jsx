import { useEffect, useState } from "react";
import { LoaderCircle, Plus, Save, Trash2 } from "lucide-react";
import api from "../../api/client";

const blankRow = () => ({ telefono: "", cedula: "" });
const onlyDigits = (value) => String(value || "").replace(/\D/g, "").slice(0, 10);
const errorMessage = (error) => error.response?.data?.message || error.message || "No se pudo completar la operacion";
const getTodayInEcuador = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
};
const formatDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))) return value;
  return new Intl.DateTimeFormat("es-EC", { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00.000Z`));
};

export default function Tiktok() {
  const [activeTab, setActiveTab] = useState("ingreso");
  const [fecha, setFecha] = useState(getTodayInEcuador);
  const [rows, setRows] = useState([blankRow()]);
  const [listas, setListas] = useState([]);
  const [rangoFechas, setRangoFechas] = useState({ desde: "", hasta: "" });
  const [rangoAplicado, setRangoAplicado] = useState({ desde: "", hasta: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const response = await api.get("/api/vendedor/tiktok/listas");
      setListas(response.data.listas || []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (rangoFechas.desde && rangoFechas.hasta && rangoFechas.desde > rangoFechas.hasta) {
      return undefined;
    }
    const debounceId = window.setTimeout(() => {
      setRangoAplicado(rangoFechas);
    }, 500);
    return () => window.clearTimeout(debounceId);
  }, [rangoFechas]);

  const listasFiltradas = listas.filter((lista) => {
    const fechaLista = lista.fecha || lista.nombre;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fechaLista || ""))) {
      return !rangoAplicado.desde && !rangoAplicado.hasta;
    }
    if (rangoAplicado.desde && fechaLista < rangoAplicado.desde) return false;
    if (rangoAplicado.hasta && fechaLista > rangoAplicado.hasta) return false;
    return true;
  });

  const updateRow = (index, field, value) => setRows((current) => current.map((row, position) => (
    position === index ? { ...row, [field]: onlyDigits(value) } : row
  )));

  const addRowAfter = (index) => setRows((current) => {
    if (current.length >= 100) return current;
    const next = [...current];
    next.splice(index + 1, 0, blankRow());
    return next;
  });

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const clientes = rows.filter((row) => row.telefono || row.cedula);
    const invalid = clientes.find((row) => !/^09\d{8}$/.test(row.telefono) || (row.cedula && !/^\d{10}$/.test(row.cedula)));
    if (invalid) {
      setError("Cada telefono debe tener 10 digitos, comenzar con 09; la cedula debe tener 10 digitos o quedar vacia.");
      return;
    }
    setSaving(true);
    try {
      const response = await api.post("/api/vendedor/tiktok/listas", { fecha, clientes });
      const automation = response.data.lista.automatizacion;
      const automationNotice = automation?.estado === "encolada"
        ? ` Envío TikTok encolado (ejecución #${automation.ejecucionId}).`
        : automation?.estado === "error"
          ? ` El registro se guardó, pero la automatización no pudo iniciar: ${automation.mensaje}`
          : "";
      setNotice(`Registro del ${formatDate(response.data.lista.fecha || fecha)} guardado con ${response.data.lista.totalClientes} clientes.${automationNotice}`);
      setFecha(getTodayInEcuador());
      setRows([blankRow()]);
      await load();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-gray-900">TikTok</h1>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-xl border bg-white p-1 shadow-sm" role="tablist" aria-label="Secciones TikTok">
          <button type="button" role="tab" aria-selected={activeTab === "ingreso"} onClick={() => setActiveTab("ingreso")} className={`rounded-lg px-3 py-2.5 text-sm font-bold transition ${activeTab === "ingreso" ? "bg-green-600 text-white" : "text-gray-600 hover:bg-gray-50"}`}>Ingreso de mis números</button>
          <button type="button" role="tab" aria-selected={activeTab === "registros"} onClick={() => setActiveTab("registros")} className={`rounded-lg px-3 py-2.5 text-sm font-bold transition ${activeTab === "registros" ? "bg-green-600 text-white" : "text-gray-600 hover:bg-gray-50"}`}>Registros guardados</button>
        </div>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

        {activeTab === "ingreso" && (
        <form onSubmit={submit} className="rounded-2xl border bg-white p-5 shadow-sm">
          <label className="block text-sm font-bold text-gray-700">Fecha
            <input type="date" required value={fecha} onChange={(event) => setFecha(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5 font-normal" />
          </label>
          <div className="mt-5 space-y-3">
            {rows.map((row, index) => (
              <div key={index} className="grid gap-3 rounded-xl border bg-gray-50/60 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
                <label className="min-w-0 text-xs font-bold uppercase text-gray-500">Teléfono *
                  <input required inputMode="numeric" maxLength="10" pattern="09[0-9]{8}" value={row.telefono} onChange={(event) => updateRow(index, "telefono", event.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal text-gray-900" placeholder="09XXXXXXXX" />
                </label>
                <label className="min-w-0 text-xs font-bold uppercase text-gray-500">Cédula (opcional)
                  <input inputMode="numeric" maxLength="10" pattern="[0-9]{10}" value={row.cedula} onChange={(event) => updateRow(index, "cedula", event.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal text-gray-900" placeholder="10 dígitos" />
                </label>
                <div className="flex justify-end gap-1 sm:pb-0.5">
                  <button type="button" disabled={rows.length >= 100} onClick={() => addRowAfter(index)} className="rounded-lg p-2 text-green-700 hover:bg-green-50 disabled:opacity-30" aria-label="Agregar teléfono después de esta fila" title="Agregar teléfono"><Plus size={18} /></button>
                  <button type="button" disabled={rows.length === 1} onClick={() => setRows((current) => current.filter((_, position) => position !== index))} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-30" aria-label="Quitar fila" title="Quitar fila"><Trash2 size={18} /></button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center rounded-lg bg-green-600 p-2.5 text-white hover:bg-green-700 disabled:opacity-50" aria-label="Guardar" title="Guardar">{saving ? <LoaderCircle size={19} className="animate-spin" /> : <Save size={19} />}</button>
          </div>
          <p className="mt-3 text-xs text-gray-500">Maximo 100 telefonos por lista. Los numeros repetidos dentro de la misma lista se guardan una sola vez.</p>
        </form>
        )}

        {activeTab === "registros" && (
        <section className="rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <h2 className="font-bold text-gray-900">Registros guardados</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-gray-700">Desde
                <input type="date" value={rangoFechas.desde} onChange={(event) => setRangoFechas((current) => ({ ...current, desde: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal sm:w-52" />
              </label>
              <label className="text-sm font-semibold text-gray-700">Hasta
                <input type="date" value={rangoFechas.hasta} onChange={(event) => setRangoFechas((current) => ({ ...current, hasta: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal sm:w-52" />
              </label>
            </div>
          </div>
          {rangoFechas.desde && rangoFechas.hasta && rangoFechas.desde > rangoFechas.hasta && <p className="mt-2 text-sm font-semibold text-red-600">La fecha inicial no puede ser posterior a la fecha final.</p>}
          {loading ? <div className="py-8 text-center text-sm text-gray-500"><LoaderCircle className="mr-2 inline animate-spin" size={18} />Cargando...</div> : (
            <div className="mt-4 space-y-3">{listasFiltradas.map((lista) => <details key={lista.id} className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-gray-800">{formatDate(lista.fecha || lista.nombre)} <span className="ml-2 inline-flex rounded-full bg-pink-50 px-2 py-1 text-xs text-pink-700">{lista.totalClientes} clientes</span></summary><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{lista.clientes.map((cliente) => <div key={cliente.id} className="min-w-0 rounded-lg bg-gray-50 px-3 py-2 text-sm"><strong className="break-all">{cliente.telefono}</strong><span className="block break-all text-xs text-gray-500">Cédula: {cliente.cedula || "No registrada"}</span></div>)}</div></details>)}{!listasFiltradas.length && <p className="py-6 text-center text-sm text-gray-500">{rangoAplicado.desde || rangoAplicado.hasta ? "No hay registros para el rango seleccionado." : "Todavía no ha guardado registros TikTok."}</p>}</div>
          )}
        </section>
        )}
      </div>
    </div>
  );
}

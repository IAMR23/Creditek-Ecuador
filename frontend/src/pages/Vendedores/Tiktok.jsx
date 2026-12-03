import { useEffect, useState } from "react";
import { LoaderCircle, Plus, Save, Trash2 } from "lucide-react";
import api from "../../api/client";

const blankRow = () => ({ telefono: "", cedula: "" });
const onlyDigits = (value) => String(value || "").replace(/\D/g, "").slice(0, 10);
const errorMessage = (error) => error.response?.data?.message || error.message || "No se pudo completar la operacion";

export default function Tiktok() {
  const [nombre, setNombre] = useState("");
  const [rows, setRows] = useState([blankRow()]);
  const [listas, setListas] = useState([]);
  const [bulkText, setBulkText] = useState("");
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

  const updateRow = (index, field, value) => setRows((current) => current.map((row, position) => (
    position === index ? { ...row, [field]: onlyDigits(value) } : row
  )));

  const importBulk = () => {
    setError("");
    const imported = bulkText.split(/\r?\n/).filter((line) => line.trim()).map((line) => {
      const [telefono = "", cedula = ""] = line.split(/[;,\t]/);
      return { telefono: onlyDigits(telefono), cedula: onlyDigits(cedula) };
    });
    if (!imported.length) return;
    if (imported.length > 100 || imported.some((row) => !/^09\d{8}$/.test(row.telefono) || (row.cedula && !/^\d{10}$/.test(row.cedula)))) {
      setError("Revise el pegado: use hasta 100 filas con formato 09XXXXXXXX,cedula opcional.");
      return;
    }
    setRows(imported);
    setBulkText("");
  };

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
      const response = await api.post("/api/vendedor/tiktok/listas", { nombre, clientes });
      setNotice(`Lista ${response.data.lista.nombre} guardada con ${response.data.lista.totalClientes} clientes.`);
      setNombre("");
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
          <div className="text-sm font-semibold text-pink-600">Comercial</div>
          <h1 className="text-2xl font-bold text-gray-900">TikTok</h1>
          <p className="mt-1 text-sm text-gray-500">Guarda listas de prospectos captados en TikTok. La cedula es opcional.</p>
        </div>

        {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        {notice && <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}

        <form onSubmit={submit} className="rounded-2xl border bg-white p-5 shadow-sm">
          <label className="block text-sm font-bold text-gray-700">Nombre de la lista
            <input required minLength="3" maxLength="120" value={nombre} onChange={(event) => setNombre(event.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2.5 font-normal" placeholder="Ej. TikTok 3 de diciembre" />
          </label>
          <div className="mt-4 rounded-xl border border-pink-100 bg-pink-50/50 p-4">
            <label className="text-sm font-bold text-gray-700">Pegado rapido de lista
              <textarea rows="4" value={bulkText} onChange={(event) => setBulkText(event.target.value)} className="mt-1 w-full rounded-lg border bg-white px-3 py-2 font-mono text-sm font-normal" placeholder={"0991234567,1712345678\n0987654321"} />
            </label>
            <div className="mt-2 flex items-center justify-between gap-3"><p className="text-xs text-gray-500">Una fila por cliente: telefono,cedula. La cedula puede omitirse.</p><button type="button" onClick={importBulk} className="shrink-0 rounded-lg border bg-white px-3 py-2 text-xs font-bold text-pink-700">Cargar filas</button></div>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="px-3 py-2">Telefono *</th><th className="px-3 py-2">Cedula (opcional)</th><th className="w-16 px-3 py-2">Accion</th></tr></thead>
              <tbody className="divide-y">{rows.map((row, index) => <tr key={index}>
                <td className="p-2"><input required inputMode="numeric" maxLength="10" pattern="09[0-9]{8}" value={row.telefono} onChange={(event) => updateRow(index, "telefono", event.target.value)} className="w-full rounded-lg border px-3 py-2" placeholder="09XXXXXXXX" /></td>
                <td className="p-2"><input inputMode="numeric" maxLength="10" pattern="[0-9]{10}" value={row.cedula} onChange={(event) => updateRow(index, "cedula", event.target.value)} className="w-full rounded-lg border px-3 py-2" placeholder="10 digitos" /></td>
                <td className="p-2 text-center"><button type="button" disabled={rows.length === 1} onClick={() => setRows((current) => current.filter((_, position) => position !== index))} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-30" aria-label="Quitar fila"><Trash2 size={17} /></button></td>
              </tr>)}</tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap justify-between gap-3">
            <button type="button" disabled={rows.length >= 100} onClick={() => setRows((current) => [...current, blankRow()])} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold text-gray-700 disabled:opacity-50"><Plus size={17} />Agregar telefono</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-pink-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />}Guardar lista</button>
          </div>
          <p className="mt-3 text-xs text-gray-500">Maximo 100 telefonos por lista. Los numeros repetidos dentro de la misma lista se guardan una sola vez.</p>
        </form>

        <section className="mt-6 rounded-2xl border bg-white p-5 shadow-sm">
          <h2 className="font-bold text-gray-900">Mis listas guardadas</h2>
          {loading ? <div className="py-8 text-center text-sm text-gray-500"><LoaderCircle className="mr-2 inline animate-spin" size={18} />Cargando...</div> : (
            <div className="mt-3 space-y-3">{listas.map((lista) => <details key={lista.id} className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold text-gray-800">{lista.nombre} <span className="ml-2 rounded-full bg-pink-50 px-2 py-1 text-xs text-pink-700">{lista.totalClientes} clientes</span></summary><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{lista.clientes.map((cliente) => <div key={cliente.id} className="rounded-lg bg-gray-50 px-3 py-2 text-sm"><strong>{cliente.telefono}</strong><span className="block text-xs text-gray-500">Cedula: {cliente.cedula || "No registrada"}</span></div>)}</div></details>)}{!listas.length && <p className="py-6 text-center text-sm text-gray-500">Todavia no ha guardado listas TikTok.</p>}</div>
          )}
        </section>
      </div>
    </div>
  );
}

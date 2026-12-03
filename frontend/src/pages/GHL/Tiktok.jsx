import { useEffect, useMemo, useState } from "react";
import { LoaderCircle, MessageSquareText, Plus, Send } from "lucide-react";
import api from "../../api/client";

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const errorMessage = (error) => error.response?.data?.message || error.message || "No se pudo completar la operacion";

export default function GhlTiktok() {
  const [listas, setListas] = useState([]);
  const [mensajes, setMensajes] = useState([]);
  const [messageHub, setMessageHub] = useState(null);
  const [listaId, setListaId] = useState("");
  const [clienteIds, setClienteIds] = useState([]);
  const [mensajeId, setMensajeId] = useState("");
  const [instances, setInstances] = useState([]);
  const [form, setForm] = useState({ nombre: "", contenido: "" });
  const [loading, setLoading] = useState(true);
  const [savingMessage, setSavingMessage] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const activeList = useMemo(() => listas.find((item) => String(item.id) === String(listaId)), [listas, listaId]);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [listsResponse, messagesResponse, statusResponse] = await Promise.all([
        api.get("/api/ghl/difusiones/tiktok/listas"),
        api.get("/api/ghl/difusiones/mensajes"),
        api.get("/api/ghl/difusiones/estado"),
      ]);
      setListas(listsResponse.data.listas || []);
      setMensajes(messagesResponse.data.mensajes || []);
      setMessageHub(statusResponse.data.messageHub || null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const selectList = (id) => {
    setListaId(id);
    const selected = listas.find((item) => String(item.id) === String(id));
    setClienteIds((selected?.clientes || []).map((cliente) => String(cliente.id)));
  };

  const saveMessage = async (event) => {
    event.preventDefault();
    setSavingMessage(true);
    setError("");
    try {
      const response = await api.post("/api/ghl/difusiones/mensajes", form);
      setMensajes((current) => [...current, response.data.mensaje].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setMensajeId(String(response.data.mensaje.id));
      setForm({ nombre: "", contenido: "" });
      setNotice("Mensaje creado y seleccionado.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSavingMessage(false);
    }
  };

  const send = async () => {
    setError("");
    setNotice("");
    if (!clienteIds.length || !mensajeId || !instances.length) {
      setError("Seleccione clientes, un mensaje y al menos una instancia.");
      return;
    }
    if (!window.confirm(`Se enviara el mensaje a ${clienteIds.length} clientes y se agregara la etiqueta tiktok. ¿Continuar?`)) return;
    setSending(true);
    try {
      const response = await api.post("/api/ghl/difusiones/tiktok/enviar", { confirmation: "ENVIAR", clienteIds, mensajeId, instanceIndexes: instances });
      setNotice(`Difusion TikTok #${response.data.execution.id} iniciada. Los contactos recibiran la etiqueta tiktok.`);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const toggleClient = (id) => setClienteIds((current) => current.includes(String(id)) ? current.filter((value) => value !== String(id)) : [...current, String(id)]);
  const toggleInstance = (id) => setInstances((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);

  return <div className="min-h-screen bg-gray-50 p-4 sm:p-8"><div className="mx-auto max-w-7xl">
    <div className="mb-6"><div className="text-sm font-semibold text-pink-600">Sistemas · GHL</div><h1 className="text-2xl font-bold text-gray-900">TikTok</h1><p className="mt-1 text-sm text-gray-500">Difusion directa para las listas cargadas por vendedores. La etiqueta <strong>tiktok</strong> se aplica automaticamente.</p></div>
    {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
    {notice && <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">{notice}</div>}
    <div className={`mb-5 rounded-xl border p-4 text-sm ${messageHub?.configured ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{loading ? "Verificando Message Hub..." : messageHub?.configured ? `${messageHub.providerName} esta disponible.` : "Message Hub no esta configurado; no se puede enviar."}</div>
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <section className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-bold text-gray-900">1. Clientes TikTok</h2><select value={listaId} onChange={(event) => selectList(event.target.value)} className="mt-3 w-full rounded-lg border px-3 py-2.5"><option value="">Seleccione una lista</option>{listas.map((lista) => <option key={lista.id} value={lista.id}>{lista.nombre} · {lista.creadoPor?.nombre || "Vendedor"} · {lista.agencia?.nombre || "Sin agencia"} ({lista.totalClientes})</option>)}</select>
      {activeList && <><div className="mt-3 flex justify-between text-xs text-gray-500"><span>{clienteIds.length} seleccionados</span><button type="button" className="font-bold text-pink-600" onClick={() => setClienteIds(clienteIds.length === activeList.clientes.length ? [] : activeList.clientes.map((item) => String(item.id)))}>{clienteIds.length === activeList.clientes.length ? "Quitar todos" : "Seleccionar todos"}</button></div><div className="mt-2 max-h-96 overflow-auto rounded-lg border divide-y">{activeList.clientes.map((cliente) => <label key={cliente.id} className="flex cursor-pointer items-center gap-3 p-3 hover:bg-gray-50"><input type="checkbox" checked={clienteIds.includes(String(cliente.id))} onChange={() => toggleClient(cliente.id)} /><span className="text-sm"><strong>{cliente.telefono}</strong><span className="ml-2 text-xs text-gray-500">Cedula: {cliente.cedula || "No registrada"}</span></span></label>)}</div></>}</section>
      <div className="space-y-5"><section className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-bold text-gray-900">2. Mensaje</h2><select value={mensajeId} onChange={(event) => setMensajeId(event.target.value)} className="mt-3 w-full rounded-lg border px-3 py-2.5"><option value="">Seleccione un mensaje</option>{mensajes.map((mensaje) => <option key={mensaje.id} value={mensaje.id}>{mensaje.nombre}</option>)}</select><form onSubmit={saveMessage} className="mt-4 rounded-xl bg-gray-50 p-3"><div className="mb-2 flex items-center gap-2 text-sm font-bold text-gray-700"><MessageSquareText size={16} />Crear mensaje</div><input required minLength="3" maxLength="120" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} className="w-full rounded-lg border bg-white px-3 py-2 text-sm" placeholder="Nombre" /><textarea required rows="3" value={form.contenido} onChange={(event) => setForm((current) => ({ ...current, contenido: event.target.value }))} className="mt-2 w-full rounded-lg border bg-white px-3 py-2 text-sm" placeholder="Contenido del mensaje" /><button disabled={savingMessage} className="mt-2 inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 text-xs font-bold text-gray-700 disabled:opacity-50">{savingMessage ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />}Crear y seleccionar</button></form></section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm"><h2 className="font-bold text-gray-900">3. Instancias</h2><div className="mt-3 grid grid-cols-3 gap-2">{SLOTS.map((slot) => <label key={slot} className={`cursor-pointer rounded-lg border p-2 text-center text-sm font-bold ${instances.includes(slot) ? "border-green-300 bg-green-50 text-green-700" : "text-gray-600"}`}><input type="checkbox" className="mr-1" checked={instances.includes(slot)} onChange={() => toggleInstance(slot)} />WA#{slot}</label>)}</div><button type="button" onClick={send} disabled={sending || !messageHub?.configured} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-pink-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{sending ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}Enviar difusion TikTok</button></section></div>
    </div>
  </div></div>;
}

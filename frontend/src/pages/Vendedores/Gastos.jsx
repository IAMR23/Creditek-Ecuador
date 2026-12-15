import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, RefreshCw, RotateCcw, Save } from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../../api/client";
import { optimizarImagenGasto } from "../../utils/optimizarImagenGasto";

const fechaActual = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
const crearEstadoInicial = () => ({ producto: "", valor: "", documento: "", fechaGasto: fechaActual() });

export default function Gastos() {
  const [form, setForm] = useState(crearEstadoInicial);
  const [evidencia, setEvidencia] = useState(null);
  const [preview, setPreview] = useState("");
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const archivoRef = useRef(null);
  const camaraRef = useRef(null);

  useEffect(() => {
    if (!evidencia) {
      setPreview("");
      return undefined;
    }
    const url = URL.createObjectURL(evidencia);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [evidencia]);

  const cambiar = (campo, valor) =>
    setForm((actual) => ({ ...actual, [campo]: valor }));

  const cambiarValor = (valor) => {
    const valorNormalizado = valor.replace(",", ".");
    if (/^\d{0,10}(\.\d{0,2})?$/.test(valorNormalizado)) {
      cambiar("valor", valorNormalizado);
    }
  };

  const limpiarEvidencia = () => {
    setEvidencia(null);
    setError("");
    if (archivoRef.current) archivoRef.current.value = "";
    if (camaraRef.current) camaraRef.current.value = "";
  };

  const recibirImagen = async (archivo) => {
    if (!archivo) return;
    setProcesando(true);
    setError("");
    try {
      setEvidencia(await optimizarImagenGasto(archivo));
    } catch (compressionError) {
      limpiarEvidencia();
      setError(compressionError.message);
    } finally {
      setProcesando(false);
    }
  };

  const enviar = async (event) => {
    event.preventDefault();
    if (!/^\d{1,10}(\.\d{1,2})?$/.test(form.valor) || Number(form.valor) <= 0) {
      setError("Ingresa un valor mayor a 0 con máximo dos decimales");
      return;
    }
    if (!evidencia) {
      setError("Debes subir o tomar una foto como evidencia");
      return;
    }
    setGuardando(true);
    setError("");
    try {
      const data = new FormData();
      data.append("producto", form.producto.trim());
      data.append("valor", form.valor);
      data.append("documento", form.documento.trim());
      data.append("fechaGasto", form.fechaGasto);
      data.append("evidencia", evidencia, `evidencia-${Date.now()}.webp`);
      await api.post("/api/gastos-vendedores", data, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setForm(crearEstadoInicial());
      limpiarEvidencia();
      await Swal.fire("Gasto registrado", "La información se guardó correctamente.", "success");
    } catch (requestError) {
      setError(requestError.response?.data?.message || "No se pudo registrar el gasto");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6">
      <form onSubmit={enviar} className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4 sm:px-7">
          <h1 className="text-2xl font-bold text-slate-900">Gastos</h1>
          <p className="mt-1 text-sm text-slate-500">Registra el gasto y adjunta una fotografía clara del respaldo.</p>
        </div>

        <div className="space-y-5 p-5 sm:p-7">
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Fecha del gasto</span>
            <input required type="date" value={form.fechaGasto} onChange={(e) => cambiar("fechaGasto", e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold text-slate-700">Producto</span>
            <input required maxLength={200} value={form.producto} onChange={(e) => cambiar("producto", e.target.value)} placeholder="Producto o concepto del gasto" className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">Valor</span>
              <div className="relative"><span className="absolute left-3 top-2.5 text-slate-500">$</span><input required type="text" inputMode="decimal" pattern="[0-9]+([.][0-9]{1,2})?" maxLength={13} value={form.valor} onChange={(e) => cambiarValor(e.target.value)} placeholder="0.00" className="w-full rounded-lg border border-slate-300 py-2.5 pl-8 pr-3 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" /></div>
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-700">Documento</span>
              <select required value={form.documento} onChange={(e) => cambiar("documento", e.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100">
                <option value="">Selecciona un documento</option>
                <option value="Nota de venta">Nota de venta</option>
                <option value="Factura">Factura</option>
                <option value="Otros">Otros</option>
              </select>
            </label>
          </div>

          <section>
            <span className="mb-2 block text-sm font-semibold text-slate-700">Evidencia</span>
            {!preview || !evidencia ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <button type="button" disabled={procesando} onClick={() => archivoRef.current?.click()} className="flex min-h-32 flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-300 bg-emerald-50 p-4 text-emerald-800 hover:bg-emerald-100 disabled:opacity-60"><ImageUp size={30} /><span className="mt-2 font-bold">Subir foto</span><span className="text-xs">JPG, PNG o WEBP</span></button>
                <button type="button" disabled={procesando} onClick={() => camaraRef.current?.click()} className="flex min-h-32 flex-col items-center justify-center rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 p-4 text-blue-800 hover:bg-blue-100 disabled:opacity-60"><Camera size={30} /><span className="mt-2 font-bold">Tomar foto</span><span className="text-xs">Usar la cámara del dispositivo</span></button>
                <input ref={archivoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => recibirImagen(e.target.files?.[0])} />
                <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => recibirImagen(e.target.files?.[0])} />
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <img src={preview} alt="Vista previa de la evidencia" className="mx-auto max-h-80 rounded-lg object-contain" />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">Imagen optimizada · {(evidencia.size / 1024).toFixed(0)} KB</span>
                  <button type="button" onClick={limpiarEvidencia} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"><RotateCcw size={15} />Repetir foto</button>
                </div>
              </div>
            )}
            {procesando && <p className="mt-2 flex items-center gap-2 text-sm text-blue-700"><RefreshCw size={15} className="animate-spin" />Optimizando la imagen sin perder calidad...</p>}
            <p className="mt-2 text-xs text-slate-500">La fotografía se convierte a WebP y se reduce a un máximo de 600 KB, conservando la mayor calidad posible.</p>
          </section>

          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

          <button type="submit" disabled={guardando || procesando || !evidencia} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
            {guardando ? <RefreshCw size={18} className="animate-spin" /> : <Save size={18} />}
            {guardando ? "Guardando..." : "Guardar gasto"}
          </button>
        </div>
      </form>
    </main>
  );
}

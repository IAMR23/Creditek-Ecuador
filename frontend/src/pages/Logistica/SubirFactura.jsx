import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, ImageUp, ReceiptText, RefreshCw, X } from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../../api/client";
import { esMontoFacturaValido, normalizarEntradaMonto } from "../../utils/facturaMonto";
import { optimizarImagenFactura } from "../../utils/optimizarImagenFactura";

const MAX_SOURCE_IMAGE_BYTES = 10 * 1024 * 1024;
const TIPOS_DOCUMENTO = ["Factura", "Nota de Venta", "Otros"];
const FORMAS_PAGO = ["Efectivo", "Transferencia", "Tarjeta"];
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

const mensajeError = (error) => {
  const respuesta = error?.response?.data;
  if (typeof respuesta?.message === "string" && respuesta.message.trim()) return respuesta.message;
  if (typeof respuesta === "string" && respuesta.trim() && respuesta.length < 300) return respuesta;
  if (error?.code === "ERR_NETWORK") {
    return "No se pudo conectar con el servidor. Revisa tu conexión e intenta nuevamente.";
  }
  return error?.message || "No se pudo cargar la foto.";
};

const fechaActual = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

export default function SubirFactura() {
  const [foto, setFoto] = useState(null);
  const [tipoDocumento, setTipoDocumento] = useState("");
  const [categoria, setCategoria] = useState("");
  const [total, setTotal] = useState("");
  const [fechaFactura, setFechaFactura] = useState(fechaActual);
  const [formaPago, setFormaPago] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const archivoRef = useRef(null);
  const camaraRef = useRef(null);
  const preview = useMemo(() => (foto ? URL.createObjectURL(foto) : ""), [foto]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const seleccionarFoto = async (file) => {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      await Swal.fire("Formato no valido", "Selecciona una imagen JPG, PNG o WEBP.", "info");
      return;
    }
    if (file.size > MAX_SOURCE_IMAGE_BYTES) {
      await Swal.fire("Imagen muy grande", "La imagen original no puede superar los 10 MB.", "info");
      return;
    }
    setFoto(file);
  };

  const subir = async () => {
    if (!tipoDocumento) {
      await Swal.fire(
        "Selecciona el tipo de documento",
        "Indica si la foto corresponde a una factura, nota de venta u otro documento.",
        "warning",
      );
      return;
    }
    if (!categoria) {
      await Swal.fire(
        "Selecciona la categoría",
        "Indica a qué categoría pertenece este gasto.",
        "warning",
      );
      return;
    }
    if (!fechaFactura) {
      await Swal.fire("Selecciona la fecha", "Indica la fecha de la factura.", "warning");
      return;
    }
    if (!FORMAS_PAGO.includes(formaPago)) {
      await Swal.fire("Selecciona la forma de pago", "Elige Efectivo, Transferencia o Tarjeta.", "warning");
      return;
    }
    if (!esMontoFacturaValido(total)) {
      await Swal.fire(
        "Ingresa el total",
        "El total es obligatorio y debe tener solo numeros con maximo dos decimales.",
        "warning",
      );
      return;
    }
    if (!foto || subiendo) return;
    setSubiendo(true);
    try {
      const processed = await optimizarImagenFactura(foto);

      const formData = new FormData();
      formData.append("foto", processed);
      formData.append("tipo", tipoDocumento);
      formData.append("categoria", categoria);
      formData.append("total", total);
      formData.append("fechaFactura", fechaFactura);
      formData.append("formaPago", formaPago);
      const { data } = await api.post("/api/repartidor/facturas", formData);
      setFoto(null);
      setTipoDocumento("");
      setCategoria("");
      setTotal("");
      setFechaFactura(fechaActual());
      setFormaPago("");
      await Swal.fire({
        title: "Factura enviada",
        text: `${data.message} La fecha y hora se registraron automaticamente.`,
        icon: "success",
      });
    } catch (error) {
      await Swal.fire("No se pudo enviar la factura", mensajeError(error), "error");
    } finally {
      setSubiendo(false);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-br from-green-50 to-slate-100 p-4 sm:p-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="rounded-2xl border border-green-100 bg-white p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-green-100 p-3 text-green-700"><ReceiptText size={26} /></div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Subir foto de factura</h1>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Toma una foto o selecciona una imagen. El sistema registrara automaticamente tu usuario, fecha y hora de carga.
              </p>
            </div>
          </div>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-5">
            <label htmlFor="forma-pago-factura" className="mb-2 block text-sm font-bold text-slate-800">
              Forma de pago <span className="text-red-600">*</span>
            </label>
            <select
              id="forma-pago-factura"
              value={formaPago}
              disabled={subiendo}
              onChange={(event) => setFormaPago(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100"
              required
            >
              <option value="">Selecciona una forma de pago</option>
              {FORMAS_PAGO.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div className="mb-5">
            <label htmlFor="tipo-documento" className="mb-2 block text-sm font-bold text-slate-800">
              Tipo de documento <span className="text-red-600">*</span>
            </label>
            <select
              id="tipo-documento"
              value={tipoDocumento}
              disabled={subiendo}
              onChange={(event) => setTipoDocumento(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100"
              required
            >
              <option value="">Selecciona una opción</option>
              {TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">Este campo es obligatorio para guardar la foto.</p>
          </div>
          <div className="mb-5">
            <label htmlFor="categoria-factura" className="mb-2 block text-sm font-bold text-slate-800">
              Categoría <span className="text-red-600">*</span>
            </label>
            <select
              id="categoria-factura"
              value={categoria}
              disabled={subiendo}
              onChange={(event) => setCategoria(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100"
              required
            >
              <option value="">Selecciona una categoría</option>
              {CATEGORIAS_FACTURA.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">Mantenimiento y repuestos se registra como una sola categoría.</p>
          </div>
          <div className="mb-5">
            <label htmlFor="fecha-factura" className="mb-2 block text-sm font-bold text-slate-800">
              Fecha de factura <span className="text-red-600">*</span>
            </label>
            <input
              id="fecha-factura"
              type="date"
              value={fechaFactura}
              disabled={subiendo}
              onChange={(event) => setFechaFactura(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100"
              required
            />
            <p className="mt-1.5 text-xs text-slate-500">Puedes cambiar la fecha antes de enviar la foto.</p>
          </div>
          <div className="mb-5">
            <label htmlFor="total-factura" className="mb-2 block text-sm font-bold text-slate-800">
              Total <span className="text-red-600">*</span>
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 font-bold text-slate-500">$</span>
              <input
                id="total-factura"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                maxLength={15}
                value={total}
                disabled={subiendo}
                onChange={(event) => setTotal(normalizarEntradaMonto(event.target.value))}
                placeholder="0.00"
                className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100"
                required
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">Solo números y máximo dos decimales.</p>
          </div>
          {!preview ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => camaraRef.current?.click()} className="flex min-h-40 flex-col items-center justify-center rounded-xl border-2 border-dashed border-green-300 bg-green-50 p-5 text-green-800 hover:bg-green-100">
                <Camera size={42} />
                <span className="mt-3 font-bold">Tomar foto</span>
                <span className="mt-1 text-xs">Usa la camara del dispositivo</span>
              </button>
              <button type="button" onClick={() => archivoRef.current?.click()} className="flex min-h-40 flex-col items-center justify-center rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 p-5 text-sky-800 hover:bg-sky-100">
                <ImageUp size={42} />
                <span className="mt-3 font-bold">Subir imagen</span>
                <span className="mt-1 text-xs">JPG, PNG o WEBP, maximo 10 MB</span>
              </button>
              <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => seleccionarFoto(event.target.files?.[0])} />
              <input ref={archivoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => seleccionarFoto(event.target.files?.[0])} />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative overflow-hidden rounded-xl bg-slate-100">
                <img src={preview} alt="Vista previa de la factura" className="max-h-[58vh] w-full object-contain" />
                <button type="button" disabled={subiendo} onClick={() => setFoto(null)} aria-label="Quitar foto" className="absolute right-3 top-3 rounded-full bg-slate-950/70 p-2 text-white hover:bg-slate-950 disabled:opacity-50"><X size={18} /></button>
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">
                <CheckCircle2 size={18} /> Foto lista para enviar
              </div>
              <button type="button" disabled={subiendo || !tipoDocumento || !categoria || !fechaFactura || !formaPago || !esMontoFacturaValido(total)} onClick={subir} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60">
                {subiendo ? <RefreshCw size={19} className="animate-spin" /> : <ImageUp size={19} />}
                {subiendo ? "Optimizando y enviando..." : tipoDocumento && categoria && fechaFactura && formaPago && esMontoFacturaValido(total) ? "Guardar foto" : "Completa todos los campos"}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, CheckCircle2, ImageUp, ReceiptText, RefreshCw, X } from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../../api/client";
import { esMontoFacturaValido, normalizarEntradaMonto } from "../../utils/facturaMonto";
import {
  MAX_FACTURA_ORIGINAL_BYTES,
  optimizarImagenFactura,
} from "../../utils/optimizarImagenFactura";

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
  if (["ECONNABORTED", "ETIMEDOUT", "TIMEOUT"].includes(error?.code)) {
    return "La operación superó el tiempo permitido. Intenta nuevamente.";
  }
  if (error?.code === "ERR_NETWORK") {
    return "No se pudo conectar con el servidor. Revisa tu conexión e intenta nuevamente.";
  }
  if (error?.response?.status >= 500) {
    return "El servidor no pudo almacenar la factura. Intenta nuevamente sin volver a llenar el formulario.";
  }
  if (typeof respuesta?.message === "string" && respuesta.message.trim()) return respuesta.message;
  if (typeof respuesta === "string" && respuesta.trim() && respuesta.length < 300) return respuesta;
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
  const [procesando, setProcesando] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [estadoProceso, setEstadoProceso] = useState("");
  const archivoRef = useRef(null);
  const camaraRef = useRef(null);
  const seleccionIdRef = useRef(0);
  const envioEnCursoRef = useRef(false);
  const preview = useMemo(() => (foto ? URL.createObjectURL(foto) : ""), [foto]);
  const ocupado = procesando || subiendo;

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const seleccionarFoto = async (file, origen) => {
    if (!file) return;
    if (file.size > MAX_FACTURA_ORIGINAL_BYTES) {
      await Swal.fire("Imagen muy grande", "La imagen original no puede superar los 25 MB.", "info");
      return;
    }
    const seleccionId = ++seleccionIdRef.current;
    setProcesando(true);
    setEstadoProceso("Leyendo imagen...");
    try {
      const procesada = await optimizarImagenFactura(file, {
        onStatus: (status) => {
          if (seleccionId === seleccionIdRef.current) setEstadoProceso(status);
        },
        onDiagnostic: (diagnostico) => console.info("[facturas:imagen]", {
          origen,
          mimeRecibido: file.type || "vacío",
          ...diagnostico,
        }),
      });
      if (seleccionId !== seleccionIdRef.current) return;
      setFoto(procesada);
      setEstadoProceso("Foto lista para enviar");
    } catch (error) {
      if (seleccionId !== seleccionIdRef.current) return;
      console.error("[facturas:imagen:error]", {
        origen,
        mimeRecibido: file.type || "vacío",
        pesoOriginal: file.size,
        etapa: error?.stage || "selection",
        codigo: error?.code || "UNKNOWN",
      });
      setEstadoProceso(foto ? "Foto lista para enviar" : "");
      await Swal.fire("No se pudo procesar la imagen", mensajeError(error), "error");
    } finally {
      if (seleccionId === seleccionIdRef.current) setProcesando(false);
    }
  };

  const manejarSeleccion = (event, origen) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    void seleccionarFoto(file, origen);
  };

  const quitarFoto = () => {
    seleccionIdRef.current += 1;
    setProcesando(false);
    setEstadoProceso("");
    setFoto(null);
  };

  const subir = async () => {
    if (!tipoDocumento) {
      await Swal.fire("Selecciona el tipo de documento", "Indica si corresponde a una factura, nota de venta u otro documento.", "warning");
      return;
    }
    if (!categoria) {
      await Swal.fire("Selecciona la categoría", "Indica a qué categoría pertenece este gasto.", "warning");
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
      await Swal.fire("Ingresa el total", "El total es obligatorio y admite máximo dos decimales.", "warning");
      return;
    }
    if (!foto || ocupado || envioEnCursoRef.current) return;
    envioEnCursoRef.current = true;
    setSubiendo(true);
    setEstadoProceso("Enviando factura...");
    try {
      const formData = new FormData();
      formData.append("foto", foto);
      formData.append("tipo", tipoDocumento);
      formData.append("categoria", categoria);
      formData.append("total", total);
      formData.append("fechaFactura", fechaFactura);
      formData.append("formaPago", formaPago);
      const { data, status } = await api.post("/api/repartidor/facturas", formData, { timeout: 60_000 });
      console.info("[facturas:envio]", { codigoRespuesta: status, pesoFinal: foto.size });
      setEstadoProceso("Factura enviada correctamente.");
      setFoto(null);
      setTipoDocumento("");
      setCategoria("");
      setTotal("");
      setFechaFactura(fechaActual());
      setFormaPago("");
      await Swal.fire({
        title: "Factura enviada",
        text: `${data.message} La fecha y hora se registraron automáticamente.`,
        icon: "success",
      });
      setEstadoProceso("");
    } catch (error) {
      console.error("[facturas:envio:error]", {
        etapa: "upload",
        codigo: error?.code || "UNKNOWN",
        codigoRespuesta: error?.response?.status || null,
      });
      setEstadoProceso("Foto lista para enviar");
      await Swal.fire("No se pudo enviar la factura", mensajeError(error), "error");
    } finally {
      setSubiendo(false);
      envioEnCursoRef.current = false;
    }
  };

  const camposCompletos = tipoDocumento && categoria && fechaFactura && formaPago && esMontoFacturaValido(total);

  return (
    <main className="min-h-screen bg-gradient-to-br from-green-50 to-slate-100 p-4 sm:p-8">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="rounded-2xl border border-green-100 bg-white p-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-green-100 p-3 text-green-700"><ReceiptText size={26} /></div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Subir foto de factura</h1>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                Toma una foto o selecciona una imagen. El sistema registrará automáticamente tu usuario, fecha y hora de carga.
              </p>
            </div>
          </div>
        </header>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-5">
            <label htmlFor="forma-pago-factura" className="mb-2 block text-sm font-bold text-slate-800">Forma de pago <span className="text-red-600">*</span></label>
            <select id="forma-pago-factura" value={formaPago} disabled={ocupado} onChange={(event) => setFormaPago(event.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100" required>
              <option value="">Selecciona una forma de pago</option>
              {FORMAS_PAGO.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <div className="mb-5">
            <label htmlFor="tipo-documento" className="mb-2 block text-sm font-bold text-slate-800">Tipo de documento <span className="text-red-600">*</span></label>
            <select id="tipo-documento" value={tipoDocumento} disabled={ocupado} onChange={(event) => setTipoDocumento(event.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100" required>
              <option value="">Selecciona una opción</option>
              {TIPOS_DOCUMENTO.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">Este campo es obligatorio para guardar la foto.</p>
          </div>
          <div className="mb-5">
            <label htmlFor="categoria-factura" className="mb-2 block text-sm font-bold text-slate-800">Categoría <span className="text-red-600">*</span></label>
            <select id="categoria-factura" value={categoria} disabled={ocupado} onChange={(event) => setCategoria(event.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100" required>
              <option value="">Selecciona una categoría</option>
              {CATEGORIAS_FACTURA.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <p className="mt-1.5 text-xs text-slate-500">Mantenimiento y repuestos se registra como una sola categoría.</p>
          </div>
          <div className="mb-5">
            <label htmlFor="fecha-factura" className="mb-2 block text-sm font-bold text-slate-800">Fecha de factura <span className="text-red-600">*</span></label>
            <input id="fecha-factura" type="date" value={fechaFactura} disabled={ocupado} onChange={(event) => setFechaFactura(event.target.value)} className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100" required />
            <p className="mt-1.5 text-xs text-slate-500">Puedes cambiar la fecha antes de enviar la foto.</p>
          </div>
          <div className="mb-5">
            <label htmlFor="total-factura" className="mb-2 block text-sm font-bold text-slate-800">Total <span className="text-red-600">*</span></label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 font-bold text-slate-500">$</span>
              <input id="total-factura" type="text" inputMode="decimal" autoComplete="off" maxLength={15} value={total} disabled={ocupado} onChange={(event) => setTotal(normalizarEntradaMonto(event.target.value))} placeholder="0.00" className="h-12 w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 text-slate-900 outline-none transition focus:border-green-600 focus:ring-2 focus:ring-green-100 disabled:bg-slate-100" required />
            </div>
            <p className="mt-1.5 text-xs text-slate-500">Solo números y máximo dos decimales.</p>
          </div>

          {!preview ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" disabled={ocupado} onClick={() => camaraRef.current?.click()} className="flex min-h-40 flex-col items-center justify-center rounded-xl border-2 border-dashed border-green-300 bg-green-50 p-5 text-green-800 hover:bg-green-100 disabled:cursor-not-allowed disabled:opacity-60">
                <Camera size={42} /><span className="mt-3 font-bold">Tomar foto</span><span className="mt-1 text-xs">Usa la cámara del dispositivo</span>
              </button>
              <button type="button" disabled={ocupado} onClick={() => archivoRef.current?.click()} className="flex min-h-40 flex-col items-center justify-center rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 p-5 text-sky-800 hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-60">
                <ImageUp size={42} /><span className="mt-3 font-bold">Subir imagen</span><span className="mt-1 text-xs">JPG, PNG, WEBP, HEIC o HEIF, máximo 25 MB</span>
              </button>
              <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => manejarSeleccion(event, "cámara")} />
              <input ref={archivoRef} type="file" accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif" className="hidden" onChange={(event) => manejarSeleccion(event, "galería")} />
              {procesando && <div className="flex items-center justify-center gap-2 rounded-lg bg-sky-50 p-3 text-sm font-semibold text-sky-800 sm:col-span-2"><RefreshCw size={18} className="animate-spin" />{estadoProceso}</div>}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="relative overflow-hidden rounded-xl bg-slate-100">
                <img src={preview} alt="Vista previa de la factura" className="max-h-[58vh] w-full object-contain" />
                <button type="button" disabled={ocupado} onClick={quitarFoto} aria-label="Quitar foto" className="absolute right-3 top-3 rounded-full bg-slate-950/70 p-2 text-white hover:bg-slate-950 disabled:opacity-50"><X size={18} /></button>
              </div>
              <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-sm text-green-800">
                {subiendo ? <RefreshCw size={18} className="animate-spin" /> : <CheckCircle2 size={18} />}{estadoProceso || "Foto lista para enviar"}
              </div>
              <button type="button" disabled={ocupado || !camposCompletos} onClick={subir} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-green-700 px-4 font-bold text-white hover:bg-green-800 disabled:cursor-not-allowed disabled:opacity-60">
                {subiendo ? <RefreshCw size={19} className="animate-spin" /> : <ImageUp size={19} />}
                {subiendo ? "Enviando factura..." : camposCompletos ? "Guardar foto" : "Completa todos los campos"}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

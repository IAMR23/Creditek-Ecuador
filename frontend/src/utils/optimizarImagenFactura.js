import imageCompression from "browser-image-compression";
import { detectarFormatoImagen } from "./imagenFacturaFormato";

export const MAX_FACTURA_ORIGINAL_BYTES = 25 * 1024 * 1024;
export const MAX_FACTURA_PROCESADA_BYTES = 600 * 1024;

const MAX_PROCESS_MS = 45_000;
const MAX_ATTEMPT_MS = 12_000;
const MAX_DECODE_PIXELS = 48_000_000;
const FORMATOS_COMPATIBLES = new Set(["image/jpeg", "image/png", "image/webp"]);
const INTENTOS_COMPRESION = [
  { maxSizeMB: 0.56, maxWidthOrHeight: 2560, initialQuality: 0.88 },
  { maxSizeMB: 0.52, maxWidthOrHeight: 2048, initialQuality: 0.82 },
  { maxSizeMB: 0.46, maxWidthOrHeight: 1600, initialQuality: 0.74 },
  { maxSizeMB: 0.4, maxWidthOrHeight: 1280, initialQuality: 0.66 },
];
const FORMATOS_SALIDA = ["image/webp", "image/jpeg"];

export class ErrorImagenFactura extends Error {
  constructor(code, message, stage, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = "ErrorImagenFactura";
    this.code = code;
    this.stage = stage;
  }
}

const crearError = (code, message, stage, cause) =>
  new ErrorImagenFactura(code, message, stage, cause);

const conTiempoMaximo = (promise, ms, stage) => {
  let timeoutId;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(crearError(
        "TIMEOUT",
        "El procesamiento de la imagen supero el tiempo permitido.",
        stage,
      )), ms);
    }),
  ]).finally(() => clearTimeout(timeoutId));
};

const crearArchivo = (blob, formato) => new File(
  [blob],
  `factura-${Date.now()}.${formato.extension}`,
  { type: formato.mimeType, lastModified: Date.now() },
);

const decodificarImagen = async (blob) => {
  if (typeof createImageBitmap === "function") {
    let bitmap;
    try {
      bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    } catch {
      bitmap = await createImageBitmap(blob);
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close?.(),
    };
  }
  if (typeof Image === "undefined" || typeof URL?.createObjectURL !== "function") {
    throw crearError("DECODE_ERROR", "No se pudo decodificar la imagen.", "decode");
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = objectUrl;
    if (typeof image.decode === "function") await image.decode();
    else await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
    });
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => undefined,
    };
  } catch (error) {
    throw crearError("CORRUPT_IMAGE", "La imagen esta corrupta o no puede leerse.", "decode", error);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

const validarDimensiones = ({ width, height }) => {
  if (!width || !height) {
    throw crearError("CORRUPT_IMAGE", "La imagen no contiene dimensiones validas.", "decode");
  }
  if (width * height > MAX_DECODE_PIXELS) {
    throw crearError(
      "DIMENSIONS_TOO_LARGE",
      "La resolucion de la imagen es demasiado alta. Reduce su tamano e intenta nuevamente.",
      "decode",
    );
  }
};

const convertirHeic = async (archivo, onStatus) => {
  onStatus("Convirtiendo imagen...");
  try {
    const { default: heic2any } = await import("heic2any");
    const resultado = await conTiempoMaximo(
      heic2any({ blob: archivo, toType: "image/jpeg", quality: 0.92 }),
      20_000,
      "conversion",
    );
    const blob = Array.isArray(resultado) ? resultado[0] : resultado;
    if (!(blob instanceof Blob) || !blob.size) throw new Error("Conversion vacia");
    return blob;
  } catch (error) {
    if (error instanceof ErrorImagenFactura) throw error;
    throw crearError("CONVERSION_ERROR", "No se pudo convertir la imagen HEIC o HEIF.", "conversion", error);
  }
};

const validarResultado = async (resultado) => {
  if (!resultado?.size) return null;
  const formato = await detectarFormatoImagen(resultado);
  if (!formato || !FORMATOS_COMPATIBLES.has(formato.mimeType)) return null;
  if (resultado.size > MAX_FACTURA_PROCESADA_BYTES) return null;
  return crearArchivo(resultado, formato);
};

const comprimirConLibreria = async (archivo, useWebWorker) => {
  let ultimoError;
  for (const fileType of FORMATOS_SALIDA) {
    for (const opciones of INTENTOS_COMPRESION) {
      try {
        const resultado = await conTiempoMaximo(imageCompression(archivo, {
          ...opciones,
          useWebWorker,
          fileType,
          alwaysKeepResolution: false,
          preserveExif: false,
        }), MAX_ATTEMPT_MS, useWebWorker ? "worker" : "main-thread");
        const valido = await validarResultado(resultado);
        if (valido) return valido;
      } catch (error) {
        ultimoError = error;
      }
    }
  }
  throw ultimoError || new Error("No se obtuvo un resultado compatible");
};

const canvasToBlob = (canvas, type, quality) => new Promise((resolve, reject) => {
  canvas.toBlob(
    (blob) => blob?.size ? resolve(blob) : reject(new Error("Canvas devolvio un archivo vacio")),
    type,
    quality,
  );
});

const comprimirConCanvas = async (archivo) => {
  if (typeof document === "undefined") throw new Error("Canvas no disponible");
  const decoded = await decodificarImagen(archivo);
  validarDimensiones(decoded);
  try {
    const escalas = [1, 0.82, 0.68, 0.55, 0.44];
    const calidades = [0.86, 0.76, 0.66, 0.56];
    for (const escala of escalas) {
      const limite = Math.round(2560 * escala);
      const factor = Math.min(1, limite / Math.max(decoded.width, decoded.height));
      const width = Math.max(1, Math.round(decoded.width * factor));
      const height = Math.max(1, Math.round(decoded.height * factor));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("No se pudo iniciar Canvas");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(decoded.source, 0, 0, width, height);
      for (const type of FORMATOS_SALIDA) {
        for (const quality of calidades) {
          const blob = await conTiempoMaximo(canvasToBlob(canvas, type, quality), MAX_ATTEMPT_MS, "canvas");
          const valido = await validarResultado(blob);
          if (valido) return valido;
        }
      }
      canvas.width = 1;
      canvas.height = 1;
    }
  } finally {
    decoded.release();
  }
  throw new Error("Canvas no logro reducir la imagen al limite permitido");
};

const procesarImagen = async (archivo, { onStatus, onDiagnostic }) => {
  const inicio = globalThis.performance?.now?.() ?? Date.now();
  onStatus("Leyendo imagen...");
  if (!(archivo instanceof Blob) || !archivo.size) {
    throw crearError("READ_ERROR", "No se pudo leer el archivo seleccionado.", "read");
  }
  if (archivo.size > MAX_FACTURA_ORIGINAL_BYTES) {
    throw crearError("SOURCE_TOO_LARGE", "La imagen original no puede superar los 25 MB.", "read");
  }
  let formatoOriginal;
  try {
    formatoOriginal = await detectarFormatoImagen(archivo);
  } catch (error) {
    throw crearError("READ_ERROR", "No se pudo leer la imagen seleccionada.", "read", error);
  }
  if (!formatoOriginal) {
    throw crearError(
      "UNSUPPORTED_FORMAT",
      "El archivo no es una imagen JPG, PNG, WEBP, HEIC o HEIF valida.",
      "signature",
    );
  }

  let procesable = archivo;
  if (["image/heic", "image/heif"].includes(formatoOriginal.mimeType)) {
    procesable = await convertirHeic(archivo, onStatus);
  }
  const decoded = await conTiempoMaximo(decodificarImagen(procesable), 12_000, "decode");
  let dimensionesOriginales;
  try {
    validarDimensiones(decoded);
    dimensionesOriginales = { width: decoded.width, height: decoded.height };
  } finally {
    decoded.release();
  }

  if (FORMATOS_COMPATIBLES.has(formatoOriginal.mimeType) && archivo.size <= MAX_FACTURA_PROCESADA_BYTES) {
    const resultado = crearArchivo(archivo, formatoOriginal);
    onDiagnostic({
      formatoReal: formatoOriginal.mimeType,
      pesoOriginal: archivo.size,
      pesoFinal: resultado.size,
      dimensionesOriginales,
      dimensionesFinales: dimensionesOriginales,
      metodo: "sin-recompresion",
      duracionMs: Math.round((globalThis.performance?.now?.() ?? Date.now()) - inicio),
    });
    return resultado;
  }

  onStatus("Optimizando imagen...");
  const metodos = [
    ["worker", () => comprimirConLibreria(procesable, true)],
    ["sin-worker", () => comprimirConLibreria(procesable, false)],
    ["canvas", () => comprimirConCanvas(procesable)],
  ];
  let ultimoError;
  for (const [metodo, ejecutar] of metodos) {
    try {
      const resultado = await ejecutar();
      const finalDecoded = await conTiempoMaximo(decodificarImagen(resultado), 10_000, "final-decode");
      let dimensionesFinales;
      try {
        dimensionesFinales = { width: finalDecoded.width, height: finalDecoded.height };
      } finally {
        finalDecoded.release();
      }
      onDiagnostic({
        formatoReal: formatoOriginal.mimeType,
        pesoOriginal: archivo.size,
        pesoFinal: resultado.size,
        dimensionesOriginales,
        dimensionesFinales,
        metodo,
        duracionMs: Math.round((globalThis.performance?.now?.() ?? Date.now()) - inicio),
      });
      return resultado;
    } catch (error) {
      ultimoError = error;
    }
  }
  if (ultimoError instanceof ErrorImagenFactura && ultimoError.code === "TIMEOUT") throw ultimoError;
  throw crearError(
    "COMPRESSION_ERROR",
    "No se pudo reducir la imagen a 600 KB conservando su legibilidad.",
    "compression",
    ultimoError,
  );
};

export const optimizarImagenFactura = (archivo, options = {}) => {
  const onStatus = typeof options.onStatus === "function" ? options.onStatus : () => undefined;
  const onDiagnostic = typeof options.onDiagnostic === "function" ? options.onDiagnostic : () => undefined;
  return conTiempoMaximo(
    procesarImagen(archivo, { onStatus, onDiagnostic }),
    MAX_PROCESS_MS,
    "processing",
  );
};

import imageCompression from "browser-image-compression";

export const MAX_FACTURA_PROCESADA_BYTES = 600 * 1024;

const INTENTOS_COMPRESION = [
  { maxSizeMB: 0.55, maxWidthOrHeight: 2560, initialQuality: 0.88 },
  { maxSizeMB: 0.5, maxWidthOrHeight: 2048, initialQuality: 0.8 },
  { maxSizeMB: 0.45, maxWidthOrHeight: 1600, initialQuality: 0.72 },
  { maxSizeMB: 0.4, maxWidthOrHeight: 1280, initialQuality: 0.62 },
];

export const optimizarImagenFactura = async (archivo) => {
  let ultimoResultado = archivo;

  for (const opciones of INTENTOS_COMPRESION) {
    ultimoResultado = await imageCompression(archivo, {
      ...opciones,
      useWebWorker: true,
      fileType: "image/webp",
      alwaysKeepResolution: false,
    });
    if (ultimoResultado.size <= MAX_FACTURA_PROCESADA_BYTES) {
      return ultimoResultado;
    }
  }

  throw new Error(
    "No se pudo optimizar la imagen. Intenta tomar la foto un poco más cerca de la factura.",
  );
};

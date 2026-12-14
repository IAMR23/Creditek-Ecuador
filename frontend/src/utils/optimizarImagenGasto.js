import imageCompression from "browser-image-compression";

export const MAX_EVIDENCIA_GASTO_BYTES = 600 * 1024;

const INTENTOS = [
  { maxSizeMB: 0.58, maxWidthOrHeight: 2560, initialQuality: 0.92 },
  { maxSizeMB: 0.56, maxWidthOrHeight: 2200, initialQuality: 0.88 },
  { maxSizeMB: 0.54, maxWidthOrHeight: 1900, initialQuality: 0.83 },
  { maxSizeMB: 0.5, maxWidthOrHeight: 1600, initialQuality: 0.76 },
];

export const optimizarImagenGasto = async (archivo) => {
  if (!archivo?.type?.startsWith("image/")) {
    throw new Error("Selecciona una imagen válida");
  }

  for (const opciones of INTENTOS) {
    const resultado = await imageCompression(archivo, {
      ...opciones,
      useWebWorker: true,
      fileType: "image/webp",
      alwaysKeepResolution: false,
    });
    if (resultado.size <= MAX_EVIDENCIA_GASTO_BYTES) return resultado;
  }

  throw new Error(
    "No se pudo reducir la imagen por debajo de 600 KB sin bajar demasiado la calidad. Intenta tomar la foto más cerca.",
  );
};

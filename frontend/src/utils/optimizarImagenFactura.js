import imageCompression from "browser-image-compression";

export const MAX_FACTURA_PROCESADA_BYTES = 600 * 1024;

const INTENTOS_COMPRESION = [
  { maxSizeMB: 0.55, maxWidthOrHeight: 2560, initialQuality: 0.88 },
  { maxSizeMB: 0.5, maxWidthOrHeight: 2048, initialQuality: 0.8 },
  { maxSizeMB: 0.45, maxWidthOrHeight: 1600, initialQuality: 0.72 },
  { maxSizeMB: 0.4, maxWidthOrHeight: 1280, initialQuality: 0.62 },
];

const FORMATOS_SALIDA = ["image/webp", "image/jpeg"];

const detectarTipoReal = async (archivo) => {
  const bytes = new Uint8Array(await archivo.slice(0, 12).arrayBuffer());
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) return { mimeType: "image/webp", extension: "webp" };
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      .every((value, index) => bytes[index] === value)
  ) return { mimeType: "image/png", extension: "png" };
  return null;
};

export const optimizarImagenFactura = async (archivo) => {
  let ultimoError = null;

  for (const fileType of FORMATOS_SALIDA) {
    for (const opciones of INTENTOS_COMPRESION) {
      try {
        const resultado = await imageCompression(archivo, {
          ...opciones,
          useWebWorker: true,
          fileType,
          alwaysKeepResolution: false,
        });
        const formatoReal = await detectarTipoReal(resultado);
        if (formatoReal && resultado.size <= MAX_FACTURA_PROCESADA_BYTES) {
          return new File(
            [resultado],
            `factura-${Date.now()}.${formatoReal.extension}`,
            { type: formatoReal.mimeType, lastModified: Date.now() },
          );
        }
      } catch (error) {
        ultimoError = error;
      }
    }
  }

  throw new Error(
    ultimoError?.message ||
      "No se pudo optimizar la imagen. Intenta tomar la foto un poco más cerca de la factura.",
  );
};

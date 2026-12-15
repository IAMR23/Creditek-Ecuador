export const FORMATOS_IMAGEN_FACTURA = Object.freeze({
  jpeg: { mimeType: "image/jpeg", extension: "jpg" },
  png: { mimeType: "image/png", extension: "png" },
  webp: { mimeType: "image/webp", extension: "webp" },
  heic: { mimeType: "image/heic", extension: "heic" },
  heif: { mimeType: "image/heif", extension: "heif" },
});

const ascii = (bytes, start, end) => String.fromCharCode(...bytes.slice(start, end));

export const detectarFormatoEnBytes = (value) => {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value || []);
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") {
    return FORMATOS_IMAGEN_FACTURA.webp;
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return FORMATOS_IMAGEN_FACTURA.jpeg;
  }
  if (bytes.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    .every((byte, index) => bytes[index] === byte)) {
    return FORMATOS_IMAGEN_FACTURA.png;
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 8) === "ftyp") {
    const brands = ascii(bytes, 8, Math.min(bytes.length, 64));
    if (/(heic|heix|hevc|hevx|heim|heis)/.test(brands)) return FORMATOS_IMAGEN_FACTURA.heic;
    if (/(mif1|msf1)/.test(brands)) return FORMATOS_IMAGEN_FACTURA.heif;
  }
  return null;
};

export const detectarFormatoImagen = async (archivo) => {
  if (!archivo || typeof archivo.slice !== "function") return null;
  return detectarFormatoEnBytes(await archivo.slice(0, 64).arrayBuffer());
};

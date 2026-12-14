export const MAX_CONTRATOS_POR_PROCESO = 2;

export const TIPOS_CONTRATO = {
  uphone: {
    label: "Uphone",
    imagen: "/Formas%20de%20Pago/Formas%20de%20Pagos%20Uphone.png",
  },
  creditv: {
    label: "Creditv",
    imagen: "/Formas%20de%20Pago/Formas%20de%20Pagos%20Creditv.png",
  },
};

const limpiarNombreArchivo = (nombre = "contrato.pdf") =>
  String(nombre).replace(/\.pdf$/i, "").trim() || "contrato";

export async function agregarHojaFormasPago(pdfBytes, imagenBytes) {
  const { PDFDocument } = await import("pdf-lib");
  const documento = await PDFDocument.load(pdfBytes);
  if (documento.getPageCount() < 2) {
    throw new Error("El contrato debe contener al menos dos páginas");
  }

  const hojaPago = documento.getPage(1);
  const { width, height } = hojaPago.getSize();
  const imagen = await documento.embedPng(imagenBytes);
  const margen = Math.max(12, Math.min(width, height) * 0.03);
  const altoDisponible = height * 0.55;
  const escalaBase = Math.min(
    (width - margen * 2) / imagen.width,
    (altoDisponible - margen) / imagen.height,
  );
  const escala = escalaBase * 0.88;
  const ancho = imagen.width * escala;
  const alto = imagen.height * escala;

  hojaPago.drawImage(imagen, {
    x: margen * 2.5,
    y: margen + height * 0.05,
    width: ancho,
    height: alto,
  });

  return documento.save();
}

export async function procesarContrato(file, tipo, fetcher = fetch) {
  const configuracion = TIPOS_CONTRATO[tipo];
  if (!configuracion) throw new Error("Selecciona Uphone o Creditv");
  if (!file || (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name || ""))) {
    throw new Error("Solo se permiten archivos PDF");
  }

  const respuestaImagen = await fetcher(configuracion.imagen);
  if (!respuestaImagen.ok) throw new Error("No se pudo cargar la imagen de formas de pago");

  const [pdfBytes, imagenBytes] = await Promise.all([
    file.arrayBuffer(),
    respuestaImagen.arrayBuffer(),
  ]);
  const resultado = await agregarHojaFormasPago(pdfBytes, imagenBytes);

  return {
    bytes: resultado,
    nombre: `${limpiarNombreArchivo(file.name)} - ${configuracion.label}.pdf`,
  };
}

export function descargarPdf(bytes, nombre) {
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

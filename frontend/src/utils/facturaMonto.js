export const normalizarEntradaMonto = (value) => {
  const limpio = String(value || "")
    .replace(",", ".")
    .replace(/[^\d.]/g, "");
  const punto = limpio.indexOf(".");
  if (punto === -1) return limpio.slice(0, 12);

  const entero = limpio.slice(0, punto).replaceAll(".", "").slice(0, 12) || "0";
  const decimales = limpio.slice(punto + 1).replaceAll(".", "").slice(0, 2);
  return `${entero}.${decimales}`;
};

export const esMontoFacturaValido = (value) =>
  /^\d{1,12}(?:\.\d{1,2})?$/.test(String(value || ""));

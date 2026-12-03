const { listarVentasContabilidad } = require("../../services/contabilidadVentasService");

const FECHA_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const parsePositiveInt = (value, fallback, max) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
};

exports.listar = async (req, res) => {
  try {
    const pagina = parsePositiveInt(req.query.pagina, 1, 100000);
    const limite = parsePositiveInt(req.query.limite, 25, 100);
    const fechaInicio = String(req.query.fechaInicio || "").trim() || undefined;
    const fechaFin = String(req.query.fechaFin || "").trim() || undefined;

    if (
      (fechaInicio && !FECHA_REGEX.test(fechaInicio)) ||
      (fechaFin && !FECHA_REGEX.test(fechaFin)) ||
      (fechaInicio && fechaFin && fechaInicio > fechaFin)
    ) {
      return res.status(400).json({ ok: false, message: "El rango de fechas no es valido." });
    }

    const resultado = await listarVentasContabilidad({
      pagina,
      limite,
      fechaInicio,
      fechaFin,
      buscar: req.query.buscar,
    });
    return res.json({ ok: true, ...resultado });
  } catch (error) {
    console.error("Error listando ventas para Contabilidad:", error);
    return res.status(500).json({
      ok: false,
      message: "No se pudieron cargar las ventas de Control Financiero.",
    });
  }
};

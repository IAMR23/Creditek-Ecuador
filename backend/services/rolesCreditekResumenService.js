const { Op } = require("sequelize");
const { sequelize } = require("../config/db");
const ControlFinancieroCarga = require("../models/ControlFinancieroCarga");
const ControlFinancieroConciliacionCaja = require(
  "../models/ControlFinancieroConciliacionCaja",
);
const ControlFinancieroRegistro = require("../models/ControlFinancieroRegistro");
const EgresoCreditekEntrada = require("../models/EgresoCreditekEntrada");
const { NominaBeneficio } = require("../models/NominaBeneficio");
const NominaEmpleado = require("../models/NominaEmpleado");
const RolPago = require("../models/RolPago");
const RolCreditekAjuste = require("../models/RolCreditekAjuste");
const Usuario = require("../models/Usuario");
const pagosComisionesService = require("./pagosComisionesService");
const { cuotaPrestamoDelMes } = require("../utils/prestamosCreditek");
const novedadesService = require('./nominaNovedadesService');
const { novedadesDelMes, calcularNominaPeriodo } = require('../utils/nominaNovedades');

const CAMPOS_MANUALES = [
  "adelantosTransfer",
  "deudaJimena",
  "atrasos",
  "diasNoLaborables",
  "planmovi",
  "prestamo",
  "mecanica",
  "pagosLentes",
];
const CAMPOS_CALCULADOS = [
  "descuentosMeta",
  "cajaGeneral",
  "entradas",
  "transferencias",
  "descuentos",
  "jefes",
  "multasFacturacion",
  "otros",
];
const CAMPOS_CALCULADOS_MANUALES = CAMPOS_CALCULADOS.map(
  (campo) => `${campo}Manual`,
);
const CAMPOS_PRESTAMOS = ["planmovi", "prestamo", "mecanica", "pagosLentes"];
const CAMPOS_INGRESOS = ["ingresosComisiones"];
const CAMPOS_NOMINA_MANUALES = ["sueldo"];
const CAMPOS_ANTICIPOS = [
  "adelantosTransfer",
  "descuentosMeta",
  "cajaGeneral",
  "entradas",
  "transferencias",
  "descuentos",
  "jefes",
  "multasFacturacion",
  "otros",
  "deudaJimena",
  "atrasos",
  "diasNoLaborables",
];
const MAX_VALOR = 9999999999.99;
const ESTADOS_NOMINA = ["NOMINA", "PENDIENTE_PAGO", "OCULTO"];

const crearError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const redondear = (value) => Number((Number(value) || 0).toFixed(2));

const normalizarPeriodo = ({ anio, mes }) => {
  const anioNumero = Number(anio);
  const mesNumero = Number(mes);
  if (!Number.isInteger(anioNumero) || anioNumero < 2000 || anioNumero > 2100) {
    throw crearError("El anio del periodo no es valido");
  }
  if (!Number.isInteger(mesNumero) || mesNumero < 1 || mesNumero > 12) {
    throw crearError("El mes del periodo no es valido");
  }
  return { anio: anioNumero, mes: mesNumero };
};

const normalizarId = (value, label) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw crearError(`${label} no es valido`);
  return id;
};

const normalizarValor = (value, label) => {
  const numero = Number(
    typeof value === "string" ? value.trim().replace(",", ".") : value,
  );
  if (!Number.isFinite(numero) || numero < 0 || numero > MAX_VALOR) {
    throw crearError(`${label} debe ser un numero mayor o igual a cero`);
  }
  return redondear(numero);
};

const normalizarValorOpcional = (value, label) => {
  if (value === null || value === undefined || value === "") return null;
  return normalizarValor(value, label);
};

const normalizarTextoNomina = (value, label) => {
  const texto = String(value ?? "").trim();
  if (texto.length > 2000) {
    throw crearError(`${label} no puede superar 2000 caracteres`);
  }
  return texto;
};

const normalizarDiasFalta = (value) => {
  const dias = Number(value);
  if (!Number.isInteger(dias) || dias < 0 || dias > 30) {
    throw crearError("Los dias de falta deben ser un entero entre 0 y 30");
  }
  return dias;
};

const normalizarEstadoNomina = (value) => {
  const estado = String(value || "").trim().toUpperCase();
  if (!ESTADOS_NOMINA.includes(estado)) {
    throw crearError("El estado de nomina no es valido");
  }
  return estado;
};

const limitesMes = ({ anio, mes }) => {
  const inicio = new Date(Date.UTC(anio, mes - 1, 1, 5, 0, 0));
  const fin = new Date(Date.UTC(anio, mes, 1, 5, 0, 0));
  const fechaInicio = `${anio}-${String(mes).padStart(2, "0")}-01`;
  const fechaFin = new Date(Date.UTC(anio, mes, 0)).toISOString().slice(0, 10);
  return { inicio, fin, fechaInicio, fechaFin };
};

const perteneceAlPeriodoNomina = (usuario, { fechaInicio, fechaFin }) => {
  const fechaIngreso = usuario?.fechaIngreso
    ? String(usuario.fechaIngreso).slice(0, 10)
    : null;
  const fechaSalida = usuario?.fechaSalida
    ? String(usuario.fechaSalida).slice(0, 10)
    : null;

  if (usuario?.activo === false && !fechaSalida) return false;
  if (fechaIngreso && fechaIngreso > fechaFin) return false;
  if (fechaSalida && fechaSalida < fechaInicio) return false;
  return true;
};

const acumular = (mapa, usuarioIdValue, campo, valor) => {
  const usuarioId = Number(usuarioIdValue);
  if (!Number.isInteger(usuarioId) || usuarioId < 1) return;
  if (!mapa.has(usuarioId)) mapa.set(usuarioId, {});
  const actual = mapa.get(usuarioId);
  actual[campo] = redondear((actual[campo] || 0) + Number(valor || 0));
};

const obtenerValorIngresoComision = (persona, tipo) => {
  if (tipo === "logistica") {
    return (
      persona?.resumenMensual?.totalPagar ??
      persona?.total?.totalComisiones ??
      0
    );
  }
  const resumen = persona?.resumenMensual;
  const cargo = String(persona?.cargoComision || persona?.cargo || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const esLider = persona?.esJefeComercial || persona?.esSupervisorComercial ||
    cargo.includes("JEFE COMERCIAL") || cargo.includes("SUPERVISOR");
  // Coincide con TOTAL de la tabla del lider; las sanciones van en egresos.
  if (esLider && (resumen?.valorComisionSemanal != null || resumen?.valorComisionMensual != null)) {
    return redondear(Number(resumen.valorComisionSemanal || 0) + Number(resumen.valorComisionMensual || 0));
  }
  return (
    persona?.resumenMensual?.totalComisionesSemanaMensual ??
    persona?.total?.totalComisiones ??
    0
  );
};

const acumularIngresoComision = (mapa, persona, tipo) => {
  const usuarioId = Number(persona?.usuarioId);
  if (!Number.isInteger(usuarioId) || usuarioId < 1) return;
  if (!mapa.has(usuarioId)) {
    mapa.set(usuarioId, {
      usuarioId,
      nombre: persona?.nombre || `Usuario #${usuarioId}`,
      cargo: persona?.cargoComision || persona?.cargo || "",
      ingresosComisiones: 0,
      tiposIngreso: new Set(),
    });
  }

  const actual = mapa.get(usuarioId);
  if (!actual.cargo && (persona?.cargoComision || persona?.cargo)) {
    actual.cargo = persona.cargoComision || persona.cargo;
  }
  actual.ingresosComisiones = redondear(
    actual.ingresosComisiones + Number(obtenerValorIngresoComision(persona, tipo) || 0),
  );
  actual.tiposIngreso.add(tipo);
};

const construirIngresosComisiones = (reporteComisiones) => {
  const ingresosPorUsuario = new Map();
  (reporteComisiones?.vendedores || []).forEach((vendedor) => {
    acumularIngresoComision(ingresosPorUsuario, vendedor, "comercial");
  });
  (reporteComisiones?.logistica || []).forEach((persona) => {
    acumularIngresoComision(ingresosPorUsuario, persona, "logistica");
  });

  return [...ingresosPorUsuario.values()]
    .map((item) => ({
      ...item,
      tiposIngreso: [...item.tiposIngreso].sort(),
    }))
    .sort((left, right) => left.nombre.localeCompare(right.nombre, "es"));
};

const obtenerNominaPrincipal = (usuario) => {
  const nominas = Array.isArray(usuario?.nominaEmpleados)
    ? usuario.nominaEmpleados
    : [];
  return (
    nominas.find((nomina) => String(nomina?.estado || "").toUpperCase() === "ACTIVO") ||
    nominas[0] ||
    null
  );
};

const obtenerDatosPagoUsuario = (usuario, ingreso) => {
  const nomina = obtenerNominaPrincipal(usuario);
  const rolPago = nomina?.rolPago || usuario?.rolPago || null;
  const sueldoBase = rolPago
    ? rolPago.sueldoBase
    : nomina?.sueldo;
  const sueldoExtra = rolPago ? rolPago.sueldoExtra : 0;
  const fondoReservaActivo = Array.isArray(nomina?.beneficios)
    ? nomina.beneficios.some(
        (beneficio) =>
          beneficio?.tipoBeneficio === "FONDOS_RESERVA" &&
          beneficio?.activo === true,
      )
    : false;

  return {
    cedula: usuario?.cedula || "",
    fechaIngreso: usuario?.fechaIngreso || null,
    fechaSalida: usuario?.fechaSalida || null,
    jornadaLaboral: usuario?.jornadaLaboral || "tiempo_completo",
    afiliadoIess: usuario?.afiliadoIess !== false,
    cargo: usuario?.rolPago?.cargo || rolPago?.cargo || nomina?.cargo || ingreso?.cargo || "",
    rolPagoId: rolPago?.id || nomina?.rolPagoId || usuario?.rolPagoId || null,
    rolPagoSueldoBase: redondear(sueldoBase),
    rolPagoSueldoExtra: redondear(sueldoExtra),
    fondoReservaActivo,
  };
};

const serializarAjuste = (row) => {
  const value = typeof row?.toJSON === "function" ? row.toJSON() : row || {};
  return {
    estadoNomina: ESTADOS_NOMINA.includes(value.estadoNomina)
      ? value.estadoNomina
      : "NOMINA",
    diasFalta: value.diasFalta == null ? 0 : Number(value.diasFalta),
    diasTrabajadosManual: value.diasTrabajadosManual == null ? null : Number(value.diasTrabajadosManual),
    sueldosExtrasManual: value.sueldosExtrasManual == null ? null : redondear(value.sueldosExtrasManual),
    fondosReservaManual: value.fondosReservaManual == null ? null : redondear(value.fondosReservaManual),
    comisionVentaManual: value.comisionVentaManual == null ? null : redondear(value.comisionVentaManual),
    sancionMetaManual: value.sancionMetaManual == null ? null : redondear(value.sancionMetaManual),
    novedadTexto: String(value.novedadTexto || ""),
    ...Object.fromEntries(
      CAMPOS_MANUALES.map((campo) => [campo, redondear(value[campo])]),
    ),
    ...Object.fromEntries(
      CAMPOS_NOMINA_MANUALES.map((campo) => [campo, redondear(value[campo])]),
    ),
    ...Object.fromEntries(
      CAMPOS_CALCULADOS_MANUALES.map((campo) => [
        campo,
        value[campo] === null || value[campo] === undefined
          ? null
          : redondear(value[campo]),
      ]),
    ),
  };
};

const actualizarEstadoNomina = async (
  { anio, mes, usuarioId: usuarioIdValue, estado },
  actualizadoPorValue,
) => {
  const periodo = normalizarPeriodo({ anio, mes });
  const usuarioId = normalizarId(usuarioIdValue, "El usuario");
  const actualizadoPorId = normalizarId(
    actualizadoPorValue,
    "El usuario actualizador",
  );
  const estadoNomina = normalizarEstadoNomina(estado);

  const usuarioExiste = await Usuario.count({ where: { id: usuarioId } });
  if (usuarioExiste !== 1) throw crearError("El usuario no existe", 404);

  await sequelize.transaction(async (transaction) => {
    const [ajuste] = await RolCreditekAjuste.findOrCreate({
      where: { usuarioId, ...periodo },
      defaults: {
        usuarioId,
        ...periodo,
        estadoNomina,
        actualizadoPorId,
      },
      transaction,
    });
    await ajuste.update(
      { estadoNomina, actualizadoPorId },
      { transaction },
    );
  });

  return {
    message: "Estado de nomina actualizado correctamente",
    usuarioId,
    ...periodo,
    estadoNomina,
  };
};

const obtenerUltimasConciliacionesCajaPorCarga = async (cargaIds) => {
  const ids = [
    ...new Set(
      cargaIds.map((id) => Number(id)).filter((id) => Number.isInteger(id)),
    ),
  ];
  if (!ids.length) return new Map();

  const conciliaciones = await ControlFinancieroConciliacionCaja.findAll({
    where: { cargaId: { [Op.in]: ids } },
    attributes: ["id", "cargaId", "resultados", "createdAt"],
    order: [["cargaId", "ASC"], ["createdAt", "DESC"], ["id", "DESC"]],
  });

  const porCarga = new Map();
  conciliaciones.forEach((item) => {
    const conciliacion =
      typeof item?.toJSON === "function" ? item.toJSON() : item;
    const cargaId = Number(conciliacion?.cargaId);
    if (!porCarga.has(cargaId)) porCarga.set(cargaId, conciliacion);
  });
  return porCarga;
};

const filtrarCajasNoEnCierre = async (registros) => {
  if (!registros.length) return [];

  const conciliacionesPorCarga = await obtenerUltimasConciliacionesCajaPorCarga(
    registros.map((registro) => {
      const item =
        typeof registro?.toJSON === "function" ? registro.toJSON() : registro;
      return item?.cargaId;
    }),
  );

  return registros.filter((registro) => {
    const item =
      typeof registro?.toJSON === "function" ? registro.toJSON() : registro;
    const conciliacion = conciliacionesPorCarga.get(Number(item.cargaId));
    return Array.isArray(conciliacion?.resultados)
      ? conciliacion.resultados.some(
          (resultado) =>
            Number(resultado?.controlFinancieroRegistroId) ===
              Number(item.id) && resultado?.estado === "NO_EN_CIERRE",
        )
      : false;
  });
};

const obtenerResumen = async (periodoValue) => {
  const periodo = normalizarPeriodo(periodoValue);
  const { inicio, fin, fechaInicio, fechaFin } = limitesMes(periodo);

  const [
    usuarios,
    egresos,
    cajasControlValues,
    ajustes,
    reporteComisiones,
    novedadesResultado,
  ] =
    await Promise.all([
      Usuario.findAll({
        where: {
          activoNomina: true,
          [Op.and]: [
            {
              [Op.or]: [
                { fechaIngreso: null },
                { fechaIngreso: { [Op.lte]: fechaFin } },
              ],
            },
            {
              [Op.or]: [
                { fechaSalida: null },
                { fechaSalida: { [Op.gte]: fechaInicio } },
              ],
            },
            {
              [Op.or]: [
                { activo: true },
                { fechaSalida: { [Op.ne]: null } },
              ],
            },
          ],
        },
        attributes: [
          "id",
          "cedula",
          "nombre",
          "activo",
          "fechaIngreso",
          "fechaSalida",
          "jornadaLaboral",
          "afiliadoIess",
          "activoNomina",
          "rolPagoId",
        ],
        include: [
          {
            model: RolPago,
            as: "rolPago",
            attributes: ["id", "cargo", "sueldoBase", "sueldoExtra"],
            required: false,
          },
          {
            model: NominaEmpleado,
            as: "nominaEmpleados",
            attributes: ["id", "rolPagoId", "sueldo", "cargo", "estado"],
            required: false,
            where: { estado: "ACTIVO" },
            include: [
              {
                model: RolPago,
                as: "rolPago",
                attributes: ["id", "cargo", "sueldoBase", "sueldoExtra"],
                required: false,
              },
              {
                model: NominaBeneficio,
                as: "beneficios",
                attributes: ["tipoBeneficio", "activo"],
                required: false,
              },
            ],
          },
        ],
        order: [["nombre", "ASC"], ["id", "ASC"]],
      }),
      EgresoCreditekEntrada.findAll({
        where: {
          activo: true,
          [Op.or]: [
            {
              seccion: "PRESTAMOS",
              [Op.and]: [
                { [Op.or]: [{ fecha: { [Op.lte]: fechaFin } }, { fecha: null, createdAt: { [Op.lt]: fin } }] },
                { [Op.or]: [{ fechaFin: { [Op.gte]: fechaInicio } }, { fechaFin: null }] },
              ],
            },
            { fecha: { [Op.between]: [fechaInicio, fechaFin] } },
            {
              fecha: null,
              createdAt: { [Op.gte]: inicio, [Op.lt]: fin },
            },
          ],
        },
        attributes: ["usuarioId", "seccion", "tipo", "valor", "montoTotal", "plazoMeses", "prorrogas", "fecha", "fechaFin", "createdAt"],
      }),
      ControlFinancieroRegistro.findAll({
        where: {
          tipoRegistro: "CAJA",
          pagosCuotas: { [Op.gt]: 0 },
          responsablePagoEntradaId: { [Op.ne]: null },
        },
        attributes: ["id", "cargaId", "responsablePagoEntradaId", "pagosCuotas"],
        include: [
          {
            model: ControlFinancieroCarga,
            as: "carga",
            attributes: [],
            where: {
              estado: "ACTIVA",
              fechaReporte: { [Op.between]: [fechaInicio, fechaFin] },
            },
            required: true,
          },
        ],
      }),
      RolCreditekAjuste.findAll({ where: periodo }),
      pagosComisionesService.obtenerReportePagosComisiones({
        year: periodo.anio,
        month: periodo.mes,
        // Solo Logística usa el mes calendario; el reporte comercial conserva sus semanas.
        logisticaFechaInicio: fechaInicio,
        logisticaFechaFin: fechaFin,
      }),
      novedadesService.listarPeriodo(periodo),
    ]);

  const valoresPorUsuario = new Map();
  const camposSeccion = {
    CAJAS: "cajaGeneral",
    ENTRADAS: "entradas",
    TRANSFERENCIAS: "transferencias",
    DESCUENTOS: "descuentos",
    JEFES: "jefes",
    MULTAS_FACTURACION: "multasFacturacion",
    OTROS: "otros",
  };
  egresos.forEach((row) => {
    if (row.seccion === "PRESTAMOS") {
      acumular(valoresPorUsuario, row.usuarioId, "prestamosEgresos", cuotaPrestamoDelMes(row, periodo));
      return;
    }
    const campo = camposSeccion[
      String(row.tipo || row.seccion || "").toUpperCase()
    ] || (row.seccion === "ANTICIPOS" ? "otros" : null);
    if (campo) acumular(valoresPorUsuario, row.usuarioId, campo, row.valor);
  });
  const cajasControl = await filtrarCajasNoEnCierre(cajasControlValues);
  cajasControl.forEach((row) => {
    const item = typeof row?.toJSON === "function" ? row.toJSON() : row;
    acumular(
      valoresPorUsuario,
      item.responsablePagoEntradaId,
      "cajaGeneral",
      item.pagosCuotas,
    );
  });
  (reporteComisiones?.vendedores || []).forEach((vendedor) => {
    acumular(
      valoresPorUsuario,
      vendedor.usuarioId,
      "descuentosMeta",
      vendedor.total?.valorDescontar ??
        vendedor.resumenMensual?.totalValorDescontar,
    );
  });
  const ingresos = construirIngresosComisiones(reporteComisiones);
  const ingresosPorUsuario = new Map(
    ingresos.map((row) => [Number(row.usuarioId), row]),
  );
  ingresos.forEach((row) => {
    acumular(
      valoresPorUsuario,
      row.usuarioId,
      "ingresosComisiones",
      row.ingresosComisiones,
    );
  });

  const ajustesPorUsuario = new Map(
    ajustes.map((row) => [Number(row.usuarioId), serializarAjuste(row)]),
  );

  const usuariosDelPeriodo = usuarios.filter((usuarioValue) => {
    const usuario =
      typeof usuarioValue?.toJSON === "function"
        ? usuarioValue.toJSON()
        : usuarioValue;
    return perteneceAlPeriodoNomina(usuario, { fechaInicio, fechaFin });
  });

  const registros = usuariosDelPeriodo.map((usuarioValue) => {
    const usuario =
      typeof usuarioValue?.toJSON === "function"
        ? usuarioValue.toJSON()
        : usuarioValue;
    const automaticos = valoresPorUsuario.get(Number(usuario.id)) || {};
    const manuales = ajustesPorUsuario.get(Number(usuario.id)) ||
      serializarAjuste();
    const valoresCalculados = {
      ingresosComisiones: redondear(automaticos.ingresosComisiones),
      ...Object.fromEntries(
        CAMPOS_CALCULADOS.map((campo) => [
          campo,
          redondear(automaticos[campo]),
        ]),
      ),
    };
    const valores = {
      ...valoresCalculados,
      ...Object.fromEntries(
        CAMPOS_CALCULADOS.map((campo) => {
          const campoManual = `${campo}Manual`;
          return [
            campo,
            manuales[campoManual] === null || manuales[campoManual] === undefined
              ? valoresCalculados[campo]
              : manuales[campoManual],
          ];
        }),
      ),
      ...manuales,
    };
    const totalAnticipos = redondear(
      CAMPOS_ANTICIPOS.reduce(
        (total, campo) => total + Number(valores[campo] || 0),
        0,
      ),
    );
    const prestamosEgresos = redondear(automaticos.prestamosEgresos);
    const sumanPrestamos = redondear(
      CAMPOS_PRESTAMOS.reduce(
        (total, campo) => total + Number(valores[campo] || 0),
        0,
      ),
    );
    const totalDescuentos = redondear(totalAnticipos + sumanPrestamos);
    const totalNomina = redondear(
      Number(valores.ingresosComisiones || 0) - totalDescuentos,
    );
    const totalPagarNomina = redondear(
      totalNomina + Number(valores.sueldo || 0),
    );
    const registro = {
      usuarioId: Number(usuario.id),
      nombre: usuario.nombre || `Usuario #${usuario.id}`,
      usuarioActivo: usuario.activo !== false,
      ...obtenerDatosPagoUsuario(usuario, ingresosPorUsuario.get(Number(usuario.id))),
      ...valores,
      ...Object.fromEntries(
        CAMPOS_CALCULADOS.map((campo) => [
          `${campo}Calculado`,
          valoresCalculados[campo],
        ]),
      ),
      totalAnticipos,
      prestamosEgresos,
      sumanPrestamos,
      totalDescuentos,
      totalNomina,
      totalPagarNomina,
    };
    const novedadesNomina = novedadesDelMes(novedadesResultado.registros.filter((item) => Number(item.usuarioId) === Number(usuario.id)), periodo);
    return {
      ...registro,
      novedadesNomina,
      ...(novedadesNomina.length ? { nominaCalculada: calcularNominaPeriodo(registro, periodo, novedadesNomina) } : {}),
    };
  });

  const totales = registros.reduce(
    (resultado, row) => {
      Object.keys(resultado).forEach((campo) => {
        resultado[campo] = redondear(resultado[campo] + Number(row[campo] || 0));
      });
      return resultado;
    },
    {
      adelantosTransfer: 0,
      descuentosMeta: 0,
      cajaGeneral: 0,
      entradas: 0,
      transferencias: 0,
      descuentos: 0,
      jefes: 0,
      deudaJimena: 0,
      atrasos: 0,
      diasNoLaborables: 0,
      multasFacturacion: 0,
      otros: 0,
      planmovi: 0,
      prestamo: 0,
      mecanica: 0,
      pagosLentes: 0,
      sueldo: 0,
      ingresosComisiones: 0,
      totalAnticipos: 0,
      sumanPrestamos: 0,
      totalDescuentos: 0,
      totalNomina: 0,
      totalPagarNomina: 0,
    },
  );
  totales.ingresosComisiones = redondear(
    ingresos.reduce(
      (total, row) => total + Number(row.ingresosComisiones || 0),
      0,
    ),
  );

  return {
    ...periodo,
    novedadesDisponibles: novedadesResultado.disponible,
    fechaInicio,
    fechaFin,
    registros,
    ingresos,
    totales,
  };
};

const guardarAjustes = async ({ anio, mes, registros }, actualizadoPorValue, soloNomina = false) => {
  const periodo = normalizarPeriodo({ anio, mes });
  const actualizadoPorId = normalizarId(
    actualizadoPorValue,
    "El usuario actualizador",
  );
  if (!Array.isArray(registros) || registros.length < 1) {
    throw crearError("Debe enviar al menos un registro");
  }
  if (registros.length > 500) {
    throw crearError("Solo se pueden guardar hasta 500 registros por operacion");
  }

  const vistos = new Set();
  const valores = registros.map((registro, index) => {
    try {
      const usuarioId = normalizarId(registro.usuarioId, "El usuario");
      if (vistos.has(usuarioId)) throw crearError("El usuario esta repetido");
      vistos.add(usuarioId);
      if (soloNomina) {
        if (registro.fondosReservaManual === undefined) throw crearError("Debe enviar fondos de reserva");
        return {
          usuarioId,
          ...periodo,
          ...(registro.diasFalta !== undefined ? {
            diasFalta: normalizarDiasFalta(registro.diasFalta),
          } : {}),
          ...(registro.diasTrabajadosManual !== undefined ? {
            diasTrabajadosManual: normalizarValorOpcional(registro.diasTrabajadosManual, "Dias trabajados") == null
              ? null
              : normalizarDiasFalta(registro.diasTrabajadosManual),
          } : {}),
          fondosReservaManual: normalizarValorOpcional(registro.fondosReservaManual, "Fondos de reserva"),
          ...(registro.sueldosExtrasManual !== undefined ? {
            sueldosExtrasManual: normalizarValorOpcional(registro.sueldosExtrasManual, "Sueldos extras"),
          } : {}),
          ...(registro.comisionVentaManual !== undefined ? {
            comisionVentaManual: normalizarValorOpcional(registro.comisionVentaManual, "Comision por venta"),
          } : {}),
          ...(registro.sancionMetaManual !== undefined ? {
            sancionMetaManual: normalizarValorOpcional(registro.sancionMetaManual, "Sancion por no llegar a meta"),
          } : {}),
          ...(registro.novedadTexto !== undefined ? {
            novedadTexto: normalizarTextoNomina(registro.novedadTexto, "La novedad"),
          } : {}),
          actualizadoPorId,
        };
      }
      return {
        usuarioId,
        ...periodo,
        ...Object.fromEntries(
          CAMPOS_MANUALES.map((campo) => [
            campo,
            normalizarValor(registro[campo] ?? 0, campo),
          ]),
        ),
        ...Object.fromEntries(
          CAMPOS_NOMINA_MANUALES.map((campo) => [
            campo,
            normalizarValor(registro[campo] ?? 0, campo),
          ]),
        ),
        ...Object.fromEntries(
          CAMPOS_CALCULADOS_MANUALES.map((campo) => [
            campo,
            normalizarValorOpcional(registro[campo], campo),
          ]),
        ),
        actualizadoPorId,
      };
    } catch (error) {
      error.message = `Registro ${index + 1}: ${error.message}`;
      throw error;
    }
  });

  const usuariosValidos = await Usuario.count({
    where: { id: { [Op.in]: valores.map((item) => item.usuarioId) } },
  });
  if (usuariosValidos !== valores.length) {
    throw crearError("Uno o mas usuarios no existen");
  }

  await sequelize.transaction(async (transaction) => {
    for (const value of valores) {
      const [ajuste] = await RolCreditekAjuste.findOrCreate({
        where: {
          usuarioId: value.usuarioId,
          anio: value.anio,
          mes: value.mes,
        },
        defaults: value,
        transaction,
      });
      await ajuste.update(value, { transaction });
    }
  });

  return { message: "Ajustes guardados correctamente", total: valores.length };
};

module.exports = {
  CAMPOS_MANUALES,
  ESTADOS_NOMINA,
  actualizarEstadoNomina,
  guardarNomina: (datos, usuarioId) => guardarAjustes(datos, usuarioId, true),
  guardarAjustes,
  normalizarPeriodo,
  normalizarDiasFalta,
  normalizarEstadoNomina,
  normalizarValor,
  perteneceAlPeriodoNomina,
  obtenerResumen,
};

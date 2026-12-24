const { sequelize } = require("../../config/db");
const { validarCedulaEC } = require("../../middleware/validacionCedula");
const DispositivoMarca = require("../../models/DispositivoMarca");
const Entrega = require("../../models/Entrega");
const DetalleEntrega = require("../../models/DetalleEntrega");
const EntregaObsequio = require("../../models/EntregaObsequio");
const {
  esUbicacionClienteValida,
  MENSAJE_UBICACION_CLIENTE_INVALIDA,
} = require("../../utils/validarUbicacionCliente");
const {
  resolverProcesoLlamada,
} = require("../../utils/procesoLlamadaEntrega");
const { registrarPersona } = require("../../services/personasService");
const {
  resolverVentaParaEntrega,
} = require("../../services/ventaEntregaRelacionService");

function calcularSemana(fecha) {
  const f = new Date(fecha);
  const yearStart = new Date(f.getFullYear(), 0, 1); // 1 de enero del año
  const dayOfWeek = yearStart.getDay(); // 0=domingo ... 6=sábado
  // días hasta primer jueves
  const diasHastaJueves = (4 - dayOfWeek + 7) % 7;
  const primerJueves = new Date(yearStart);
  primerJueves.setDate(yearStart.getDate() + diasHastaJueves);

  // diferencia de días
  const diffDias = Math.floor((f - primerJueves) / (1000 * 60 * 60 * 24));
  const semana = Math.floor(diffDias / 7) + 1;
  return semana;
}

const crearEntregaCompleta = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    // 🔥 JSON viene stringeado
    const { cliente, entrega, detalle, obsequios } = JSON.parse(req.body.data);
    const usuarioAgenciaId =
      req.usuarioAgenciaDestinoId || req.user?.usuarioAgenciaId;

    if (!usuarioAgenciaId) {
      await t.rollback();
      return res.status(400).json({
        ok: false,
        message: "Usuario no identificado",
      });
    }
    const fotoUrl = req.file ? `/uploads/ventas/${req.file.filename}` : null;
    const procesoLlamada = resolverProcesoLlamada({
      entrega,
      archivoPresente: Boolean(req.file),
      fotoUrl,
    });

    if (!esUbicacionClienteValida(detalle?.ubicacion)) {
      await t.rollback();
      return res.status(400).json({
        ok: false,
        message: MENSAJE_UBICACION_CLIENTE_INVALIDA,
      });
    }

    if (!procesoLlamada.requisitosCompletos) {
      await t.rollback();
      return res.status(400).json({
        ok: false,
        message:
          "La fecha, hora y foto de la llamada son obligatorias cuando el proceso no está completo.",
      });
    }

/*     if (!validarCedulaEC(cliente.cedula)) {
      await t.rollback();
      return res.status(400).json({
        ok: false,
        message: "Cédula inválida según validación oficial del Ecuador",
      });
    } */

    // 1️⃣ Cliente
    const clienteDB = await registrarPersona(cliente, { transaction: t });
    const relacionVenta = await resolverVentaParaEntrega({
      clienteId: clienteDB.id,
      cedula: clienteDB.cedula,
      detalle,
      transaction: t,
    });

    const entregaDB = await Entrega.create(
      {
        usuarioAgenciaId,
        clienteId: clienteDB.id,
        ventaId: relacionVenta.ventaId,
        origenId: entrega.origenId,
        observacion: entrega.observacion,
        fecha: entrega.fecha,
        FechaHoraLlamada: procesoLlamada.fechaHoraLlamada,
        semana: calcularSemana(entrega.fecha),
        validada: true,
        estado  :entrega.estado,
        fotoFechaLlamada: procesoLlamada.fotoFechaLlamada,
      },
      { transaction: t },
    );

    // 🔹 Obtener el dispositivo (TV o CELULAR) desde dispositivoMarcas
    const dispositivoMarca = await DispositivoMarca.findByPk(
      detalle.dispositivoMarcaId,
      { transaction: t },
    );

    if (!dispositivoMarca) {
      throw new Error("DispositivoMarca no existe");
    }

    const dispositivoId = dispositivoMarca.dispositivoId;
    // 🔹 Calcular cierreCaj  a
    let cierreCaja = "CONTADO"; // valor por defecto
    if (detalle.formaPagoId === 1) {
      // crédito
      if (dispositivoId === 1) {
        cierreCaja = "CREDITV";
      } else if (dispositivoId === 2) {
        cierreCaja = "UPHONE";
      }
    }

    // 3️⃣ Detalle
    const detalleDB = await DetalleEntrega.create(
      {
        entregaId: entregaDB.id,
        cantidad: detalle.cantidad,
        precioUnitario: detalle.precioUnitario,
        precioVendedor: detalle.precioVendedor,
        dispositivoMarcaId: detalle.dispositivoMarcaId,
        modeloId: detalle.modeloId,
        formaPagoId: detalle.formaPagoId,
        cierreCaja: cierreCaja,
        entrada: detalle.entrada,
        alcance: detalle.alcance,
        contrato: detalle.contrato,
        observacionDetalle: detalle.observacionDetalle,
        ubicacion: detalle.ubicacion,
        ubicacionDispositivo: detalle.ubicacionDispositivo,
      },
      { transaction: t },
    );

    // 4️⃣ Obsequios
    if (obsequios?.length) {
      for (const obs of obsequios) {
        await EntregaObsequio.create(
          {
            entregaId: entregaDB.id,
            obsequioId: obs.obsequioId,
            cantidad: obs.cantidad || 1,
          },
          { transaction: t },
        );
      }
    }

    await t.commit();

    res.status(201).json({
      ok: true,
      message: "Entrega creada y validada correctamente",
      cliente: clienteDB,
      entrega: entregaDB,
      detalle: detalleDB,
      obsequios,
      relacionVenta: {
        ventaId: relacionVenta.ventaId,
        tipoCoincidencia: relacionVenta.tipoCoincidencia,
        criterioDesambiguacion: relacionVenta.criterioDesambiguacion,
        ambigua: relacionVenta.ambigua,
        cantidadCandidatas: relacionVenta.cantidadCandidatas,
      },
      advertencia: relacionVenta.advertencia,
    });
  } catch (error) {
    await t.rollback();
    console.error(error);

    res.status(500).json({
      ok: false,
      message: "Error al crear la entrega completa",
      error: error.message,
    });
  }
};

module.exports = { crearEntregaCompleta };

jest.mock("../models/GhlClientesPisoConfiguracion", () => ({ findByPk: jest.fn(), findOrCreate: jest.fn() }));
jest.mock("../models/GhlClientesPisoLote", () => ({ findOrCreate: jest.fn() }));
jest.mock("../models/GhlClientesPisoDetalle", () => ({ create: jest.fn(), destroy: jest.fn(), findAndCountAll: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/GhlDifusionEjecucionDetalle", () => ({ findAll: jest.fn() }));
jest.mock("../models/GhlDifusionEjecucion", () => ({}));
jest.mock("../models/GhlClientesPisoMensaje", () => ({
  count: jest.fn(),
  create: jest.fn(),
  findAll: jest.fn(),
  findByPk: jest.fn(),
  findOne: jest.fn(),
}));
jest.mock("./ghlBroadcastQueueService", () => ({
  cancelExecution: jest.fn(),
  createExecution: jest.fn(),
  getActiveExecutions: jest.fn(),
}));
jest.mock("./uphoneSolicitudesService", () => ({
  SOLICITUDES_VIGENTES_CTE: "WITH solicitudes_vigentes AS (SELECT * FROM uphone_solicitudes)",
  clasificarResultado: (estadoContrato, estado) => /APROBAD/i.test(estadoContrato || estado || "") ? "aprobadas" : "otros",
  normalizarCedula: (value) => String(value || "").replace(/\D/g, ""),
  normalizarEncabezado: (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase(),
}));

const Detalle = require("../models/GhlClientesPisoDetalle");
const Configuracion = require("../models/GhlClientesPisoConfiguracion");
const EjecucionDetalle = require("../models/GhlDifusionEjecucionDetalle");
const Lote = require("../models/GhlClientesPisoLote");
const Mensaje = require("../models/GhlClientesPisoMensaje");
const queueService = require("./ghlBroadcastQueueService");
const service = require("./ghlClientesPisoService");

describe("clientes piso", () => {
  test.each([
    ["Matriz", "MATRIZ"],
    ["SANGOLQUÍ", "SANGOLQUI"],
    ["Sucursal Caupicho", "CAUPICHO"],
    ["Agencia Norte", null],
  ])("reconoce la agencia real %s", (agencia, expected) => {
    expect(service.agencyKind(agencia)).toBe(expected);
  });

  test("usa el día anterior de Ecuador, incluido 29 hacia 30", () => {
    expect(service.previousEcuadorDate(new Date("2026-11-30T15:00:00Z"))).toBe("2026-11-29");
    expect(service.dateInEcuador(new Date("2026-12-01T03:00:00Z"))).toBe("2026-11-30");
  });

  test("incluye solo aprobadas, excluye contrato histórico y deduplica cédula o teléfono", () => {
    const rows = [
      { id: 1, cedula: "1711111111", cliente: "Uno", telefonoSolicitud: "0991111111", estado: "APROBADA" },
      { id: 2, cedula: "1711111111", cliente: "Duplicado", telefonoSolicitud: "0992222222", estado: "APROBADA" },
      { id: 3, cedula: "1722222222", cliente: "Compró", telefonoSolicitud: "0993333333", estado: "APROBADA", contratoHistorico: true },
      { id: 4, cedula: "1733333333", cliente: "Negado", telefonoSolicitud: "0994444444", estado: "NEGADA" },
    ];
    const result = service.prepareCandidates(rows);
    expect(result.map((item) => item.estado)).toEqual(["pending", "excluded", "excluded", "excluded"]);
    expect(result[1].motivo).toMatch(/duplicado/i);
    expect(result[2].motivo).toMatch(/CONTRATO_APROBADO/);
  });

  test("sincroniza sin valores vacíos y agrega la etiqueta clientes piso", async () => {
    const requestGhl = jest.fn()
      .mockResolvedValueOnce({ contact: { id: "contact-1", phone: "+593991111111", tags: ["anterior"] } })
      .mockResolvedValueOnce({});
    const contact = await service.syncContact({ cliente: "", telefono: "+593991111111" }, {
      getGhlConfig: () => ({ locationId: "loc" }),
      createGhlClient: () => ({}),
      requestGhl,
    });
    expect(contact.id).toBe("contact-1");
    expect(requestGhl.mock.calls[0][1].data).not.toHaveProperty("name");
    expect(requestGhl.mock.calls[1][1].data).toEqual({ tags: ["clientes piso"] });
  });

  test("revalida CONTRATO_APROBADO inmediatamente antes del envío", async () => {
    Detalle.findOne.mockResolvedValue({ cedula: "1711111111" });
    const denied = await service.revalidateBeforeSend(9, "contact-1", {
      query: jest.fn().mockResolvedValue([{ aprobado: true }]),
    });
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toMatch(/CONTRATO_APROBADO/);
  });

  test("valida mensajes, instancias y límites sin enviar", () => {
    expect(service.normalizeConfig({ horaEnvio: "08:30", activo: true, mensajeIds: [1, 1, 2], instanceIndexes: [1, 2], batchSize: 2, intervalMinutes: 5 }))
      .toMatchObject({ mensajeIds: [1, 2], instanceIndexes: [1, 2] });
    expect(() => service.normalizeConfig({ horaEnvio: "08:30", activo: true, mensajeIds: [1], instanceIndexes: [10], batchSize: 2, intervalMinutes: 5 }))
      .toThrow(expect.objectContaining({ code: "GHL_BROADCAST_INSTANCE_DISABLED" }));
  });

  test("al desactivar cancela solamente las difusiones automáticas de clientes piso", async () => {
    const row = {
      update: jest.fn().mockResolvedValue(undefined),
      toJSON: jest.fn().mockReturnValue({ id: 1, activo: false }),
    };
    Configuracion.findOrCreate.mockResolvedValue([row]);
    queueService.getActiveExecutions.mockResolvedValue([
      { id: "77", tagName: "clientes piso" },
      { id: "78", tagName: "clientes piso manual" },
      { id: "79", tagName: "regestion" },
    ]);
    queueService.cancelExecution.mockResolvedValue({ estado: "cancelled" });

    const result = await service.saveConfiguration({
      activo: false,
      horaEnvio: "08:30",
      mensajeIds: [],
      instanceIndexes: [],
      batchSize: 3,
      intervalMinutes: 5,
    }, 9);

    expect(result).toMatchObject({ activo: false });
    expect(row.update).toHaveBeenCalledWith(expect.objectContaining({ activo: false, actualizadoPorId: 9 }));
    expect(queueService.cancelExecution).toHaveBeenCalledTimes(1);
    expect(queueService.cancelExecution).toHaveBeenCalledWith("77");
  });

  test("crea mensajes exclusivos de clientes piso", async () => {
    Mensaje.findOne.mockResolvedValue(null);
    Mensaje.create.mockResolvedValue({
      id: 7,
      nombre: "Seguimiento piso",
      contenido: "Mensaje exclusivo",
      creadoPorId: 3,
      actualizadoPorId: 3,
      toJSON() { return { ...this }; },
    });
    const result = await service.createMessage({ nombre: " Seguimiento piso ", contenido: "Mensaje exclusivo" }, 3);
    expect(Mensaje.create).toHaveBeenCalledWith(expect.objectContaining({ creadoPorId: 3, actualizadoPorId: 3 }));
    expect(result).toMatchObject({ id: 7, nombre: "Seguimiento piso" });
  });

  test("impide eliminar un mensaje seleccionado en la configuración", async () => {
    Mensaje.findByPk.mockResolvedValue({ id: 7, destroy: jest.fn() });
    Configuracion.findByPk.mockResolvedValue({ mensajeIds: [7] });
    await expect(service.deleteMessage(7)).rejects.toMatchObject({ code: "GHL_FLOOR_MESSAGE_IN_USE", statusCode: 409 });
  });

  test("lista la base paginada y marca solamente los envios confirmados", async () => {
    const query = jest.fn()
      .mockResolvedValueOnce([{ total: 2 }])
      .mockResolvedValueOnce([
        { id: 1, cliente: "Enviado", telefono: "0991111111", contrato: "SOLICITUD APROBADA", estadoEnvio: "sent", instanceIndex: 2 },
        { id: 2, cliente: "Pendiente", telefono: "0992222222", contrato: "SOLICITUD REVISION", estadoEnvio: "pending", instanceIndex: 3 },
      ]);

    const result = await service.listSentBase(
      { desde: "2026-12-01", hasta: "2026-12-07", estadoEnvio: "enviado", page: 1, pageSize: 20 },
      { query },
    );
    expect(result.pagination).toMatchObject({ pageSize: 20, total: 2 });
    expect(result.registros.map((item) => item.yaEnviado)).toEqual([true, false]);
    expect(result.registros[0]).toMatchObject({ contrato: "SOLICITUD APROBADA", estadoEnvio: "sent", instanceIndex: 2 });
    expect(query.mock.calls[0][0]).toMatch(/q\.estado = 'sent'/);
    expect(query.mock.calls[0][0]).toMatch(/FROM clientes_agencias s/);
    expect(query.mock.calls[0][0]).toMatch(/MATRIZ/);
    expect(query.mock.calls[0][0]).toMatch(/CAUPICHO/);
    expect(query.mock.calls[0][0]).toMatch(/SANGOLQUI/);
    expect(query.mock.calls[0][0]).toMatch(/NOT IN \('0999999999', '9999999999', '593999999999'\)/);
    expect(query.mock.calls[1][0]).toMatch(/s\."estadoContrato" AS contrato/);
  });

  test("rechaza intervalos de fechas invertidos en la base", async () => {
    await expect(service.listSentBase({ desde: "2026-12-08", hasta: "2026-12-01" }))
      .rejects.toMatchObject({ code: "GHL_FLOOR_HISTORY_RANGE_INVALID" });
  });

  test("lista para selección manual solo clientes únicos que siguen elegibles", async () => {
    const query = jest.fn().mockResolvedValue([
      { id: 3, cliente: "Cliente reciente", cedula: "1711111111", telefonoSolicitud: "0991111111", estado: "APROBADA", estadoSolicitud: "APROBADA", estadoContrato: "SOLICITUD APROBADA", fechaOrigen: "2026-12-07" },
      { id: 2, cliente: "Cliente repetido", cedula: "1711111111", telefonoSolicitud: "0992222222", estado: "APROBADA", estadoSolicitud: "APROBADA", estadoContrato: "SOLICITUD APROBADA AUTOMATICO", fechaOrigen: "2026-12-06" },
      { id: 1, cliente: "Sin teléfono", cedula: "1722222222", estado: "SOLICITUD APROBADA", estadoSolicitud: "SOLICITUD APROBADA" },
    ]);

    const result = await service.listManualCandidates({ page: 1, pageSize: 25 }, { query });

    expect(result.pagination.total).toBe(1);
    expect(result.clientes[0]).toMatchObject({ id: "3", cliente: "Cliente reciente", contrato: "SOLICITUD APROBADA", estadoSolicitud: "APROBADA" });
    expect(query.mock.calls[0][0]).toMatch(/NULLIF\(s\."estadoContrato", ''\)/);
    expect(query.mock.calls[0][0]).toMatch(/SOLICITUD_APROBADA_AUTOMATICO/);
    expect(query.mock.calls[0][0]).toMatch(/CONTRATO_APROBADO/);
  });

  test("filtra la selección manual por fechas, estado, contrato y cantidad", async () => {
    const query = jest.fn().mockResolvedValue([
      { id: 4, cliente: "Automático", cedula: "1744444444", telefonoSolicitud: "0994444444", estado: "REVISION", estadoSolicitud: "REVISION", estadoContrato: "SOLICITUD APROBADA AUTOMATICO", fechaOrigen: "2026-12-08" },
      { id: 3, cliente: "Aprobado", cedula: "1733333333", telefonoSolicitud: "0993333333", estado: "APROBADA", estadoSolicitud: "APROBADA", estadoContrato: "SOLICITUD APROBADA", fechaOrigen: "2026-12-07" },
    ]);

    const result = await service.listManualCandidates({
      desde: "2026-12-08",
      hasta: "2026-12-08",
      estado: "REVISION",
      contrato: "SOLICITUD APROBADA AUTOMATICO",
      pageSize: 1,
    }, { query });

    expect(result.registros).toBeUndefined();
    expect(result.clientes).toHaveLength(1);
    expect(result.clientes[0]).toMatchObject({ id: "4", estadoSolicitud: "REVISION", contrato: "SOLICITUD APROBADA AUTOMATICO" });
    expect(result.pagination).toMatchObject({ pageSize: 1, total: 1 });
    expect(result.filtros).toEqual({
      estados: ["APROBADA", "REVISION"],
      contratos: ["SOLICITUD APROBADA", "SOLICITUD APROBADA AUTOMATICO"],
    });
  });

  test("crea difusión manual únicamente con las solicitudes seleccionadas y revalidadas", async () => {
    Mensaje.findAll.mockResolvedValue([{ id: 8, contenido: "Mensaje de prueba", imagenUrl: null, imagenNombre: null }]);
    const query = jest.fn().mockResolvedValue([
      { id: 3, cliente: "Cliente reciente", cedula: "1711111111", telefonoSolicitud: "0991111111", estadoContrato: "SOLICITUD APROBADA" },
    ]);
    const requestGhl = jest.fn()
      .mockResolvedValueOnce({ contact: { id: "contact-3", name: "Cliente reciente", phone: "+593991111111" } })
      .mockResolvedValueOnce({});
    const createExecution = jest.fn().mockResolvedValue({ id: "55", estado: "pending" });

    const result = await service.createManualBroadcast({
      confirmation: "ENVIAR",
      solicitudIds: [3],
      mensajeIds: [8],
      instanceIndexes: [1],
      batchSize: 1,
      intervalMinutes: 5,
    }, 9, {
      query,
      getGhlConfig: () => ({ locationId: "loc" }),
      createGhlClient: () => ({}),
      requestGhl,
      createExecution,
    });

    expect(result).toMatchObject({ preparados: 1, omitidos: 0, execution: { id: "55" } });
    expect(createExecution).toHaveBeenCalledWith(expect.objectContaining({
      contactIds: ["contact-3"],
      messages: ["Mensaje de prueba"],
      imageUrls: [null],
      instanceIndexes: [1],
    }), 9, expect.objectContaining({ tagName: "clientes piso manual" }));
  });

  test("envia los mensajes seleccionados a la cola en el lote automatico", async () => {
    const lot = { id: 21, update: jest.fn().mockResolvedValue(undefined) };
    const detail = { update: jest.fn().mockResolvedValue(undefined) };
    Mensaje.findAll.mockResolvedValue([{
      id: 8,
      contenido: "Mensaje automatico",
      imagenUrl: "/uploads/difusiones/foto.webp",
      imagenNombre: "foto.webp",
    }]);
    Lote.findOrCreate.mockResolvedValue([lot, true]);
    Detalle.create.mockResolvedValue(detail);
    EjecucionDetalle.findAll.mockResolvedValue([]);
    queueService.createExecution.mockResolvedValue({ id: "77", estado: "pending" });

    await service.createDailyBatch("2026-12-09", {
      mensajeIds: [8],
      instanceIndexes: [1],
      batchSize: 1,
      intervalMinutes: 5,
      actualizadoPorId: 9,
    }, {
      query: jest.fn().mockResolvedValue([{
        id: 3,
        cliente: "Cliente piso",
        cedula: "1711111111",
        telefonoSolicitud: "0991111111",
        estado: "APROBADA",
        agencia: "Matriz",
      }]),
      getGhlConfig: () => ({ locationId: "loc" }),
      createGhlClient: () => ({}),
      requestGhl: jest.fn()
        .mockResolvedValueOnce({ contact: { id: "contact-3", name: "Cliente piso", phone: "+593991111111" } })
        .mockResolvedValueOnce({}),
    });

    expect(queueService.createExecution).toHaveBeenCalledWith(expect.objectContaining({
      contactIds: ["contact-3"],
      messages: ["Mensaje automatico"],
      imageUrls: ["/uploads/difusiones/foto.webp"],
      imageNames: ["foto.webp"],
      instanceIndexes: [1],
    }), 9, expect.objectContaining({ tagName: "clientes piso" }));
  });

  test("rechaza una selección manual que dejó de estar aprobada", async () => {
    Mensaje.findAll.mockResolvedValue([{ id: 8, contenido: "Mensaje de prueba" }]);
    await expect(service.createManualBroadcast({
      confirmation: "ENVIAR",
      solicitudIds: [99],
      mensajeIds: [8],
      instanceIndexes: [1],
    }, 9, { query: jest.fn().mockResolvedValue([]) }))
      .rejects.toMatchObject({ code: "GHL_FLOOR_MANUAL_CLIENT_NOT_ELIGIBLE", statusCode: 409 });
  });
});

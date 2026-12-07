jest.mock("../models/GhlClientesPisoConfiguracion", () => ({ findByPk: jest.fn() }));
jest.mock("../models/GhlClientesPisoLote", () => ({}));
jest.mock("../models/GhlClientesPisoDetalle", () => ({ findAndCountAll: jest.fn(), findOne: jest.fn() }));
jest.mock("../models/GhlDifusionEjecucionDetalle", () => ({ findAll: jest.fn() }));
jest.mock("../models/GhlDifusionEjecucion", () => ({}));
jest.mock("../models/GhlClientesPisoMensaje", () => ({
  create: jest.fn(),
  findAll: jest.fn(),
  findByPk: jest.fn(),
  findOne: jest.fn(),
}));
jest.mock("./ghlBroadcastQueueService", () => ({}));
jest.mock("./uphoneSolicitudesService", () => ({
  SOLICITUDES_VIGENTES_CTE: "WITH solicitudes_vigentes AS (SELECT * FROM uphone_solicitudes)",
  clasificarResultado: (estadoContrato, estado) => /APROBAD/i.test(estadoContrato || estado || "") ? "aprobadas" : "otros",
  normalizarCedula: (value) => String(value || "").replace(/\D/g, ""),
  normalizarEncabezado: (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase(),
}));

const Detalle = require("../models/GhlClientesPisoDetalle");
const Configuracion = require("../models/GhlClientesPisoConfiguracion");
const Mensaje = require("../models/GhlClientesPisoMensaje");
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
        { id: 1, cliente: "Enviado", telefono: "0991111111", estadoEnvio: "sent", instanceIndex: 2 },
        { id: 2, cliente: "Pendiente", telefono: "0992222222", estadoEnvio: "pending", instanceIndex: 3 },
      ]);

    const result = await service.listSentBase(
      { desde: "2026-12-01", hasta: "2026-12-07", estadoEnvio: "enviado", page: 1, pageSize: 20 },
      { query },
    );
    expect(result.pagination).toMatchObject({ pageSize: 20, total: 2 });
    expect(result.registros.map((item) => item.yaEnviado)).toEqual([true, false]);
    expect(result.registros[0]).toMatchObject({ estadoEnvio: "sent", instanceIndex: 2 });
    expect(query.mock.calls[0][0]).toMatch(/q\.estado = 'sent'/);
    expect(query.mock.calls[0][0]).toMatch(/FROM clientes_agencias s/);
    expect(query.mock.calls[0][0]).toMatch(/MATRIZ/);
    expect(query.mock.calls[0][0]).toMatch(/CAUPICHO/);
    expect(query.mock.calls[0][0]).toMatch(/SANGOLQUI/);
    expect(query.mock.calls[0][0]).toMatch(/NOT IN \('0999999999', '9999999999', '593999999999'\)/);
  });

  test("rechaza intervalos de fechas invertidos en la base", async () => {
    await expect(service.listSentBase({ desde: "2026-12-08", hasta: "2026-12-01" }))
      .rejects.toMatchObject({ code: "GHL_FLOOR_HISTORY_RANGE_INVALID" });
  });
});

jest.mock("../config/db", () => ({ sequelize: { transaction: jest.fn() } }));
jest.mock("../models/TiktokLista", () => ({}));
jest.mock("../models/TiktokCliente", () => ({ findAll: jest.fn() }));
jest.mock("../models/Usuario", () => ({}));
jest.mock("../models/UsuarioAgencia", () => ({}));
jest.mock("../models/Agencia", () => ({}));
jest.mock("../models/GhlDifusionMensaje", () => ({
  count: jest.fn(),
  findAll: jest.fn(),
  findByPk: jest.fn(),
}));
jest.mock("../models/GhlTiktokConfiguracion", () => ({ findOrCreate: jest.fn() }));
jest.mock("./ghlBroadcastQueueService", () => ({ createExecution: jest.fn() }));
jest.mock("./ghlBroadcastScheduler", () => ({ tick: jest.fn().mockResolvedValue(undefined) }));

const TiktokCliente = require("../models/TiktokCliente");
const GhlDifusionMensaje = require("../models/GhlDifusionMensaje");
const GhlTiktokConfiguracion = require("../models/GhlTiktokConfiguracion");
const queueService = require("./ghlBroadcastQueueService");
const {
  normalizeCedula,
  normalizeAutomationConfig,
  normalizeListDate,
  normalizePhone,
  send,
  saveAutomationConfiguration,
  triggerAutomation,
} = require("./tiktokClientesService");

describe("tiktokClientesService validaciones", () => {
  test("acepta un movil ecuatoriano de diez digitos", () => {
    expect(normalizePhone("099 123 4567")).toBe("0991234567");
  });

  test("rechaza telefonos que no empiezan por 09", () => {
    expect(() => normalizePhone("0212345678")).toThrow("comenzar con 09");
  });

  test("la cedula puede quedar vacia", () => {
    expect(normalizeCedula("")).toBeNull();
  });

  test("si se registra cedula exige diez digitos", () => {
    expect(normalizeCedula("1712345678")).toBe("1712345678");
    expect(() => normalizeCedula("171234")).toThrow("10 digitos");
  });

  test("acepta una fecha real y rechaza fechas imposibles para la lista", () => {
    expect(normalizeListDate("2026-12-07")).toBe("2026-12-07");
    expect(() => normalizeListDate("2026-02-30")).toThrow("fecha de la lista");
    expect(() => normalizeListDate("07/12/2026")).toThrow("fecha de la lista");
  });

  test("la difusion usa los telefonos guardados y fuerza la etiqueta tiktok", async () => {
    TiktokCliente.findAll.mockResolvedValue([
      { id: 1, telefono: "0991234567" },
      { id: 2, telefono: "0987654321" },
    ]);
    GhlDifusionMensaje.findByPk.mockResolvedValue({ id: 7, contenido: "Hola desde TikTok" });
    queueService.createExecution.mockResolvedValue({ id: "88", estado: "pending" });

    await expect(send({
      confirmation: "ENVIAR",
      clienteIds: [1, 2],
      mensajeId: 7,
      instanceIndexes: [2, 3],
    }, 10)).resolves.toMatchObject({ id: "88" });

    expect(queueService.createExecution).toHaveBeenCalledWith(expect.objectContaining({
      phoneNumbers: ["0991234567", "0987654321"],
      messages: ["Hola desde TikTok"],
      instanceIndexes: [2, 3],
      confirmation: "ENVIAR",
    }), 10, { tagName: "tiktok" });
  });

  test("la configuracion activa exige mensajes e instancias y conserva la cadencia", async () => {
    const update = jest.fn().mockResolvedValue(undefined);
    const row = {
      update,
      toJSON: () => ({ id: 1, activo: true, mensajeIds: [7], instanceIndexes: [2], batchSize: 4, intervalMinutes: 8 }),
    };
    GhlDifusionMensaje.count.mockResolvedValue(1);
    GhlTiktokConfiguracion.findOrCreate.mockResolvedValue([row]);

    await expect(saveAutomationConfiguration({
      activo: true,
      mensajeIds: [7],
      instanceIndexes: [2],
      batchSize: 4,
      intervalMinutes: 8,
    }, 10)).resolves.toMatchObject({ activo: true, intervalMinutes: 8 });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ actualizadoPorId: 10 }));
    expect(() => normalizeAutomationConfig({ activo: true, mensajeIds: [7], instanceIndexes: [10] }))
      .toThrow("instancia 10");
  });

  test("al disparar la automatizacion usa todos los telefonos y mensajes configurados", async () => {
    GhlTiktokConfiguracion.findOrCreate.mockResolvedValue([{
      toJSON: () => ({
        id: 1,
        activo: true,
        mensajeIds: [7, 8],
        instanceIndexes: [2, 3],
        batchSize: 4,
        intervalMinutes: 8,
        actualizadoPorId: 99,
      }),
    }]);
    TiktokCliente.findAll.mockResolvedValue([
      { id: 1, telefono: "0991234567" },
      { id: 2, telefono: "0987654321" },
    ]);
    GhlDifusionMensaje.findAll.mockResolvedValue([
      { id: 7, contenido: "Mensaje uno" },
      { id: 8, contenido: "Mensaje dos" },
    ]);
    queueService.createExecution.mockResolvedValue({ id: "91", estado: "pending" });

    await expect(triggerAutomation(15, 10)).resolves.toEqual({ estado: "encolada", ejecucionId: "91" });
    expect(queueService.createExecution).toHaveBeenCalledWith(expect.objectContaining({
      phoneNumbers: ["0991234567", "0987654321"],
      messages: ["Mensaje uno", "Mensaje dos"],
      instanceIndexes: [2, 3],
      batchSize: 4,
      intervalMinutes: 8,
    }), 99, { tagName: "tiktok" });
  });
});

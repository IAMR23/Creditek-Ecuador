jest.mock("../config/db", () => ({ sequelize: { transaction: jest.fn() } }));
jest.mock("../models/TiktokLista", () => ({}));
jest.mock("../models/TiktokCliente", () => ({ findAll: jest.fn() }));
jest.mock("../models/Usuario", () => ({}));
jest.mock("../models/UsuarioAgencia", () => ({}));
jest.mock("../models/Agencia", () => ({}));
jest.mock("../models/GhlDifusionMensaje", () => ({ findByPk: jest.fn() }));
jest.mock("./ghlBroadcastQueueService", () => ({ createExecution: jest.fn() }));
jest.mock("./ghlBroadcastScheduler", () => ({ tick: jest.fn().mockResolvedValue(undefined) }));

const TiktokCliente = require("../models/TiktokCliente");
const GhlDifusionMensaje = require("../models/GhlDifusionMensaje");
const queueService = require("./ghlBroadcastQueueService");
const { normalizeCedula, normalizePhone, send } = require("./tiktokClientesService");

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
});

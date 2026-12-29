jest.mock("./ghlService", () => ({
  createGhlClient: jest.fn(() => "client"),
  getGhlConfig: jest.fn(() => ({ locationId: "loc" })),
  requestGhl: jest.fn(),
  toId: (value) => value || null,
}));
jest.mock("./ghlCedulaService", () => ({
  extraerContactoDesdeUpsert: (response) => response?.contact || null,
}));

const { requestGhl } = require("./ghlService");
const { etiquetarMensajeEntrante4800 } = require("./ghlWhatsappTagService");

describe("etiqueta de mensajes entrantes del 4800", () => {
  beforeEach(() => jest.clearAllMocks());
  const evento = {
    payload: { device: { number: "0979104800" } },
    instancia: "4800",
    isFromMe: false,
    upsertResponse: { contact: { id: "contact-1" } },
  };

  test("agrega la etiqueta al contacto devuelto por GHL", async () => {
    await expect(etiquetarMensajeEntrante4800(evento)).resolves.toEqual({ status: "tagged" });
    expect(requestGhl).toHaveBeenCalledWith("client", expect.objectContaining({
      method: "POST", url: "/contacts/contact-1/tags", data: { tags: ["wa: +593979104800"] },
    }));
  });

  test("acepta la instancia 4800 cuando no llega numero de dispositivo", async () => {
    await expect(etiquetarMensajeEntrante4800({ ...evento, payload: {} })).resolves.toEqual({ status: "tagged" });
  });

  test.each([
    { isFromMe: true },
    { payload: { device: { number: "0991111111" } } },
    { payload: {}, instancia: "otro-4800" },
  ])("ignora mensajes salientes u otras instancias: %o", async (change) => {
    await expect(etiquetarMensajeEntrante4800({ ...evento, ...change })).resolves.toEqual({ status: "ignored" });
    expect(requestGhl).not.toHaveBeenCalled();
  });

  test("no etiqueta sin identificador del contacto", async () => {
    await expect(etiquetarMensajeEntrante4800({ ...evento, upsertResponse: null })).resolves.toEqual({ status: "contact_not_found" });
    expect(requestGhl).not.toHaveBeenCalled();
  });
});

jest.mock("../../services/entregaOperacionService", () => ({
  cambiarResponsable: jest.fn(),
}));

const {
  cambiarResponsable,
} = require("../../services/entregaOperacionService");
const { asignarEntrega } = require("./usuarioAgenciaEntregaController");

const crearRespuesta = () => {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
};

describe("asignacion logistica de entregas", () => {
  beforeEach(() => jest.clearAllMocks());

  test("el permiso directo Logistica no limita la entrega a la agencia principal", async () => {
    cambiarResponsable.mockResolvedValue({
      entrega: { id: 31, version: 2 },
      asignacion: { id: 4 },
      idempotente: false,
    });
    const req = {
      params: { entregaId: "31" },
      body: {
        usuarioAgenciaId: 44,
        expectedVersion: 1,
        motivo: "Asignacion operativa",
      },
      user: { id: 75, agenciaId: 1, permisos: ["Logistica"] },
      get: jest.fn(),
    };
    const res = crearRespuesta();

    await asignarEntrega(req, res);

    expect(cambiarResponsable).toHaveBeenCalledWith(
      expect.objectContaining({
        entregaId: "31",
        usuarioAgenciaId: 44,
        scopeAgenciaId: null,
      }),
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });
});

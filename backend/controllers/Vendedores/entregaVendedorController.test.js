jest.mock("../../models/Agencia", () => ({}));
jest.mock("../../models/Cliente", () => ({}));
jest.mock("../../models/Dispositivo", () => ({}));
jest.mock("../../models/DispositivoMarca", () => ({}));
jest.mock("../../models/FormaPago", () => ({}));
jest.mock("../../models/Marca", () => ({}));
jest.mock("../../models/Modelo", () => ({}));
jest.mock("../../models/Obsequio", () => ({}));
jest.mock("../../models/Origen", () => ({}));
jest.mock("../../models/Usuario", () => ({}));
jest.mock("../../models/UsuarioAgencia", () => ({}));
jest.mock("../../models/Entrega", () => ({ findByPk: jest.fn() }));
jest.mock("../../models/EntregaObsequio", () => ({}));
jest.mock("../../models/DetalleEntrega", () => ({}));
jest.mock("../../config/db", () => ({ sequelize: {} }));
jest.mock("../../utils/procesoLlamadaEntrega", () => ({
  esProcesoCompletoRegistrado: jest.fn(() => false),
}));
jest.mock("../../services/entregaOperacionService", () => ({
  validarPropietarioEntrega: jest.fn(),
}));

const Entrega = require("../../models/Entrega");
const {
  validarPropietarioEntrega,
} = require("../../services/entregaOperacionService");
const {
  obtenerEntregaPorId,
} = require("./entregaVendedorController");

const crearRespuesta = () => {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  return res;
};

const crearEntrega = () => ({
  id: 31,
  version: 4,
  usuarioAgenciaId: 999,
  FechaHoraLlamada: null,
  usuarioAgencia: {
    id: 999,
    usuario: { id: 20, nombre: "Vendedor" },
    agencia: { id: 8, nombre: "Otra agencia" },
  },
  cliente: { id: 5, cliente: "Cliente" },
  origen: { id: 2, nombre: "Web" },
  detalleEntregas: [],
  obsequiosEntrega: [],
});

describe("consulta de una entrega", () => {
  beforeEach(() => jest.clearAllMocks());

  test("Logistica puede abrir una entrega de otra agencia", async () => {
    Entrega.findByPk.mockResolvedValue(crearEntrega());
    const req = {
      params: { id: "31" },
      user: { id: 75, agenciaId: 1, permisos: ["Logistica"] },
    };
    const res = crearRespuesta();

    await obtenerEntregaPorId(req, res);

    expect(validarPropietarioEntrega).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        ok: true,
        entrega: expect.objectContaining({ id: 31 }),
      }),
    );
  });

  test("sin Logistica se conserva la validacion de propietario", async () => {
    const entrega = crearEntrega();
    Entrega.findByPk.mockResolvedValue(entrega);
    const req = {
      params: { id: "31" },
      user: { id: 20, agenciaId: 8, permisos: ["Ventas"] },
    };
    const res = crearRespuesta();

    await obtenerEntregaPorId(req, res);

    expect(validarPropietarioEntrega).toHaveBeenCalledWith({
      entrega,
      usuarioId: 20,
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
  });
});

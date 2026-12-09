jest.mock("../models/Usuario", () => ({ findByPk: jest.fn() }));
jest.mock("../models/UphoneUsuarioAsignacion", () => ({
  create: jest.fn(),
  findAll: jest.fn(),
  findOne: jest.fn(),
}));
jest.mock("./uphoneUsuariosNormalizacionService", () => ({
  listarNormalizaciones: jest.fn(),
  normalizarClave: (value) => String(value || "").trim().toUpperCase(),
}));

const Usuario = require("../models/Usuario");
const Asignacion = require("../models/UphoneUsuarioAsignacion");
const normalizacion = require("./uphoneUsuariosNormalizacionService");
const {
  canalPorAgencia,
  guardarConfiguracion,
  listarConfiguracion,
} = require("./uphoneConfiguracionUsuariosService");

describe("uphoneConfiguracionUsuariosService", () => {
  beforeEach(() => jest.clearAllMocks());

  test("mantiene Chillogallo exclusivamente como Call Center", () => {
    expect(canalPorAgencia("CHILLOGALLO")).toBe("Call Center");
    expect(canalPorAgencia("CAUPICHO")).toBe("Piso");
  });

  test("permite relacionar varias claves con una misma persona", async () => {
    Usuario.findByPk.mockResolvedValue({ id: 44 });
    Asignacion.findOne.mockResolvedValue(null);
    Asignacion.create
      .mockResolvedValueOnce({ id: 1 })
      .mockResolvedValueOnce({ id: 2 });

    await guardarConfiguracion({ usuarioUphone: "ARI2027", usuarioId: 44, agenciaUphone: "CHILLOGALLO" });
    await guardarConfiguracion({ usuarioUphone: "PABLO2027", usuarioId: 44, agenciaUphone: "CHILLOGALLO" });

    expect(Asignacion.create).toHaveBeenCalledTimes(2);
    expect(Asignacion.create).toHaveBeenNthCalledWith(1, expect.objectContaining({ usuarioId: 44 }));
    expect(Asignacion.create).toHaveBeenNthCalledWith(2, expect.objectContaining({ usuarioId: 44 }));
  });

  test("combina la asignacion comercial con el catalogo de personas RVE", async () => {
    normalizacion.listarNormalizaciones.mockResolvedValue({
      normalizaciones: [{ usuarioUphone: "ARI2027", usuarioRve: null }],
      usuarios: [{ id: 44, nombre: "Joshua" }],
    });
    Asignacion.findAll.mockResolvedValue([{ usuarioUphone: "ARI2027", usuarioId: 44, agenciaUphone: "CHILLOGALLO", canal: "Call Center" }]);

    const resultado = await listarConfiguracion();

    expect(resultado.normalizaciones[0]).toMatchObject({
      agenciaUphone: "CHILLOGALLO",
      canal: "Call Center",
      usuarioRve: { id: 44, nombre: "Joshua" },
    });
  });
});

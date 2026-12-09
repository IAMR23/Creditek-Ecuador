jest.mock("../../services/facturasService", () => ({
  actualizarFacturaDesdeJson: jest.fn(),
  eliminarFactura: jest.fn(),
  guardarFotoFactura: jest.fn(),
}));

const facturasService = require("../../services/facturasService");
const controller = require("./facturasController");

describe("facturasController de Gerencia", () => {
  test("actualiza una factura con el archivo JSON recibido", async () => {
    const factura = { id: 7, proveedor: "Proveedor JSON" };
    facturasService.actualizarFacturaDesdeJson.mockResolvedValue(factura);
    const req = {
      file: { originalname: "factura.json" },
      params: { id: "7" },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await controller.actualizarDesdeJson(req, res);

    expect(facturasService.actualizarFacturaDesdeJson).toHaveBeenCalledWith({
      id: "7",
      file: req.file,
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true, factura }));
  });

  test("envia el tipo de documento al servicio al guardar una foto", async () => {
    const factura = { id: 7, tipo: "Factura" };
    facturasService.guardarFotoFactura.mockResolvedValue(factura);
    const req = {
      body: {
        tipo: "Factura",
        categoria: "COMIDA",
        total: "25.50",
        fechaFactura: "2026-12-09",
        formaPago: "Tarjeta",
      },
      file: { originalname: "factura.webp" },
      params: { id: "7" },
      user: { id: 3 },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await controller.cargarFoto(req, res);

    expect(facturasService.guardarFotoFactura).toHaveBeenCalledWith({
      id: "7",
      file: req.file,
      userId: 3,
      tipo: "Factura",
      categoria: "COMIDA",
      total: "25.50",
      fechaFactura: "2026-12-09",
      formaPago: "Tarjeta",
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true, factura }));
  });

  test("elimina definitivamente una factura por su id", async () => {
    facturasService.eliminarFactura.mockResolvedValue({ id: 7 });
    const req = { params: { id: "7" } };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };

    await controller.eliminar(req, res);

    expect(facturasService.eliminarFactura).toHaveBeenCalledWith({ id: "7" });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
  });
});

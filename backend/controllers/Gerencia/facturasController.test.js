jest.mock("../../services/facturasService", () => ({
  actualizarFacturaDesdeJson: jest.fn(),
  crearEntregaCaja: jest.fn(),
  eliminarFactura: jest.fn(),
  guardarFotoFactura: jest.fn(),
  obtenerControlCaja: jest.fn(),
}));

const facturasService = require("../../services/facturasService");
const controller = require("./facturasController");

describe("facturasController de Gerencia", () => {
  test("registra la caja recibida para el usuario seleccionado", async () => {
    const entrega = { id: 4, usuarioId: 8, valorInicial: 100 };
    facturasService.crearEntregaCaja.mockResolvedValue(entrega);
    const req = { user: { id: 3 }, body: { usuarioId: 8, valor: 100, fechaRecepcion: "2026-12-14" } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
    await controller.crearEntregaCaja(req, res);
    expect(facturasService.crearEntregaCaja).toHaveBeenCalledWith({ userId: 3, payload: req.body });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ entrega }));
  });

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

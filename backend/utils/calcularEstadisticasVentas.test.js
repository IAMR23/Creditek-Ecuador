const { calcularEstadisticasVentas } = require("./calcularEstadisticasVentas");

describe("calcularEstadisticasVentas", () => {
  test("calcula el margen porcentual semanal desde margen y costo", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        {
          fecha: "2026-06-11",
          margen: 50,
          precioVenta: 200,
          costo: 100,
        },
      ],
      "2026-06-11"
    );

    expect(estadisticas.indicadorGerenciaPorSemana["Semana 1"]).toBe(50);
    expect(estadisticas.promedioIndicadorGerenciaPorSemana["Semana 1"]).toBe(50);
    expect(estadisticas.precioVentaPorSemana["Semana 1"]).toBe(200);
    expect(estadisticas.costoPorSemana["Semana 1"]).toBe(100);
    expect(estadisticas.margenPorcentualPorSemana["Semana 1"]).toBe(50);
    expect(estadisticas.margenPorcentualTotal).toBe(50);
  });

  test("devuelve 0 cuando no hay costo para evitar division entre cero", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        {
          fecha: "2026-06-11",
          margen: 50,
          precioVenta: 0,
          costo: 0,
        },
      ],
      "2026-06-11"
    );

    expect(estadisticas.margenPorcentualPorSemana["Semana 1"]).toBe(0);
    expect(estadisticas.margenPorcentualTotal).toBe(0);
  });

  test("no promedia porcentajes individuales, usa total margen sobre total costo", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        {
          fecha: "2026-06-18",
          margen: 10,
          costo: 100,
        },
        {
          fecha: "2026-06-19",
          margen: 90,
          costo: 100,
        },
        {
          fecha: "2026-06-20",
          margen: 50,
          costo: 300,
        },
      ],
      "2026-06-18",
    );

    expect(estadisticas.indicadorGerenciaPorSemana["Semana 1"]).toBe(150);
    expect(estadisticas.promedioIndicadorGerenciaPorSemana["Semana 1"]).toBe(50);
    expect(estadisticas.costoPorSemana["Semana 1"]).toBe(500);
    expect(estadisticas.margenPorcentualPorSemana["Semana 1"]).toBe(30);
    expect(estadisticas.margenPorcentualTotal).toBe(30);
    expect(estadisticas.debugMargen).toMatchObject({
      totalMargen: 150,
      totalCosto: 500,
      margenPorcentaje: 30,
      cantidadRegistros: 3,
    });
  });

  test("calcula el promedio semanal como margen total dividido para ventas", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        { fecha: "2026-07-16", margen: 10 },
        { fecha: "2026-07-17", margen: 21 },
      ],
      "2026-07-16",
    );

    expect(estadisticas.porSemana["Semana 1"]).toBe(2);
    expect(estadisticas.indicadorGerenciaPorSemana["Semana 1"]).toBe(31);
    expect(estadisticas.promedioIndicadorGerenciaPorSemana["Semana 1"]).toBe(15.5);
  });

  test("calcula el ticket promedio con el precio vendedor sin IVA por fila", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        { fecha: "2026-07-16", precioVendedor: "115.00" },
        { fecha: "2026-07-17", precioVendedor: 230 },
        { fecha: "2026-07-23", precioVendedor: "172.79" },
      ],
      "2026-07-16",
    );

    expect(estadisticas.valorVendidoSinIvaPorSemana["Semana 1"]).toBe(300);
    expect(estadisticas.ticketPromedioPorSemana["Semana 1"]).toBe(150);
    expect(estadisticas.valorVendidoSinIvaPorSemana["Semana 2"]).toBe(150.25);
    expect(estadisticas.ticketPromedioPorSemana["Semana 2"]).toBe(150.25);
    expect(estadisticas.valorVendidoSinIvaTotal).toBe(450.25);
    expect(estadisticas.ticketPromedioTotal).toBe(150.08);
  });

  test("calcula el precio vendedor promedio sobre el numero total de ventas", () => {
    const estadisticas = calcularEstadisticasVentas([
      { precioVendedor: "100.50" },
      { precioVendedor: 200 },
      { precioVendedor: "" },
    ]);

    expect(estadisticas.totalVentas).toBe(3);
    expect(estadisticas.precioVendedorTotal).toBe(300.5);
    expect(estadisticas.precioVendedorPromedio).toBe(100.17);
  });

  test("detecta ventas de Javier por observacion corta y nombre completo", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        {
          fecha: "2026-08-06",
          vendedor: "Vendedor 1",
          observacion: "javier",
        },
        {
          fecha: "2026-08-07",
          vendedor: "Vendedor 2",
          observacion: "DARWIN JAVIER CACOANGO TOAPANTA",
        },
        {
          fecha: "2026-08-08",
          vendedor: "Vendedor 3",
          observacion: "otro",
        },
      ],
      "2026-08-06",
    );

    expect(estadisticas.indicadorEngancheJavierTotal).toBe(2);
    expect(estadisticas.indicadorEngancheJavierPorSemana["Semana 1"]).toBe(2);
    expect(estadisticas.indicadorEngancheJavierPorVendedor).toEqual({
      "Vendedor 1": 1,
      "Vendedor 2": 1,
    });
  });

  test("devuelve precio vendedor promedio 0 cuando no hay ventas", () => {
    const estadisticas = calcularEstadisticasVentas([]);

    expect(estadisticas.precioVendedorTotal).toBe(0);
    expect(estadisticas.precioVendedorPromedio).toBe(0);
  });

  test("agrupa las ventas por hora de creacion en la zona horaria de Ecuador", () => {
    const estadisticas = calcularEstadisticasVentas([
      { createdAt: "2026-09-14T14:05:00.000Z" },
      { createdAt: "2026-09-14T14:59:00.000Z" },
      { createdAt: "2026-09-15T04:15:00.000Z" },
      { createdAt: null },
      { createdAt: "fecha-invalida" },
    ]);

    expect(Object.keys(estadisticas.porHoraCreacion)).toHaveLength(24);
    expect(estadisticas.porHoraCreacion["00:00"]).toBe(0);
    expect(estadisticas.porHoraCreacion["09:00"]).toBe(2);
    expect(estadisticas.porHoraCreacion["23:00"]).toBe(1);
  });

  test("agrupa las ventas por origen y semana comercial", () => {
    const estadisticas = calcularEstadisticasVentas(
      [
        { fecha: "2026-09-03", origen: "Facebook" },
        { fecha: "2026-09-09", origen: "Facebook" },
        { fecha: "2026-09-10", origen: "Referido" },
        { fecha: "2026-09-11", origen: "" },
      ],
      "2026-09-03",
    );

    expect(estadisticas.porOrigenPorSemana).toEqual({
      Facebook: { "Semana 1": 2 },
      Referido: { "Semana 2": 1 },
      "Sin origen": { "Semana 2": 1 },
    });
  });

  test("agrupa los vendedores dentro de su agencia", () => {
    const estadisticas = calcularEstadisticasVentas([
      { local: "Martha Bucaram", vendedor: "Ana" },
      { local: "Martha Bucaram", vendedor: "Ana" },
      { local: "Martha Bucaram", vendedor: "Luis" },
      { local: "Sangolqui", vendedor: "Maria" },
      { local: "", vendedor: "Sin asignar" },
    ]);

    expect(estadisticas.porAgenciaVendedor).toEqual({
      "Martha Bucaram": { Ana: 2, Luis: 1 },
      Sangolqui: { Maria: 1 },
      "Sin agencia": { "Sin asignar": 1 },
    });
  });
});

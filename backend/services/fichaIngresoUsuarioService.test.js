const { validarFicha } = require("./fichaIngresoUsuarioService");

const fichaValida = {
  nombresCompletos: "Juan Perez", cedula: "0123456789", fechaNacimiento: "1990-01-01",
  nacionalidad: "ECUATORIANA", estadoCivil: "SOLTERO", celular: "0999999999",
  email: "juan@example.com", provincia: "Pichincha", canton: "Quito",
  parroquia: "Centro", barrioSector: "Norte", ubicacionGoogleMaps: "https://maps.google.com/x",
  direccionDomicilio: "Calle 1", referenciasDomicilio: "Iglesia", tiempoTraslado: "30 minutos",
  empresa: "Creditek", cargo: "Asesor", tiempoLaborado: "1-3 MESES", jefeArea: "Jefe",
  declaracionAutorizada: "SI",
  contactosEmergencia: [
    { nombres: "Ana Perez", parentesco: "MADRE", telefono: "0988888888" },
    { nombres: "Luis Perez", parentesco: "PADRE", telefono: "0977777777" },
  ],
  documentosEntregados: { copiaCedula: true },
};

describe("validarFicha", () => {
  test("normaliza textos y acepta dos contactos", () => {
    const resultado = validarFicha(fichaValida);
    expect(resultado.errores).toEqual([]);
    expect(resultado.datos.nombresCompletos).toBe("JUAN PEREZ");
    expect(resultado.datos.contactosEmergencia).toHaveLength(2);
  });

  test("rechaza una ficha incompleta", () => {
    const resultado = validarFicha({ ...fichaValida, contactosEmergencia: [fichaValida.contactosEmergencia[0]] });
    expect(resultado.errores).toContain("Debe registrar al menos dos contactos de emergencia");
  });
});

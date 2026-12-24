const CAMPOS = [
  "nombresCompletos", "cedula", "fechaNacimiento", "nacionalidad",
  "estadoCivil", "celular", "email", "provincia", "canton", "parroquia",
  "barrioSector", "ubicacionGoogleMaps", "direccionDomicilio",
  "referenciasDomicilio", "tiempoTraslado", "empresa", "cargo",
  "tiempoLaborado", "jefeArea", "declaracionAutorizada",
];

const texto = (value, max = 500) => String(value ?? "").trim().slice(0, max);
const mayuscula = (value, max) => texto(value, max).toLocaleUpperCase("es-EC");

const validarFicha = (entrada = {}) => {
  const datos = {};
  for (const campo of CAMPOS) datos[campo] = texto(entrada[campo]);

  const errores = CAMPOS.filter((campo) => !datos[campo]).map(
    (campo) => `El campo ${campo} es obligatorio`,
  );

  if (!/^\d{10}$/.test(datos.cedula)) errores.push("La cedula debe tener 10 digitos");
  if (!/^\d{7,15}$/.test(datos.celular)) errores.push("El celular debe contener solo numeros");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.email)) errores.push("El correo electronico no es valido");
  if (!["ECUATORIANA", "EXTRANJERO"].includes(mayuscula(datos.nacionalidad))) errores.push("La nacionalidad no es valida");
  if (!["SI", "NO"].includes(mayuscula(datos.declaracionAutorizada))) errores.push("Debe responder la declaracion");

  const contactos = Array.isArray(entrada.contactosEmergencia)
    ? entrada.contactosEmergencia.slice(0, 10).map((contacto) => ({
        nombres: mayuscula(contacto?.nombres, 180),
        parentesco: mayuscula(contacto?.parentesco, 40),
        otroParentesco: mayuscula(contacto?.otroParentesco, 80),
        telefono: texto(contacto?.telefono, 15),
      }))
    : [];
  if (contactos.length < 2) errores.push("Debe registrar al menos dos contactos de emergencia");
  contactos.forEach((contacto, index) => {
    if (!contacto.nombres || !contacto.parentesco || !/^\d{7,15}$/.test(contacto.telefono)) {
      errores.push(`Complete correctamente el contacto de emergencia ${index + 1}`);
    }
    if (contacto.parentesco === "OTRO" && !contacto.otroParentesco) {
      errores.push(`Especifique el parentesco del contacto ${index + 1}`);
    }
  });

  const documentos = entrada.documentosEntregados || {};
  datos.nombresCompletos = mayuscula(datos.nombresCompletos, 220);
  for (const campo of ["provincia", "canton", "parroquia", "barrioSector", "direccionDomicilio", "referenciasDomicilio", "empresa", "cargo", "jefeArea", "estadoCivil", "nacionalidad", "tiempoTraslado", "tiempoLaborado", "declaracionAutorizada"]) {
    datos[campo] = mayuscula(datos[campo], 500);
  }
  datos.email = datos.email.toLowerCase();
  datos.contactosEmergencia = contactos;
  datos.documentosEntregados = {
    copiaCedula: Boolean(documentos.copiaCedula),
    hojaVida: Boolean(documentos.hojaVida),
    certificadosLaborales: Boolean(documentos.certificadosLaborales),
    referencias: Boolean(documentos.referencias),
    otros: Boolean(documentos.otros),
  };

  return { errores: [...new Set(errores)], datos };
};

module.exports = { validarFicha };

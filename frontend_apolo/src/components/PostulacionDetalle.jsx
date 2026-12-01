import { useState } from "react";
import { Send, X } from "lucide-react";
import Swal from "sweetalert2";
import { api } from "../api/client";

const dash = "-";

const interviewStatusLabels = {
  PENDIENTE: "Pendiente de agendar",
  AGENDADA: "Agendada",
  CONFIRMADA: "Confirmada",
  REPROGRAMADA: "Reprogramada",
  REALIZADA: "Realizada",
  NO_ASISTIO: "No asistió",
  CANCELADA: "Cancelada",
  SELECCIONADO: "Seleccionado",
  CAPACITACION: "En capacitación",
  NO_ASISTIO_CAP: "No asistió a la capacitación",
  PRODUCCION: "En producción",
};

const labels = {
  estado: "Estado",
  fechaPaseEntrevista: "Fecha de pase a entrevista",
  fechaHora: "Fecha y hora",
  entrevistador: "Entrevistador",
  rolEntrevistador: "Rol del entrevistador",
  modalidad: "Modalidad",
  lugarOEnlace: "Lugar o enlace",
  observacionesEntrevista: "Observaciones de la entrevista",
  nombreCompleto: "Nombre completo",
  cedula: "Cedula",
  email: "Correo electrónico",
  edadCumplida: "Edad cumplida",
  numeroHijos: "Numero de hijos",
  estadoCivil: "Estado civil",
  tieneTituloTercerNivel: "Tiene titulo de tercer nivel",
  tituloTercerNivel: "Titulo que posee",
  estudiaActualmente: "Estudia actualmente",
  queEstudia: "Que esta estudiando",
  modalidadEstudio: "Modalidad de estudio",
  ciudadNacimiento: "Ciudad de residencia",
  otraCiudadNacimiento: "Otra ciudad de residencia",
  lugarNacimiento: "Lugar de nacimiento",
  nivelEstudio: "Nivel de estudio",
  direccion: "Direccion",
  tiempoResidenciaQuito: "Tiempo de residencia en Quito",
  motivoSalidaCiudadNatal: "Motivo de salida de ciudad natal",
  tipoVivienda: "Tipo de vivienda",
  viviendaFamiliarQuien: "Vivienda familiar de",
  tipo: "Tipo",
  relacion: "Relacion",
  detalle: "Detalle",
  etiquetaOriginal: "Etiqueta original",
  nombre: "Nombre",
  telefono: "Telefono",
  pariente: "Pariente",
  edad: "Edad",
  ocupacion: "Ocupacion",
  tituloProfesion: "Titulo o profesion",
  empresaLugarTrabajo: "Empresa / lugar",
  cargoActividadRealizada: "Cargo / actividad",
  tiempoTrabajado: "Tiempo trabajado",
  motivoSalida: "Motivo de salida",
  jefeEncargado: "Jefe o encargado",
  telefonoReferencia: "Telefono de referencia",
  logrosVida: "Logros alcanzados en su vida",
  observacionesAdicionales: "Observaciones adicionales",
  fecha_envio: "Fecha de envio",
  origen: "Origen",
  version_formulario: "Version del formulario",
};

const personalOrder = [
  "nombreCompleto",
  "cedula",
  "telefono",
  "email",
  "edadCumplida",
  "numeroHijos",
  "estadoCivil",
  "ciudadNacimiento",
  "otraCiudadNacimiento",
  "lugarNacimiento",
  "nivelEstudio",
  "direccion",
];

const academicOrder = [
  "tieneTituloTercerNivel",
  "tituloTercerNivel",
  "estudiaActualmente",
  "queEstudia",
  "modalidadEstudio",
];

const knownPersonalKeys = new Set([...personalOrder, ...academicOrder]);

const humanizeKey = (key) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (character) => character.toUpperCase());

const formatValue = (value) => {
  if (value === "" || value === null || value === undefined) return dash;
  if (typeof value === "boolean") return value ? "Si" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const formatDateTime = (value) => {
  if (!value) return dash;
  return new Date(value).toLocaleString("es-EC", {
    timeZone: "America/Guayaquil",
    dateStyle: "medium",
    timeStyle: "short",
  });
};

function Section({ title, children }) {
  return (
    <section className="mb-6">
      <h4 className="mb-3 text-sm font-bold uppercase tracking-wide text-orange-600">
        {title}
      </h4>
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        {children}
      </div>
    </section>
  );
}

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <div className="min-h-10 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800">
        {formatValue(value)}
      </div>
    </div>
  );
}

function FieldGrid({ data = {}, order = [], includeUnordered = true }) {
  const unorderedKeys = includeUnordered
    ? Object.keys(data).filter((key) => !order.includes(key))
    : [];
  const keys = order.length ? [...order, ...unorderedKeys] : Object.keys(data);

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {keys.map((key) => (
        <Field key={key} label={labels[key] || humanizeKey(key)} value={data?.[key]} />
      ))}
    </div>
  );
}

function RecordList({ records = [], titlePrefix, emptyText, order }) {
  if (!records.length) {
    return <p className="text-sm text-slate-500">{emptyText}</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {records.map((record, index) => (
        <div key={index} className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="mb-3 text-sm font-semibold text-slate-900">
            {titlePrefix} {index + 1}
          </p>
          <FieldGrid data={record} order={order} />
        </div>
      ))}
    </div>
  );
}

export default function ModalDetalle({ postulacion, onClose }) {
  const [instanceIndex, setInstanceIndex] = useState(10);
  const [sendingInterview, setSendingInterview] = useState(false);
  const formulario = postulacion?.formulario || {};
  const datos = formulario.datos_personales || {};
  const residencia = formulario.residencia_quito || {};
  const vivienda = formulario.vivienda_actual || {};
  const personas = formulario.personas_con_quien_vive || [];
  const trabajos = formulario.historial_laboral || [];
  const observaciones = formulario.observaciones || {};
  const metadata = formulario.metadata || {};
  const interviewData = {
    estado:
      interviewStatusLabels[postulacion?.estadoEntrevista] ||
      (postulacion?.fechaEntrevista ? "Agendada" : "Pendiente de agendar"),
    fechaPaseEntrevista: formatDateTime(postulacion?.pasaEntrevistaAt),
    fechaHora: formatDateTime(postulacion?.fechaEntrevista),
    entrevistador:
      postulacion?.entrevistador?.nombre || postulacion?.entrevistador?.email || dash,
    rolEntrevistador: postulacion?.entrevistador?.rol?.nombre || dash,
    modalidad: postulacion?.entrevistaModalidad || dash,
    lugarOEnlace:
      postulacion?.entrevistaModalidad === "VIRTUAL"
        ? postulacion?.entrevistaEnlace || dash
        : postulacion?.entrevistaLugar || dash,
    observacionesEntrevista: postulacion?.entrevistaObservaciones || dash,
  };
  const otrosDatosPersonales = Object.fromEntries(
    Object.entries(datos).filter(([key]) => !knownPersonalKeys.has(key)),
  );
  const interviewPhone = datos.telefono || postulacion?.telefono || "";

  const sendInterview = async () => {
    const confirmation = await Swal.fire({
      icon: "question",
      title: "Enviar entrevista",
      text: `Se enviara el enlace al numero ${interviewPhone || "no disponible"} mediante la instancia ${instanceIndex}.`,
      showCancelButton: true,
      confirmButtonText: "Enviar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#ea580c",
    });
    if (!confirmation.isConfirmed) return;

    try {
      setSendingInterview(true);
      const response = await api.post(
        `/api/postulaciones/${postulacion.id}/enviar-entrevista`,
        { instanceIndex },
      );
      await Swal.fire({
        icon: "success",
        title: "Entrevista enviada",
        text: response.data?.message || "El enlace fue enviado correctamente.",
        timer: 1800,
        showConfirmButton: false,
      });
    } catch (error) {
      await Swal.fire(
        "No se pudo enviar",
        error.response?.data?.message || "Ocurrio un error al enviar el enlace de entrevista.",
        "error",
      );
    } finally {
      setSendingInterview(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg bg-white shadow-2xl">
        <div className="flex flex-col gap-4 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-600">
              Detalle de postulacion
            </p>
            <h3 className="mt-1 text-xl font-bold text-slate-900">
              {datos.nombreCompleto || postulacion?.nombre || "Aspirante"}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              Cedula: {datos.cedula || postulacion?.cedula || dash}
            </p>
          </div>

          <div className="flex w-full shrink-0 flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              Instancia
              <select
                value={instanceIndex}
                onChange={(event) => setInstanceIndex(Number(event.target.value))}
                disabled={sendingInterview}
                className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm font-bold text-slate-700 outline-none focus:border-orange-500"
                aria-label="Instancia para enviar entrevista"
              >
                {Array.from({ length: 10 }, (_, index) => index + 1).map((index) => (
                  <option key={index} value={index}>WA#{index}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={sendInterview}
              disabled={sendingInterview || !interviewPhone}
              className="inline-flex items-center gap-2 rounded-lg bg-orange-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
              title={!interviewPhone ? "El postulante no tiene telefono" : undefined}
            >
              <Send size={16} />
              {sendingInterview ? "Enviando..." : "Enviar Entrevista"}
            </button>
            <button
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              aria-label="Cerrar detalle"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-5 py-5">
          {(postulacion?.pasaEntrevista || postulacion?.fechaEntrevista) && (
            <Section title="Entrevista">
              <FieldGrid data={interviewData} />
            </Section>
          )}

          <Section title="Datos personales">
            <FieldGrid
              data={datos}
              order={personalOrder}
              includeUnordered={false}
            />
          </Section>

          <Section title="Formacion academica">
            <FieldGrid
              data={datos}
              order={academicOrder}
              includeUnordered={false}
            />
          </Section>

          {Object.keys(otrosDatosPersonales).length > 0 && (
            <Section title="Otros datos del formulario">
              <FieldGrid data={otrosDatosPersonales} />
            </Section>
          )}

          <Section title="Residencia en Quito">
            <FieldGrid data={residencia} order={["tiempoResidenciaQuito", "motivoSalidaCiudadNatal"]} />
          </Section>

          <Section title="Vivienda actual">
            <FieldGrid
              data={vivienda}
              order={["tipoVivienda", "viviendaFamiliarQuien"]}
            />
          </Section>

          <Section title="Grupo familiar / personas con quienes vive">
            <RecordList
              records={personas}
              titlePrefix="Persona"
              emptyText="No se registraron personas con quienes vive."
              order={["nombre", "telefono", "pariente", "edad", "ocupacion", "tituloProfesion"]}
            />
          </Section>

          <Section title="Experiencia laboral">
            <RecordList
              records={trabajos}
              titlePrefix="Trabajo"
              emptyText="No se registro experiencia laboral."
              order={["empresaLugarTrabajo", "cargoActividadRealizada", "tiempoTrabajado", "motivoSalida", "jefeEncargado", "telefonoReferencia"]}
            />
          </Section>

          <Section title="Observaciones e informacion adicional">
            <FieldGrid
              data={observaciones}
              order={["logrosVida", "observacionesAdicionales"]}
            />
          </Section>

          <Section title="Metadata">
            <FieldGrid data={metadata} order={["fecha_envio", "origen", "version_formulario"]} />
          </Section>
        </div>
      </div>
    </div>
  );
}

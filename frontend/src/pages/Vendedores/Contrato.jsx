import { useRef, useState } from "react";
import { MdCheckCircle, MdDescription, MdDownload, MdUploadFile } from "react-icons/md";
import Swal from "sweetalert2";
import {
  descargarPdf,
  MAX_CONTRATOS_POR_PROCESO,
  procesarContrato,
  TIPOS_CONTRATO,
} from "../../utils/contratoPdf";

export default function Contrato() {
  const inputRef = useRef(null);
  const [tipo, setTipo] = useState("uphone");
  const [archivos, setArchivos] = useState([]);
  const [procesando, setProcesando] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);

  const cargarArchivos = (lista) => {
    const seleccionados = Array.from(lista || []);
    const invalidos = seleccionados.filter((archivo) =>
      archivo.type !== "application/pdf" && !/\.pdf$/i.test(archivo.name));

    if (invalidos.length) {
      Swal.fire("Archivo no válido", "Solo puedes cargar contratos en formato PDF.", "warning");
      if (inputRef.current) inputRef.current.value = "";
      setArchivos([]);
      return false;
    }
    if (seleccionados.length > MAX_CONTRATOS_POR_PROCESO) {
      Swal.fire(
        "Máximo dos contratos",
        "Puedes procesar una o dos versiones en cada descarga.",
        "warning",
      );
      if (inputRef.current) inputRef.current.value = "";
      setArchivos([]);
      return false;
    }
    setArchivos(seleccionados);
    return true;
  };

  const seleccionarArchivos = (event) => {
    cargarArchivos(event.target.files);
  };

  const soltarArchivos = (event) => {
    event.preventDefault();
    setArrastrando(false);
    cargarArchivos(event.dataTransfer.files);
  };

  const pegarArchivos = (event) => {
    const pegados = event.clipboardData?.files;
    if (!pegados?.length) return;
    event.preventDefault();
    cargarArchivos(pegados);
  };

  const generar = async () => {
    if (!archivos.length) {
      Swal.fire("Selecciona un contrato", "Carga una o dos versiones en PDF.", "info");
      return;
    }

    setProcesando(true);
    try {
      const resultados = [];
      for (const archivo of archivos) {
        resultados.push(await procesarContrato(archivo, tipo));
      }
      resultados.forEach(({ bytes, nombre }) => descargarPdf(bytes, nombre));
      await Swal.fire(
        "Contratos listos",
        `${resultados.length === 1 ? "El archivo fue descargado" : "Los archivos fueron descargados"} con la sección de formas de pago.`,
        "success",
      );
      setArchivos([]);
      if (inputRef.current) inputRef.current.value = "";
    } catch (error) {
      console.error("Error generando contrato:", error);
      Swal.fire("No se pudo generar", error.message || "Revisa el PDF e intenta nuevamente.", "error");
    } finally {
      setProcesando(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <section className="mx-auto max-w-3xl">
        <header className="mb-6">
          <p className="text-sm font-semibold uppercase tracking-wide text-emerald-600">Comercial</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Contrato</h1>
          <p className="mt-2 text-sm text-slate-600">
            Agrega las formas de pago al final de la segunda página y descarga el contrato automáticamente.
          </p>
        </header>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
          <fieldset>
            <legend className="text-sm font-semibold text-slate-800">Selecciona el tipo de contrato</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {Object.entries(TIPOS_CONTRATO).map(([valor, configuracion]) => {
                const activo = tipo === valor;
                return (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setTipo(valor)}
                    className={`flex items-center justify-between rounded-xl border px-4 py-4 text-left transition ${
                      activo
                        ? "border-emerald-500 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-100"
                        : "border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-slate-50"
                    }`}
                    aria-pressed={activo}
                  >
                    <span>
                      <span className="block font-bold">{configuracion.label}</span>
                      <span className="mt-1 block text-xs">Formas de pago {configuracion.label}</span>
                    </span>
                    {activo ? <MdCheckCircle className="text-2xl text-emerald-600" /> : <MdDescription className="text-2xl" />}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="mt-6">
            <label htmlFor="contratos-pdf" className="text-sm font-semibold text-slate-800">
              Contratos PDF
            </label>
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") inputRef.current?.click();
              }}
              onDragEnter={(event) => {
                event.preventDefault();
                setArrastrando(true);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = "copy";
                setArrastrando(true);
              }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={soltarArchivos}
              onPaste={pegarArchivos}
              className={`mt-3 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center outline-none transition focus:ring-2 focus:ring-emerald-300 ${
                arrastrando
                  ? "border-emerald-500 bg-emerald-100"
                  : "border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40"
              }`}
              aria-label="Cargar contratos PDF seleccionando, arrastrando o pegando archivos"
            >
              <MdUploadFile className="text-4xl text-emerald-600" />
              <span className="mt-2 font-semibold text-slate-800">
                {arrastrando ? "Suelta los contratos aquí" : "Arrastra, pega o selecciona una o dos versiones"}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                Solo PDF · Puedes usar Ctrl + V dentro de este recuadro
              </span>
            </div>
            <input
              ref={inputRef}
              id="contratos-pdf"
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={seleccionarArchivos}
              className="sr-only"
            />
          </div>

          {archivos.length > 0 && (
            <div className="mt-5 space-y-2" aria-live="polite">
              {archivos.map((archivo) => (
                <div key={`${archivo.name}-${archivo.lastModified}`} className="flex items-center gap-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
                  <MdDescription className="shrink-0 text-xl text-emerald-600" />
                  <span className="min-w-0 flex-1 truncate">{archivo.name}</span>
                  <span className="shrink-0 text-xs text-slate-500">{(archivo.size / 1024 / 1024).toFixed(2)} MB</span>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={generar}
            disabled={procesando || !archivos.length}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <MdDownload className="text-xl" />
            {procesando ? "Generando contratos..." : "Generar y descargar"}
          </button>
        </div>
      </section>
    </main>
  );
}

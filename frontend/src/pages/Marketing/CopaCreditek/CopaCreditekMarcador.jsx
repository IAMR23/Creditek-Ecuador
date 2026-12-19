/* eslint-disable react/prop-types */
import { useLayoutEffect, useRef, useState } from "react";
import { POSTER_LAYOUT } from "./posterLayout";

const POSTER_SIZE_PX = 1100;
const COPA_FONT_FAMILY =
  '"Arial Narrow", "Bahnschrift Condensed", Impact, sans-serif';
const AGENCIA_FONT_SIZE = "39px";
const VENDEDOR_NOMBRE_FONT_SIZE = "27px";
const VENDEDOR_NUMERO_FONT_SIZE = "24px";

const obtenerEquipo = (equipos, nombre) =>
  equipos.find((equipo) => equipo.nombre === nombre) || {
    nombre,
    total: 0,
    totalDia: 0,
    vendedores: [],
  };

function BloqueVendedores({ equipo, posicion }) {
  const listaRef = useRef(null);
  const [altoFila, setAltoFila] = useState(31);

  useLayoutEffect(() => {
    const lista = listaRef.current;
    if (!lista) return undefined;
    const ajustarFilas = () => {
      setAltoFila(Math.min(31, lista.clientHeight / equipo.vendedores.length));
    };
    ajustarFilas();
    const observer = new ResizeObserver(ajustarFilas);
    observer.observe(lista);
    return () => observer.disconnect();
  }, [equipo.vendedores.length]);

  const tamanoNombre = Math.min(parseFloat(VENDEDOR_NOMBRE_FONT_SIZE), altoFila / 1.12);
  const tamanoNumero = Math.min(parseFloat(VENDEDOR_NUMERO_FONT_SIZE), altoFila / 1.12);

  return (
    <div
      data-copa-bloque-vendedores
      className="absolute z-20 flex flex-col justify-start overflow-hidden"
      style={{
        left: `${posicion.left}%`,
        top: `${posicion.top}%`,
        width: `${posicion.width}%`,
        height: `${posicion.height}%`,
        boxSizing: "border-box",
        padding: `${posicion.paddingTop || 7}px 8px 7px`,
        // La plantilla ya define su propio fondo. Mantener esta capa
        // transparente evita que cubra partes de una imagen nueva.
        backgroundColor: "transparent",
        color: posicion.color,
        fontFamily: COPA_FONT_FAMILY,
        fontStretch: "condensed",
        fontWeight: 800,
        lineHeight: 1.12,
        letterSpacing: 0,
        textShadow: "0 1px 2px rgba(0,0,0,.9)",
      }}
    >
      <div
        className="shrink-0 whitespace-nowrap uppercase"
        style={{
          fontFamily: COPA_FONT_FAMILY,
          fontSize: posicion.fontSize || AGENCIA_FONT_SIZE,
          lineHeight: 1,
          marginBottom: "10px",
        }}
      >
        {posicion.titulo || equipo.nombre}
      </div>
      {equipo.vendedores.length > 0 && (
        <div ref={listaRef} className="min-h-0 flex-1">
          {equipo.vendedores.map((vendedor) => (
            <div
              key={vendedor.usuarioId}
              data-copa-fila-vendedor
              className="flex min-w-0 items-center overflow-visible"
              style={{
                columnGap: "16px",
                height: `${altoFila}px`,
                fontFamily: COPA_FONT_FAMILY,
                fontSize: `${tamanoNombre}px`,
                lineHeight: 1.05,
                textTransform: "uppercase",
              }}
            >
              <span
                data-copa-nombre-vendedor
                className="min-w-0 flex-1 whitespace-nowrap"
                style={{
                  fontFamily: COPA_FONT_FAMILY,
                  fontSize: `${tamanoNombre}px`,
                  lineHeight: 1.05,
                  overflow: "visible",
                }}
              >
                {vendedor.nombreMostrado}
              </span>
              <span
                data-copa-resultado-vendedor
                className="relative shrink-0 whitespace-nowrap tabular-nums"
                style={{
                  fontFamily: COPA_FONT_FAMILY,
                  fontSize: `${tamanoNumero}px`,
                  lineHeight: 1.05,
                }}
              >
                {vendedor.ventasMostradas} / {vendedor.meta}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CopaCreditekMarcador({ copa, posterRef, onImageReady }) {
  const equipos = copa.equipos || [];
  const contenedorRef = useRef(null);
  const [vista, setVista] = useState({ escala: 1, alto: 0 });

  useLayoutEffect(() => {
    const contenedor = contenedorRef.current;
    const poster = posterRef.current;
    if (!contenedor || !poster) return undefined;

    const ajustarVista = () => {
      const escala = Math.min(1, contenedor.clientWidth / POSTER_SIZE_PX);
      setVista({ escala, alto: poster.offsetHeight * escala });
    };
    ajustarVista();
    const observer = new ResizeObserver(ajustarVista);
    observer.observe(contenedor);
    observer.observe(poster);
    return () => observer.disconnect();
  }, [posterRef]);

  return (
    <div className="w-full min-w-0 max-w-full rounded-xl bg-slate-100 p-2 sm:p-4">
      <div
        ref={contenedorRef}
        data-copa-vista
        className="relative mx-auto w-full max-w-[1100px] overflow-hidden"
        // El afiche escalado no debe crear un área desplazable de 1100 px.
        style={{ height: vista.alto, overflow: "clip" }}
      >
        <div
          ref={posterRef}
          data-copa-poster
          className="absolute left-0 top-0 overflow-hidden"
          style={{
            width: `${POSTER_SIZE_PX}px`,
            transform: `scale(${vista.escala})`,
            transformOrigin: "top left",
            textSizeAdjust: "none",
            WebkitTextSizeAdjust: "none",
          }}
        >
          <img
            src="/CopaCreditek2026.webp"
            alt="Copa Creditek 2026"
            className="block h-auto w-full object-contain object-top"
            onLoad={() => onImageReady(true)}
            onError={() => onImageReady(false)}
          />

          {POSTER_LAYOUT.scores.map((posicion) => {
            const equipo = obtenerEquipo(equipos, posicion.equipo);
            return (
              <div
                key={posicion.equipo}
                className="absolute z-20 -translate-x-1/2 -translate-y-1/2 text-center font-black tabular-nums"
                style={{
                  left: `${posicion.left}%`,
                  top: `${posicion.top}%`,
                  color: posicion.color,
                  fontFamily: 'Impact, "Arial Black", sans-serif',
                  fontSize: posicion.fontSize || "62px",
                  lineHeight: 1,
                  textShadow:
                    "-3px -3px 0 #000, 0 -3px 0 #000, 3px -3px 0 #000, -3px 0 0 #000, 3px 0 0 #000, -3px 3px 0 #000, 0 3px 0 #000, 3px 3px 0 #000, 0 3px 3px rgba(0,0,0,.95)",
                }}
              >
                {equipo.total ?? 0}
              </div>
            );
          })}

          {Object.entries(POSTER_LAYOUT.vendedores).map(([nombre, posicion]) => (
            <BloqueVendedores
              key={nombre}
              equipo={obtenerEquipo(equipos, nombre)}
              posicion={posicion}
            />
          ))}
        </div>
      </div>

      {copa.vendedoresSinEquipo?.length > 0 && (
        <p className="mx-auto mt-3 max-w-[1100px] rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
          {copa.vendedoresSinEquipo.length} vendedor(es) todavía no tienen un
          equipo Copa válido. Asígnalos desde Configuración.
        </p>
      )}
    </div>
  );
}

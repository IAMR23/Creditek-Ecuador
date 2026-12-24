/* eslint-disable react/prop-types */
import React, { useMemo, useState, useEffect } from "react";

const STORAGE_KEY = "metas_diarias";

const MetasDiarias = ({ data, metaPorDefecto = 2 }) => {
  const normalizar = (str) => str?.trim().toLowerCase();

  // Fuente de datos
  const source = useMemo(() => {
    return data?.estadisticas?.porVendedor || data?.porVendedor || {};
  }, [data]);

  const sourcePorAgencia = useMemo(() => {
    const agrupado =
      data?.estadisticas?.porAgenciaVendedor || data?.porAgenciaVendedor;

    if (agrupado && Object.keys(agrupado).length > 0) return agrupado;

    return Object.keys(source).length > 0 ? { "Sin agencia": source } : {};
  }, [data, source]);

  // 🔥 Cargar metas desde localStorage
  const [metas, setMetas] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // 🔥 Guardar en localStorage cada vez que cambie
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(metas));
  }, [metas]);

  // Manejo input
  const handleMetaChange = (nombre, value) => {
    const meta = Number(value);

    setMetas((prev) => ({
      ...prev,
      [normalizar(nombre)]: isNaN(meta) ? 0 : meta,
    }));
  };

  // Transformación
  const agenciasConVendedores = useMemo(() => {
    return Object.entries(sourcePorAgencia)
      .map(([agencia, ventasPorVendedor]) => {
        const vendedores = Object.entries(ventasPorVendedor || {})
          .map(([nombre, ventas]) => {
            const nombreLimpio = nombre.trim();
            const meta = metas[normalizar(nombreLimpio)] ?? metaPorDefecto;

            return {
              nombre: nombreLimpio,
              meta,
              ventas,
              faltan: Math.max(meta - ventas, 0),
            };
          })
          .sort((a, b) => b.ventas - a.ventas);

        return {
          agencia,
          vendedores,
          totalMeta: vendedores.reduce((total, vendedor) => total + vendedor.meta, 0),
          totalVentas: vendedores.reduce((total, vendedor) => total + vendedor.ventas, 0),
          totalFaltan: vendedores.reduce((total, vendedor) => total + vendedor.faltan, 0),
        };
      })
      .filter(({ vendedores }) => vendedores.length > 0)
      .sort((a, b) => a.agencia.localeCompare(b.agencia, "es"));
  }, [sourcePorAgencia, metas, metaPorDefecto]);

  const vendedores = useMemo(
    () => agenciasConVendedores.flatMap(({ vendedores: filas }) => filas),
    [agenciasConVendedores],
  );

  const totalVentas = useMemo(() => {
    return vendedores.reduce((acc, v) => acc + v.ventas, 0);
  }, [vendedores]);

  const totalMeta = useMemo(() => {
    return vendedores.reduce((acc, v) => acc + v.meta, 0);
  }, [vendedores]);

  const totalFaltan = useMemo(() => {
    return vendedores.reduce((acc, v) => acc + v.faltan, 0);
  }, [vendedores]);

  // Colores
  const getColor = (faltan) => {
    if (faltan === 0) return "#00c853";
    if (faltan <= 2) return "#ffd600";
    return "#d50000";
  };

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>VENDEDOR</th>
            <th style={styles.th}>META</th>
            <th style={styles.th}>VENTAS</th>
            <th style={styles.th}>FALTAN</th>
          </tr>
        </thead>

        <tbody>
          {agenciasConVendedores.map((grupo) => (
            <React.Fragment key={grupo.agencia}>
              <tr style={styles.agencyRow}>
                <td colSpan="4" style={styles.agencyCell}>
                  AGENCIA: {grupo.agencia.toUpperCase()}
                </td>
              </tr>

              {grupo.vendedores.map((v) => (
                <tr
                  key={`${grupo.agencia}-${v.nombre}`}
                  style={{ backgroundColor: getColor(v.faltan) }}
                >
                  <td style={styles.td}>{v.nombre.toUpperCase()}</td>

                  <td style={styles.tdCenter}>
                    <input
                      type="number"
                      min="0"
                      value={v.meta}
                      onChange={(e) =>
                        handleMetaChange(v.nombre, e.target.value)
                      }
                      style={styles.input}
                    />
                  </td>

                  <td style={styles.tdCenter}>{v.ventas}</td>
                  <td style={styles.tdCenter}>{v.faltan}</td>
                </tr>
              ))}

              <tr style={styles.subtotalRow}>
                <td style={styles.td}>SUBTOTAL {grupo.agencia.toUpperCase()}</td>
                <td style={styles.tdCenter}>{grupo.totalMeta}</td>
                <td style={styles.tdCenter}>{grupo.totalVentas}</td>
                <td style={styles.tdCenter}>{grupo.totalFaltan}</td>
              </tr>
            </React.Fragment>
          ))}

          {/* TOTAL */}
          <tr style={styles.totalRow}>
            <td style={styles.td}>TOTAL</td>
            <td style={styles.tdCenter}>{totalMeta}</td>
            <td style={styles.tdCenter}>{totalVentas}</td>
            <td style={styles.tdCenter}>{totalFaltan}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
};

// 🎨 estilos
const styles = {
  table: {
    borderCollapse: "collapse",
    width: "100%",
    fontFamily: "Arial",
    fontSize: "14px",
  },
  th: {
    border: "1px solid #000",
    padding: "8px",
    backgroundColor: "#e0e0e0",
    textAlign: "center",
    fontWeight: "bold",
  },
  td: {
    border: "1px solid #000",
    padding: "6px",
  },
  tdCenter: {
    border: "1px solid #000",
    padding: "6px",
    textAlign: "center",
  },
  input: {
    width: "60px",
    textAlign: "center",
    border: "1px solid #ccc",
    borderRadius: "4px",
    padding: "4px",
  },
  totalRow: {
    backgroundColor: "#f5f5f5",
    fontWeight: "bold",
  },
  agencyRow: {
    backgroundColor: "#1f2937",
    color: "#ffffff",
  },
  agencyCell: {
    border: "1px solid #000",
    padding: "9px",
    fontWeight: "bold",
    letterSpacing: "0.02em",
  },
  subtotalRow: {
    backgroundColor: "#e5e7eb",
    fontWeight: "bold",
  },
};

export default MetasDiarias;

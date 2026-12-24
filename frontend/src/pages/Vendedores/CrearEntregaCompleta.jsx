/* eslint-disable react/prop-types */
import { useEffect, useState } from "react";
import axios from "axios";
import Swal from "sweetalert2";
import { API_URL } from "../../../config";
import { jwtDecode } from "jwt-decode";
import imageCompression from "browser-image-compression";
import { useNavigate } from "react-router-dom";
import {
  esUbicacionClienteValida,
  MENSAJE_UBICACION_CLIENTE_INVALIDA,
} from "../../utils/validarUbicacionCliente";
import BusquedaClienteCedula from "../../components/clientes/BusquedaClienteCedula";

const CrearEntregaCompleta = ({
  modoSupervisor = false,
  asesorSeleccionado = null,
}) => {
  const [loading, setLoading] = useState(false);
  const [origenes, setOrigenes] = useState([]);
  const [usuarioInfo, setUsuarioInfo] = useState(null);

  const [dispositivoMarcas, setDispositivoMarcas] = useState([]);
  const [modelos, setModelos] = useState([]);
  const [formasPago, setFormasPago] = useState([]);

  const [foto, setFoto] = useState(null);
  const [preview, setPreview] = useState(null);
  const [procesoCompleto, setProcesoCompleto] = useState(false);

  const [origenSeleccionado, setOrigenSeleccionado] = useState(null);
  const [formaPagoSeleccionada, setFormaPagoSeleccionada] = useState(null);
  const [dispositivoMarcaSeleccionado, setDispositivoMarcaSeleccionado] =
    useState(null);

  const [modeloSeleccionado, setModeloSeleccionado] = useState(null);
  const navigate = useNavigate();
  // 👉 Capturar foto o archivo
  const handleFoto = (e) => {
    const file = e.target.files[0];
    if (file) {
      setFoto(file);
      setPreview(URL.createObjectURL(file));
    }
  };

  const handleProcesoCompletoChange = (event) => {
    const activado = event.target.checked;
    setProcesoCompleto(activado);

    if (activado) {
      setEntrega((prev) => ({ ...prev, FechaHoraLlamada: "" }));
      setFoto(null);
      setPreview(null);
    }
  };

  const hoy = new Date().toLocaleDateString("en-CA");

  const [obsequiosDisponibles, setObsequiosDisponibles] = useState([]);

  useEffect(() => {
    const fetchObsequios = async () => {
      try {
        const res = await axios.get(`${API_URL}/obsequios`);
        setObsequiosDisponibles(res.data);
      } catch (err) {
        console.error(err);
      }
    };
    fetchObsequios();
  }, []);

  const [cliente, setCliente] = useState({
    cliente: "",
    cedula: "",
    telefono: "",
    correo: "",
    direccion: "",
  });

  const [obsequios, setObsequios] = useState([]);

  const [entrega, setEntrega] = useState({
    usuarioAgenciaId: null,
    origenId: "",
    observacion: "",
    fecha: hoy,
    FechaHoraLlamada: "",
    estado: "Pendiente",
  });

  const [detalle, setDetalle] = useState({
    cantidad: 1,
    precioUnitario: "",
    precioVendedor: "",
    dispositivoMarcaId: "",
    modeloId: "",
    contrato: "",
    formaPagoId: "",
    entrada: "",
    alcance: "",
    observacionDetalle: "",
    ubicacionDispositivo: "",
    ubicacion: "",
  });

  useEffect(() => {
    const handlePaste = (event) => {
      if (procesoCompleto) return;

      const items = event.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            setFoto(file);
            setPreview(URL.createObjectURL(file));
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [procesoCompleto]);

  useEffect(() => {
    const fetchSelects = async () => {
      try {
        const [dmRes, fpRes] = await Promise.all([
          axios.get(`${API_URL}/dispositivoMarca`, {
            params: { soloActivos: true },
          }),
          axios.get(`${API_URL}/formaPago`),
        ]);
        setDispositivoMarcas(dmRes.data);
        setFormasPago(fpRes.data);
      } catch (err) {
        console.error(err);
      }
    };

    fetchSelects();
  }, []);

  useEffect(() => {
    const fetchPrecio = async () => {
      if (!detalle.modeloId || !detalle.formaPagoId) return;

      try {
        const res = await axios.get(
          `${API_URL}/precio/${detalle.modeloId}/${detalle.formaPagoId}`,
        );

        setDetalle((prev) => ({
          ...prev,
          precioUnitario: res.data?.precio?.toString() || "0",
        }));
      } catch (err) {
        console.error(err);
        setDetalle((prev) => ({ ...prev, precioUnitario: "0" }));
      }
    };

    fetchPrecio();
  }, [detalle.modeloId, detalle.formaPagoId]);

  /* ===============================
     MODELOS
  =============================== */
  const handleDispositivoMarcaChange = async (e) => {
    const dispositivoMarcaId = e.target.value;

    setDetalle((prev) => ({
      ...prev,
      dispositivoMarcaId,
      modeloId: "",
    }));

    if (!dispositivoMarcaId) {
      setModelos([]);
      return;
    }

    try {
      const res = await axios.get(
        `${API_URL}/dispositivoMarca/${dispositivoMarcaId}`,
      );
      setModelos(res.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) return;

    try {
      const decoded = jwtDecode(token);
      setUsuarioInfo(decoded.usuario);

      setEntrega((prev) => ({
        ...prev,
        usuarioAgenciaId:
          decoded.usuario?.agenciaPrincipal?.usuarioAgenciaId || null,
      }));
    } catch (error) {
      console.error("Error decodificando token:", error);
    }
  }, []);

  useEffect(() => {
    if (!modoSupervisor) return;

    setEntrega((prev) => ({
      ...prev,
      usuarioAgenciaId: asesorSeleccionado?.usuarioAgenciaId || null,
    }));
  }, [asesorSeleccionado, modoSupervisor]);

  useEffect(() => {
    const cargarOrigenes = async () => {
      try {
        const res = await axios.get(`${API_URL}/origen`);
        setOrigenes(res.data);
      } catch (error) {
        console.error(error);
      }
    };
    cargarOrigenes();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;

    // Permitimos que campos numéricos puedan ser vacíos para editar libremente
    if (["cantidad", "precioUnitario", "entrada", "alcance"].includes(name)) {
      setDetalle((prev) => ({
        ...prev,
        [name]: value,
      }));
    } else {
      setDetalle((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleClienteChange = (e) =>
    setCliente({ ...cliente, [e.target.name]: e.target.value });

  const handleEntregaChange = (e) =>
    setEntrega({ ...entrega, [e.target.name]: e.target.value });

  const handleDetalleChange = (e) =>
    setDetalle({ ...detalle, [e.target.name]: e.target.value });

const handleSubmit = async (e) => {
  e.preventDefault();

  if (modoSupervisor && !asesorSeleccionado?.usuarioAgenciaId) {
    Swal.fire("Atencion", "Selecciona un asesor antes de registrar la entrega", "warning");
    return;
  }

  if (!procesoCompleto && !foto) {
    Swal.fire("Atención", "Debes subir una foto", "warning");
    return;
  }

  if (!procesoCompleto && !entrega.FechaHoraLlamada) {
    Swal.fire("Atención", "Debes ingresar la fecha y hora de la llamada", "warning");
    return;
  }

  if (!esUbicacionClienteValida(detalle.ubicacion)) {
    Swal.fire("Ubicación inválida", MENSAJE_UBICACION_CLIENTE_INVALIDA, "warning");
    return;
  }


  
  try {
    setLoading(true);

    const formData = new FormData();

    const cedula = String(cliente.cedula || "").trim();
const telefono = String(cliente.telefono || "").trim();

// Validar cédula
if (!/^\d{10}$/.test(cedula)) {
  Swal.fire("Error", "La cédula debe tener exactamente 10 dígitos numéricos", "error");
  return;
}

// Validar teléfono
if (!/^\d{10}$/.test(telefono)) {
  Swal.fire("Error", "El teléfono debe tener exactamente 10 dígitos numéricos", "error");
  return;
}


    formData.append(
      "data",
      JSON.stringify({
        cliente,
        entrega: {
          ...entrega,
          FechaHoraLlamada: procesoCompleto ? null : entrega.FechaHoraLlamada,
          procesoCompleto,
          usuarioAgenciaId: Number(entrega.usuarioAgenciaId),
          origenId: Number(entrega.origenId),
        },
        detalle: {
          ...detalle,
          dispositivoMarcaId: Number(detalle.dispositivoMarcaId),
          modeloId: Number(detalle.modeloId),
          formaPagoId: Number(detalle.formaPagoId),
          cantidad: Number(detalle.cantidad),
          precioVendedor: Number(detalle.precioVendedor),
          entrada: detalle.entrada ? Number(detalle.entrada) : 0,
          alcance: detalle.alcance ? Number(detalle.alcance) : 0,
          ubicacionDispositivo: detalle.ubicacionDispositivo,
          ubicacion: detalle.ubicacion,
        },
        obsequios,
      })
    );

    if (!procesoCompleto && foto) {
      const options = {
        maxSizeMB: 0.4,
        maxWidthOrHeight: 1280,
        useWebWorker: true,
      };

      const imagenComprimida = await imageCompression(foto, options);
      formData.append("foto", imagenComprimida);
    }

    const endpoint = modoSupervisor
      ? `${API_URL}/api/supervisores/cargas/entregas-completas`
      : `${API_URL}/registrar2/entrega-completa`;
    const response = await axios.post(
      endpoint,
      formData,
      {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );

    const entregaData = response.data;

    const texto = buildEntregaText({
      cliente,
      origen: origenSeleccionado,
      dispositivoMarca: dispositivoMarcaSeleccionado,
      formaPago: formaPagoSeleccionada,
      modelo: modeloSeleccionado,
      entrega: {
        ...entrega,
        procesoCompleto,
        id: entregaData.entrega.id,
        fecha: entregaData.entrega.fecha,
      },
      detalle,
      usuarioInfo,
      obsequios,
    });

    // ✅ Modal con gesto de usuario
    const result = await Swal.fire({
      title: "Entrega registrada",
      text: "¿Quieres copiar la información?",
      icon: "success",
      showCancelButton: true,
      confirmButtonText: "Copiar",
      cancelButtonText: "No",
    });

    if (result.isConfirmed) {
      await copiarTexto(texto); // ⚠️ importante usar tu helper
    }

    // 🔄 Reset UNA SOLA VEZ
    setFoto(null);
    setPreview(null);
    setProcesoCompleto(false);
    setObsequios([]);
    setCliente({
      cliente: "",
      cedula: "",
      telefono: "",
      correo: "",
      direccion: "",
    });
    setEntrega((prev) => ({
      ...prev,
      origenId: "",
      observacion: "",
    }));

    if (!modoSupervisor) navigate("/vendedor-panel");
  } catch (error) {
    console.error(error);

    const mensaje =
      error.response?.data?.message || "No se pudo crear la entrega";

    Swal.fire("Error", mensaje, "error");
  } finally {
    setLoading(false);
  }
};



const copiarTexto = async (texto) => {
  try {
    if (!texto) throw new Error("Texto vacío");

    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texto);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = texto;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand("copy"); // fallback legacy
      document.body.removeChild(textarea);
    }

    // Toast tipo SaaS (no bloquea UI)
    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "success",
      title: "Copiado al portapapeles",
      showConfirmButton: false,
      timer: 1800,
      timerProgressBar: true,
    });

  } catch (err) {
    console.error("Error al copiar:", err);

    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "error",
      title: "No se pudo copiar",
      showConfirmButton: false,
      timer: 2000,
    });
  }
};

  const buildEntregaText = ({
    cliente = {},
    entrega = {},
    detalle = {},
    obsequios = [],
    origen,
    formaPago,
    modelo,
  }) => {
    const usuarioResponsable = modoSupervisor
      ? {
          nombre: asesorSeleccionado?.nombre,
          agenciaPrincipal: { nombre: asesorSeleccionado?.agencia },
        }
      : usuarioInfo || {};
    const valorTexto = (valor, fallback = "N/A") =>
      valor === null || valor === undefined || valor === "" ? fallback : valor;
    const textoObsequios = obsequios.length
      ? obsequios
          .map((item) => {
            const obsequio = obsequiosDisponibles.find(
              (disponible) => disponible.id === item.obsequioId,
            );
            return `- ${valorTexto(obsequio?.nombre, "Obsequio")} (Cantidad: ${valorTexto(
              item.cantidad,
              "1",
            )})`;
          })
          .join("\n")
      : "- Ninguno";

    return `ENTREGA REGISTRADA ${entrega.id || ""}
Vendedor ${valorTexto(usuarioResponsable.nombre)}
Agencia: ${valorTexto(usuarioResponsable.agenciaPrincipal?.nombre)}
Fecha: ${valorTexto(entrega.fecha)}
📍 Origen
- Origen : ${valorTexto(origen?.nombre)}
- Observación: ${valorTexto(entrega.observacion)}
Detalle:
- Dispositivo: ${valorTexto(dispositivoMarcaSeleccionado?.dispositivo?.nombre)}
- Marca: ${valorTexto(dispositivoMarcaSeleccionado?.marca?.nombre)}
- Modelo: ${valorTexto(modelo?.nombre)}
- Forma de Pago: ${valorTexto(formaPago?.nombre)}
- Precio Venta : $${valorTexto(detalle.precioVendedor, "0")}
- Cantidad: ${valorTexto(detalle.cantidad, "1")}
- Entrada : $${valorTexto(detalle.entrada, "0")}
- Alcance : $${valorTexto(detalle.alcance, "0")}
- Contrato: ${valorTexto(detalle.contrato)}
- Proceso completo: ${entrega.procesoCompleto ? "Sí" : "No"}
- Ubicación del cliente: ${valorTexto(detalle.ubicacion)}
- Ubicación del dispositivo: ${valorTexto(detalle.ubicacionDispositivo)}
- Observación del detalle: ${valorTexto(detalle.observacionDetalle)}
Obsequios:
${textoObsequios}`;
  };

  return (
    <div className="max-w-3xl mx-auto shadow-sm p-4 m-4 bg-white rounded-lg border border-orange-500">
      {usuarioInfo && !modoSupervisor && (
        <div className="mb-6 p-5 bg-gradient-to-r from-orange-50 to-white border border-orange-200 rounded-xl shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            {/* Columna izquierda */}
            <div>
              <p className="text-lg font-bold text-orange-500">
                {usuarioInfo.nombre}
              </p>
            </div>

            {/* Columna derecha */}
            <div className="md:text-right">
              <p className="text-sm font-medium ">Agencia</p>
              <p className="text-base font-semibold text-orange-500">
                {usuarioInfo.agenciaPrincipal?.nombre}
              </p>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <BusquedaClienteCedula
          cedula={cliente.cedula}
          variante="naranja"
          onCedulaChange={(cedula) =>
            setCliente((prev) => ({ ...prev, cedula }))
          }
          onClienteEncontrado={(datosCliente) => setCliente(datosCliente)}
          onClienteNuevo={(cedula) =>
            setCliente({
              cliente: "",
              cedula,
              telefono: "",
              correo: "",
              direccion: "",
            })
          }
        />

        <h4 className="font-bold">Datos del Cliente</h4>

        <div className="space-y-4">
          {/* Nombre del cliente */}
          <div>
            <label
              htmlFor="cliente"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Nombre Completo *
            </label>
            <input
              id="cliente"
              type="text"
              name="cliente"
              placeholder="Ej: Juan Pérez"
              value={cliente.cliente}
              onChange={handleClienteChange}
              required
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>

          {/* Cédula */}
          <div>
            <label
              htmlFor="cedula"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Cédula *
            </label>
            <input
              id="cedula"
              type="text"
              name="cedula"
              placeholder="Ej: 0102030405"
               maxLength={10}
              value={cliente.cedula}
              onChange={handleClienteChange}
              required
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>

          {/* Teléfono */}
          <div>
            <label
              htmlFor="telefono"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Teléfono
            </label>
            <input
              id="telefono"
              type="text"
              name="telefono"
              placeholder="Ej: 0991234567"
              value={cliente.telefono}
              onChange={handleClienteChange}
              required
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>
          {/* Correo */}
          <div>
            <label
              htmlFor="correo"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Correo Electronico
            </label>
            <input
              id="correo"
              type="text"
              name="correo"
              placeholder="Ej: soycreditek@gmail.com"
              value={cliente.correo}
              onChange={handleClienteChange}
              required
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>
          {/* Direccion */}
          <div>
            <label
              htmlFor="direccion"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Dirección
            </label>
            <input
              id="direccion"
              type="text"
              name="direccion"
              placeholder="Sangolqui, Parque Turismo"
              value={cliente.direccion}
              onChange={handleClienteChange}
              required
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>
        </div>

        <h4 className="font-bold">Datos de la Entrega</h4>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="fecha"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Fecha de la entrega *
            </label>
            <input
              id="fecha"
              type="date"
              name="fecha"
              value={entrega.fecha}
              onChange={handleEntregaChange}
              required
              className="w-full border border-gray-300 rounded px-3 py-2 focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>

          <div>
            <label
              htmlFor="origenId"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Origen *
            </label>
            <select
              id="origenId"
              name="origenId"
              value={entrega.origenId}
              onChange={(e) => {
                const id = Number(e.target.value);
                const origen = origenes.find((o) => o.id === id);

                setEntrega((prev) => ({ ...prev, origenId: id }));
                setOrigenSeleccionado(origen || null);
              }}
              required
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            >
              <option value="">Seleccionar origen</option>
              {origenes.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nombre}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="observacion"
              className="block text-sm font-medium text-gray-400 mb-1"
            >
              Observación
            </label>
            <textarea
              id="observacion"
              name="observacion"
              placeholder="Detalle adicional de la entrega"
              value={entrega.observacion}
              onChange={handleEntregaChange}
              rows={3}
              className="w-full border border-gray-300 p-2 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
            />
          </div>
        </div>

        <h4 className="font-bold">Producto</h4>

        <div className="grid grid-cols-1 gap-4">
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1">
                Dispositivo y Marca *
              </label>
              <select
                name="dispositivoMarcaId"
                value={detalle.dispositivoMarcaId}
                onChange={(e) => {
                  const value = e.target.value; // STRING

                  // Guardar el ID (string)
                  setDetalle((prev) => ({
                    ...prev,
                    dispositivoMarcaId: value,
                    modeloId: "", // reset modelo
                  }));

                  // Buscar el objeto completo
                  const seleccionado = dispositivoMarcas.find(
                    (dm) => String(dm.id) === value,
                  );

                  setDispositivoMarcaSeleccionado(seleccionado || null);

                  // Cargar modelos si existe
                  if (seleccionado) {
                    axios
                      .get(`${API_URL}/dispositivoMarca/${seleccionado.id}`)
                      .then((res) => setModelos(res.data))
                      .catch(console.error);
                  } else {
                    setModelos([]);
                  }
                }}
                className="w-full p-2 border border-orange-500 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                required
              >
                <option value="">Selecciona Dispositivo y Marca</option>
                {dispositivoMarcas.map((dm) => (
                  <option key={dm.id} value={dm.id}>
                    {dm.dispositivo?.nombre} - {dm.marca?.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1">
                Modelo *
              </label>

              <select
                name="modeloId"
                value={detalle.modeloId}
                onChange={(e) => {
                  const value = Number(e.target.value);

                  setDetalle((prev) => ({
                    ...prev,
                    modeloId: value,
                  }));

                  setModeloSeleccionado(
                    modelos.find((m) => m.id === value) || null,
                  );
                }}
                className="w-full p-2 border border-orange-500 rounded"
                required
                disabled={!detalle.dispositivoMarcaId}
              >
                <option value="">Selecciona Modelo</option>
                {modelos.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-400 mb-1">
                Forma de Pago *
              </label>
              <select
                name="formaPagoId"
                value={detalle.formaPagoId}
                onChange={(e) => {
                  const value = e.target.value;

                  if (!value) {
                    setDetalle((prev) => ({ ...prev, formaPagoId: "" }));
                    setFormaPagoSeleccionada(null);
                    return;
                  }

                  const id = Number(value);
                  const forma = formasPago.find((f) => f.id === id);

                  setDetalle((prev) => ({ ...prev, formaPagoId: id }));
                  setFormaPagoSeleccionada(forma || null);
                }}
                className="w-full p-2 border border-orange-500 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                required
              >
                <option value="">Selecciona Forma de Pago</option>
                {formasPago.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {fp.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3">
              <div className="hidden">
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Cantidad *
                </label>
                <input
                  type="number"
                  name="cantidad"
                  placeholder="Cantidad"
                  min="1"
                  value={detalle.cantidad}
                  onChange={handleChange}
                  step="1"
                  className="w-full p-2 border border-orange-500 bg-gray-50 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                  readOnly
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Precio *
                </label>

                <input
                  type="text"
                  name="precioVendedor"
                  placeholder="Ej: 10.50"
                  value={detalle.precioVendedor}
                  onChange={(e) => {
                    let value = e.target.value.replace(",", ".");

                    // Regex: números + punto opcional + 2 decimales
                    const regex = /^\d*\.?\d{0,2}$/;

                    if (regex.test(value)) {
                      setDetalle((prev) => ({
                        ...prev,
                        precioVendedor: value,
                      }));
                    }
                  }}
                  required
                  className="w-full p-2 border border-orange-500 rounded focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Entrada
                </label>
                <input
                  type="text"
                  name="entrada"
                  placeholder="Ej: 50.00"
                  value={detalle.entrada}
                  onChange={(e) => {
                    let value = e.target.value.replace(",", ".");

                    // Permite números con hasta 2 decimales
                    const regex = /^\d*\.?\d{0,2}$/;

                    if (regex.test(value)) {
                      setDetalle((prev) => ({
                        ...prev,
                        entrada: value,
                      }));
                    }
                  }}
                  className="w-full p-2 border border-orange-500 rounded
             focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-400 mb-1">
                  Alcance
                </label>

                <input
                  type="text"
                  name="alcance"
                  placeholder="Ej: 10.50"
                  value={detalle.alcance}
                  onChange={(e) => {
                    let value = e.target.value.replace(",", ".");

                    // números + punto opcional + hasta 2 decimales
                    const regex = /^\d*\.?\d{0,2}$/;

                    if (regex.test(value)) {
                      setDetalle((prev) => ({
                        ...prev,
                        alcance: value,
                      }));
                    }
                  }}
                  className="w-full p-2 border border-orange-500 rounded
             focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="">
          <label className="block text-sm font-medium text-gray-400 mb-1">
            Contrato
          </label>
          <input
            type="number"
            name="contrato"
            placeholder="Número de contrato"
            value={detalle.contrato}
            onChange={handleChange}
            className="w-full p-2 border border-orange-500 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Ubicación del Cliente
          </label>
          <input
            type="text"
            name="ubicacion"
            placeholder="Pegar la url"
            value={detalle.ubicacion}
            onChange={handleChange}
            className="w-full p-2 border border-orange-500 rounded"
          />
        </div>

        {/* Ubicación del dispositivo */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Ubicación exacta del dispositivo
          </label>
          <input
            type="text"
            name="ubicacionDispositivo"
            placeholder="Ej: Oficinas Creditek"
            value={detalle.ubicacionDispositivo}
            onChange={handleChange}
            className="w-full p-2 border border-orange-500 rounded"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-400 mb-1">
            Observación
          </label>
          <textarea
            name="observacionDetalle"
            placeholder="El cliente va a cancelar la entrada en dos pagos bajo mi responsabilidad..."
            value={detalle.observacionDetalle}
            onChange={handleChange}
            rows={3}
            className="w-full p-2 border border-orange-500 rounded focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
          />
        </div>

        <div className="rounded-lg border border-orange-300 bg-orange-50 p-4">
          <label
            htmlFor="procesoCompleto"
            className="flex cursor-pointer items-start gap-3"
          >
            <input
              id="procesoCompleto"
              type="checkbox"
              checked={procesoCompleto}
              onChange={handleProcesoCompletoChange}
              className="mt-1 h-4 w-4 rounded border-orange-400 text-orange-600 focus:ring-orange-500"
            />
            <span>
              <span className="block font-semibold text-orange-700">
                Proceso completo
              </span>
              <span className="block text-sm text-gray-600">
                Activa esta opción cuando no sea necesario registrar la llamada ni subir su foto.
              </span>
            </span>
          </label>
        </div>

        {!procesoCompleto && (
          <div className="bg-white p-4 rounded shadow border border-orange-500">
          {/* FECHA Y HORA */}
          <h2 className="text-lg font-semibold text-orange-600 mb-2">
            Fecha y hora de la llamada
          </h2>

          <input
            type="datetime-local"
            name="FechaHoraLlamada" // 👈 CLAVE
            value={entrega.FechaHoraLlamada}
            onChange={handleEntregaChange}
            required
            className="w-full mb-6 p-2 border rounded"
          />

          <h2 className="text-lg font-semibold text-orange-600 mb-4">
            Toma o selecciona una foto
          </h2>

          {preview ? (
            <img
              src={preview}
              alt="preview"
              className="w-full rounded-lg mb-4 border"
            />
          ) : (
            <div className="w-full h-64 bg-gray-100 rounded-lg flex flex-col justify-center items-center text-gray-400 border border-dashed border-gray-400 text-center px-4">
              <p className="font-medium">Pega una imagen aquí</p>
              <p className="text-sm mt-1">(Ctrl + V)</p>
            </div>
          )}

          {/* INPUT DE FOTO */}
          <label className="block mt-4">
            <span className="text-orange-600 font-semibold">Elegir foto:</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFoto}
              className="block mt-2"
            />
            </label>
          </div>
        )}

        <h4 className="font-bold text-gray-800 mb-3 flex items-center gap-2">
          🎁 Obsequios
        </h4>

        <div className="space-y-3">
          {obsequiosDisponibles.map((o) => {
            const obsSeleccionado = obsequios.find(
              (obs) => obs.obsequioId === o.id,
            );

            const toggleSeleccion = () => {
              setObsequios((prev) => {
                if (obsSeleccionado) {
                  return prev.filter((obs) => obs.obsequioId !== o.id);
                } else {
                  return [...prev, { obsequioId: o.id, cantidad: 1 }];
                }
              });
            };

            return (
              <div
                key={o.id}
                onClick={toggleSeleccion}
                className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer select-none transition
          ${
            obsSeleccionado
              ? "border-orange-500 bg-orange-50"
              : "border-gray-200 bg-white hover:border-orange-300"
          }`}
              >
                {/* CHECKBOX */}
                <input
                  type="checkbox"
                  checked={!!obsSeleccionado}
                  onChange={() => {}}
                  onClick={(e) => e.stopPropagation()}
                  className="h-5 w-5 accent-orange-600 cursor-pointer"
                />

                {/* TEXTO CLICKEABLE */}
                <span className="flex-1 text-sm font-medium text-gray-400">
                  {o.nombre}
                </span>

                {/* CANTIDAD */}
                {obsSeleccionado && (
                  <input
                    type="number"
                    min="1"
                    value={obsSeleccionado.cantidad}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const cantidad = parseInt(e.target.value) || 1;
                      setObsequios((prev) =>
                        prev.map((obs) =>
                          obs.obsequioId === o.id ? { ...obs, cantidad } : obs,
                        ),
                      );
                    }}
                    className="w-20 px-2 py-1 text-sm text-center rounded-lg border border-orange-400 focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                  />
                )}
              </div>
            );
          })}
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-orange-600 text-white py-2 rounded"
        >
          {loading ? "Guardando..." : "Guardar Entrega"}
        </button>
      </form>
    </div>
  );
};

export default CrearEntregaCompleta;

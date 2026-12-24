/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2, Upload, UserRound } from "lucide-react";
import imageCompression from "browser-image-compression";
import Swal from "sweetalert2";
import api from "../api/client";
import Sidebar from "../components/Sidebar";

const contactoVacio = () => ({ nombres: "", parentesco: "", otroParentesco: "", telefono: "" });
const inicial = {
  nombresCompletos: "", cedula: "", fechaNacimiento: "", nacionalidad: "",
  estadoCivil: "", celular: "", email: "", provincia: "", canton: "",
  parroquia: "", barrioSector: "", ubicacionGoogleMaps: "", direccionDomicilio: "",
  referenciasDomicilio: "", tiempoTraslado: "", contactosEmergencia: [contactoVacio(), contactoVacio()],
  empresa: "", cargo: "", tiempoLaborado: "", jefeArea: "", declaracionAutorizada: "",
  documentosEntregados: { copiaCedula: false, hojaVida: false, certificadosLaborales: false, referencias: false, otros: false },
};

const mayuscula = (value) => String(value ?? "").toLocaleUpperCase("es-EC");
const esAdmin = (rol) => ["admin", "administrador"].includes(String(rol || "").toLowerCase());

function Campo({ label, name, value, onChange, type = "text", ...props }) {
  return <label className="block"><span className="mb-1 block text-xs font-bold uppercase text-slate-600">{label} *</span><input required name={name} type={type} value={value} onChange={onChange} className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 uppercase outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" {...props} /></label>;
}

function Seccion({ numero, titulo, descripcion, children }) {
  return <section className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm"><div className="mb-4 flex gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 font-black text-white">{numero}</span><div><h2 className="font-black uppercase text-emerald-950">{titulo}</h2><p className="mt-1 text-sm text-slate-600">{descripcion}</p></div></div>{children}</section>;
}

function Formulario({ auth }) {
  const userId = auth.usuario?.id;
  const draftKey = `mi_usuario_borrador_${userId}`;
  const imageKey = `mi_usuario_croquis_${userId}`;
  const [form, setForm] = useState(() => {
    try {
      const borrador = JSON.parse(localStorage.getItem(draftKey) || "null");
      return borrador
        ? {
            ...inicial,
            ...borrador,
            documentosEntregados: {
              ...inicial.documentosEntregados,
              ...borrador.documentosEntregados,
            },
          }
        : inicial;
    } catch {
      return inicial;
    }
  });
  const [foto, setFoto] = useState(null);
  const [preview, setPreview] = useState(() => localStorage.getItem(imageKey) || "");
  const [fotoGuardada, setFotoGuardada] = useState("");
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let activo = true;
    api.get("/api/mi-usuario").then(({ data }) => {
      if (!activo) return;
      const borrador = JSON.parse(localStorage.getItem(draftKey) || "null");
      const ficha = data.ficha?.datos || {};
      const base = { ...inicial, ...ficha, contactosEmergencia: ficha.contactosEmergencia?.length >= 2 ? ficha.contactosEmergencia : inicial.contactosEmergencia, documentosEntregados: { ...inicial.documentosEntregados, ...ficha.documentosEntregados } };
      const precarga = {
        nombresCompletos: data.usuario?.nombre || "", cedula: data.usuario?.cedula || "",
        email: data.usuario?.email || "", celular: data.usuario?.telefono || "",
        direccionDomicilio: data.usuario?.direccion || "",
      };
      const formularioPrecargado = { ...base };
      Object.entries(precarga).forEach(([campo, valor]) => {
        if (valor && !formularioPrecargado[campo]) formularioPrecargado[campo] = valor;
      });
      setForm(borrador ? { ...base, ...borrador } : formularioPrecargado);
      setFotoGuardada(data.ficha?.fotoCroquis || "");
      const imagenBorrador = localStorage.getItem(imageKey);
      if (imagenBorrador) setPreview(imagenBorrador);
    }).catch(() => {
      if (!localStorage.getItem(draftKey)) {
        Swal.fire("Sin conexión", "No se pudo consultar la ficha. Puedes completar un borrador y guardarlo cuando vuelva la conexión.", "warning");
      }
    }).finally(() => activo && setCargando(false));
    return () => { activo = false; };
  }, [draftKey, imageKey]);

  useEffect(() => {
    if (!cargando) localStorage.setItem(draftKey, JSON.stringify(form));
  }, [cargando, draftKey, form]);

  const cambiar = (event) => {
    const { name, value } = event.target;
    const conservar = ["email", "ubicacionGoogleMaps", "fechaNacimiento"].includes(name);
    setForm((actual) => ({ ...actual, [name]: conservar ? value : mayuscula(value) }));
  };
  const cambiarContacto = (index, campo, value) => setForm((actual) => ({ ...actual, contactosEmergencia: actual.contactosEmergencia.map((contacto, posicion) => posicion === index ? { ...contacto, [campo]: campo === "telefono" ? value.replace(/\D/g, "") : mayuscula(value) } : contacto) }));

  const seleccionarFoto = async (event) => {
    const archivo = event.target.files?.[0];
    if (!archivo) return;
    try {
      const comprimida = await imageCompression(archivo, { maxSizeMB: 0.7, maxWidthOrHeight: 1600, useWebWorker: true, fileType: "image/jpeg" });
      setFoto(comprimida);
      const reader = new FileReader();
      reader.onload = () => { setPreview(reader.result); try { localStorage.setItem(imageKey, reader.result); } catch { /* El formulario textual permanece respaldado. */ } };
      reader.readAsDataURL(comprimida);
    } catch { Swal.fire("Imagen no válida", "No se pudo comprimir la fotografía.", "error"); }
  };

  const guardar = async (event) => {
    event.preventDefault();
    if (form.contactosEmergencia.length < 2) return;
    if (!foto && !fotoGuardada) return Swal.fire("Croquis requerido", "Adjunta la foto del croquis.", "warning");
    setGuardando(true);
    try {
      const data = new FormData();
      data.append("datos", JSON.stringify(form));
      if (foto) data.append("fotoCroquis", foto, "croquis.jpg");
      const respuesta = await api.put("/api/mi-usuario", data);
      localStorage.removeItem(draftKey); localStorage.removeItem(imageKey);
      setFotoGuardada(respuesta.data.ficha?.fotoCroquis || fotoGuardada); setFoto(null);
      await Swal.fire("Ficha guardada", "La información se guardó correctamente.", "success");
    } catch (error) { Swal.fire("No se pudo guardar", error.response?.data?.message || "Revisa los campos obligatorios.", "error"); }
    finally { setGuardando(false); }
  };

  const documentoOpciones = useMemo(() => [
    ["copiaCedula", "COPIA DE CÉDULA"], ["hojaVida", "HOJA DE VIDA"],
    ["certificadosLaborales", "CERTIFICADOS LABORALES"], ["referencias", "REFERENCIAS"], ["otros", "OTROS"],
  ], []);

  if (cargando) return <div className="p-8 text-center">CARGANDO FICHA...</div>;
  return <main className="min-w-0 flex-1 bg-slate-50 p-4 sm:p-7"><form onSubmit={guardar} className="mx-auto max-w-6xl space-y-5 uppercase"><header className="rounded-3xl bg-gradient-to-r from-emerald-700 to-teal-600 p-6 text-white"><div className="flex items-center gap-3"><UserRound size={30}/><div><h1 className="text-2xl font-black">MI USUARIO · FICHA DE INGRESO</h1><p className="mt-1 text-sm text-emerald-50">FORMULARIO DE REGISTRO DE INFORMACIÓN PARA EL INGRESO DE NUEVOS COLABORADORES DE CREDITEK. COMPLETE LOS CAMPOS CON INFORMACIÓN VERÍDICA Y ACTUALIZADA.</p></div></div></header>
    <Seccion numero="1" titulo="Información personal y de contacto" descripcion="Complete todos los campos con información personal y datos de contacto claros, verídicos y actualizados."><div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"><Campo label="Nombres y apellidos completos" name="nombresCompletos" value={form.nombresCompletos} onChange={cambiar}/><Campo label="Número de cédula" name="cedula" value={form.cedula} onChange={cambiar} inputMode="numeric" pattern="\d{10}" maxLength={10}/><Campo label="Fecha de nacimiento" name="fechaNacimiento" value={form.fechaNacimiento} onChange={cambiar} type="date"/><label><span className="mb-1 block text-xs font-bold text-slate-600">NACIONALIDAD *</span><select required name="nacionalidad" value={form.nacionalidad} onChange={cambiar} className="w-full rounded-xl border p-2.5"><option value="">SELECCIONE</option><option>ECUATORIANA</option><option>EXTRANJERO</option></select></label><label><span className="mb-1 block text-xs font-bold text-slate-600">ESTADO CIVIL *</span><select required name="estadoCivil" value={form.estadoCivil} onChange={cambiar} className="w-full rounded-xl border p-2.5"><option value="">SELECCIONE</option>{["SOLTERO", "CASADO", "DIVORCIADO", "VIUDO", "UNIÓN DE HECHO"].map((v)=><option key={v}>{v}</option>)}</select></label><Campo label="Número de celular" name="celular" value={form.celular} onChange={(e)=>{e.target.value=e.target.value.replace(/\D/g,"");cambiar(e);}} inputMode="numeric"/><Campo label="Correo electrónico" name="email" value={form.email} onChange={cambiar} type="email"/></div></Seccion>
    <Seccion numero="2" titulo="Domicilio actual" descripcion="Registre el domicilio actual, ubicación, referencias, tiempo de traslado y fotografía del croquis. Respete los formatos solicitados."><div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"><Campo label="Provincia" name="provincia" value={form.provincia} onChange={cambiar}/><Campo label="Cantón" name="canton" value={form.canton} onChange={cambiar}/><Campo label="Parroquia" name="parroquia" value={form.parroquia} onChange={cambiar}/><Campo label="Barrio o sector" name="barrioSector" value={form.barrioSector} onChange={cambiar}/><Campo label="Enlace Google Maps" name="ubicacionGoogleMaps" value={form.ubicacionGoogleMaps} onChange={cambiar} type="url"/><Campo label="Dirección exacta" name="direccionDomicilio" value={form.direccionDomicilio} onChange={cambiar}/><Campo label="Referencias para llegar" name="referenciasDomicilio" value={form.referenciasDomicilio} onChange={cambiar}/><Campo label="Tiempo aproximado de traslado" name="tiempoTraslado" value={form.tiempoTraslado} onChange={cambiar}/><label className="rounded-xl border border-dashed border-emerald-400 p-3"><span className="mb-2 flex items-center gap-2 text-xs font-bold"><Upload size={16}/> FOTO DEL CROQUIS *</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={seleccionarFoto}/>{preview && <img src={preview} alt="Croquis" className="mt-2 h-24 w-full rounded-lg object-cover"/>}{!preview && fotoGuardada && <p className="text-xs text-emerald-700">CROQUIS GUARDADO</p>}</label></div></Seccion>
    <Seccion numero="3" titulo="Contactos de emergencia" descripcion="Registre al menos dos personas que puedan ser contactadas oportunamente ante cualquier eventualidad."><div className="space-y-3">{form.contactosEmergencia.map((contacto,index)=><div key={index} className="grid gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-[1.4fr_1fr_1fr_auto]"><Campo label={`Nombres y apellidos ${index+1}`} value={contacto.nombres} onChange={(e)=>cambiarContacto(index,"nombres",e.target.value)}/><label><span className="mb-1 block text-xs font-bold text-slate-600">PARENTESCO *</span><select required value={contacto.parentesco} onChange={(e)=>cambiarContacto(index,"parentesco",e.target.value)} className="w-full rounded-xl border p-2.5"><option value="">SELECCIONE</option>{["PAREJA","MADRE","PADRE","HERMANO","HIJO","ABUELI(A)","TI(A)","OTRO"].map(v=><option key={v}>{v}</option>)}</select>{contacto.parentesco==="OTRO"&&<input required value={contacto.otroParentesco} onChange={(e)=>cambiarContacto(index,"otroParentesco",e.target.value)} placeholder="ESPECIFIQUE" className="mt-2 w-full rounded-xl border p-2"/>}</label><Campo label="Teléfono de contacto" value={contacto.telefono} onChange={(e)=>cambiarContacto(index,"telefono",e.target.value)} inputMode="numeric"/>{form.contactosEmergencia.length>2&&<button type="button" onClick={()=>setForm(a=>({...a,contactosEmergencia:a.contactosEmergencia.filter((_,i)=>i!==index)}))} className="self-end rounded-xl p-3 text-red-600"><Trash2 size={18}/></button>}</div>)}<button type="button" onClick={()=>setForm(a=>({...a,contactosEmergencia:[...a.contactosEmergencia,contactoVacio()]}))} className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2 font-bold text-emerald-700"><Plus size={17}/> AGREGAR CONTACTO</button></div></Seccion>
    <Seccion numero="4" titulo="Información laboral" descripcion="Proporcione información completa y actualizada sobre su experiencia y relación laboral."><div className="grid gap-4 md:grid-cols-2"><Campo label="Empresa" name="empresa" value={form.empresa} onChange={cambiar}/><Campo label="Cargo" name="cargo" value={form.cargo} onChange={cambiar}/><label><span className="mb-1 block text-xs font-bold text-slate-600">TIEMPO LABORADO *</span><select required name="tiempoLaborado" value={form.tiempoLaborado} onChange={cambiar} className="w-full rounded-xl border p-2.5"><option value="">SELECCIONE</option><option>1-3 MESES</option><option>3 MESES A 1 AÑO</option><option>+ DE 1 AÑO</option></select></label><Campo label="Jefe del área" name="jefeArea" value={form.jefeArea} onChange={cambiar}/></div></Seccion>
    <Seccion numero="5" titulo="Documentación y declaración" descripcion="Confirme la veracidad de la información y registre los documentos entregados para completar su ingreso."><label><span className="mb-1 block text-xs font-bold text-slate-600">DECLARO QUE LA INFORMACIÓN ES VERDADERA Y AUTORIZO SU TRATAMIENTO PARA FINES LABORALES *</span><select required name="declaracionAutorizada" value={form.declaracionAutorizada} onChange={cambiar} className="w-full rounded-xl border p-2.5"><option value="">SELECCIONE</option><option>SI</option><option>NO</option></select></label><div className="mt-4"><p className="mb-2 text-xs font-bold text-slate-600">DOCUMENTOS ENTREGADOS</p><div className="flex flex-wrap gap-3">{documentoOpciones.map(([key,label])=><label key={key} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2"><input type="checkbox" checked={form.documentosEntregados[key]} onChange={(e)=>setForm(a=>({...a,documentosEntregados:{...a.documentosEntregados,[key]:e.target.checked}}))}/>{label}</label>)}</div></div><article className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-slate-700"><h3 className="font-black text-emerald-900">CREDITEK · BIENVENIDA Y ENTREGA DE DOCUMENTACIÓN PARA INGRESO</h3><p className="mt-2">¡TE DAMOS LA BIENVENIDA A NUESTRO EQUIPO! PARA COMPLETAR TU PROCESO DE INGRESO DEBES ENTREGAR: COPIA DE CÉDULA Y PAPELETA DE VOTACIÓN; DOCUMENTOS DEL CÓNYUGE E HIJOS CUANDO APLIQUE; CERTIFICADOS LABORALES; DOS CERTIFICADOS DE HONORABILIDAD Y DOS FOTOGRAFÍAS TAMAÑO CARNET.</p><p className="mt-2"><strong>FICHA DE INGRESO:</strong> ES OBLIGATORIO COMPLETAR ESTE FORMULARIO CON INFORMACIÓN VERÍDICA, ACTUALIZADA Y COMPLETA.</p><p className="mt-2"><strong>PLAZO:</strong> CINCO (5) DÍAS LABORABLES DESDE LA NOTIFICACIÓN DE INGRESO.</p><p className="mt-2"><strong>CONFIDENCIALIDAD:</strong> LA INFORMACIÓN SERÁ UTILIZADA EXCLUSIVAMENTE PARA FINES ADMINISTRATIVOS, LABORALES Y DE GESTIÓN INTERNA, CONFORME A LA NORMATIVA DE PROTECCIÓN DE DATOS PERSONALES.</p><p className="mt-3 font-bold">¡TE DESEAMOS MUCHOS ÉXITOS EN ESTA NUEVA ETAPA PROFESIONAL! · DEPARTAMENTO DE TALENTO HUMANO · CREDITEK</p></article></Seccion>
    <div className="sticky bottom-4 flex justify-end"><button disabled={guardando} className="flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 font-black text-white shadow-lg hover:bg-emerald-700 disabled:opacity-60"><Save size={19}/>{guardando?"GUARDANDO...":"GUARDAR"}</button></div>
  </form></main>;
}

export default function MiUsuario({ auth }) {
  const contenido = <Formulario auth={auth}/>;
  return esAdmin(auth.rol) ? <div className="flex min-h-screen w-full"><Sidebar auth={auth}/>{contenido}</div> : contenido;
}

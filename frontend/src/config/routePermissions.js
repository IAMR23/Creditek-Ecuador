export const SIDEBAR_SECTION_PERMISSIONS = [
  {
    permission: "Gerencia",
    descripcion: "Acceso a la seccion Gerencia del sidebar",
  },
  {
    permission: "Supervisores",
    descripcion: "Acceso a la seccion Supervisores del sidebar",
  },
  {
    permission: "Jefes Comerciales",
    descripcion: "Acceso a la seccion Jefes comerciales del sidebar",
  },
  {
    permission: "Marketing",
    descripcion: "Acceso a la seccion Marketing del sidebar",
  },
  {
    permission: "Logistica",
    descripcion: "Acceso a la seccion Logistica del sidebar",
  },
  {
    permission: "Contabilidad",
    descripcion: "Acceso a la seccion Contabilidad del sidebar",
  },
  {
    permission: "Auditoria",
    descripcion: "Acceso a la seccion Auditoria del sidebar",
  },
  {
    permission: "Desarrollo Organizacional",
    descripcion: "Acceso a la seccion Desarrollo Organizacional del sidebar",
  },
  {
    permission: "Sistemas",
    descripcion: "Acceso a la seccion Sistemas del sidebar",
  },
  {
    permission: "Administracion",
    descripcion: "Acceso a la seccion Administracion del sidebar",
  },
  {
    permission: "Catalogos",
    descripcion: "Acceso a la seccion Catalogos del sidebar",
  },
];

export const VENDEDOR_PERMISSION = "Vendedor";

export const ROUTE_PERMISSIONS = {
  "/dashboard": "Gerencia",
  "/supervisores": "Supervisores",
  "/supervisores/powerbi": "Supervisores",
  "/supervisores/reporte-gestiones": "Supervisores",
  "/supervisores/cargas": "Supervisores",
  "/powerbi": "Gerencia",
  "/ghl/oportunidades-matriz": "Gerencia",
  "/ghl/rendimiento-pautas": "Gerencia",
  "/ghl/reparto-oportunidades": "Sistemas",
  "/ghl/refresco-oportunidades": "Sistemas",
  "/ghl/disponibilidad-asesores": "Sistemas",
  "/ghl/horarios-flujo": "Sistemas",
  "/ghl/workflows-programados": "Sistemas",
  "/ghl/difusiones": "Sistemas",
  "/ghl/tiktok": "Sistemas",
  "/uphone/solicitudes": "Jefes Comerciales",
  "/metas-comerciales": "Gerencia",
  "/costo-venta-marketing": "Gerencia",
  "/costo-entrega-marketing": "Logistica",
  "/reporte-entregas": "Gerencia",
  "/revision-gestiones": "Gerencia",
  "/revision-gestiones-comercial": "Gerencia",
  "/bdd-ventas": "Gerencia",
  "/ventas-con-entrega": "Gerencia",
  "/gestion-tickets": "Gerencia",
  "/tickets-sistemas": "Gerencia",
  "/seguimiento-tickets": "Gerencia",
  "/conciliacion-facturas": "Gerencia",
  "/bonos": "Gerencia",
  "/secretarios-ejecutivos": "Gerencia",
  "/consejo-ejecutivo": "Gerencia",
  "/gerencia/facturas": "Gerencia",
  "/gerencia/facturas-fisicas": "Gerencia",
  "/gerencia/facturas-ia": "Gerencia",
  "/ver-planes-batalla": "Gerencia",
  "/tasks": "Gerencia",
  "/ventas-completas": "Gerencia",

  "/copa-creditek": "Marketing",
  "/goleadores": "Marketing",
  "/marketing/pautas": "Marketing",

  "/logistica-panel": "Logistica",
  "/logistica-panel/combustible": "Logistica",
  "/logistica-panel/facturas": "Logistica",
  "/logistica/gasto-combustible": "Logistica",
  "/entregas": "Logistica",
  "/entrega-logistica": "Logistica",
  "/entregas-pendientes": "Logistica",
  "/entregas-repartidores-tabla": "Logistica",
  "/mis-entregas-pendientes": "Logistica",
  "/mis-entregas-realizadas": "Logistica",
  "/logistica/stock-contifico": "Logistica",
  "/logistica/ingreso-productos": "Logistica",

  "/revisar-cajas": "Contabilidad",
  "/revisar-cajas2": "Contabilidad",
  "/nomina": "Contabilidad",
  "/contabilidad/roles-pago": "Contabilidad",
  "/contabilidad/comisiones": "Contabilidad",
  "/contabilidad/metas-minimas-multas": "Contabilidad",
  "/contabilidad/meta-minima-sin-multa": "Contabilidad",
  "/contabilidad/pagos-comisiones": "Contabilidad",
  "/contabilidad/descuentos-decimos": "Contabilidad",
  "/contabilidad/egresos-creditek": "Contabilidad",
  "/contabilidad/roles-creditek-nomina": "Contabilidad",
  "/contabilidad/rol-descuentos-creditek": "Contabilidad",
  "/contabilidad/roles-pago-juniors": "Contabilidad",
  "/contabilidad/roles-creditek-resumen": "Contabilidad",
  "/contabilidad/sanciones-configuracion": "Administracion",
  "/contabilidad/sanciones-ventas": "Administracion",
  "/contabilidad/extraccion-reportes-caja": "Contabilidad",
  "/contabilidad/control-financiero": "Contabilidad",
  "/contabilidad/ventas": "Contabilidad",

  "/entregas-auditoria": "Auditoria",
  "/ventas-auditoria": "Auditoria",
  "/buscar-venta-auditoria": "Auditoria",
  "/lista-precios": "Catalogos",

  "/postulaciones": "Desarrollo Organizacional",
  "/desarrollo-organizacional/control-caja": "Desarrollo Organizacional",

  "/sistemas/tareas": "Sistemas",
  "/sistemas/tickets": "Sistemas",
  "/sistemas/capacitacion": "Sistemas",
  "/sistemas/mapa-comercial": "Sistemas",
  "/sistemas/inventarios": "Sistemas",
  "/sistemas/personas": "Sistemas",
  "/sistemas/reportes-caja-agencias": "Sistemas",
  "/sistemas/usuarios-uphone": "Sistemas",

  "/usuarios": "Administracion",
  "/rol": "Administracion",
  "/agencias": "Administracion",
  "/usuarios-agencias": "Administracion",
  "/permisos": "Administracion",
  "/asignar-permisos": "Administracion",
  "/recuperar-permisos": "Administracion",
  "/recuperar-permisos/catalogo": "Administracion",
  "/seleccionar-modo": "Administracion",

  "/marcas": "Catalogos",
  "/modelos": "Catalogos",
  "/dispositivos": "Catalogos",
  "/dispositivosMarcas": "Catalogos",
  "/costoHistorico": "Catalogos",
  "/formas-pago": "Catalogos",
  "/origen": "Catalogos",
  "/obsequios": "Catalogos",
  "/estado-entrega": "Catalogos",

  "/vendedor-panel": VENDEDOR_PERMISSION,
  "/vendedor/stock-por-agencias": VENDEDOR_PERMISSION,
  "/vendedor/tiktok": VENDEDOR_PERMISSION,
  "/vendedor/gastos": VENDEDOR_PERMISSION,
  "/vendedor/contrato": VENDEDOR_PERMISSION,
  "/capacitacion": VENDEDOR_PERMISSION,
  "/mis-ventas": VENDEDOR_PERMISSION,
  "/registrar-clientes-venta": VENDEDOR_PERMISSION,
  "/crear-venta": VENDEDOR_PERMISSION,
  "/ventacompleta": VENDEDOR_PERMISSION,
  "/crear-gestion-comercial": VENDEDOR_PERMISSION,
  "/mis-gestiones-comerciales": VENDEDOR_PERMISSION,
  "/registrar-clientes-entrega": VENDEDOR_PERMISSION,
  "/crear-entrega": VENDEDOR_PERMISSION,
  "/crear-entrega-completa": VENDEDOR_PERMISSION,
  "/mis-entregas": VENDEDOR_PERMISSION,
  "/crear-traslado": VENDEDOR_PERMISSION,
  "/mis-traslados": VENDEDOR_PERMISSION,
  "/gestion": VENDEDOR_PERMISSION,
  "/planes-batalla": VENDEDOR_PERMISSION,
  "/mis-planes-batalla": VENDEDOR_PERMISSION,
  "/mis-gestiones": VENDEDOR_PERMISSION,
  "/caja": VENDEDOR_PERMISSION,
  "/mis-cierres-caja": VENDEDOR_PERMISSION,
};

export const SYSTEM_ROUTES = SIDEBAR_SECTION_PERMISSIONS;

// El permiso de sección no sustituye el rol requerido por estas pantallas.
export const ROUTE_ALLOWED_ROLES = {
  "/desarrollo-organizacional/control-caja": ["admin", "administrador"],
  "/logistica-panel": ["repartidor"],
  "/logistica-panel/combustible": ["repartidor"],
  "/logistica-panel/facturas": ["repartidor"],
  "/logistica/gasto-combustible": ["admin", "administrador"],
};

export const ROUTE_REDIRECT_ORDER = [
  "/dashboard",
  "/supervisores",
  "/vendedor-panel",
  "/logistica/gasto-combustible",
  "/logistica-panel",
  "/metas-comerciales",
  "/marketing/pautas",
  "/entregas-pendientes",
  "/ventas-auditoria",
  "/revisar-cajas",
  "/postulaciones",
  "/sistemas/tareas",
  "/sistemas/mapa-comercial",
  "/usuarios",
  "/marcas",
];

export const normalizeRole = (rol) => String(rol || "").trim().toLowerCase();

const normalizePermissionName = (permiso) =>
  String(permiso || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

export const normalizePermissions = (permisos = []) =>
  Array.isArray(permisos)
    ? permisos.map((permiso) => String(permiso).trim()).filter(Boolean)
    : [];

export const hasRouteAccess = ({ rol, permisos = [], path, permission }) => {
  const rolNormalizado = normalizeRole(rol);
  const rolesPermitidos = ROUTE_ALLOWED_ROLES[path];
  if (rolesPermitidos && !rolesPermitidos.includes(rolNormalizado)) return false;
  const permisoRequerido = permission || ROUTE_PERMISSIONS[path];
  const permisosRequeridos = Array.isArray(permisoRequerido)
    ? permisoRequerido
    : permisoRequerido
      ? [permisoRequerido]
      : [];
  const permisosRequeridosNormalizados = permisosRequeridos.map(normalizePermissionName);

  if (rolNormalizado === "vendedor" && permisosRequeridos.includes(VENDEDOR_PERMISSION)) {
    return true;
  }

  if (!permisosRequeridos.length) return true;

  const permisosNormalizados = normalizePermissions(permisos).map(normalizePermissionName);
  return permisosRequeridosNormalizados.some((permiso) =>
    permisosNormalizados.includes(permiso),
  );
};

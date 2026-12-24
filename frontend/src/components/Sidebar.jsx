/* eslint-disable react/prop-types */
import { useState, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ChevronDown,
  Menu,
  Users,
  Building2,
  UserPlus,
  PackageCheck,
  Boxes,
  ClipboardList,
  CreditCard,
  Tag,
  BarChart3,
  Layers,
  Factory,
  DollarSign,
  Gift,
  ShieldCheck,
  LucideTicketPercent,
  MonitorCog,
  Table2,
  FileCheck2,
  MapPinned,
  FileSpreadsheet,
  Megaphone,
  UsersRound,
  WalletCards,
  Settings2,
  RefreshCcw,
  Link2,
  TicketCheck,
  GraduationCap,
  Clock3,
  CalendarClock,
  Send,
  Fuel,
  ReceiptText,
  ShoppingCart,
  Search,
} from "lucide-react";
import { MdSecurity } from "react-icons/md";
import {
  hasRouteAccess,
  normalizeRole,
  ROUTE_PERMISSIONS,
} from "../config/routePermissions";
import { getDefaultRoute } from "../utils/getDefaultRoute";

export default function Sidebar({ auth }) {
  const location = useLocation();

  // Desktop
  const [collapsed] = useState(false);

  // Mobile drawer
  const [mobileOpen, setMobileOpen] = useState(false);

  // Acordeones
  const [open, setOpen] = useState({
    comercial: true,
    jefesComerciales: location.pathname.startsWith("/uphone/"),
    ghl: location.pathname.startsWith("/ghl/"),
    Marketing: false,
    logistica:
      location.pathname.startsWith("/logistica/") ||
      location.pathname.startsWith("/entregas"),
    contabilidad:
      location.pathname === "/contabilidad/pagos-comisiones" ||
      location.pathname === "/contabilidad/descuentos-decimos" ||
      location.pathname === "/contabilidad/egresos-creditek" ||
      location.pathname === "/contabilidad/roles-creditek-nomina" ||
      location.pathname === "/contabilidad/rol-descuentos-creditek" ||
      location.pathname === "/contabilidad/roles-pago-juniors" ||
      location.pathname === "/contabilidad/roles-creditek-resumen",
    Auditoria: false,
    DesarrolloOrganizacional: true,
    Sistemas:
      location.pathname.startsWith("/sistemas/") ||
      location.pathname.startsWith("/ghl/"),
    supervisores: location.pathname.startsWith("/supervisores"),
    admin: false,
    catalogos: false,
    rolesCreditek:
      location.pathname === "/contabilidad/pagos-comisiones" ||
      location.pathname === "/contabilidad/descuentos-decimos" ||
      location.pathname === "/contabilidad/egresos-creditek" ||
      location.pathname === "/contabilidad/roles-creditek-nomina" ||
      location.pathname === "/contabilidad/rol-descuentos-creditek" ||
      location.pathname === "/contabilidad/roles-pago-juniors" ||
      location.pathname === "/contabilidad/roles-creditek-resumen",
  });

  const toggleSection = (key) => {
    setOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const closeMobileSidebar = () => setMobileOpen(false);

  const sections = useMemo(
    () => ({
      comercial: {
        title: "Gerencia",
        permission: "Gerencia",
        items: [
          {
            label: "Metas Comerciales",
            icon: <BarChart3 size={20} />,
            path: "/metas-comerciales",
          },

          {
            label: "Reporte Entregas",
            icon: <BarChart3 size={20} />,
            path: "/reporte-entregas",
          },
          {
            label: "Reporte de Entregas 2",
            icon: <Link2 size={20} />,
            path: "/ventas-con-entrega",
          },
          {
            label: "Gestión Tickets",
            icon: <TicketCheck size={20} />,
            path: "/gestion-tickets",
          },
/*           {
            label: "Revisar Gestiones",
            icon: <BarChart3 size={20} />,
            path: "/revision-gestiones",
          }, */
/*           {
            label: "Revisar Gestiones Comerciales",
            icon: <BarChart3 size={20} />,
            path: "/revision-gestiones-comercial",
          }, */

          {
            label: "Secretarios Ejecutivos",
            icon: <ClipboardList size={20} />,
            path: "/secretarios-ejecutivos",
          },
          {
            label: "Consejo Ejecutivo",
            icon: <UsersRound size={20} />,
            path: "/consejo-ejecutivo",
          },
          {
            label: "Facturas",
            icon: <ReceiptText size={20} />,
            path: "/gerencia/facturas",
          },
          /*           {
            label: "Facturas fisicas",
            icon: <ReceiptText size={20} />,
            path: "/gerencia/facturas-fisicas",
          },
          {
            label: "Facturas IA",
            icon: <Sparkles size={20} />,
            path: "/gerencia/facturas-ia",
          }, */
          {
            label: "Ver planes de batalla",
            icon: <FileCheck2 size={20} />,
            path: "/ver-planes-batalla",
          },
          /*           { label: "Tareas", icon: <FaTasks size={20} />, path: "/tasks" },
           */ {
            label: "Power BI",
            icon: <BarChart3 size={20} />,
            path: "/powerbi",
          },
          {
            label: "Matriz GHL",
            icon: <Table2 size={20} />,
            path: "/ghl/oportunidades-matriz",
          },
          {
            label: "Rendimiento de pautas",
            icon: <BarChart3 size={20} />,
            path: "/ghl/rendimiento-pautas",
          },
        ],
      },
      jefesComerciales: {
        title: "Jefes comerciales",
        permission: "Jefes Comerciales",
        items: [
          {
            label: "Uphone",
            icon: <FileSpreadsheet size={20} />,
            path: "/uphone/solicitudes",
          },
        ],
      },
      Marketing: {
        title: "Marketing",
        permission: "Marketing",
        items: [
          {
            label: "Pautas y Contenido",
            icon: <Megaphone size={20} />,
            path: "/marketing/pautas",
          },
          {
            label: "Costo por Venta Marketing",
            icon: <DollarSign size={20} />,
            path: "/costo-venta-marketing",
          },
          {
            label: "Copa Creditek 🏆",
            icon: <BarChart3 size={20} />,
            path: "/copa-creditek",
          },
       /*    {
            label: "Goleadores ⚽",
            icon: <BarChart3 size={20} />,
            path: "/goleadores",
          }, */
        ],
      },

      logistica: {
        title: "Logística",
        permission: "Logistica",
        items: [
          {
            label: "Gasto combustible",
            icon: <Fuel size={20} />,
            path: "/logistica/gasto-combustible",
          },
          {
            label: "Costo por Entrega",
            icon: <PackageCheck size={20} />,
            path: "/costo-entrega-marketing",
          },

          {
            label: "Entregas Pendientes",
            icon: <PackageCheck size={20} />,
            path: "/entregas-pendientes",
          },
          /*  { label: "Entregas Repartidores", icon: <PackageCheck size={20} />, path: "/entregas-repartidores" }, */
          {
            label: "Informe de Entregas",
            icon: <PackageCheck size={20} />,
            path: "/entregas-repartidores-tabla",
          },
          {
            label: "Stock Contífico",
            icon: <Boxes size={20} />,
            path: "/logistica/stock-contifico",
          },
          {
            label: "Ingreso de productos",
            icon: <Boxes size={20} />,
            path: "/logistica/ingreso-productos",
          },
        ],
      },

      contabilidad: {
        title: "Contabilidad",
        permission: "Contabilidad",
        items: [
          {
            label: "Niveles Jerarquicos",
            icon: <DollarSign size={20} />,
            path: "/contabilidad/roles-pago",
          },
          {
            label: "Configuracion de Comisiones",
            icon: <LucideTicketPercent size={20} />,
            path: "/contabilidad/comisiones",
          },
          {
            label: "Base de Datos Ventas",
            icon: <BarChart3 size={20} />,
            path: "/bdd-ventas",
          },
          {
            label: "Configuracion de meta minima",
            icon: <ShieldCheck size={20} />,
            path: "/contabilidad/metas-minimas-multas",
          },
          {
            label: "Meta minima sin multa",
            icon: <ShieldCheck size={20} />,
            path: "/contabilidad/meta-minima-sin-multa",
          },
          {
            key: "rolesCreditek",
            label: "Roles Creditek",
            icon: <UsersRound size={20} />,
            items: [
              {
                label: "Pagos comisiones",
                icon: <FileSpreadsheet size={18} />,
                path: "/contabilidad/pagos-comisiones",
              },
              /*    {
                label: "Descuentos décimos",
                icon: <LucideTicketPercent size={18} />,
                path: "/contabilidad/descuentos-decimos",
              }, */
              {
                label: "Egresos",
                icon: <WalletCards size={18} />,
                path: "/contabilidad/egresos-creditek",
              },
              {
                label: "Nomina",
                icon: <FileSpreadsheet size={18} />,
                path: "/contabilidad/roles-creditek-nomina",
              },
              {
                label: "Resumen roles",
                icon: <FileSpreadsheet size={18} />,
                path: "/contabilidad/roles-creditek-resumen",
              },
              {
                label: "Rol de descuentos Creditek",
                icon: <LucideTicketPercent size={18} />,
                path: "/contabilidad/rol-descuentos-creditek",
              },
              {
                label: "Cargos y juniors",
                icon: <Link2 size={18} />,
                path: "/contabilidad/roles-pago-juniors",
              },
            ],
          },
          {
            label: "Cierres de Caja",
            icon: <PackageCheck size={20} />,
            path: "/revisar-cajas",
          },
          {
            label: "Extraccion reportes caja",
            icon: <FileSpreadsheet size={20} />,
            path: "/contabilidad/extraccion-reportes-caja",
          },
          {
            label: "Control financiero",
            icon: <BarChart3 size={20} />,
            path: "/contabilidad/control-financiero",
          },
          {
            label: "Ventas",
            icon: <ShoppingCart size={20} />,
            path: "/contabilidad/ventas",
          },
          {
            label: "Bonos",
            icon: <LucideTicketPercent size={20} />,
            path: "/bonos",
          },
        ],
      },

      Auditoria: {
        title: "Auditoría",
        permission: "Auditoria",
        items: [
          {
            label: "Buscar Venta",
            icon: <Search size={20} />,
            path: "/buscar-venta-auditoria",
          },
          {
            label: "Ventas Auditoría",
            icon: <PackageCheck size={20} />,
            path: "/ventas-auditoria",
          },
          {
            label: "Entregas Auditoría",
            icon: <PackageCheck size={20} />,
            path: "/entregas-auditoria",
          },
        ],
      },

      DesarrolloOrganizacional: {
        title: "Desarrollo Organizacional",
        permission: "Desarrollo Organizacional",
        items: [
          {
            label: "Control de Caja",
            icon: <DollarSign size={20} />,
            path: "/desarrollo-organizacional/control-caja",
          },
        ],
      },

      Sistemas: {
        title: "Sistemas",
        permission: "Sistemas",
        items: [
          {
            label: "Tickets de TI",
            icon: <TicketCheck size={20} />,
            path: "/sistemas/tickets",
          },
          {
            label: "Capacitación",
            icon: <GraduationCap size={20} />,
            path: "/sistemas/capacitacion",
          },
          {
            label: "Gestion de Tareas",
            icon: <MonitorCog size={20} />,
            path: "/sistemas/tareas",
          },
          {
            label: "Mapa Comercial",
            icon: <MapPinned size={20} />,
            path: "/sistemas/mapa-comercial",
          },
          {
            label: "Inventarios",
            icon: <Boxes size={20} />,
            path: "/sistemas/inventarios",
          },
          {
            label: "Personas",
            icon: <Users size={20} />,
            path: "/sistemas/personas",
          },
          {
            label: "Usuarios Uphone",
            icon: <Link2 size={20} />,
            path: "/sistemas/usuarios-uphone",
          },
          {
            label: "Agencias reportes caja",
            icon: <Settings2 size={20} />,
            path: "/sistemas/reportes-caja-agencias",
          },
          {
            label: "Normalizacion dispositivos",
            icon: <ClipboardList size={20} />,
            path: "/conciliacion-facturas",
          },
          {
            key: "ghl",
            label: "GHL",
            icon: <UsersRound size={20} />,
            items: [
             /*  {
                label: "Reparto de Oportunidades",
                icon: <UsersRound size={18} />,
                path: "/ghl/reparto-oportunidades",
              }, */
              {
                label: "Refresco de oportunidades",
                icon: <RefreshCcw size={18} />,
                path: "/ghl/refresco-oportunidades",
              },
              {
                label: "Disponibilidad de asesores",
                icon: <UserPlus size={18} />,
                path: "/ghl/disponibilidad-asesores",
              },
              {
                label: "Horarios de flujo",
                icon: <CalendarClock size={18} />,
                path: "/ghl/horarios-flujo",
              },
              {
                label: "Workflows programados",
                icon: <Clock3 size={18} />,
                path: "/ghl/workflows-programados",
              },
              {
                label: "Difusion de mensajes",
                icon: <Send size={18} />,
                path: "/ghl/difusiones",
                allowedRoles: ["admin", "administrador"],
              },
            ],
          },
        ],
      },
      supervisores: {
        title: "Supervisores",
        permission: "Supervisores",
        items: [
          {
            label: "Dashboard",
            icon: <BarChart3 size={20} />,
            path: "/supervisores",
          },
          {
            label: "Power BI",
            icon: <BarChart3 size={20} />,
            path: "/supervisores/powerbi",
          },
          {
            label: "Subir venta o entrega",
            icon: <ShoppingCart size={20} />,
            path: "/supervisores/cargas",
          },
/*           {
            label: "Reporte gestiones",
            icon: <FileSpreadsheet size={20} />,
            path: "/supervisores/reporte-gestiones",
          }, */
        ],
      },

      admin: {
        title: "Administración",
        permission: "Administracion",
        items: [
          { label: "Usuarios", icon: <Users size={20} />, path: "/usuarios" },
          { label: "Roles", icon: <ShieldCheck size={20} />, path: "/rol" },
          {
            label: "Agencias",
            icon: <Building2 size={20} />,
            path: "/agencias",
          },
          {
            label: "Asignar usuarios a agencias",
            icon: <UserPlus size={20} />,
            path: "/usuarios-agencias",
          },
          {
            label: "Permisos",
            icon: <MdSecurity size={20} />,
            path: "/permisos",
          },
          {
            label: "Configurar sanciones",
            icon: <LucideTicketPercent size={20} />,
            path: "/contabilidad/sanciones-configuracion",
          },
          {
            label: "Reporte de sanciones",
            icon: <FileSpreadsheet size={20} />,
            path: "/contabilidad/sanciones-ventas",
          },
          {
            label: "Permisos de usuarios",
            icon: <MdSecurity size={20} />,
            path: "/asignar-permisos",
          },
        ],
      },

      catalogos: {
        title: "Catálogos",
        permission: "Catalogos",
        items: [
          { label: "Marcas", icon: <Tag size={20} />, path: "/marcas" },
          { label: "Modelos", icon: <Layers size={20} />, path: "/modelos" },
          {
            label: "Dispositivos",
            icon: <Factory size={20} />,
            path: "/dispositivos",
          },
          {
            label: "Dispositivos-Marcas",
            icon: <Boxes size={20} />,
            path: "/dispositivosMarcas",
          },
          {
            label: "Formas de Pago",
            icon: <CreditCard size={20} />,
            path: "/formas-pago",
          },
          { label: "Origen", icon: <Tag size={20} />, path: "/origen" },
          { label: "Obsequios", icon: <Gift size={20} />, path: "/obsequios" },
          {
            label: "Costo Histórico",
            icon: <ClipboardList size={20} />,
            path: "/costoHistorico",
          },
          {
            label: "Lista de precios",
            icon: <DollarSign size={20} />,
            path: "/lista-precios",
          },
        ],
      },
    }),
    [],
  );

  const toggleMobileSidebar = () => setMobileOpen((prev) => !prev);
  const homePath = getDefaultRoute({
    rol: auth?.rol,
    permisos: auth?.permisos || [],
    activeMode: localStorage.getItem("activeMode"),
  });

  const visibleSections = useMemo(() => {
    const rol = auth?.rol;
    const permisos = auth?.permisos || [];

    return Object.fromEntries(
      Object.entries(sections)
        .filter(([, section]) => {
          const rolesPermitidos = (section.allowedRoles || []).map(
            normalizeRole,
          );
          const rolPermitido =
            rolesPermitidos.length === 0 ||
            rolesPermitidos.includes(normalizeRole(rol));

          return (
            rolPermitido &&
            hasRouteAccess({
              rol,
              permisos,
              permission: section.permission,
            })
          );
        })
        .map(([key, section]) => [
          key,
          {
            ...section,
            items: section.items
              .map((item) => {
                if (!item.items) return item;

                return {
                  ...item,
                  items: item.items.filter((child) => {
                    const childRoles = (child.allowedRoles || []).map(normalizeRole);
                    const childRoleAllowed = childRoles.length === 0
                      || childRoles.includes(normalizeRole(rol));
                    return childRoleAllowed && hasRouteAccess({
                      rol,
                      permisos,
                      path: child.path,
                      permission: ROUTE_PERMISSIONS[child.path],
                    });
                  }),
                };
              })
              .filter((item) =>
                item.items
                  ? item.items.length > 0
                  : hasRouteAccess({
                      rol,
                      permisos,
                      path: item.path,
                      permission: ROUTE_PERMISSIONS[item.path],
                    }),
              ),
          },
        ])
        .filter(([, section]) => section.items.length > 0),
    );
  }, [auth?.permisos, auth?.rol, sections]);

  const renderSection = (key, section) => {
    const isOpen = open[key];

    return (
      <div key={key} className="mb-3">
        <button
          onClick={() => toggleSection(key)}
          className={`flex w-full items-center rounded-lg px-2 py-2 transition hover:bg-neutral-800 ${
            collapsed ? "justify-center" : "justify-between"
          }`}
        >
          {!collapsed ? (
            <>
              <span className="font-semibold">{section.title}</span>
              <ChevronDown
                size={18}
                className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
              />
            </>
          ) : (
            <ChevronDown
              size={18}
              className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
            />
          )}
        </button>

        <div
          className={`overflow-hidden transition-all duration-300 ease-in-out ${
            isOpen ? "max-h-[1000px] opacity-100 mt-2" : "max-h-0 opacity-0"
          }`}
        >
          <ul className="flex flex-col gap-1">
            {section.items.map((item) => {
              if (item.items) {
                const nestedOpen = open[item.key];
                const nestedActive = item.items.some(
                  (child) => location.pathname === child.path,
                );

                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      onClick={() => toggleSection(item.key)}
                      className={`flex w-full items-center gap-3 rounded-lg p-3 text-left transition-colors ${
                        nestedActive
                          ? "bg-neutral-800 text-green-400"
                          : "text-white hover:bg-neutral-800"
                      }`}
                    >
                      <span className="shrink-0">{item.icon}</span>
                      {!collapsed && (
                        <>
                          <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">
                            {item.label}
                          </span>
                          <ChevronDown
                            size={16}
                            className={`shrink-0 transition-transform duration-200 ${
                              nestedOpen ? "rotate-180" : ""
                            }`}
                          />
                        </>
                      )}
                    </button>

                    <div
                      className={`overflow-hidden transition-all duration-200 ease-in-out ${
                        nestedOpen
                          ? "mt-1 max-h-[1000px] opacity-100"
                          : "max-h-0 opacity-0"
                      }`}
                    >
                      <ul className="ml-5 flex flex-col gap-1 border-l border-neutral-700 pl-2">
                        {item.items.map((child) => {
                          const childActive = location.pathname === child.path;

                          return (
                            <li key={child.path}>
                              <Link
                                to={child.path}
                                onClick={closeMobileSidebar}
                                className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                                  childActive
                                    ? "bg-green-600 text-black"
                                    : "text-gray-200 hover:bg-neutral-800 hover:text-white"
                                }`}
                              >
                                <span className="shrink-0">{child.icon}</span>
                                <span className="leading-tight">
                                  {child.label}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </li>
                );
              }

              const active = location.pathname === item.path;

              return (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    title={collapsed ? item.label : ""}
                    onClick={closeMobileSidebar}
                    className={`flex items-center gap-3 rounded-lg p-3 transition-colors ${
                      active
                        ? "bg-green-600 text-black"
                        : "text-white hover:bg-neutral-800"
                    } ${collapsed ? "justify-center" : ""}`}
                  >
                    <span className="shrink-0">{item.icon}</span>
                    {!collapsed && (
                      <span className="text-sm leading-tight">
                        {item.label}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* BOTÓN HAMBURGUESA SOLO EN MÓVIL */}
      <button
        onClick={toggleMobileSidebar}
        className="fixed left-4 top-4 z-[60] rounded-lg bg-neutral-900 p-2 text-white shadow-lg md:hidden"
      >
        <Menu size={22} />
      </button>

      {/* OVERLAY MÓVIL */}
      <div
        onClick={closeMobileSidebar}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 md:hidden ${
          mobileOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none"
        }`}
      />

      {/* SIDEBAR */}
      <aside
        className={`
          bg-neutral-900 text-white border-r border-neutral-800
          flex flex-col
          will-change-transform
          md:sticky md:top-0 md:h-screen md:z-30
          fixed top-0 left-0 z-50 h-screen
          transition-all duration-300 ease-in-out
          ${collapsed ? "md:w-20" : "md:w-64"}
          w-72
          ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        `}
      >
        {/* Header */}
        <div className="relative flex items-center justify-start px-4 py-4 border-b border-neutral-800 min-h-[64px]">
          {" "}
          <h1 className="text-xl font-bold text-green-400">
            {!collapsed ? (
              <Link to={homePath} onClick={closeMobileSidebar}>
                Dashboard
              </Link>
            ) : (
              "D"
            )}
          </h1>
        </div>

        {/* contenido */}
        <div className="flex-1 overflow-y-auto px-2 py-4 md:px-3">
          {Object.entries(visibleSections).map(([key, section]) =>
            renderSection(key, section),
          )}
        </div>
      </aside>
    </>
  );
}

import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import { jwtDecode } from "jwt-decode";

import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import LoginForm from "./components/LoginForm";
import VendedorPanel from "./pages/Vendedores/VendedoresPanel";
import StockPorAgencias from "./pages/Vendedores/StockPorAgencias";
import Usuarios from "./pages/Admin/Usuarios";
import SidebarLayout from "./components/SidebarLayout";
import MiUsuario from "./pages/MiUsuario";
import Agencias from "./pages/Admin/Agencias";
import UsuariosAgencias from "./pages/Admin/UsuariosAgencias";
import Entregas from "./pages/Logistica/Entregas";
import DetalleEntrega from "./pages/Logistica/DetalleEntrega";
import Dashboard from "./pages/Admin/Dashboard";
import ProtectedRoute from "./components/ProtectedRoute";
import PublicRoute from "./components/PublicRoute";
import AdminUsuariosRoles from "./pages/Admin/Rol";
import Dispositivos from "./pages/Admin/Dispositivos";
import MarcasAdmin from "./pages/Admin/MarcasAdmin";
import ModelosAdmin from "./pages/Admin/ModelosAdmin";
import AdminDispositivoMarca from "./pages/Admin/AdminDispositivoMarca";
import AdminCostoHistorico from "./pages/Admin/AdminCostoHistorico";
import ListaPrecios from "./pages/Admin/ListaPrecios";
import FormasPago from "./pages/Admin/FormasPago";
import OrigenAdmin from "./pages/Admin/OrigenAdmin";
import AdminObsequios from "./pages/Admin/AdminObsequios";
import MetasComerciales from "./pages/Admin/MetasComerciales";

/* VENDEDORES */
import FormularioClienteVenta from "./pages/Vendedores/Ventas/FormularioClienteVenta";
import CrearVenta from "./pages/Vendedores/Ventas/CrearVenta";
import DetalleVenta from "./pages/Vendedores/Ventas/DetalleVenta";
import VentaObsequioPage from "./pages/Vendedores/Ventas/VentaObsequio";
import VentaFoto from "./pages/Vendedores/Ventas/VentaFoto";

/* ENTREGAS */
import FormularioClienteEntrega from "./pages/Vendedores/Entregas/FormularioClienteEntrega";
import CrearEntrega from "./pages/Vendedores/Entregas/CrearEntrega";
import EntregaObsequioPage from "./pages/Vendedores/Entregas/EntregaObsequio";
import EntregaFoto from "./pages/Vendedores/Entregas/EntregaFoto";
import DetalleEntregaVendedores from "./pages/Vendedores/Entregas/DetalleEntregaVendedores";
import EstadoEntrega from "./pages/Admin/EstadoEntrega";
import MisVentas from "./pages/Vendedores/Ventas/MisVentas";
import MisEntregas from "./pages/Vendedores/Entregas/MisEntregas";
import ReporteEntregas from "./pages/Admin/ReporteEntregas";
import LogisticaPanel from "./pages/Logistica/LogisticaPanel";
import SubirFactura from "./pages/Logistica/SubirFactura";
import FotoFechaHoraEntrega from "./pages/Vendedores/Entregas/FotoFechaHoraEntrega";
import EntregasPendientes from "./pages/Logistica/EntregasPendientes";
import EntregasAuditoria from "./pages/Auditoria/EntregasAuditoria";
import EntregaAuditoria from "./pages/Auditoria/EntregaAuditoria";
import VentasAuditoria from "./pages/Auditoria/VentasAuditoria";
import BuscarVentaAuditoria from "./pages/Auditoria/BuscarVentaAuditoria";
import MarketingVentasAgencia from "./pages/Marketing/MarketingVentasAgencia";
import Goleadores from "./pages/Marketing/Goleadores";
import CostoVentaMarketing from "./pages/Marketing/CostoVentaMarketing";
import CostoEntregaMarketing from "./pages/Marketing/CostoEntregaMarketing";
import PautasMarketing from "./pages/Marketing/PautasMarketing";
import CrearVentaCompleta from "./pages/Vendedores/CrearVentaCompleta";
import EditarVentaCompletaAuditoria from "./pages/Vendedores/EditarVentaCompletaAuditoria";
import Postulaciones from "./pages/DesarrolloOrganizacional/Postulaciones";
import ControlCaja from "./pages/DesarrolloOrganizacional/ControlCaja";
import Gastos from "./pages/Vendedores/Gastos";
import Contrato from "./pages/Vendedores/Contrato";
import EditarVentaCompletaVendedores from "./pages/Vendedores/EditarVentaCompletaVendedores";
import CrearEntregaCompleta from "./pages/Vendedores/CrearEntregaCompleta";
import EditarEntregaCompleta from "./pages/Vendedores/EditarEntregaCompleta";
import Permisos from "./pages/Admin/Permisos";
import AsignarPermisosUsuarioAgencia from "./pages/Admin/AsignarPermisosUsuarioAgencia";
import SeleccionarModo from "./pages/SeleccionarModo";
import MisEntregasPendientes from "./pages/Logistica/MisEntregasPendientes";
import MisEntregasRealizadas from "./pages/Logistica/MisEntregasRealizadas";
import CrearTraslado from "./pages/Vendedores/CrearTraslado";
import TrasladosList from "./pages/Vendedores/TrasladosList";
import Gestion from "./pages/Vendedores/Gestion";
import MisGestiones from "./pages/Vendedores/MisGestiones";
import MisGestionesComerciales from "./pages/Vendedores/MisGestionesComerciales";
import RevisionGestiones from "./pages/Admin/RevisionGestiones";
import RevisionGestionesComercial from "./pages/Admin/RevisionGestionesComercial";
import EditarGestion from "./pages/Vendedores/EditarGestion";
import Caja from "./pages/Vendedores/Caja";
import MisCierresCaja from "./pages/Vendedores/MisCierresCaja";
import EntregasRepartidoresTabla from "./pages/Logistica/EntregasRepartidoresTabla";
import StockContifico from "./pages/Logistica/StockContifico";
import IngresoProductosMastherPhone from "./pages/Logistica/IngresoProductosMastherPhone";
import BDDVentas from "./pages/Admin/BDDVentas";
import VentasConEntrega from "./pages/Gerencia/VentasConEntrega";
import GestionTickets from "./pages/Gerencia/GestionTickets";
import Bonos from "./pages/Admin/Bonos";
import TasksPage from "./pages/Tareas/TaskPage";
import GestionTareasSistemas from "./pages/Sistemas/GestionTareas";
import MapaComercial from "./pages/Sistemas/MapaComercial";
import Inventarios from "./pages/Sistemas/Inventarios";
import Personas from "./pages/Sistemas/Personas";
import ConfiguracionReportesCaja from "./pages/Sistemas/ConfiguracionReportesCaja";
import NormalizacionUsuariosUphone from "./pages/Sistemas/NormalizacionUsuariosUphone";
import TicketsTI from "./pages/Sistemas/TicketsTI";
import CapacitacionSistemas from "./pages/Sistemas/Capacitacion";
import { registerSW } from "./utils/serviceWorker";
import { initAppVersionWatcher } from "./utils/appVersion";

import { socket } from "./socket/socket";
import CierresCajaTabla from "./pages/Vendedores/CierresCajaTabla";
import CrearGestionComercial from "./pages/Vendedores/CrearGestionComercial";
import PlanesBatalla from "./pages/Vendedores/PlanesBatalla";
import MisPlanesBatalla from "./pages/Vendedores/MisPlanesBatalla";
import CapacitacionVendedores from "./pages/Vendedores/Capacitacion";
import Powerbi from "./pages/Admin/PowerBi";
import VerPlanesBatalla from "./pages/Admin/VerPlanesBatalla";
import SecretariosEjecutivos from "./pages/Admin/SecretariosEjecutivos";
import ConsejoEjecutivo from "./pages/Admin/ConsejoEjecutivo";
import Facturas from "./pages/Gerencia/Facturas";
import FacturasFisicas from "./pages/Gerencia/FacturasFisicas";
import FacturasIa from "./pages/Gerencia/FacturasIa";
import ConciliacionFacturas from "./pages/Admin/ConciliacionFacturas";
import Nomina from "./pages/Contabilidad/Nomina";
import RolesPago from "./pages/Contabilidad/RolesPago";
import Comisiones from "./pages/Contabilidad/Comisiones";
import MetaMinimaMultaConfiguracion from "./pages/Contabilidad/MetaMinimaMultaConfiguracion";
import MetaMinimaSinMulta from "./pages/Contabilidad/MetaMinimaSinMulta";
import PagosComisiones from "./pages/Contabilidad/PagosComisiones";
import DescuentosDecimos from "./pages/Contabilidad/DescuentosDecimos";
import EgresosCreditek from "./pages/Contabilidad/EgresosCreditek";
import RolesCreditekNomina from "./pages/Contabilidad/RolesCreditekNomina";
import RolDescuentosCreditek from "./pages/Contabilidad/RolDescuentosCreditek";
import RolesPagoJuniors from "./pages/Contabilidad/RolesPagoJuniors";
import RolesCreditekResumen from "./pages/Contabilidad/RolesCreditekResumen";
import SancionesConfiguracion from "./pages/Contabilidad/SancionesConfiguracion";
import SancionesVentas from "./pages/Contabilidad/SancionesVentas";
import ExtraccionReportesCaja from "./pages/Contabilidad/ExtraccionReportesCaja";
import ControlFinanciero from "./pages/Contabilidad/ControlFinanciero";
import VentasContabilidad from "./pages/Contabilidad/Ventas";
import { ROUTE_ALLOWED_ROLES, ROUTE_PERMISSIONS } from "./config/routePermissions";
import { getDefaultRoute } from "./utils/getDefaultRoute";
import {
  clearAccessToken,
  getAccessToken,
  onAccessTokenUpdated,
  onSessionExpired,
  refreshSession,
} from "./api/client";

const GhlOportunidadesMatriz = lazy(() => import("./pages/GHL/OportunidadesMatriz"));
const GhlRendimientoPautas = lazy(() => import("./pages/GHL/RendimientoPautas"));
const GhlRepartoOportunidades = lazy(() => import("./pages/GHL/RepartoOportunidades"));
const GhlRefrescoOportunidades = lazy(() => import("./pages/GHL/RefrescoOportunidades"));
const GhlDisponibilidadAsesores = lazy(() => import("./pages/GHL/DisponibilidadAsesores"));
const GhlHorariosFlujo = lazy(() => import("./pages/GHL/HorariosFlujo"));
const GhlWorkflowsProgramados = lazy(() => import("./pages/GHL/WorkflowsProgramados"));
const GhlDifusiones = lazy(() => import("./pages/GHL/Difusiones"));
const VendedorTiktok = lazy(() => import("./pages/Vendedores/Tiktok"));
const SolicitudesUphone = lazy(() => import("./pages/Uphone/SolicitudesUphone"));
const GastoCombustible = lazy(() => import("./pages/Logistica/GastoCombustible"));
const ReporteGestionesSupervisores = lazy(() => import("./pages/Supervisores/ReporteGestiones"));
const CargarVentasEntregasSupervisores = lazy(() =>
  import("./pages/Supervisores/CargarVentasEntregas"),
);

const emptyAuth = {
  isAuthenticated: false,
  rol: null,
  permisos: null,
  usuario: null,
  token: null,
};

const getAuthFromToken = (token) => {
  const decodedToken = jwtDecode(token);
  const now = Date.now() / 1000;

  if (decodedToken.exp && decodedToken.exp < now) {
    const error = new Error("Token expirado");
    error.code = "TOKEN_EXPIRED";
    throw error;
  }

  return {
    isAuthenticated: true,
    rol: decodedToken.usuario?.rol?.nombre?.toLowerCase() || null,
    permisos: decodedToken.usuario?.permisosAsignados || [],
    usuario: decodedToken.usuario || null,
    token,
  };
};

function App() {
  const [auth, setAuth] = useState(emptyAuth);

  const [authLoading, setAuthLoading] = useState(true);

  useEffect(() => {
    const token = auth.token || getAccessToken();

    if (auth.isAuthenticated && token) {
      socket.auth = { token };

      if (!socket.connected) {
        socket.connect();
      }
    } else {
      socket.disconnect();
    }
  }, [auth.isAuthenticated, auth.token]);

  const resetAuth = () => {
    setAuth(emptyAuth);
  };

  const applyToken = (token) => {
    const nextAuth = getAuthFromToken(token);
    setAuth(nextAuth);
    return nextAuth;
  };

  const validateToken = async () => {
    const token = getAccessToken();

    if (token) {
      try {
        applyToken(token);
        setAuthLoading(false);
        return;
      } catch {
        clearAccessToken();
      }
    }

    try {
      const refreshedToken = await refreshSession();
      applyToken(refreshedToken);
    } catch {
      clearAccessToken();
      localStorage.removeItem("activeMode");
      resetAuth();
    } finally {
      setAuthLoading(false);
    }
  };


  useEffect(() => {
    validateToken();

    window.addEventListener("storage", validateToken);

    return () => {
      window.removeEventListener("storage", validateToken);
    };
  }, []);

  useEffect(() => {
    return onSessionExpired(() => {
      clearAccessToken();
      localStorage.removeItem("activeMode");
      socket.disconnect();
      resetAuth();
      setAuthLoading(false);
    });
  }, []);

  useEffect(() => {
    return onAccessTokenUpdated((event) => {
      const token = event.detail?.token || getAccessToken();
      if (!token) return;

      try {
        applyToken(token);
        socket.auth = { token };

        if (socket.connected) {
          socket.disconnect();
          socket.connect();
        }

      } catch {
        clearAccessToken();
        resetAuth();
      }
    });
  }, []);

  useEffect(() => {
    const actualizarPermisosEnTiempoReal = async () => {
      try {
        await refreshSession();
      } catch (error) {
        console.error("No se pudieron actualizar los permisos en tiempo real", error);
      }
    };

    socket.on("permisos-actualizados", actualizarPermisosEnTiempoReal);
    return () => {
      socket.off("permisos-actualizados", actualizarPermisosEnTiempoReal);
    };
  }, []);

  useEffect(() => {
    registerSW();
    initAppVersionWatcher();
  }, []);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Validando sesión...</p>
      </div>
    );
  }

  const protect = (element, path, allowedRoles = ROUTE_ALLOWED_ROLES[path] || []) => (
    <ProtectedRoute
      isAuthenticated={auth.isAuthenticated}
      rol={auth.rol}
      permisos={auth.permisos || []}
      allowedRoles={allowedRoles}
      permission={ROUTE_PERMISSIONS[path]}
    >
      {element}
    </ProtectedRoute>
  );
  const defaultRoute = getDefaultRoute({
    rol: auth.rol,
    permisos: auth.permisos || [],
    activeMode: localStorage.getItem("activeMode"),
  });

  return (
    <BrowserRouter>
        <div className="flex flex-col min-h-screen">
          <Navbar auth={auth} setAuth={setAuth} />

          <main className="flex-grow w-full">
            <Routes>
              <Route
                path="login"
                element={
                  <PublicRoute
                    isAuthenticated={auth.isAuthenticated}
                    rol={auth.rol}
                  >
                    <LoginForm setAuth={setAuth} />
                  </PublicRoute>
                }
              />

              <Route
                path="/"
                element={
                  <ProtectedRoute
                    isAuthenticated={auth.isAuthenticated}
                    rol={auth.rol}
                    permisos={auth.permisos || []}
                  >
                    <SidebarLayout auth={auth} />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to={defaultRoute} replace />} />
                <Route path="dashboard" element={protect(<Dashboard />, "/dashboard")} />
                <Route
                  path="supervisores"
                  element={protect(
                    <Dashboard modoSupervisores />,
                    "/supervisores",
                  )}
                />
                <Route
                  path="supervisores/powerbi"
                  element={protect(
                    <Powerbi modoSupervisores />,
                    "/supervisores/powerbi",
                  )}
                />
                <Route
                  path="supervisores/reporte-gestiones"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><ReporteGestionesSupervisores /></Suspense>,
                    "/supervisores/reporte-gestiones",
                  )}
                />
                <Route
                  path="supervisores/cargas"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}>
                      <CargarVentasEntregasSupervisores />
                    </Suspense>,
                    "/supervisores/cargas",
                  )}
                />
                <Route path="powerbi" element={protect(<Powerbi />, "/powerbi")} />
                <Route
                  path="ghl/oportunidades-matriz"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}>
                      <GhlOportunidadesMatriz />
                    </Suspense>,
                    "/ghl/oportunidades-matriz",
                  )}
                />
                <Route
                  path="ghl/rendimiento-pautas"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}>
                      <GhlRendimientoPautas />
                    </Suspense>,
                    "/ghl/rendimiento-pautas",
                  )}
                />
                <Route
                  path="ghl/reparto-oportunidades"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GhlRepartoOportunidades /></Suspense>,
                    "/ghl/reparto-oportunidades",
                  )}
                />
                <Route
                  path="ghl/refresco-oportunidades"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GhlRefrescoOportunidades /></Suspense>,
                    "/ghl/refresco-oportunidades",
                  )}
                />
                <Route
                  path="ghl/disponibilidad-asesores"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GhlDisponibilidadAsesores /></Suspense>,
                    "/ghl/disponibilidad-asesores",
                  )}
                />
                <Route
                  path="ghl/horarios-flujo"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GhlHorariosFlujo /></Suspense>,
                    "/ghl/horarios-flujo",
                  )}
                />
                <Route path="usuarios" element={protect(<Usuarios />, "/usuarios")} />
                <Route path="agencias" element={protect(<Agencias />, "/agencias")} />
                <Route
                  path="usuarios-agencias"
                  element={protect(<UsuariosAgencias />, "/usuarios-agencias")}
                />
                <Route path="entregas" element={protect(<Entregas />, "/entregas")} />
                <Route
                  path="revision-gestiones"
                  element={protect(<RevisionGestiones />, "/revision-gestiones")}
                />
                             <Route
                  path="revision-gestiones-comercial"
                  element={protect(<RevisionGestionesComercial />, "/revision-gestiones-comercial")}
                />
                <Route path="bdd-ventas" element={protect(<BDDVentas />, "/bdd-ventas")} />
                <Route
                  path="ventas-con-entrega"
                  element={protect(
                    <VentasConEntrega />,
                    "/ventas-con-entrega",
                  )}
                />
                <Route
                  path="ghl/workflows-programados"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GhlWorkflowsProgramados /></Suspense>,
                    "/ghl/workflows-programados",
                  )}
                />
                <Route
                  path="ghl/difusiones"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GhlDifusiones /></Suspense>,
                    "/ghl/difusiones",
                    ["admin", "administrador"],
                  )}
                />
                <Route
                  path="ghl/tiktok"
                  element={protect(
                    <Navigate to="/ghl/difusiones?tab=tiktok" replace />,
                    "/ghl/tiktok",
                    ["admin", "administrador"],
                  )}
                />
                <Route
                  path="uphone/solicitudes"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><SolicitudesUphone /></Suspense>,
                    "/uphone/solicitudes",
                  )}
                />
                <Route
                  path="gestion-tickets"
                  element={protect(<GestionTickets />, "/gestion-tickets")}
                />
                <Route
                  path="tickets-sistemas"
                  element={<Navigate to="/gestion-tickets?tab=ingresar" replace />}
                />
                <Route
                  path="seguimiento-tickets"
                  element={<Navigate to="/gestion-tickets?tab=seguimiento" replace />}
                />
                <Route path="conciliacion-facturas" element={protect(<ConciliacionFacturas />, "/conciliacion-facturas")} />
                <Route path="bonos" element={protect(<Bonos />, "/bonos")} />
                <Route path="secretarios-ejecutivos" element={protect(<SecretariosEjecutivos />, "/secretarios-ejecutivos")} />
                <Route path="consejo-ejecutivo" element={protect(<ConsejoEjecutivo />, "/consejo-ejecutivo")} />
                <Route path="gerencia/facturas" element={protect(<Facturas />, "/gerencia/facturas")} />
                <Route path="gerencia/facturas-fisicas" element={protect(<FacturasFisicas />, "/gerencia/facturas-fisicas")} />
                <Route path="gerencia/facturas-ia" element={protect(<FacturasIa />, "/gerencia/facturas-ia")} />
                <Route path="ver-planes-batalla" element={protect(<VerPlanesBatalla />, "/ver-planes-batalla")} />
                <Route
                  path="entrega-logistica/:id"
                  element={protect(<DetalleEntrega />, "/entrega-logistica")}
                />
   {/*              <Route
                  path="entregas-repartidores"
                  element={<EntregasRepartidores />}
                /> */}
                <Route
                  path="entregas-repartidores-tabla"
                  element={protect(<EntregasRepartidoresTabla />, "/entregas-repartidores-tabla")}
                />
                <Route
                  path="logistica/stock-contifico"
                  element={protect(<StockContifico />, "/logistica/stock-contifico")}
                />
                <Route
                  path="logistica/ingreso-productos"
                  element={protect(
                    <IngresoProductosMastherPhone />,
                    "/logistica/ingreso-productos",
                  )}
                />
                <Route
                  path="logistica/gasto-combustible"
                  element={protect(
                    <Suspense fallback={<div className="p-4">Cargando...</div>}><GastoCombustible auth={auth} /></Suspense>,
                    "/logistica/gasto-combustible",
                  )}
                />
                <Route path="rol" element={protect(<AdminUsuariosRoles />, "/rol")} />
                <Route path="dispositivos" element={protect(<Dispositivos />, "/dispositivos")} />
                <Route path="marcas" element={protect(<MarcasAdmin />, "/marcas")} />
                <Route path="modelos" element={protect(<ModelosAdmin />, "/modelos")} />
                <Route
                  path="dispositivosMarcas"
                  element={protect(<AdminDispositivoMarca />, "/dispositivosMarcas")}
                />
                <Route
                  path="costoHistorico"
                  element={protect(<AdminCostoHistorico />, "/costoHistorico")}
                />
                <Route
                  path="lista-precios"
                  element={protect(<ListaPrecios auth={auth} />, "/lista-precios")}
                />

                <Route path="formas-pago" element={protect(<FormasPago />, "/formas-pago")} />
                <Route path="origen" element={protect(<OrigenAdmin />, "/origen")} />
                <Route path="obsequios" element={protect(<AdminObsequios />, "/obsequios")} />
                <Route
                  path="metas-comerciales"
                  element={protect(<MetasComerciales />, "/metas-comerciales")}
                />
                <Route
                  path="costo-venta-marketing"
                  element={protect(<CostoVentaMarketing />, "/costo-venta-marketing")}
                />
                <Route
                  path="marketing/pautas"
                  element={protect(<PautasMarketing />, "/marketing/pautas")}
                />
                <Route
                  path="costo-entrega-marketing"
                  element={protect(<CostoEntregaMarketing />, "/costo-entrega-marketing")}
                />
                <Route
                  path="entregas-pendientes"
                  element={protect(<EntregasPendientes />, "/entregas-pendientes")}
                />
                <Route path="estado-entrega" element={protect(<EstadoEntrega />, "/estado-entrega")} />
                <Route path="reporte-entregas" element={protect(<ReporteEntregas />, "/reporte-entregas")} />
                <Route
                  path="copa-creditek"
                  element={protect(<MarketingVentasAgencia />, "/copa-creditek")}
                />
                <Route path="goleadores" element={protect(<Goleadores />, "/goleadores")} />
                <Route
                  path="entregas-auditoria"
                  element={protect(<EntregasAuditoria />, "/entregas-auditoria")}
                />
                <Route
                  path="entregas-auditoria/:id"
                  element={protect(<EntregaAuditoria />, "/entregas-auditoria")}
                />
                <Route path="ventas-auditoria" element={protect(<VentasAuditoria />, "/ventas-auditoria")} />
                <Route path="buscar-venta-auditoria" element={protect(<BuscarVentaAuditoria />, "/buscar-venta-auditoria")} />
                <Route
                  path="ventas-auditoria/:id"
                  element={protect(<EditarVentaCompletaAuditoria />, "/ventas-auditoria")}
                />
                <Route path="postulaciones" element={protect(<Postulaciones />, "/postulaciones")} />
                <Route path="desarrollo-organizacional/control-caja" element={protect(<ControlCaja />, "/desarrollo-organizacional/control-caja")} />
                <Route path="permisos" element={protect(<Permisos />, "/permisos")} />
                <Route
                  path="asignar-permisos"
                  element={protect(<AsignarPermisosUsuarioAgencia />, "/asignar-permisos")}
                />
                <Route path="revisar-cajas" element={protect(<CierresCajaTabla />, "/revisar-cajas")} />
                <Route path="revisar-cajas2" element={protect(<CierresCajaTabla />, "/revisar-cajas2")} />
                <Route path="nomina" element={protect(<Nomina />, "/nomina")} />
                <Route
                  path="contabilidad/roles-pago"
                  element={protect(<RolesPago />, "/contabilidad/roles-pago")}
                />
                <Route
                  path="contabilidad/comisiones"
                  element={protect(<Comisiones />, "/contabilidad/comisiones")}
                />
                <Route
                  path="contabilidad/metas-minimas-multas"
                  element={protect(
                    <MetaMinimaMultaConfiguracion />,
                    "/contabilidad/metas-minimas-multas",
                  )}
                />
                <Route
                  path="contabilidad/meta-minima-sin-multa"
                  element={protect(
                    <MetaMinimaSinMulta />,
                    "/contabilidad/meta-minima-sin-multa",
                  )}
                />
                <Route
                  path="contabilidad/pagos-comisiones"
                  element={protect(<PagosComisiones />, "/contabilidad/pagos-comisiones")}
                />
                <Route
                  path="contabilidad/descuentos-decimos"
                  element={protect(
                    <DescuentosDecimos />,
                    "/contabilidad/descuentos-decimos",
                  )}
                />
                <Route
                  path="contabilidad/egresos-creditek"
                  element={protect(
                    <EgresosCreditek />,
                    "/contabilidad/egresos-creditek",
                  )}
                />
                <Route
                  path="contabilidad/roles-creditek-nomina"
                  element={protect(
                    <RolesCreditekNomina />,
                    "/contabilidad/roles-creditek-nomina",
                  )}
                />
                <Route
                  path="contabilidad/rol-descuentos-creditek"
                  element={protect(<RolDescuentosCreditek />, "/contabilidad/rol-descuentos-creditek")}
                />
                <Route
                  path="contabilidad/roles-pago-juniors"
                  element={protect(<RolesPagoJuniors />, "/contabilidad/roles-pago-juniors")}
                />
                <Route
                  path="contabilidad/roles-creditek-resumen"
                  element={protect(
                    <RolesCreditekResumen />,
                    "/contabilidad/roles-creditek-resumen",
                  )}
                />
                <Route path="contabilidad/sanciones-configuracion" element={protect(<SancionesConfiguracion />, "/contabilidad/sanciones-configuracion")} />
                <Route path="contabilidad/sanciones-ventas" element={protect(<SancionesVentas />, "/contabilidad/sanciones-ventas")} />
                <Route
                  path="contabilidad/extraccion-reportes-caja"
                  element={protect(
                    <ExtraccionReportesCaja />,
                    "/contabilidad/extraccion-reportes-caja",
                  )}
                />
                <Route
                  path="contabilidad/control-financiero"
                  element={protect(
                    <ControlFinanciero />,
                    "/contabilidad/control-financiero",
                  )}
                />
                <Route
                  path="contabilidad/ventas"
                  element={protect(
                    <VentasContabilidad />,
                    "/contabilidad/ventas",
                  )}
                />
                <Route path="tasks" element={protect(<TasksPage />, "/tasks")} />
                <Route
                  path="sistemas/tareas"
                  element={protect(<GestionTareasSistemas />, "/sistemas/tareas")}
                />
                <Route
                  path="sistemas/tickets"
                  element={protect(<TicketsTI />, "/sistemas/tickets")}
                />
                <Route
                  path="sistemas/capacitacion"
                  element={protect(
                    <CapacitacionSistemas />,
                    "/sistemas/capacitacion",
                  )}
                />
                <Route
                  path="sistemas/mapa-comercial"
                  element={protect(<MapaComercial />, "/sistemas/mapa-comercial")}
                />
                <Route
                  path="sistemas/inventarios"
                  element={protect(<Inventarios />, "/sistemas/inventarios")}
                />
                <Route
                  path="sistemas/personas"
                  element={protect(<Personas />, "/sistemas/personas")}
                />
                <Route
                  path="sistemas/reportes-caja-agencias"
                  element={protect(
                    <ConfiguracionReportesCaja />,
                    "/sistemas/reportes-caja-agencias",
                  )}
                />
                <Route
                  path="sistemas/usuarios-uphone"
                  element={protect(
                    <NormalizacionUsuariosUphone />,
                    "/sistemas/usuarios-uphone",
                  )}
                />
              </Route>

              <Route
                path="mi-usuario"
                element={
                  <ProtectedRoute
                    isAuthenticated={auth.isAuthenticated}
                    rol={auth.rol}
                    permisos={auth.permisos || []}
                  >
                    <MiUsuario auth={auth} />
                  </ProtectedRoute>
                }
              />

              <Route
                path="recuperar-permisos"
                element={
                  <ProtectedRoute
                    isAuthenticated={auth.isAuthenticated}
                    rol={auth.rol}
                    permisos={auth.permisos || []}
                    permission={ROUTE_PERMISSIONS["/recuperar-permisos"]}
                  >
                    <AsignarPermisosUsuarioAgencia />
                  </ProtectedRoute>
                }
              />
              <Route
                path="recuperar-permisos/catalogo"
                element={
                  <ProtectedRoute
                    isAuthenticated={auth.isAuthenticated}
                    rol={auth.rol}
                    permisos={auth.permisos || []}
                    permission={ROUTE_PERMISSIONS["/recuperar-permisos"]}
                  >
                    <Permisos />
                  </ProtectedRoute>
                }
              />

              <Route path="logistica-panel" element={protect(<LogisticaPanel />, "/logistica-panel")} />
              <Route path="logistica-panel/facturas" element={protect(<SubirFactura />, "/logistica-panel/facturas")} />
              <Route
                path="logistica-panel/combustible"
                element={protect(
                  <Suspense fallback={<div className="p-4">Cargando...</div>}><GastoCombustible auth={auth} modoRepartidor /></Suspense>,
                  "/logistica-panel/combustible",
                )}
              />
              <Route path="vendedor-panel" element={protect(<VendedorPanel />, "/vendedor-panel")} />
              <Route path="vendedor/gastos" element={protect(<Gastos />, "/vendedor/gastos")} />
              <Route path="vendedor/contrato" element={protect(<Contrato />, "/vendedor/contrato")} />
              <Route
                path="vendedor/stock-por-agencias"
                element={protect(<StockPorAgencias />, "/vendedor/stock-por-agencias")}
              />
              <Route
                path="vendedor/tiktok"
                element={protect(<Suspense fallback={<div className="p-4">Cargando...</div>}><VendedorTiktok /></Suspense>, "/vendedor/tiktok")}
              />
              <Route
                path="capacitacion"
                element={protect(<CapacitacionVendedores />, "/capacitacion")}
              />

              <Route path="mis-ventas" element={protect(<MisVentas />, "/mis-ventas")} />
              <Route
                path="registrar-clientes-venta"
                element={protect(<FormularioClienteVenta />, "/registrar-clientes-venta")}
              />
              <Route path="crear-venta" element={protect(<CrearVenta />, "/crear-venta")} />
              <Route path="ventas/:id/detalles" element={protect(<DetalleVenta />, "/crear-venta")} />
              <Route
                path="ventas/:id/obsequios"
                element={protect(<VentaObsequioPage />, "/crear-venta")}
              />
              <Route path="ventas/:id/validacion" element={protect(<VentaFoto />, "/crear-venta")} />

              <Route
                path="registrar-clientes-entrega"
                element={protect(<FormularioClienteEntrega />, "/crear-entrega-completa")}
              />
              <Route path="crear-entrega" element={protect(<CrearEntrega />, "/crear-entrega-completa")} />
              <Route
                path="entregas/:id/detalles"
                element={protect(<DetalleEntregaVendedores />, "/crear-entrega-completa")}
              />
              <Route
                path="entregas/:id/obsequios"
                element={protect(<EntregaObsequioPage />, "/crear-entrega-completa")}
              />
              <Route
                path="entregas/:id/pre-aprobacion"
                element={protect(<EntregaFoto />, "/crear-entrega-completa")}
              />
              <Route
                path="entregas/:id/fecha-llamada"
                element={protect(<FotoFechaHoraEntrega />, "/crear-entrega-completa")}
              />
              <Route path="mis-entregas" element={protect(<MisEntregas />, "/mis-entregas")} />
              <Route
                path="mis-entregas-pendientes"
                element={protect(<MisEntregasPendientes />, "/mis-entregas-pendientes")}
              />
              <Route
                path="mis-entregas-realizadas"
                element={protect(<MisEntregasRealizadas />, "/mis-entregas-realizadas")}
              />

              <Route path="ventacompleta" element={protect(<CrearVentaCompleta />, "/ventacompleta")} />
              <Route
                path="editar-venta/:id"
                element={protect(<EditarVentaCompletaVendedores />, "/ventacompleta")}
              />

              <Route
                path="crear-entrega-completa"
                element={protect(<CrearEntregaCompleta />, "/crear-entrega-completa")}
              />
              <Route
                path="editar-entrega/:id"
                element={protect(<EditarEntregaCompleta />, "/crear-entrega-completa")}
              />

                            <Route
                path="crear-gestion-comercial"
                element={protect(<CrearGestionComercial />, "/crear-gestion-comercial")}
              />

              <Route path="seleccionar-modo" element={protect(<SeleccionarModo />, "/seleccionar-modo")} />
              <Route path="crear-traslado" element={protect(<CrearTraslado />, "/crear-traslado")} />
              <Route path="mis-traslados" element={protect(<TrasladosList />, "/mis-traslados")} />
              <Route path="gestion" element={protect(<Gestion />, "/gestion")} />
              <Route path="planes-batalla" element={protect(<PlanesBatalla />, "/planes-batalla")} />
              <Route path="mis-planes-batalla" element={protect(<MisPlanesBatalla />, "/mis-planes-batalla")} />
              <Route path="mis-gestiones" element={protect(<MisGestiones />, "/mis-gestiones")} />
              <Route path="mis-gestiones-comerciales" element={protect(<MisGestionesComerciales />, "/mis-gestiones-comerciales")} />
              <Route path="mi-gestion/:id" element={protect(<EditarGestion />, "/mis-gestiones")} />
              <Route path="caja" element={protect(<Caja />, "/caja")} />
              <Route path="mis-cierres-caja" element={protect(<MisCierresCaja />, "/mis-cierres-caja")} />

              <Route
                path="unauthorized"
                element={
                  <div className="mt-10 text-center">
                    <h1 className="text-2xl font-bold">Sin acceso</h1>
                    <p className="mt-2 text-gray-600">
                      No tienes permisos para ingresar a esta seccion.
                    </p>
                  </div>
                }
              />

              <Route
                path="*"
                element={
                  <h1 className="text-center mt-10">
                    404 - Página no encontrada
                  </h1>
                }
              />
            </Routes>
          </main>

          <Footer />
        </div>
    </BrowserRouter>
  );
}

export default App;

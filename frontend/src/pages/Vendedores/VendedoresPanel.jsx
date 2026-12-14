/* eslint-disable react/prop-types */
import { jwtDecode } from "jwt-decode";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  MdShoppingCart,
  MdLocalShipping,
  MdList,
  MdPointOfSale,
  MdReceiptLong,
  MdAnalytics,
  MdSupportAgent,
  MdFlag,
  MdFactCheck,
  MdSchool,
  MdInventory2,
  MdDescription,
} from "react-icons/md";
import { hasRouteAccess, ROUTE_PERMISSIONS } from "../../config/routePermissions";
import AsesorDisponibilidadCard from "../../components/GHL/AsesorDisponibilidadCard";

function VendedorPanel() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      try {
        setUser(jwtDecode(token));
      } catch (error) {
        console.error("Error al decodificar token", error);
        localStorage.removeItem("token");
      }
    } else {
      navigate("/login");
    }
  }, [navigate]);

  const colorMap = {
    green: "bg-green-100 text-green-600 group-hover:bg-green-200",
    blue: "bg-blue-100 text-blue-600 group-hover:bg-blue-200",
    purple: "bg-purple-100 text-purple-600 group-hover:bg-purple-200",
    orange: "bg-orange-100 text-orange-600 group-hover:bg-orange-200",
  };

  const options = [
    {
      category: "Comercial",
      color: "green",
      items: [
        {
          title: "Registrar Ventas",
          desc: "Ingresa tus ventas del día",
          icon: <MdShoppingCart />,
          path: "/ventacompleta",
        },
        {
          title: "Mis ventas",
          desc: "Revisa tus ventas registradas",
          icon: <MdAnalytics />,
          path: "/mis-ventas",
        },
        {
          title: "Registrar Prospectos",
          desc: "Crea nuevas gestiones",
          icon: <MdSupportAgent />,
          path: "/crear-gestion-comercial",
        },          {
          title: "Mis Prospectos",
          desc: "Revisa tus gestiones",
          icon: <MdSupportAgent />,
          path: "/mis-gestiones-comerciales",
        },
        {
          title: "Planes de batalla",
          desc: "Organiza tu plan semanal",
          icon: <MdFlag />,
          path: "/planes-batalla",
        },
        {
          title: "Mis planes de batalla",
          desc: "Consulta tus planes enviados",
          icon: <MdFactCheck />,
          path: "/mis-planes-batalla",
        },
        {
          title: "TikTok",
          desc: "Guarda listas de telefonos captados",
          icon: <MdSupportAgent />,
          path: "/vendedor/tiktok",
        },
        {
          title: "Gastos",
          desc: "Registra gastos con su evidencia",
          icon: <MdReceiptLong />,
          path: "/vendedor/gastos",
        },
        {
          title: "Contrato",
          desc: "Agrega las formas de pago al contrato",
          icon: <MdDescription />,
          path: "/vendedor/contrato",
        },
      ],
    },
    {
      category: "Logística",
      color: "blue",
      items: [
        {
          title: "Registrar Entregas",
          desc: "Ingresa entregas realizadas",
          icon: <MdLocalShipping />,
          path: "/crear-entrega-completa",
        },
        {
          title: "Entregas generales",
          desc: "Consulta todas tus entregas",
          icon: <MdList />,
          path: "/mis-entregas",
        },
        {
          title: "Stock por agencias",
          desc: "Consulta productos y cantidades por bodega",
          icon: <MdInventory2 />,
          path: "/vendedor/stock-por-agencias",
        },
        /*    {
          title: "Crear Traslado",
          desc: "Traslados entre agencias",
          icon: <MdSwapHoriz />,
          path: "/crear-traslado",
        },
        {
          title: "Mis Traslados",
          desc: "Historial de traslados",
          icon: <MdAssignment />,
          path: "/mis-traslados",
        }, */
      ],
    },

    {
      category: "Caja",
      color: "orange",
      items: [
        {
          title: "Cierre de Caja",
          desc: "Cerrar operaciones del día",
          icon: <MdPointOfSale />,
          path: "/caja",
        },
        {
          title: "Mis cierres de caja",
          desc: "Consulta tus cierres realizados",
          icon: <MdReceiptLong />,
          path: "/mis-cierres-caja",
        },
      ],
    },
    {
      category: "Capacitación",
      color: "purple",
      items: [
        {
          title: "Capacitación",
          desc: "Consulta los videos disponibles",
          icon: <MdSchool />,
          path: "/capacitacion",
        },
      ],
    },
  ];

  const usuario = user?.usuario;
  const rol = usuario?.rol?.nombre;
  const permisos = usuario?.permisosAsignados || [];
  const visibleOptions = options
    .map((section) => ({
      ...section,
      items: section.items.filter((item) =>
        hasRouteAccess({
          rol,
          permisos,
          path: item.path,
          permission: ROUTE_PERMISSIONS[item.path],
        }),
      ),
    }))
    .filter((section) => section.items.length > 0);

  const Card = ({ title, desc, icon, path, color }) => (
    <div
      onClick={() => navigate(path)}
      className="group aspect-square  rounded-2xl 
                 shadow-sm border border-gray-300 
                 flex flex-col items-center justify-center text-center p-6
                 cursor-pointer
                 transition-all duration-300 ease-in-out
                 hover:shadow-xl hover:-translate-y-2 hover:scale-[1.03]
                 active:scale-95"
    >
      {/* Icono */}
      <div
        className={`flex items-center justify-center rounded-xl mb-4 text-3xl 
        transition-all duration-300 ease-in-out 
        group-hover:rotate-6 group-hover:scale-110
        ${colorMap[color]}`}
      >
        {icon}
      </div>

      <h2 className="text-base font-semibold text-gray-800 transition-colors duration-300 group-hover:text-black">
        {title}
      </h2>

      <p className="text-xs text-gray-500 mt-2">{desc}</p>
    </div>
  );

  return (
    <div className="p-8 bg-gradient-to-br from-gray-50 to-gray-100 min-h-screen">
      {/* Header */}
      <div className="mb-10">
        <h1 className="text-3xl font-bold text-gray-900">
          BIENVENIDO {user?.usuario?.nombre || "Vendedor"}
        </h1>
      </div>

      <AsesorDisponibilidadCard />

      {/* Secciones */}
      {visibleOptions.map((section, i) => (
        <div key={i} className="mb-10">
          <h2 className="text-lg font-semibold text-gray-700 mb-5">
            {section.category}
          </h2>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-6">
            {section.items.map((item, j) => (
              <Card key={j} {...item} color={section.color} />
            ))}
          </div>
        </div>
      ))}

      {visibleOptions.length === 0 && (
        <div className="rounded-xl border border-yellow-200 bg-yellow-50 p-6 text-yellow-800">
          No tienes permisos asignados para este panel.
        </div>
      )}
    </div>
  );
}

export default VendedorPanel;

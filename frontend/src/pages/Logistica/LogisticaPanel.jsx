/* eslint-disable react/prop-types */
import { jwtDecode } from "jwt-decode";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  MdInventory2,
  MdLocalGasStation,
  MdPendingActions,
  MdPhotoCamera,
  MdTaskAlt,
} from "react-icons/md";
import { hasRouteAccess, ROUTE_PERMISSIONS } from "../../config/routePermissions";

function LogisticaPanel() {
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
    }
  }, []);

  const options = [
    {
      label: "Logística",
      title: "Subir foto de factura",
      desc: "Fotografía una factura o nota de venta y registra su categoría, fecha, valor y forma de pago.",
      icon: <MdPhotoCamera className="h-10 w-10 text-emerald-700" />,
      graphic: "bg-emerald-100 ring-emerald-200",
      path: "/logistica-panel/facturas",
    },
    {
      label: "Logística",
      title: "Kilometraje y combustible",
      desc: "Registra combustible, kilometraje y vehículo para mantener actualizado cada recorrido.",
      icon: <MdLocalGasStation className="h-10 w-10 text-amber-700" />,
      graphic: "bg-amber-100 ring-amber-200",
      path: "/logistica-panel/combustible",
    },
    {
      label: "Logística",
      title: "Revisa tus entregas pendientes",
      desc: "Consulta las entregas que todavía requieren gestión y revisa su información antes de completarlas.",
      icon: <MdPendingActions className="h-10 w-10 text-sky-700" />,
      graphic: "bg-sky-100 ring-sky-200",
      path: "/mis-entregas-pendientes",
    },
    {
      label: "Logística",
      title: "Revisa tus entregas realizadas",
      desc: "Revisa el historial de entregas completadas y consulta sus datos de respaldo.",
      icon: <MdTaskAlt className="h-10 w-10 text-violet-700" />,
      graphic: "bg-violet-100 ring-violet-200",
      path: "/mis-entregas-realizadas",
    },
    {
      label: "Logística",
      title: "Stock Contífico",
      desc: "Consulta las existencias disponibles en Contífico, tanto generales como por bodega.",
      icon: <MdInventory2 className="h-10 w-10 text-teal-700" />,
      graphic: "bg-teal-100 ring-teal-200",
      path: "/logistica/stock-contifico",
    },
  ];

  const usuario = user?.usuario;
  const rol = usuario?.rol?.nombre;
  const permisos = usuario?.permisosAsignados || [];
  const visibleOptions = options.filter((item) =>
    hasRouteAccess({
      rol,
      permisos,
      path: item.path,
      permission: ROUTE_PERMISSIONS[item.path],
    }),
  );

  const Card = ({ label, title, desc, icon, graphic, path }) => (
    <div
      onClick={() => navigate(path)}
      className="relative cursor-pointer rounded-2xl border border-green-100 bg-white p-8 shadow-md transition-all duration-300 hover:-translate-y-1 hover:shadow-xl group"
    >
      <div className="absolute right-3 top-3 rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-600">
        {label}
      </div>

      <div className="flex flex-col items-center text-center">
        <div className={`mb-4 flex h-20 w-20 items-center justify-center rounded-2xl ring-1 transition-transform duration-300 group-hover:scale-105 ${graphic}`}>
          {icon}
        </div>

        <h2 className="mb-1 text-2xl font-semibold text-green-600 group-hover:text-green-700">
          {title}
        </h2>

        <p className="mt-2 leading-6 text-gray-600">{desc}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-gray-100 p-8">
      <h1 className="mb-6 text-4xl font-extrabold tracking-tight text-gray-900">
        BIENVENIDO{" "}
        <span className="text-green-600">
          {user?.usuario.nombre || "Vendedor"}
        </span>
      </h1>

      <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
        {visibleOptions.map((item) => (
          <Card key={item.path} {...item} />
        ))}
      </div>

      {visibleOptions.length === 0 && (
        <div className="rounded-xl border border-yellow-200 bg-yellow-50 p-6 text-yellow-800">
          No tienes permisos asignados para este panel.
        </div>
      )}
    </div>
  );
}

export default LogisticaPanel;

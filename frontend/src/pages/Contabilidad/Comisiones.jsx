/* eslint-disable react/prop-types */
import { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { AlertTriangle, BadgeDollarSign, CheckCircle2, Filter, Info, Pencil, Plus, RefreshCw, Search, Trash, X } from "lucide-react";
import { api } from "../../api/client";

const ENDPOINT = "/api/contabilidad/comisiones";
const PERIODOS = [
  { value: "COMISION_SEMANAL", label: "Comisión semanal" },
  { value: "BONO_MENSUAL", label: "Mensual general" },
  { value: "BONO_MENSUAL_4_SEMANAS", label: "4 semanas" },
  { value: "BONO_MENSUAL_5_SEMANAS", label: "5 semanas" },
];
const BONOS = PERIODOS.slice(1);
const emptyFilters = { rolPagoId: "", subgrupo: "", aplicacion: "", q: "", activo: "true" };
const newForm = () => ({
  rolPagoId: "", grupo: "", subgrupo: "", periodo: "COMISION_SEMANAL",
  unidadesVendidas: "", comisionPorEquipo: "", porcentaje: "",
  promedioPorVendedor: "", bono: "", valorAproximado: "", notas: "",
  orden: "", activo: true, metrica: "unidadesVendidas", modoRango: "rango",
  desde: "", hasta: "", sinLimiteSuperior: false, tipoTarifa: "monto",
  aplicacion: "general", usuarioId: "",
});
const money = new Intl.NumberFormat("es-EC", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const percent = new Intl.NumberFormat("es-EC", { style: "percent", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const clean = (value) => String(value || "").trim();
const comparable = (value) => clean(value)
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toUpperCase();
const periodLabel = (value) => PERIODOS.find((item) => item.value === value)?.label || value;
const formatMoney = (value) => value === null || value === undefined || value === "" ? "—" : money.format(Number(value || 0));
const formatCommission = (row) =>
  row.porcentaje !== null && row.porcentaje !== undefined && row.porcentaje !== ""
    ? percent.format(Number(row.porcentaje)) : formatMoney(row.comisionPorEquipo);

const parseExplicitRange = (value) => {
  const original = clean(value);
  if (!original) return { kind: "empty", original };
  const closed = original.match(/^(\d+)\s*(?:-|a)\s*(\d+)$/i);
  if (closed) return { kind: "range", original, from: Number(closed[1]), to: Number(closed[2]), open: false };
  const open = original.match(/^(\d+)\s*(?:\.{3}|…|â€¦)$/i);
  if (open) return { kind: "range", original, from: Number(open[1]), to: null, open: true };
  return { kind: "ambiguous", original };
};
const metric = (row) => clean(row.promedioPorVendedor) ? "promedioPorVendedor" : "unidadesVendidas";
const metricValue = (row) => row[metric(row)] || "";
const metricLabel = (row) => metric(row) === "promedioPorVendedor" ? "Promedio por vendedor" : "Unidades vendidas";
const hasNoUpperLimit = (form) => form.sinLimiteSuperior || clean(form.hasta) === "";
const rangeText = (form) => {
  if (form.modoRango !== "rango") return form[form.metrica];
  if (form.desde === "") return "";
  return hasNoUpperLimit(form) ? `${form.desde}...` : `${form.desde}-${form.hasta}`;
};
const overlaps = (a, b) =>
  a.from <= (b.open ? Infinity : b.to) && b.from <= (a.open ? Infinity : a.to);
const isRoleCompatible = (user, roleId) => {
  const expected = Number(roleId);
  return Number(user?.rolPagoId) === expected ||
    (user?.rolesPago || []).some((role) => Number(role.id) === expected);
};
const groupRows = (items) => {
  const groups = new Map();
  items.forEach((row) => {
    const cargo = row.rolPago?.cargo || row.grupo || "Sin cargo asignado";
    const subgrupo = row.subgrupo || "General";
    const scope = row.usuarioId ? String(row.usuarioId) : "general";
    const key = `${cargo}::${subgrupo}::${scope}`;
    if (!groups.has(key)) groups.set(key, {
      cargo, subgrupo, rows: [], usuario: row.usuario || null,
    });
    groups.get(key).rows.push(row);
  });
  return [...groups.values()].map((group) => ({
    ...group,
    rows: group.rows.sort((a, b) => Number(a.orden || 0) - Number(b.orden || 0)),
  })).sort((a, b) => a.cargo.localeCompare(b.cargo) || a.subgrupo.localeCompare(b.subgrupo));
};

export default function Comisiones() {
  const [rows, setRows] = useState([]);
  const [rolesPago, setRolesPago] = useState([]);
  const [usuarios, setUsuarios] = useState([]);
  const [filters, setFilters] = useState(emptyFilters);
  const [tab, setTab] = useState("semanal");
  const [bonusPeriod, setBonusPeriod] = useState("BONO_MENSUAL");
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(newForm);
  const [saving, setSaving] = useState(false);

  const subgrupos = useMemo(() => [...new Set(rows.map((row) => clean(row.subgrupo)).filter(Boolean))].sort(), [rows]);
  const visible = useMemo(() => rows.filter((row) =>
    row.periodo === (tab === "semanal" ? "COMISION_SEMANAL" : bonusPeriod)
    && (!filters.subgrupo || row.subgrupo === filters.subgrupo)
    && (!filters.aplicacion || (filters.aplicacion === "particular" ? row.usuarioId : !row.usuarioId))),
  [rows, tab, bonusPeriod, filters.subgrupo, filters.aplicacion]);
  const groups = useMemo(() => groupRows(visible), [visible]);
  const summary = useMemo(() => ({
    total: rows.length,
    cargos: new Set(rows.map((row) => row.rolPagoId || row.grupo)).size,
    weekly: rows.filter((row) => row.periodo === "COMISION_SEMANAL").length,
    bonuses: rows.filter((row) => row.periodo !== "COMISION_SEMANAL").length,
  }), [rows]);

  const fetchRows = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(ENDPOINT, { params: {
        rolPagoId: filters.rolPagoId || undefined, q: filters.q || undefined, activo: filters.activo,
      } });
      setRows(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error cargando comisiones", error);
      Swal.fire("Error", "No se pudo cargar la configuración de comisiones", "error");
    } finally { setLoading(false); }
  };
  useEffect(() => {
    fetchRows();
    Promise.all([
      api.get("/api/contabilidad/roles-pago", { params: { activo: "true" } }),
      api.get(`${ENDPOINT}/usuarios-disponibles`),
    ])
      .then(([{ data: roles }, { data: users }]) => {
        setRolesPago(Array.isArray(roles) ? roles : []);
        setUsuarios(Array.isArray(users) ? users : []);
      })
      .catch((error) => {
        console.error("Error cargando roles de pago", error);
        Swal.fire("Error", "No se pudieron cargar los cargos de Roles de Pago", "error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = () => {
    const initial = newForm();
    if (tab === "bonos") initial.periodo = bonusPeriod;
    if (filters.rolPagoId) {
      const selectedRole = rolesPago.find((role) => String(role.id) === String(filters.rolPagoId));
      initial.rolPagoId = filters.rolPagoId;
      initial.grupo = selectedRole?.cargo || "";
    }
    setEditing(null); setForm(initial); setModalOpen(true);
  };
  const openEdit = (row) => {
    const selectedMetric = metric(row);
    const parsed = parseExplicitRange(row[selectedMetric]);
    const roleReference = row.rolPago?.cargo || row.grupo;
    const matchedRole = rolesPago.find((role) =>
      Number(role.id) === Number(row.rolPagoId || row.rolPago?.id) ||
      comparable(role.cargo) === comparable(roleReference),
    );
    setEditing(row);
    setForm({
      ...newForm(), ...row,
      rolPagoId: matchedRole?.id ?? row.rolPagoId ?? row.rolPago?.id ?? "",
      grupo: matchedRole?.cargo || roleReference || "",
      subgrupo: row.subgrupo || "",
      aplicacion: row.usuarioId ? "particular" : "general",
      usuarioId: row.usuarioId ?? "",
      unidadesVendidas: row.unidadesVendidas || "", promedioPorVendedor: row.promedioPorVendedor || "",
      comisionPorEquipo: row.comisionPorEquipo ?? "", porcentaje: row.porcentaje ?? "",
      bono: row.bono ?? "", valorAproximado: row.valorAproximado || "", notas: row.notas || "",
      metrica: selectedMetric, modoRango: parsed.kind === "range" ? "rango" : "original",
      desde: parsed.kind === "range" ? String(parsed.from) : "",
      hasta: parsed.kind === "range" && parsed.to !== null ? String(parsed.to) : "",
      sinLimiteSuperior: parsed.kind === "range" && parsed.open,
      tipoTarifa: row.porcentaje !== null && row.porcentaje !== undefined && row.porcentaje !== "" ? "porcentaje" : "monto",
    });
    setModalOpen(true);
  };
  const closeModal = () => { setModalOpen(false); setEditing(null); setForm(newForm()); };

  const validate = async () => {
    if (!form.rolPagoId) return "Selecciona un cargo de Roles de Pago.";
    const particular = form.aplicacion === "particular";
    if (particular) {
      if (form.periodo !== "COMISION_SEMANAL") return "Una regla particular solo puede ser semanal.";
      if (!form.usuarioId) return "Selecciona el usuario al que aplica la tabla particular.";
      const selectedUser = usuarios.find((user) => Number(user.id) === Number(form.usuarioId));
      if (!selectedUser || !isRoleCompatible(selectedUser, form.rolPagoId)) return "El usuario no tiene asignado el cargo seleccionado.";
      if (form.modoRango !== "rango") return "Las comisiones particulares requieren rangos explícitos.";
      if (form.tipoTarifa !== "monto") return "La comisión particular debe expresarse en dólares por equipo.";
    }
    const text = rangeText(form);
    if (!clean(text)) return "Ingresa el rango o el valor original de la regla.";
    if (form.modoRango === "rango") {
      const from = Number(form.desde);
      const noUpperLimit = hasNoUpperLimit(form);
      const to = noUpperLimit ? null : Number(form.hasta);
      if (!Number.isInteger(from) || from < 0) return "Desde debe ser una cantidad entera no negativa.";
      if (!noUpperLimit && (!Number.isInteger(to) || to < 0)) return "Hasta debe ser una cantidad entera no negativa.";
      if (!noUpperLimit && from > to) return "Desde no puede ser mayor que Hasta.";
      if (form.activo) {
        const { data } = await api.get(ENDPOINT, { params: { rolPagoId: form.rolPagoId, periodo: form.periodo, activo: "true" } });
        const current = parseExplicitRange(text);
        const conflict = (Array.isArray(data) ? data : []).find((row) => {
          if (editing && row.id === editing.id) return false;
          if (particular) {
            if (Number(row.usuarioId) !== Number(form.usuarioId)) return false;
            const candidate = parseExplicitRange(row.unidadesVendidas);
            return candidate.kind === "range" && overlaps(current, candidate);
          }
          if (row.usuarioId) return false;
          if (clean(row.subgrupo) !== clean(form.subgrupo) || metric(row) !== form.metrica) return false;
          const candidate = parseExplicitRange(row[form.metrica]);
          return candidate.kind === "range" && overlaps(current, candidate);
        });
        if (conflict) {
          return `El rango se solapa con la regla activa “${conflict[form.metrica]}” del mismo ámbito.`;
        }
      }
    }
    const weekly = form.periodo === "COMISION_SEMANAL";
    const tariff = form.tipoTarifa === "porcentaje" ? form.porcentaje : form.comisionPorEquipo;
    if (weekly && (tariff === "" || !Number.isFinite(Number(tariff)) || Number(tariff) < 0)) return "Ingresa una tarifa válida, igual o mayor que cero.";
    if (!weekly && (form.bono === "" || !Number.isFinite(Number(form.bono)) || Number(form.bono) < 0)) return "Ingresa un bono válido, igual o mayor que cero.";
    return null;
  };
  const handleSave = async () => {
    setSaving(true);
    try {
      const error = await validate();
      if (error) { await Swal.fire("Revisa la regla", error, "warning"); return; }
      const text = rangeText(form);
      const weekly = form.periodo === "COMISION_SEMANAL";
      const payload = {
        rolPagoId: Number(form.rolPagoId), grupo: form.grupo,
        subgrupo: form.aplicacion === "particular" ? null : form.subgrupo,
        usuarioId: form.aplicacion === "particular" ? Number(form.usuarioId) : null,
        periodo: form.periodo,
        unidadesVendidas: form.metrica === "unidadesVendidas" ? text : "",
        promedioPorVendedor: form.metrica === "promedioPorVendedor" ? text : "",
        comisionPorEquipo: weekly && form.tipoTarifa === "monto" ? form.comisionPorEquipo : null,
        porcentaje: weekly && form.tipoTarifa === "porcentaje" ? form.porcentaje : null,
        bono: weekly ? null : form.bono,
        valorAproximado: form.aplicacion === "particular" ? null : form.valorAproximado,
        notas: form.aplicacion === "particular" ? null : form.notas,
        orden: form.aplicacion === "particular" ? 0 : (form.orden === "" ? 0 : form.orden),
        activo: form.activo,
      };
      if (editing) await api.put(`${ENDPOINT}/${editing.id}`, payload);
      else await api.post(ENDPOINT, payload);
      await Swal.fire("Listo", "Configuración guardada correctamente", "success");
      closeModal(); fetchRows();
    } catch (error) {
      console.error("Error guardando comisión", error);
      Swal.fire("Error", error.response?.data?.message || "No se pudo guardar la configuración", "error");
    } finally { setSaving(false); }
  };
  const deactivate = async (row) => {
    const result = await Swal.fire({
      title: "Desactivar configuración", text: `${row.rolPago?.cargo || row.grupo} · ${periodLabel(row.periodo)}`,
      icon: "warning", showCancelButton: true, confirmButtonText: "Desactivar", cancelButtonText: "Cancelar",
    });
    if (!result.isConfirmed) return;
    try {
      await api.delete(`${ENDPOINT}/${row.id}`);
      await Swal.fire("Desactivada", "La configuración fue desactivada", "success");
      fetchRows();
    } catch (error) {
      console.error("Error desactivando comisión", error);
      Swal.fire("Error", "No se pudo desactivar la configuración", "error");
    }
  };

  return <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
    <div className="mx-auto max-w-7xl space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-emerald-700"><BadgeDollarSign size={18} /> Contabilidad</div>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">Rangos de comisiones</h1>
            <p className="mt-1 text-sm leading-6 text-slate-600">Consulta qué tarifa corresponde a cada rango sin alterar las reglas de nómina ni sus referencias históricas.</p>
          </div>
          <button type="button" onClick={openCreate} aria-label="Crear una nueva regla de comisión o bono" className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"><Plus size={17} /> Nueva regla</button>
        </div>
      </section>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label="Registros cargados" value={summary.total} /><Metric label="Cargos" value={summary.cargos} />
        <Metric label="Reglas semanales" value={summary.weekly} /><Metric label="Bonos" value={summary.bonuses} />
      </div>
      <Filters filters={filters} setFilters={setFilters} roles={rolesPago} subgroups={subgrupos} apply={fetchRows} />
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex gap-6 border-b border-slate-200 px-5 pt-4" role="tablist">
          <Tab active={tab === "semanal"} onClick={() => setTab("semanal")}>Comisión semanal</Tab>
          <Tab active={tab === "bonos"} onClick={() => setTab("bonos")}>Bonos mensuales</Tab>
        </div>
        {tab === "bonos" && <div className="flex flex-wrap gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          {BONOS.map((item) => <button key={item.value} type="button" onClick={() => setBonusPeriod(item.value)} aria-pressed={bonusPeriod === item.value} className={`rounded-full px-3 py-1.5 text-sm font-medium ${bonusPeriod === item.value ? "bg-emerald-600 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{item.label}</button>)}
        </div>}
        <div className="flex gap-3 border-b border-slate-200 bg-amber-50 px-5 py-3 text-sm leading-5 text-amber-950">
          <Info className="mt-0.5 shrink-0" size={18} /><p><strong>Cómo leer la base:</strong> “Promedio por vendedor” confirma una métrica individual. “Unidades vendidas” conserva el nombre original y no confirma por sí solo si el total corresponde a un vendedor o al equipo completo. El subgrupo identifica el tamaño del equipo.</p>
        </div>
        <div className="space-y-5 p-4 sm:p-5">
          {loading ? <div className="py-12 text-center text-sm text-slate-500">Cargando configuración...</div>
            : groups.length ? groups.map((group) => <RuleGroup key={`${group.cargo}-${group.subgrupo}-${group.usuario?.id || "general"}`} group={group} weekly={tab === "semanal"} edit={openEdit} deactivate={deactivate} />)
              : <div className="py-12 text-center text-sm text-slate-500">No hay reglas para esta combinación de filtros y pestaña.</div>}
        </div>
      </section>
    </div>
    {modalOpen && <RuleModal editing={editing} form={form} setForm={setForm} roles={rolesPago} users={usuarios} subgroups={subgrupos} saving={saving} close={closeModal} save={handleSave} />}
  </div>;
}

function Metric({ label, value }) {
  return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold text-slate-900">{value}</p></div>;
}
function Tab({ active, onClick, children }) {
  return <button type="button" role="tab" aria-selected={active} onClick={onClick} className={`border-b-2 px-1 pb-3 text-sm font-semibold ${active ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500"}`}>{children}</button>;
}
function Filters({ filters, setFilters, roles, subgroups, apply }) {
  const control = "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100";
  return <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800"><Filter size={18} /> Filtrar reglas</div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[200px_200px_190px_1fr_140px_auto]">
      <Field label="Cargo"><select aria-label="Filtrar por cargo" value={filters.rolPagoId} onChange={(e) => setFilters({ ...filters, rolPagoId: e.target.value, subgrupo: "" })} className={control}><option value="">Todos los cargos</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.cargo}</option>)}</select></Field>
      <Field label="Tamaño de equipo / subgrupo"><select aria-label="Filtrar por tamaño de equipo" value={filters.subgrupo} onChange={(e) => setFilters({ ...filters, subgrupo: e.target.value })} className={control}><option value="">Todos los tamaños</option>{subgroups.map((value) => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Aplicación"><select aria-label="Filtrar por aplicación" value={filters.aplicacion} onChange={(e) => setFilters({ ...filters, aplicacion: e.target.value })} className={control}><option value="">Generales y particulares</option><option value="general">General del cargo</option><option value="particular">Usuario específico</option></select></Field>
      <Field label="Búsqueda"><span className="relative block"><Search className="absolute left-3 top-2.5 text-slate-400" size={18} /><input aria-label="Buscar reglas" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} onKeyDown={(e) => e.key === "Enter" && apply()} placeholder="Cargo, rango, referencia o notas" className={`${control} pl-10`} /></span></Field>
      <Field label="Estado"><select aria-label="Filtrar por estado" value={filters.activo} onChange={(e) => setFilters({ ...filters, activo: e.target.value })} className={control}><option value="true">Activas</option><option value="false">Inactivas</option><option value="todos">Todas</option></select></Field>
      <button type="button" onClick={apply} aria-label="Aplicar filtros" className="mt-auto inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"><RefreshCw size={16} /> Aplicar</button>
    </div>
  </section>;
}

function RuleGroup({ group, weekly, edit, deactivate }) {
  return <article className="overflow-hidden rounded-xl border border-slate-200">
    <header className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-bold text-slate-900">{group.cargo}</h2>{group.usuario && <p className="mt-1 text-sm font-semibold text-violet-700">Regla particular · {group.usuario.nombre}</p>}</div><div className="flex gap-2"><span className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${group.usuario ? "bg-violet-100 text-violet-800" : "bg-emerald-100 text-emerald-800"}`}>{group.usuario ? "Usuario específico" : "General del cargo"}</span>{!group.usuario && <span className="w-fit rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">{group.subgrupo === "General" ? "Sin subgrupo" : group.subgrupo}</span>}</div></header>
    <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-left text-sm">
      <thead className="text-xs uppercase tracking-wide text-slate-500"><tr>
        {weekly ? <><th className="px-4 py-3">Desde</th><th className="px-4 py-3">Hasta</th><th className="px-4 py-3">Comisión por equipo ($) o porcentaje (%)</th></> : <><th className="px-4 py-3">Condición / meta</th><th className="px-4 py-3">Métrica</th><th className="px-4 py-3">Bono</th></>}
        <th className="px-4 py-3">Referencia original</th><th className="px-4 py-3 text-right">Acciones</th>
      </tr></thead>
      <tbody className="divide-y divide-slate-200">{group.rows.map((row) => <RuleRow key={row.id} row={row} weekly={weekly} edit={edit} deactivate={deactivate} />)}</tbody>
    </table></div>
  </article>;
}
function RuleRow({ row, weekly, edit, deactivate }) {
  const original = metricValue(row);
  const parsed = parseExplicitRange(original);
  const reference = [row.valorAproximado, row.notas].filter(Boolean).join(" · ");
  const ambiguous = <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900"><AlertTriangle size={14} />{original || "Sin valor"} · pendiente de definir</span>;
  return <tr className={row.activo ? "bg-white align-top" : "bg-slate-100 text-slate-500 align-top"}>
    {weekly ? <><td className="px-4 py-4 font-semibold">{parsed.kind === "range" ? parsed.from : ambiguous}</td><td className="px-4 py-4">{parsed.kind === "range" ? (parsed.open ? "En adelante" : parsed.to) : "Por definir"}</td><td className="px-4 py-4"><p className="font-bold text-emerald-700">{formatCommission(row)}</p>{parsed.kind === "range" && <p className="mt-1 text-xs text-slate-500">De {parsed.from} {parsed.open ? "en adelante" : `a ${parsed.to}`} equipos → {formatCommission(row)} {row.porcentaje == null ? "por equipo" : ""}</p>}</td></>
      : <><td className="px-4 py-4 font-semibold">{parsed.kind === "range" ? `De ${parsed.from} ${parsed.open ? "en adelante" : `a ${parsed.to}`}` : ambiguous}</td><td className="px-4 py-4">{metricLabel(row)}</td><td className="px-4 py-4 font-bold text-emerald-700">{formatMoney(row.bono)}</td></>}
    <td className="max-w-sm px-4 py-4"><p className="font-medium">{original || "—"}</p><p className="mt-1 text-xs leading-5 text-slate-500">{reference || "Sin valor aproximado ni notas"}</p>{!row.activo && <span className="mt-2 inline-block rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold">Inactiva</span>}</td>
    <td className="px-4 py-4"><div className="flex justify-end gap-2"><button type="button" onClick={() => edit(row)} aria-label={`Editar regla ${original || row.id}`} title="Editar" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700"><Pencil size={16} /></button>{row.activo && <button type="button" onClick={() => deactivate(row)} aria-label={`Desactivar regla ${original || row.id}`} title="Desactivar" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700"><Trash size={16} /></button>}</div></td>
  </tr>;
}

function RuleModal({ editing, form, setForm, roles, users, subgroups, saving, close, save }) {
  const weekly = form.periodo === "COMISION_SEMANAL";
  const preview = rangeText(form);
  const parsed = parseExplicitRange(preview);
  const compatibleUsers = users.filter((user) => isRoleCompatible(user, form.rolPagoId));
  const currentRoleIsMissing = Boolean(form.rolPagoId) &&
    !roles.some((role) => String(role.id) === String(form.rolPagoId));
  const control = "w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100";
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 px-3 py-5" role="dialog" aria-modal="true" aria-labelledby="rule-title">
    <div className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
      <div className="sticky top-0 z-10 flex justify-between border-b border-slate-200 bg-white px-5 py-4"><div><h2 id="rule-title" className="text-lg font-bold">{editing ? "Editar regla" : "Nueva regla"}</h2><p className="text-sm text-slate-500">Solo se muestran los campos aplicables al tipo seleccionado.</p></div><button type="button" onClick={close} aria-label="Cerrar formulario" className="h-9 w-9 rounded-lg border border-slate-200"><X className="mx-auto" size={18} /></button></div>
      <div className="space-y-6 p-5">
        <section className="grid gap-4 sm:grid-cols-2">
          <Field label="Aplicación" help="Una tabla particular reemplaza la general mientras esté activa para el usuario seleccionado." className="sm:col-span-2"><select value={form.aplicacion} onChange={(e) => { const particular = e.target.value === "particular"; setForm({ ...form, aplicacion: e.target.value, usuarioId: "", periodo: particular ? "COMISION_SEMANAL" : form.periodo, tipoTarifa: particular ? "monto" : form.tipoTarifa, modoRango: particular ? "rango" : form.modoRango, subgrupo: particular ? "" : form.subgrupo, valorAproximado: particular ? "" : form.valorAproximado, orden: particular ? "" : form.orden, notas: particular ? "" : form.notas }); }} className={control}><option value="general">General del cargo</option><option value="particular">Usuario específico</option></select></Field>
          <Field label="Cargo / Rol de pago" help="Se guarda usando el rolPagoId existente."><select value={form.rolPagoId} onChange={(e) => { const role = roles.find((item) => String(item.id) === e.target.value); setForm({ ...form, rolPagoId: e.target.value, grupo: role?.cargo || "" }); }} className={control}><option value="">Selecciona un cargo</option>{currentRoleIsMissing && <option value={form.rolPagoId}>{form.grupo || `Cargo ${form.rolPagoId}`} (cargo guardado)</option>}{roles.map((role) => <option key={role.id} value={role.id}>{role.cargo}</option>)}</select></Field>
          {form.aplicacion !== "particular" && <Field label="Tamaño de equipo / subgrupo" help="Usa el texto existente; no crea un catálogo nuevo."><input list="subgroups" value={form.subgrupo} onChange={(e) => setForm({ ...form, subgrupo: e.target.value })} placeholder="Ej. 3 vendedores" className={control} /><datalist id="subgroups">{subgroups.map((value) => <option key={value} value={value} />)}</datalist></Field>}
          {form.aplicacion === "particular" && <Field label="Usuario" help="Se muestran únicamente usuarios con el cargo seleccionado."><select value={form.usuarioId} onChange={(e) => setForm({ ...form, usuarioId: e.target.value })} className={control}><option value="">Selecciona un usuario</option>{compatibleUsers.map((user) => <option key={user.id} value={user.id}>{user.nombre}</option>)}</select></Field>}
          <Field label="Tipo y periodo" className="sm:col-span-2"><select value={form.periodo} disabled={form.aplicacion === "particular"} onChange={(e) => setForm({ ...form, periodo: e.target.value, metrica: e.target.value === "COMISION_SEMANAL" ? "unidadesVendidas" : form.metrica })} className={control}>{(form.aplicacion === "particular" ? PERIODOS.slice(0, 1) : PERIODOS).map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
        </section>
        <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <h3 className="text-sm font-bold uppercase tracking-wide text-slate-600">Condición de la regla</h3>
          {!weekly && <div className="mt-4"><Field label="Métrica"><select value={form.metrica} onChange={(e) => setForm({ ...form, metrica: e.target.value })} className={control}><option value="unidadesVendidas">Unidades vendidas</option><option value="promedioPorVendedor">Promedio por vendedor</option></select></Field></div>}
          <div className="mt-4 flex flex-wrap gap-4"><label className="flex gap-2 text-sm font-medium"><input type="radio" checked={form.modoRango === "rango"} onChange={() => setForm({ ...form, modoRango: "rango" })} />Rango explícito</label>{form.aplicacion !== "particular" && <label className="flex gap-2 text-sm font-medium"><input type="radio" checked={form.modoRango === "original"} onChange={() => setForm({ ...form, modoRango: "original" })} />Texto original / condición especial</label>}</div>
          {form.modoRango === "rango" ? <div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Desde" help="Entero no negativo."><input type="number" min="0" step="1" value={form.desde} onChange={(e) => setForm({ ...form, desde: e.target.value })} className={control} /></Field><Field label="Hasta" help={hasNoUpperLimit(form) ? "Vacío: el rango no tiene límite superior." : "Igual o mayor que Desde."}><input type="number" min="0" step="1" disabled={form.sinLimiteSuperior} value={form.hasta} onChange={(e) => setForm({ ...form, hasta: e.target.value })} placeholder="Vacío = sin límite" className={control} /></Field><label className="flex gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={form.sinLimiteSuperior} onChange={(e) => setForm({ ...form, sinLimiteSuperior: e.target.checked, hasta: e.target.checked ? "" : form.hasta })} />Sin límite superior</label></div>
            : <div className="mt-4"><Field label="Valor original" help="Conserva números aislados, “equipo extra” y condiciones especiales."><input value={form[form.metrica]} onChange={(e) => setForm({ ...form, [form.metrica]: e.target.value })} className={control} /></Field></div>}
          {preview && <div className="mt-4 flex gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm">{parsed.kind === "range" ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<span><strong>Previsualización:</strong> {parsed.kind === "range" ? `De ${parsed.from} ${parsed.open ? "en adelante" : `a ${parsed.to}`}` : `${preview} (valor original pendiente de definir como rango)`}</span></div>}
        </section>
        <section className="grid gap-4 sm:grid-cols-2">
          {weekly ? <><Field label="Tipo de tarifa"><select value={form.tipoTarifa} disabled={form.aplicacion === "particular"} onChange={(e) => setForm({ ...form, tipoTarifa: e.target.value })} className={control}><option value="monto">Comisión por equipo ($)</option>{form.aplicacion !== "particular" && <option value="porcentaje">Porcentaje (%)</option>}</select></Field>{form.tipoTarifa === "monto" ? <Field label="Comisión por equipo ($)"><input type="number" min="0" step="0.0001" value={form.comisionPorEquipo} onChange={(e) => setForm({ ...form, comisionPorEquipo: e.target.value })} className={control} /></Field> : <Field label="Porcentaje (valor decimal)" help="0.01 se presenta como 1%."><input type="number" min="0" step="0.0001" value={form.porcentaje} onChange={(e) => setForm({ ...form, porcentaje: e.target.value })} className={control} /></Field>}</>
            : <Field label="Bono ($)"><input type="number" min="0" step="0.01" value={form.bono} onChange={(e) => setForm({ ...form, bono: e.target.value })} className={control} /></Field>}
          {form.aplicacion !== "particular" && <><Field label="Referencia original" help="valorAproximado no es un cálculo verificado."><input value={form.valorAproximado} onChange={(e) => setForm({ ...form, valorAproximado: e.target.value })} className={control} /></Field><Field label="Orden"><input type="number" step="1" value={form.orden} onChange={(e) => setForm({ ...form, orden: e.target.value })} className={control} /></Field><Field label="Notas / condiciones" className="sm:col-span-2"><textarea rows={3} value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} className={control} /></Field></>}
          <label className="flex gap-2 text-sm font-semibold"><input type="checkbox" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />Regla activa</label>
        </section>
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-5 py-4"><button type="button" onClick={close} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold">Cancelar</button><button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving && <RefreshCw className="animate-spin" size={16} />}{editing ? "Guardar cambios" : "Crear regla"}</button></div>
    </div>
  </div>;
}
function Field({ label, help, className = "", children }) {
  return <label className={`block space-y-1.5 ${className}`}><span className="text-sm font-semibold text-slate-700">{label}</span>{children}{help && <span className="block text-xs leading-5 text-slate-500">{help}</span>}</label>;
}

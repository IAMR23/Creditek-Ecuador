import { useCallback, useEffect, useMemo, useState } from "react";
import PropTypes from "prop-types";
import Swal from "sweetalert2";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  History,
  ImagePlus,
  ListFilter,
  LoaderCircle,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCcw,
  Save,
  Search,
  Send,
  SlidersHorizontal,
  Smartphone,
  Timer,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import api from "../../api/client";
import { useAuthUser } from "../../utils/useAuthUser";
import {
  nationalPhone,
  normalizeEcuadorMobilePhone,
  parseExternalPhoneValues,
} from "../../utils/ghlBroadcastPhones";

const PAGE_SIZE = 25;
const PAGE_SIZE_OPTIONS = [10, 15, 25, 50];
const FILTER_FIELDS = [
  { value: "tags", label: "Etiqueta" },
  { value: "source", label: "Origen" },
  { value: "query", label: "Nombre, telefono o correo" },
  { value: "firstName", label: "Nombre" },
  { value: "lastName", label: "Apellido" },
  { value: "email", label: "Correo electronico" },
  { value: "phone", label: "Telefono" },
  { value: "pipelineStageId", label: "Etapa del pipeline" },
  { value: "dateAdded", label: "Fecha de creacion en GHL" },
];
const FILTER_OPERATORS = [
  { value: "eq", label: "Es" },
  { value: "not_eq", label: "No es" },
  { value: "contains", label: "Contiene" },
  { value: "not_contains", label: "No contiene" },
];
const DATE_RANGE_OPERATOR = { value: "range", label: "Entre" };
const EXECUTION_STATUS = {
  pending: "Pendiente",
  running: "En curso",
  completed: "Completada",
  partial: "Completada con novedades",
  cancelled: "Cancelada",
};
const DETAIL_STATUS = {
  pending: "Pendiente",
  processing: "Procesando",
  sent: "Enviado",
  failed: "Fallido",
  cancelled: "Cancelado",
  excluded: "Excluido",
  error: "Error",
  synced: "Sincronizado",
  not_processed: "Sin procesar",
};
let filterRuleSequence = 0;
let messageVariantSequence = 0;

const errorMessage = (error) =>
  error.response?.data?.message || error.message || "No se pudo completar la operacion";

const INSTANCE_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const DISABLED_INSTANCE_SLOTS = [10];
const initialInstances = () => INSTANCE_SLOTS.map((index) => ({
  index,
  selected: false,
  disabled: DISABLED_INSTANCE_SLOTS.includes(index),
}));
const newFilterRule = (values = {}) => ({
  key: `filter-rule-${filterRuleSequence += 1}`,
  field: "tags",
  operator: "eq",
  value: "",
  pipelineId: "",
  ...values,
});
const emptySmartListForm = () => ({ nombre: "", logic: "AND", rules: [newFilterRule()] });
const newMessageVariant = (content = "") => ({
  key: `message-variant-${messageVariantSequence += 1}`,
  content,
  imageUrl: "",
  imageName: "",
});
const emptySavedMessageForm = () => ({
  nombre: "",
  contenido: "",
  categoriaId: "",
  imagenUrl: "",
  imagenNombre: "",
});
const resolveMediaUrl = (value) => {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  try {
    return new URL(value, api.defaults.baseURL || window.location.origin).toString();
  } catch {
    return value;
  }
};
const toDateTimeLocal = (date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(date));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}T${values.hour}:${values.minute}`;
};
const parseEcuadorDateTime = (value) => new Date(`${value}${String(value).length === 16 ? ":00" : ""}-05:00`);
const formatDateTime = (value) => value
  ? new Date(value).toLocaleString("es-EC", { dateStyle: "short", timeStyle: "short", timeZone: "America/Guayaquil" })
  : "-";
const keepExternalSelections = (contacts) => Object.fromEntries(
  Object.entries(contacts).filter(([, contact]) => contact.external),
);
const executionStatusLabel = (item) => {
  if (item?.estado === "pending" && item?.scheduledAt && new Date(item.scheduledAt) > new Date()) {
    return "Programada";
  }
  return EXECUTION_STATUS[item?.estado] || item?.estado || "-";
};

const contactStatus = (contact) => {
  if (contact.canSend) {
    return <span className="rounded-full bg-green-100 px-2 py-1 text-xs font-bold text-green-800">Disponible</span>;
  }
  return (
    <span title={contact.blockedReason || "No disponible"} className="rounded-full bg-red-100 px-2 py-1 text-xs font-bold text-red-700">
      No disponible
    </span>
  );
};

export default function Difusiones() {
  const authUser = useAuthUser();
  const role = String(authUser?.rol?.nombre || "").trim().toLowerCase();
  const isAdmin = role === "admin" || role === "administrador";
  const initialTab = new URLSearchParams(window.location.search).get("tab");
  const [mainTab, setMainTab] = useState(["difusiones", "clientes-piso", "tiktok"].includes(initialTab) ? initialTab : "difusiones");
  const [messageHub, setMessageHub] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [searchDraft, setSearchDraft] = useState("");
  const [query, setQuery] = useState("");
  const [smartLists, setSmartLists] = useState([]);
  const [ghlTags, setGhlTags] = useState([]);
  const [pipelines, setPipelines] = useState([]);
  const [activeSmartListId, setActiveSmartListId] = useState(null);
  const [editingSmartListId, setEditingSmartListId] = useState(null);
  const [smartListForm, setSmartListForm] = useState(emptySmartListForm);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [selectedContacts, setSelectedContacts] = useState({});
  const [externalPhoneDraft, setExternalPhoneDraft] = useState("");
  const [externalPhoneNotice, setExternalPhoneNotice] = useState("");
  const [phoneFileLoading, setPhoneFileLoading] = useState(false);
  const [instances, setInstances] = useState(initialInstances);
  const [messages, setMessages] = useState(() => [newMessageVariant()]);
  const [savedMessages, setSavedMessages] = useState([]);
  const [categories, setCategories] = useState([]);
  const [libraryCategoryId, setLibraryCategoryId] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [savedMessageForm, setSavedMessageForm] = useState(emptySavedMessageForm);
  const [editingSavedMessageId, setEditingSavedMessageId] = useState(null);
  const [savedMessageEditorOpen, setSavedMessageEditorOpen] = useState(false);
  const [preview, setPreview] = useState(null);
  const [activeExecutions, setActiveExecutions] = useState([]);
  const [batchSize, setBatchSize] = useState(3);
  const [intervalMinutes, setIntervalMinutes] = useState(5);
  const [sendMode, setSendMode] = useState("immediate");
  const [scheduledAt, setScheduledAt] = useState("");
  const [executionHistory, setExecutionHistory] = useState([]);
  const [historyDetail, setHistoryDetail] = useState(null);
  const [historyPagination, setHistoryPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [historyPage, setHistoryPage] = useState(1);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [contactsLoading, setContactsLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [smartListsLoading, setSmartListsLoading] = useState(false);
  const [tagsLoading, setTagsLoading] = useState(false);
  const [pipelinesLoading, setPipelinesLoading] = useState(false);
  const [savingSmartList, setSavingSmartList] = useState(false);
  const [savedMessagesLoading, setSavedMessagesLoading] = useState(false);
  const [savingSavedMessage, setSavingSavedMessage] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [uploadingImageKey, setUploadingImageKey] = useState(null);
  const [error, setError] = useState("");

  const selectedList = useMemo(() => Object.values(selectedContacts), [selectedContacts]);
  const externalSelectedList = useMemo(
    () => selectedList.filter((contact) => contact.external),
    [selectedList],
  );
  const selectedInstances = useMemo(
    () => instances.filter((instance) => instance.selected),
    [instances],
  );
  const instanceLabel = useCallback((index) => `Instancia ${index}`, []);
  const activeSmartList = useMemo(
    () => smartLists.find((list) => String(list.id) === String(activeSmartListId)) || null,
    [activeSmartListId, smartLists],
  );
  const messageContents = messages.map((item) => item.content);
  const libraryMessages = useMemo(
    () => savedMessages.filter((item) => !libraryCategoryId || String(item.categoriaId) === String(libraryCategoryId)),
    [libraryCategoryId, savedMessages],
  );
  const allMessagesValid = messageContents.length > 0
    && messageContents.every((content) => content.trim());
  const effectiveBatchSize = Math.min(batchSize, selectedInstances.length);
  const estimatedBatches = selectedList.length && effectiveBatchSize > 0
    ? Math.ceil(selectedList.length / effectiveBatchSize)
    : 0;
  const estimatedMinutes = estimatedBatches > 0
    ? Math.max(0, estimatedBatches - 1) * intervalMinutes
    : 0;
  const scheduleIsValid = sendMode === "immediate"
    || (scheduledAt && parseEcuadorDateTime(scheduledAt).getTime() >= Date.now() - 60 * 1000);

  const invalidatePreview = () => {
    setPreview(null);
  };

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/api/ghl/difusiones/estado");
      setMessageHub(response.data.messageHub || null);
    } catch (requestError) {
      setMessageHub(null);
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadContacts = useCallback(async () => {
    setContactsLoading(true);
    setError("");
    try {
      const endpoint = activeSmartListId
        ? `/api/ghl/difusiones/listas/${activeSmartListId}/contactos`
        : "/api/ghl/difusiones/contactos";
      const response = await api.get(endpoint, {
        params: activeSmartListId
          ? { page, pageSize }
          : { query, page, pageSize },
      });
      setContacts(response.data.contacts || []);
      setPagination(response.data.pagination || { page, pageSize, total: 0, totalPages: 1 });
    } catch (requestError) {
      setContacts([]);
      setError(errorMessage(requestError));
    } finally {
      setContactsLoading(false);
    }
  }, [activeSmartListId, page, pageSize, query]);

  const loadSmartLists = useCallback(async () => {
    if (!isAdmin) return;
    setSmartListsLoading(true);
    try {
      const response = await api.get("/api/ghl/difusiones/listas");
      setSmartLists(response.data.listas || []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSmartListsLoading(false);
    }
  }, [isAdmin]);

  const loadGhlTags = useCallback(async () => {
    if (!isAdmin) return;
    setTagsLoading(true);
    try {
      const response = await api.get("/api/ghl/difusiones/etiquetas");
      setGhlTags(response.data.tags || []);
    } catch (requestError) {
      setGhlTags([]);
      setError(errorMessage(requestError));
    } finally {
      setTagsLoading(false);
    }
  }, [isAdmin]);

  const loadPipelines = useCallback(async () => {
    if (!isAdmin) return;
    setPipelinesLoading(true);
    try {
      const response = await api.get("/api/ghl/difusiones/catalogos/pipelines");
      setPipelines(response.data.pipelines || []);
    } catch (requestError) {
      setPipelines([]);
      setError(errorMessage(requestError));
    } finally {
      setPipelinesLoading(false);
    }
  }, [isAdmin]);

  const loadSavedMessages = useCallback(async () => {
    if (!isAdmin) return;
    setSavedMessagesLoading(true);
    try {
      const response = await api.get("/api/ghl/difusiones/mensajes");
      setSavedMessages(response.data.mensajes || []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSavedMessagesLoading(false);
    }
  }, [isAdmin]);

  const loadCategories = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const response = await api.get("/api/ghl/difusiones/categorias");
      setCategories(response.data.categorias || []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, [isAdmin]);

  const loadActiveExecution = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const response = await api.get("/api/ghl/difusiones/ejecuciones/activa");
      const executions = response.data.executions
        || (response.data.execution ? [response.data.execution] : []);
      setActiveExecutions(executions);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  }, [isAdmin]);

  const loadExecutionHistory = useCallback(async () => {
    if (!isAdmin) return;
    setHistoryLoading(true);
    try {
      const response = await api.get("/api/ghl/difusiones/ejecuciones", {
        params: { page: historyPage, pageSize: 10 },
      });
      setExecutionHistory(response.data.executions || []);
      setHistoryPagination(response.data.pagination || {
        page: historyPage,
        pageSize: 10,
        total: 0,
        totalPages: 1,
      });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setHistoryLoading(false);
    }
  }, [historyPage, isAdmin]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    loadSmartLists();
  }, [loadSmartLists]);

  useEffect(() => {
    loadGhlTags();
  }, [loadGhlTags]);

  useEffect(() => {
    loadPipelines();
  }, [loadPipelines]);

  useEffect(() => {
    loadSavedMessages();
  }, [loadSavedMessages]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    loadActiveExecution();
  }, [loadActiveExecution]);

  useEffect(() => {
    loadExecutionHistory();
  }, [loadExecutionHistory]);

  useEffect(() => {
    if (!activeExecutions.length) return undefined;
    const refresh = () => {
      loadActiveExecution();
      loadExecutionHistory();
    };
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  }, [activeExecutions.length, loadActiveExecution, loadExecutionHistory]);

  const toggleContact = (contact) => {
    if (!contact.canSend) return;
    invalidatePreview();
    setSelectedContacts((current) => {
      const next = { ...current };
      if (next[contact.id]) delete next[contact.id];
      else {
        const phone = normalizeEcuadorMobilePhone(contact.phone);
        if (phone) {
          Object.entries(next).forEach(([id, selected]) => {
            if (selected.external && normalizeEcuadorMobilePhone(selected.phone) === phone) delete next[id];
          });
        }
        next[contact.id] = contact;
      }
      return next;
    });
  };

  const eligiblePageContacts = contacts.filter((contact) => contact.canSend);
  const allPageSelected = eligiblePageContacts.length > 0 && eligiblePageContacts.every((contact) => selectedContacts[contact.id]);

  const toggleCurrentPage = () => {
    invalidatePreview();
    setSelectedContacts((current) => {
      const next = { ...current };
      eligiblePageContacts.forEach((contact) => {
        if (allPageSelected) delete next[contact.id];
        else if (Object.keys(next).length < 100) next[contact.id] = contact;
      });
      return next;
    });
  };

  const addExternalPhoneValues = (values) => {
    const phoneNumbers = parseExternalPhoneValues(values);
    if (!phoneNumbers.length) {
      setExternalPhoneNotice("No se encontraron numeros moviles ecuatorianos validos en formato 09... o +593...");
      return;
    }

    const next = { ...selectedContacts };
    const existingPhones = new Set(
      Object.values(next).map((contact) => normalizeEcuadorMobilePhone(contact.phone)).filter(Boolean),
    );
    let added = 0;
    let duplicates = 0;
    let omitted = 0;
    phoneNumbers.forEach((phone) => {
      if (existingPhones.has(phone)) {
        duplicates += 1;
        return;
      }
      if (Object.keys(next).length >= 100) {
        omitted += 1;
        return;
      }
      const id = `external:${phone}`;
      next[id] = {
        id,
        name: `Numero externo ${nationalPhone(phone)}`,
        phone,
        source: "Carga manual",
        canSend: true,
        external: true,
      };
      existingPhones.add(phone);
      added += 1;
    });

    invalidatePreview();
    setSelectedContacts(next);
    setExternalPhoneDraft("");
    setExternalPhoneNotice([
      `${added} numero${added === 1 ? "" : "s"} agregado${added === 1 ? "" : "s"}`,
      duplicates ? `${duplicates} repetido${duplicates === 1 ? "" : "s"}` : "",
      omitted ? `${omitted} omitido${omitted === 1 ? "" : "s"} por el limite de 100` : "",
    ].filter(Boolean).join(" · "));
  };

  const addExternalPhoneDraft = (event) => {
    event.preventDefault();
    addExternalPhoneValues(externalPhoneDraft);
  };

  const importExternalPhoneFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhoneFileLoading(true);
    setExternalPhoneNotice("");
    try {
      const extension = file.name.split(".").pop()?.toLowerCase();
      if (["xlsx", "xls"].includes(extension)) {
        const XLSX = await import("xlsx");
        const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
        const values = workbook.SheetNames.flatMap((sheetName) => (
          XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: false }).flat()
        ));
        addExternalPhoneValues(values);
      } else if (["csv", "txt"].includes(extension)) {
        addExternalPhoneValues(await file.text());
      } else {
        setExternalPhoneNotice("Use un archivo .xlsx, .xls, .csv o .txt.");
      }
    } catch (fileError) {
      setExternalPhoneNotice(`No se pudo leer el archivo: ${fileError.message}`);
    } finally {
      setPhoneFileLoading(false);
      event.target.value = "";
    }
  };

  const removeExternalPhone = (id) => {
    invalidatePreview();
    setSelectedContacts((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  };

  const updateInstance = (index, patch) => {
    if (DISABLED_INSTANCE_SLOTS.includes(index)) return;
    invalidatePreview();
    setInstances((current) => current.map(
      (instance) => instance.index === index ? { ...instance, ...patch } : instance,
    ));
  };

  const payload = () => ({
    contactIds: selectedList.filter((contact) => !contact.external).map((contact) => contact.id),
    phoneNumbers: externalSelectedList.map((contact) => contact.phone),
    instanceIndexes: selectedInstances.map((instance) => instance.index),
    messages: messageContents,
    imageUrls: messages.map((item) => item.imageUrl || ""),
    imageNames: messages.map((item) => item.imageName || ""),
    batchSize,
    intervalMinutes,
    scheduledAt: sendMode === "scheduled" && scheduledAt
      ? parseEcuadorDateTime(scheduledAt).toISOString()
      : undefined,
  });

  const runPreview = async () => {
    setPreviewing(true);
    setError("");
    try {
      const response = await api.post("/api/ghl/difusiones/vista-previa", payload());
      setPreview(response.data.preview || null);
    } catch (requestError) {
      setPreview(null);
      setError(errorMessage(requestError));
    } finally {
      setPreviewing(false);
    }
  };

  const sendBroadcast = async () => {
    if (!preview) return;
    if (!scheduleIsValid) {
      setError("Seleccione una fecha y hora actual o futura para programar la difusion.");
      return;
    }
    const scheduleDescription = sendMode === "scheduled"
      ? `Se iniciara el ${formatDateTime(parseEcuadorDateTime(scheduledAt).toISOString())}`
      : "Se iniciara inmediatamente";
    const externalDescription = externalSelectedList.length
      ? ` ${externalSelectedList.length} numero${externalSelectedList.length === 1 ? "" : "s"} externo${externalSelectedList.length === 1 ? "" : "s"} se reutilizara${externalSelectedList.length === 1 ? "" : "n"} o creara${externalSelectedList.length === 1 ? "" : "n"} como contacto minimo en GHL.`
      : "";
    const confirmed = window.confirm(
      `${scheduleDescription}. Se enviaran ${preview.totalEligible} mensajes en lotes de hasta ${effectiveBatchSize} cada ${intervalMinutes} minutos, con maximo uno por extension.${externalDescription} A los contactos se agregara la etiqueta regestion. ¿Desea continuar?`,
    );
    if (!confirmed) return;

    setSending(true);
    setError("");
    try {
      const response = await api.post("/api/ghl/difusiones/enviar", {
        ...payload(),
        confirmation: "ENVIAR",
      });
      if (response.data.execution) {
        setActiveExecutions((current) => [
          response.data.execution,
          ...current.filter((item) => item.id !== response.data.execution.id),
        ]);
      }
      setPreview(null);
      setHistoryPage(1);
      await loadActiveExecution();
      await loadExecutionHistory();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSending(false);
    }
  };

  const cancelBroadcast = async (executionId) => {
    if (!executionId) return;
    if (!window.confirm("Se cancelaran los contactos que aun no han sido procesados. ¿Desea continuar?")) return;
    try {
      await api.post(`/api/ghl/difusiones/ejecuciones/${executionId}/cancelar`);
      await loadActiveExecution();
      await loadExecutionHistory();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const viewExecution = async (id) => {
    try {
      const response = await api.get(`/api/ghl/difusiones/ejecuciones/${id}`);
      setHistoryDetail(response.data.execution || null);
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const searchContacts = (event) => {
    event.preventDefault();
    setActiveSmartListId(null);
    setSelectedContacts(keepExternalSelections);
    setPage(1);
    setQuery(searchDraft.trim());
  };

  const applySmartList = (list) => {
    invalidatePreview();
    setSelectedContacts(keepExternalSelections);
    setSearchDraft("");
    setQuery("");
    setPage(1);
    setActiveSmartListId(list.id);
    setFilterDrawerOpen(false);
  };

  const clearSmartList = () => {
    invalidatePreview();
    setSelectedContacts(keepExternalSelections);
    setActiveSmartListId(null);
    setPage(1);
  };

  const startEditSmartList = (list) => {
    setEditingSmartListId(list.id);
    setSmartListForm({
      nombre: list.nombre || "",
      logic: "AND",
      rules: (list.filtros?.rules || []).map((rule) => newFilterRule(rule)),
    });
    setFilterDrawerOpen(true);
  };

  const startNewSmartList = () => {
    setEditingSmartListId(null);
    setSmartListForm(emptySmartListForm());
    setFilterDrawerOpen(true);
  };

  const resetSmartListForm = () => {
    setEditingSmartListId(null);
    setSmartListForm(emptySmartListForm());
    setFilterDrawerOpen(false);
  };

  const updateFilterRule = (key, patch) => {
    setSmartListForm((current) => ({
      ...current,
      rules: current.rules.map((rule) => {
        if (rule.key !== key) return rule;
        const next = { ...rule, ...patch };
        if (patch.field === "query") next.operator = "contains";
        if (patch.field === "pipelineStageId") next.operator = "eq";
        if (patch.field === "dateAdded") {
          next.operator = "range";
          next.value = { from: "", to: "" };
        } else if (patch.field) {
          next.value = "";
        }
        if (patch.field) next.pipelineId = "";
        return next;
      }),
    }));
  };

  const addFilterRule = () => {
    setSmartListForm((current) => current.rules.length >= 10
      ? current
      : { ...current, rules: [...current.rules, newFilterRule()] });
  };

  const removeFilterRule = (key) => {
    setSmartListForm((current) => ({
      ...current,
      rules: current.rules.length === 1
        ? [newFilterRule()]
        : current.rules.filter((rule) => rule.key !== key),
    }));
  };

  const saveSmartList = async (event) => {
    event.preventDefault();
    setSavingSmartList(true);
    setError("");
    try {
      const body = {
        nombre: smartListForm.nombre,
        filtros: {
          logic: "AND",
          rules: smartListForm.rules.map(({ field, operator, value, pipelineId }) => ({
            field,
            operator: field === "query" ? "contains" : operator,
            value,
            ...(field === "pipelineStageId" ? { pipelineId } : {}),
          })),
        },
      };
      const response = editingSmartListId
        ? await api.put(`/api/ghl/difusiones/listas/${editingSmartListId}`, body)
        : await api.post("/api/ghl/difusiones/listas", body);
      const savedList = response.data.lista;
      const editedActiveList = Boolean(editingSmartListId)
        && String(activeSmartListId) === String(editingSmartListId);
      resetSmartListForm();
      await loadSmartLists();
      if (!editingSmartListId && savedList) applySmartList(savedList);
      else if (editedActiveList) await loadContacts();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSavingSmartList(false);
    }
  };

  const deleteSmartList = async (list) => {
    if (!window.confirm(`Se eliminara la lista inteligente "${list.nombre}". ¿Desea continuar?`)) return;
    setError("");
    try {
      await api.delete(`/api/ghl/difusiones/listas/${list.id}`);
      if (String(activeSmartListId) === String(list.id)) clearSmartList();
      if (String(editingSmartListId) === String(list.id)) resetSmartListForm();
      await loadSmartLists();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const updateMessageVariant = (key, content) => {
    invalidatePreview();
    setMessages((current) => current.map((item) => item.key === key ? { ...item, content } : item));
  };

  const addMessageVariant = (content = "", imageUrl = "", imageName = "") => {
    invalidatePreview();
    setMessages((current) => {
      if (current.length >= 10) return current;
      if (content && current.length === 1 && !current[0].content.trim()) {
        return [{ ...current[0], content, imageUrl, imageName }];
      }
      return [...current, { ...newMessageVariant(content), imageUrl, imageName }];
    });
  };

  const uploadBroadcastImage = async (file) => {
    if (!file) return null;
    if (!(["image/jpeg", "image/png", "image/webp"].includes(file.type))) {
      throw new Error("La imagen debe ser JPG, PNG o WEBP.");
    }
    if (file.size > 5 * 1024 * 1024) throw new Error("La imagen no puede superar los 5 MB.");
    const formData = new FormData();
    formData.append("imagen", file);
    const response = await api.post("/api/ghl/difusiones/imagenes", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return response.data.imagen;
  };

  const uploadVariantImage = async (key, file) => {
    if (!file) return;
    setUploadingImageKey(key);
    setError("");
    try {
      const image = await uploadBroadcastImage(file);
      invalidatePreview();
      setMessages((current) => current.map((item) => item.key === key
        ? { ...item, imageUrl: image.url, imageName: image.nombre }
        : item));
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setUploadingImageKey(null);
    }
  };

  const removeMessageVariant = (key) => {
    invalidatePreview();
    setMessages((current) => current.length === 1
      ? [newMessageVariant()]
      : current.filter((item) => item.key !== key));
  };

  const openNewSavedMessage = (content = "", imageUrl = "", imageName = "") => {
    setEditingSavedMessageId(null);
    setSavedMessageForm({
      ...emptySavedMessageForm(),
      contenido: content,
      categoriaId: libraryCategoryId,
      imagenUrl: imageUrl,
      imagenNombre: imageName,
    });
    setSavedMessageEditorOpen(true);
  };

  const openEditSavedMessage = (savedMessage) => {
    setEditingSavedMessageId(savedMessage.id);
    setSavedMessageForm({
      nombre: savedMessage.nombre,
      contenido: savedMessage.contenido,
      categoriaId: savedMessage.categoriaId || "",
      imagenUrl: savedMessage.imagenUrl || "",
      imagenNombre: savedMessage.imagenNombre || "",
    });
    setSavedMessageEditorOpen(true);
  };

  const closeSavedMessageEditor = () => {
    setEditingSavedMessageId(null);
    setSavedMessageForm(emptySavedMessageForm());
    setSavedMessageEditorOpen(false);
  };

  const saveSavedMessage = async (event) => {
    event.preventDefault();
    setSavingSavedMessage(true);
    setError("");
    try {
      if (editingSavedMessageId) {
        await api.put(`/api/ghl/difusiones/mensajes/${editingSavedMessageId}`, savedMessageForm);
      } else {
        await api.post("/api/ghl/difusiones/mensajes", savedMessageForm);
      }
      closeSavedMessageEditor();
      await loadSavedMessages();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSavingSavedMessage(false);
    }
  };

  const deleteSavedMessage = async (savedMessage) => {
    if (!window.confirm(`Se eliminara el mensaje guardado "${savedMessage.nombre}". ¿Desea continuar?`)) return;
    setError("");
    try {
      await api.delete(`/api/ghl/difusiones/mensajes/${savedMessage.id}`);
      if (String(editingSavedMessageId) === String(savedMessage.id)) closeSavedMessageEditor();
      await loadSavedMessages();
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const uploadSavedMessageImage = async (file) => {
    if (!file) return;
    setUploadingImageKey("saved-message");
    setError("");
    try {
      const image = await uploadBroadcastImage(file);
      setSavedMessageForm((current) => ({
        ...current,
        imagenUrl: image.url,
        imagenNombre: image.nombre,
      }));
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setUploadingImageKey(null);
    }
  };

  const createCategory = async (event) => {
    event.preventDefault();
    if (!newCategoryName.trim()) return;
    setSavingCategory(true);
    setError("");
    try {
      const response = await api.post("/api/ghl/difusiones/categorias", {
        nombre: newCategoryName.trim(),
      });
      setNewCategoryName("");
      await loadCategories();
      setLibraryCategoryId(String(response.data.categoria.id));
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSavingCategory(false);
    }
  };

  const useCategoryMessages = () => {
    if (!libraryCategoryId) {
      setError("Seleccione una categoria para usar todos sus mensajes.");
      return;
    }
    if (!libraryMessages.length) return;
    if (libraryMessages.length > 10) {
      setError("La categoria tiene mas de 10 mensajes; se seleccionaron los primeros 10.");
    } else {
      setError("");
    }
    invalidatePreview();
    setMessages(libraryMessages.slice(0, 10).map((item) => ({
      ...newMessageVariant(item.contenido),
      imageUrl: item.imagenUrl || "",
      imageName: item.imagenNombre || "",
    })));
  };

  const toggleAllInstances = () => {
    invalidatePreview();
    const selectableInstances = instances.filter((instance) => !instance.disabled);
    const shouldSelect = !selectableInstances.every((instance) => instance.selected);
    setInstances((current) => current.map((instance) => ({
      ...instance,
      selected: instance.disabled ? false : shouldSelect,
    })));
  };

  if (mainTab === "clientes-piso") {
    return <ClientesPisoPanel messageHub={messageHub} onTabChange={setMainTab} />;
  }
  if (mainTab === "tiktok") {
    return <TiktokAutomationPanel messageHub={messageHub} onTabChange={setMainTab} />;
  }

  return (
    <div className="min-h-screen space-y-5 bg-gray-50 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-green-700">GoHighLevel · Message Hub</div>
          <h1 className="text-2xl font-bold text-gray-900">Difusion de mensajes</h1>
          <p className="mt-1 max-w-3xl text-sm text-gray-500">
            Seleccione clientes, combine varios mensajes y distribuya el envio de forma equilibrada entre sus numeros de WhatsApp.
          </p>
        </div>
        <button
          type="button"
          onClick={() => { loadStatus(); loadContacts(); loadSmartLists(); loadGhlTags(); loadPipelines(); loadSavedMessages(); loadCategories(); }}
          disabled={loading || contactsLoading}
          className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-bold text-gray-700 shadow-sm disabled:opacity-50"
        >
          <RefreshCcw size={17} className={loading || contactsLoading ? "animate-spin" : ""} /> Actualizar
        </button>
      </header>

      <div className="flex gap-2 rounded-xl border bg-white p-2 shadow-sm" role="tablist" aria-label="Secciones de difusión">
        <button type="button" role="tab" aria-selected="true" className="rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white">Difusiones</button>
        <button type="button" role="tab" aria-selected="false" onClick={() => setMainTab("clientes-piso")} className="rounded-lg px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">Clientes piso</button>
        <button type="button" role="tab" aria-selected="false" onClick={() => setMainTab("tiktok")} className="rounded-lg px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">TikTok</button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <section className={`rounded-xl border p-4 shadow-sm ${messageHub?.configured ? "border-green-200 bg-green-50" : "border-amber-200 bg-amber-50"}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-white p-2 text-green-700 shadow-sm"><Smartphone size={21} /></div>
            <div>
              <h2 className="font-bold text-gray-900">Proveedor de salida</h2>
              <p className="text-sm text-gray-600">
                {loading ? "Verificando Message Hub..." : messageHub?.configured ? `${messageHub.providerName} esta disponible en GHL.` : "Message Hub no esta disponible."}
              </p>
            </div>
          </div>
          {messageHub?.configured && <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800"><CheckCircle2 size={14} /> Configurado</span>}
        </div>
      </section>

      {isAdmin && (
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b px-4 pt-4">
            <ListFilter size={20} className="mb-3 shrink-0 text-green-700" />
            <div className="flex min-w-0 flex-1 items-end gap-1 overflow-x-auto">
              <button type="button" onClick={clearSmartList} className={`whitespace-nowrap border-b-2 px-3 pb-3 text-sm font-bold ${!activeSmartListId ? "border-green-600 text-green-700" : "border-transparent text-gray-500"}`}>Todo</button>
              {smartLists.map((list) => (
                <button key={list.id} type="button" onClick={() => applySmartList(list)} className={`max-w-52 truncate whitespace-nowrap border-b-2 px-3 pb-3 text-sm font-bold ${String(activeSmartListId) === String(list.id) ? "border-green-600 text-green-700" : "border-transparent text-gray-500 hover:text-gray-900"}`} title={list.nombre}>
                  {list.nombre}
                </button>
              ))}
              {smartListsLoading && <LoaderCircle size={17} className="mb-3 ml-2 animate-spin text-gray-400" />}
              <button type="button" onClick={startNewSmartList} className="mb-2 inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-bold text-gray-700 hover:bg-gray-100"><Plus size={16} /> Anadir</button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => activeSmartList ? startEditSmartList(activeSmartList) : startNewSmartList()} className="inline-flex items-center gap-2 rounded-full border border-green-200 bg-white px-3 py-1.5 text-sm font-bold text-green-700 shadow-sm">
                <SlidersHorizontal size={16} /> Filtros {activeSmartList ? `(${activeSmartList.filtros?.rules?.length || 0})` : ""}
              </button>
              {activeSmartList && <span className="text-xs text-gray-500">Los filtros se combinan con AND.</span>}
            </div>
            <span className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-bold text-blue-700">{pagination.total.toLocaleString("es-EC")} contactos</span>
          </div>
        </section>
      )}

      {isAdmin && filterDrawerOpen && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default bg-black/35" onClick={resetSmartListForm} aria-label="Cerrar filtros" />
          <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col bg-white shadow-2xl">
            <form onSubmit={saveSmartList} className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-center justify-between border-b px-5 py-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">Filtros</h2>
                  <p className="text-xs text-gray-500">{editingSmartListId ? "Editar lista inteligente" : "Nueva lista inteligente"}</p>
                </div>
                <button type="button" onClick={resetSmartListForm} className="rounded-lg bg-gray-100 p-2 text-gray-600 hover:bg-gray-200" aria-label="Cerrar"><X size={19} /></button>
              </div>

              <div className="border-b p-5">
                <label className="text-xs font-bold uppercase tracking-wide text-gray-500" htmlFor="smart-list-name">Nombre de la lista</label>
                <input
                  id="smart-list-name"
                  value={smartListForm.nombre}
                  onChange={(event) => setSmartListForm((current) => ({ ...current, nombre: event.target.value }))}
                  maxLength="120"
                  placeholder="Ej. BDD UPHONE sin regestion"
                  className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
                  required
                />
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto p-5">
                <div className="space-y-0">
                  {smartListForm.rules.map((rule, index) => (
                    <div key={rule.key}>
                      {index > 0 && (
                        <div className="flex items-center gap-3 py-3">
                          <div className="h-px flex-1 bg-gray-200" />
                          <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-bold text-gray-500">AND</span>
                          <div className="h-px flex-1 bg-gray-200" />
                        </div>
                      )}
                      <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                          <select value={rule.field} onChange={(event) => updateFilterRule(rule.key, { field: event.target.value, value: "" })} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-500">
                            {FILTER_FIELDS.map((field) => <option key={field.value} value={field.value}>{field.label}</option>)}
                          </select>
                          <select value={rule.field === "query" ? "contains" : rule.field === "pipelineStageId" ? "eq" : rule.field === "dateAdded" ? "range" : rule.operator} onChange={(event) => updateFilterRule(rule.key, { operator: event.target.value })} disabled={rule.field === "query" || rule.field === "pipelineStageId" || rule.field === "dateAdded"} className="rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-500 disabled:bg-gray-100">
                            {(rule.field === "query"
                              ? FILTER_OPERATORS.filter((operator) => operator.value === "contains")
                              : rule.field === "pipelineStageId"
                                ? FILTER_OPERATORS.filter((operator) => operator.value === "eq")
                                : rule.field === "dateAdded"
                                  ? [DATE_RANGE_OPERATOR]
                                : FILTER_OPERATORS).map((operator) => <option key={operator.value} value={operator.value}>{operator.label}</option>)}
                          </select>
                          <button type="button" onClick={() => removeFilterRule(rule.key)} className="rounded-lg border border-gray-300 bg-white p-2.5 text-gray-500 hover:border-red-200 hover:text-red-600" aria-label="Eliminar filtro"><Trash2 size={17} /></button>
                        </div>
                        {rule.field === "tags" ? (
                          <select
                            value={rule.value}
                            onChange={(event) => updateFilterRule(rule.key, { value: event.target.value })}
                            disabled={tagsLoading}
                            className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-500 disabled:bg-gray-100"
                            required
                          >
                            <option value="">{tagsLoading ? "Cargando etiquetas de GHL..." : "Seleccione una etiqueta de GHL"}</option>
                            {ghlTags.map((tag) => <option key={tag.id} value={tag.name}>{tag.name}</option>)}
                          </select>
                        ) : rule.field === "pipelineStageId" ? (
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <select
                              value={rule.pipelineId || ""}
                              onChange={(event) => updateFilterRule(rule.key, { pipelineId: event.target.value, value: "" })}
                              disabled={pipelinesLoading}
                              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-500 disabled:bg-gray-100"
                              required
                            >
                              <option value="">{pipelinesLoading ? "Cargando pipelines de GHL..." : "Seleccione un pipeline"}</option>
                              {pipelines.map((pipeline) => <option key={pipeline.id} value={pipeline.id}>{pipeline.name}</option>)}
                            </select>
                            <select
                              value={rule.value}
                              onChange={(event) => updateFilterRule(rule.key, { value: event.target.value })}
                              disabled={!rule.pipelineId || pipelinesLoading}
                              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-500 disabled:bg-gray-100"
                              required
                            >
                              <option value="">Seleccione una etapa</option>
                              {(pipelines.find((pipeline) => String(pipeline.id) === String(rule.pipelineId))?.stages || []).map((stage) => (
                                <option key={stage.id} value={stage.id}>{stage.name}</option>
                              ))}
                            </select>
                          </div>
                        ) : rule.field === "dateAdded" ? (
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            <label className="text-xs font-bold text-gray-600">
                              Desde
                              <input
                                type="date"
                                value={typeof rule.value === "object" ? rule.value?.from || "" : ""}
                                onChange={(event) => updateFilterRule(rule.key, {
                                  value: {
                                    ...(typeof rule.value === "object" ? rule.value : {}),
                                    from: event.target.value,
                                  },
                                })}
                                className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-green-500"
                                required
                              />
                            </label>
                            <label className="text-xs font-bold text-gray-600">
                              Hasta
                              <input
                                type="date"
                                min={typeof rule.value === "object" ? rule.value?.from || undefined : undefined}
                                value={typeof rule.value === "object" ? rule.value?.to || "" : ""}
                                onChange={(event) => updateFilterRule(rule.key, {
                                  value: {
                                    ...(typeof rule.value === "object" ? rule.value : {}),
                                    to: event.target.value,
                                  },
                                })}
                                className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm font-normal outline-none focus:border-green-500"
                                required
                              />
                            </label>
                            <p className="text-xs font-medium text-green-700 sm:col-span-2">
                              El rango se aplica directamente al consultar los contactos en GHL.
                            </p>
                          </div>
                        ) : (
                          <input
                            value={rule.value}
                            onChange={(event) => updateFilterRule(rule.key, { value: event.target.value })}
                            maxLength="150"
                            placeholder="Escriba el valor del filtro"
                            className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-green-500"
                            required
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <button type="button" onClick={addFilterRule} disabled={smartListForm.rules.length >= 10} className="mt-4 inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-bold text-gray-700 shadow-sm disabled:opacity-40">
                  <Plus size={17} /> Anadir filtro
                </button>
                <p className="mt-3 text-xs text-gray-500">Puede agregar hasta 10 condiciones. Todas deben cumplirse para que el contacto aparezca en la lista.</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-white p-4">
                <div>
                  {editingSmartListId && activeSmartList && String(editingSmartListId) === String(activeSmartList.id) && (
                    <button type="button" onClick={() => deleteSmartList(activeSmartList)} className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-sm font-bold text-red-600"><Trash2 size={16} /> Eliminar lista</button>
                  )}
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={resetSmartListForm} className="rounded-lg border px-4 py-2 text-sm font-bold text-gray-600">Cancelar</button>
                  <button type="submit" disabled={savingSmartList} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                    {savingSmartList ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />} Guardar lista
                  </button>
                </div>
              </div>
            </form>
          </aside>
        </>
      )}

      {isAdmin && savedMessageEditorOpen && (
        <>
          <button type="button" className="fixed inset-0 z-40 cursor-default bg-black/35" onClick={closeSavedMessageEditor} aria-label="Cerrar editor de mensaje" />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <form onSubmit={saveSavedMessage} className="w-full max-w-xl overflow-hidden rounded-xl bg-white shadow-2xl">
              <div className="flex items-center justify-between border-b px-5 py-4">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{editingSavedMessageId ? "Editar mensaje guardado" : "Guardar mensaje"}</h2>
                  <p className="text-xs text-gray-500">Disponible para futuras difusiones.</p>
                </div>
                <button type="button" onClick={closeSavedMessageEditor} className="rounded-lg bg-gray-100 p-2 text-gray-600 hover:bg-gray-200" aria-label="Cerrar"><X size={19} /></button>
              </div>
              <div className="space-y-4 p-5">
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-500">
                  Nombre
                  <input
                    value={savedMessageForm.nombre}
                    onChange={(event) => setSavedMessageForm((current) => ({ ...current, nombre: event.target.value }))}
                    maxLength="120"
                    placeholder="Ej. Seguimiento inicial"
                    className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm font-normal normal-case tracking-normal outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
                    required
                  />
                </label>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-500">
                  Categoria
                  <select
                    value={savedMessageForm.categoriaId}
                    onChange={(event) => setSavedMessageForm((current) => ({ ...current, categoriaId: event.target.value }))}
                    className="mt-2 h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm font-normal normal-case tracking-normal outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
                  >
                    <option value="">Sin categoria</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
                  </select>
                </label>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-500">
                  Contenido
                  <textarea
                    value={savedMessageForm.contenido}
                    onChange={(event) => setSavedMessageForm((current) => ({ ...current, contenido: event.target.value }))}
                    rows="7"
                    maxLength="4000"
                    className="mt-2 w-full resize-y rounded-lg border border-gray-300 p-3 text-sm font-normal normal-case tracking-normal outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
                    required
                  />
                </label>
                <div className="text-right text-xs text-gray-500">{savedMessageForm.contenido.length}/4000</div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold uppercase tracking-wide text-gray-500">Imagen opcional</div>
                      <div className="mt-1 text-xs text-gray-500">JPG, PNG o WEBP · máximo 5 MB</div>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border bg-white px-3 py-2 text-xs font-bold text-green-700">
                      {uploadingImageKey === "saved-message" ? <LoaderCircle size={15} className="animate-spin" /> : <ImagePlus size={15} />}
                      Seleccionar imagen
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingImageKey !== null}
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          uploadSavedMessageImage(file);
                        }}
                      />
                    </label>
                  </div>
                  {savedMessageForm.imagenUrl && (
                    <div className="mt-3 flex items-center gap-3">
                      <img src={resolveMediaUrl(savedMessageForm.imagenUrl)} alt="Vista previa" className="h-20 w-20 rounded-lg border bg-white object-cover" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-gray-700">{savedMessageForm.imagenNombre}</p>
                        <button type="button" onClick={() => setSavedMessageForm((current) => ({ ...current, imagenUrl: "", imagenNombre: "" }))} className="mt-2 text-xs font-bold text-red-600">Quitar imagen</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t bg-gray-50 p-4">
                <button type="button" onClick={closeSavedMessageEditor} className="rounded-lg border bg-white px-4 py-2 text-sm font-bold text-gray-600">Cancelar</button>
                <button type="submit" disabled={savingSavedMessage || uploadingImageKey !== null} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                  {savingSavedMessage ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />} Guardar
                </button>
              </div>
            </form>
          </div>
        </>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
        <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
          <div className="border-b p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2"><Users size={19} className="text-green-700" /><h2 className="font-bold text-gray-900">Destinatarios</h2></div>
                <p className="mt-1 text-xs text-gray-500">{selectedList.length} seleccionados · maximo 100 por difusion</p>
                {activeSmartList && (
                  <div className="mt-2 inline-flex items-center gap-2 rounded-full bg-green-100 px-3 py-1 text-xs font-bold text-green-800">
                    <ListFilter size={14} /> {activeSmartList.nombre}
                    <button type="button" onClick={clearSmartList} className="rounded-full text-green-900" aria-label="Quitar lista inteligente"><X size={14} /></button>
                  </div>
                )}
              </div>
              <form onSubmit={searchContacts} className="flex min-w-[260px] flex-1 gap-2 sm:max-w-md">
                <div className="relative flex-1">
                  <Search size={16} className="absolute left-3 top-2.5 text-gray-400" />
                  <input
                    value={searchDraft}
                    onChange={(event) => setSearchDraft(event.target.value)}
                    placeholder="Nombre, telefono o correo"
                    className="h-9 w-full rounded-lg border border-gray-300 pl-9 pr-3 text-sm outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
                  />
                </div>
                <button type="submit" className="rounded-lg bg-gray-900 px-3 py-2 text-sm font-bold text-white">Buscar</button>
              </form>
            </div>
          </div>

          <div className="border-b bg-green-50/40 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-gray-900"><Smartphone size={17} className="text-green-700" />Agregar numeros externos</div>
                <p className="mt-1 max-w-2xl text-xs text-gray-600">
                  Pegue numeros 09... o +593... (tambien con espacios), separados por comas o lineas, o cargue un Excel, CSV o TXT. No necesitan existir previamente en el CRM.
                </p>
                <p className="mt-1 max-w-2xl text-[11px] text-gray-500">
                  Por requisito de GHL, al confirmar se reutiliza o crea automaticamente un contacto minimo; la vista previa no crea registros.
                </p>
              </div>
              {externalSelectedList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    invalidatePreview();
                    setSelectedContacts((current) => Object.fromEntries(
                      Object.entries(current).filter(([, contact]) => !contact.external),
                    ));
                    setExternalPhoneNotice("");
                  }}
                  className="text-xs font-bold text-red-600 hover:text-red-700"
                >
                  Quitar externos
                </button>
              )}
            </div>
            <form onSubmit={addExternalPhoneDraft} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-stretch">
              <textarea
                value={externalPhoneDraft}
                onChange={(event) => setExternalPhoneDraft(event.target.value)}
                rows="2"
                placeholder={"0999001413\n+593 999 900 1413"}
                className="min-h-16 resize-y rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
              />
              <button
                type="submit"
                disabled={!externalPhoneDraft.trim() || selectedList.length >= 100}
                className="rounded-lg bg-green-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
              >
                Agregar
              </button>
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-green-700 bg-white px-4 py-2 text-sm font-bold text-green-800 hover:bg-green-50">
                {phoneFileLoading ? <LoaderCircle size={17} className="animate-spin" /> : <Upload size={17} />}
                {phoneFileLoading ? "Leyendo..." : "Cargar archivo"}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.txt"
                  disabled={phoneFileLoading || selectedList.length >= 100}
                  onChange={importExternalPhoneFile}
                  className="sr-only"
                />
              </label>
            </form>
            {externalPhoneNotice && <p className="mt-2 text-xs font-semibold text-gray-600">{externalPhoneNotice}</p>}
            {externalSelectedList.length > 0 && (
              <div className="mt-3 flex max-h-28 flex-wrap gap-2 overflow-y-auto">
                {externalSelectedList.map((contact) => (
                  <span key={contact.id} className="inline-flex items-center gap-1 rounded-full border border-green-200 bg-white px-2.5 py-1 text-xs font-bold text-green-800">
                    {nationalPhone(contact.phone)}
                    <button type="button" onClick={() => removeExternalPhone(contact.id)} aria-label={`Quitar ${nationalPhone(contact.phone)}`} className="rounded-full hover:bg-green-100"><X size={13} /></button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="max-h-[560px] overflow-auto">
            <table className="min-w-full text-sm">
              <thead className="sticky top-0 z-10 bg-gray-50 text-left text-xs uppercase text-gray-500">
                <tr>
                  <th className="w-12 px-4 py-3">
                    <input type="checkbox" checked={allPageSelected} onChange={toggleCurrentPage} aria-label="Seleccionar pagina" />
                  </th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Telefono</th>
                  <th className="px-4 py-3">Origen</th>
                  <th className="px-4 py-3">Creado en GHL</th>
                  <th className="px-4 py-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {contacts.map((contact) => (
                  <tr key={contact.id} className={contact.canSend ? "hover:bg-green-50/40" : "bg-gray-50 text-gray-400"}>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={Boolean(selectedContacts[contact.id])}
                        disabled={
                          !contact.canSend
                          || (
                            selectedList.length >= 100
                            && !selectedContacts[contact.id]
                            && !externalSelectedList.some((selected) => (
                              normalizeEcuadorMobilePhone(selected.phone)
                              === normalizeEcuadorMobilePhone(contact.phone)
                            ))
                          )
                        }
                        onChange={() => toggleContact(contact)}
                        aria-label={`Seleccionar ${contact.name}`}
                      />
                    </td>
                    <td className="px-4 py-3"><div className="font-semibold text-gray-900">{contact.name}</div><div className="text-xs text-gray-500">{contact.email || "Sin correo"}</div></td>
                    <td className="whitespace-nowrap px-4 py-3">{contact.phone || "—"}</td>
                    <td className="px-4 py-3 text-xs">{contact.source || "Sin origen"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">{formatDateTime(contact.dateAdded)}</td>
                    <td className="px-4 py-3">{contactStatus(contact)}{contact.blockedReason && <div className="mt-1 max-w-[180px] text-xs text-red-600">{contact.blockedReason}</div>}</td>
                  </tr>
                ))}
                {contactsLoading && <tr><td colSpan="6" className="p-10 text-center text-gray-500"><LoaderCircle size={20} className="mr-2 inline animate-spin" />Cargando clientes...</td></tr>}
                {!contactsLoading && !contacts.length && <tr><td colSpan="6" className="p-10 text-center text-gray-500">No se encontraron clientes.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm text-gray-600">
            <div className="flex flex-wrap items-center gap-3">
              <span>{pagination.total.toLocaleString("es-EC")} clientes · pagina {pagination.page} de {pagination.totalPages}</span>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-600">
                Mostrar
                <select
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                  disabled={contactsLoading}
                  className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm font-semibold text-gray-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100 disabled:opacity-50"
                  aria-label="Cantidad de clientes por pagina"
                >
                  {PAGE_SIZE_OPTIONS.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
                clientes
              </label>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1 || contactsLoading} className="rounded border p-2 disabled:opacity-40"><ChevronLeft size={17} /></button>
              <button type="button" onClick={() => setPage((current) => Math.min(pagination.totalPages, current + 1))} disabled={page >= pagination.totalPages || contactsLoading} className="rounded border p-2 disabled:opacity-40"><ChevronRight size={17} /></button>
            </div>
          </div>
        </section>

        <div className="space-y-5">
          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2"><MessageSquareText size={19} className="text-green-700" /><h2 className="font-bold text-gray-900">Mensajes ({messages.length}/10)</h2></div>
              <button type="button" onClick={() => addMessageVariant()} disabled={messages.length >= 10} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold text-gray-700 disabled:opacity-40"><Plus size={15} /> Variante</button>
            </div>
            <p className="mb-3 text-xs text-gray-500">Los textos se alternaran en orden entre los destinatarios.</p>
            <div className="space-y-3">
              {messages.map((item, index) => (
                <div key={item.key} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-gray-600">Variante {index + 1}</span>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => openNewSavedMessage(item.content, item.imageUrl, item.imageName)} disabled={!item.content.trim()} className="rounded p-1.5 text-green-700 hover:bg-green-100 disabled:opacity-30" title="Guardar en biblioteca"><Save size={15} /></button>
                      <button type="button" onClick={() => removeMessageVariant(item.key)} className="rounded p-1.5 text-red-600 hover:bg-red-100" title="Quitar variante"><Trash2 size={15} /></button>
                    </div>
                  </div>
                  <textarea
                    value={item.content}
                    onChange={(event) => updateMessageVariant(item.key, event.target.value)}
                    rows="5"
                    maxLength="4000"
                    placeholder="Escriba el texto que recibiran los clientes..."
                    className="w-full resize-y rounded-lg border border-gray-300 bg-white p-3 text-sm outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
                  />
                  <div className="mt-1 text-right text-xs text-gray-500">{item.content.length}/4000</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-bold text-green-700">
                      {uploadingImageKey === item.key ? <LoaderCircle size={14} className="animate-spin" /> : <ImagePlus size={14} />}
                      {item.imageUrl ? "Cambiar imagen" : "Agregar imagen"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingImageKey !== null}
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          uploadVariantImage(item.key, file);
                        }}
                      />
                    </label>
                    {item.imageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          invalidatePreview();
                          setMessages((current) => current.map((variant) => variant.key === item.key ? { ...variant, imageUrl: "", imageName: "" } : variant));
                        }}
                        className="text-xs font-bold text-red-600"
                      >
                        Quitar imagen
                      </button>
                    )}
                  </div>
                  {item.imageUrl && (
                    <div className="mt-2 flex items-center gap-2 rounded-lg border border-green-100 bg-green-50 p-2">
                      <img src={resolveMediaUrl(item.imageUrl)} alt="Imagen de la variante" className="h-14 w-14 rounded-md object-cover" />
                      <span className="min-w-0 truncate text-xs font-semibold text-green-800">{item.imageName || "Imagen adjunta"}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2"><BookOpen size={19} className="text-green-700" /><h2 className="font-bold text-gray-900">Biblioteca</h2></div>
              <button type="button" onClick={() => openNewSavedMessage()} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold text-gray-700"><Plus size={15} /> Nuevo</button>
            </div>
            <form onSubmit={createCategory} className="mb-3 flex gap-2">
              <input
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                maxLength="80"
                placeholder="Nueva categoria"
                className="h-9 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 text-xs outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
              />
              <button type="submit" disabled={savingCategory || newCategoryName.trim().length < 2} className="inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-bold text-gray-700 disabled:opacity-40">
                {savingCategory ? <LoaderCircle size={14} className="animate-spin" /> : <Plus size={14} />} Categoria
              </button>
            </form>
            <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <select
                value={libraryCategoryId}
                onChange={(event) => setLibraryCategoryId(event.target.value)}
                className="h-9 min-w-0 rounded-lg border border-gray-300 bg-white px-3 text-xs font-semibold text-gray-700 outline-none focus:border-green-500 focus:ring-2 focus:ring-green-100"
              >
                <option value="">Todas las categorias</option>
                {categories.map((category) => <option key={category.id} value={category.id}>{category.nombre}</option>)}
              </select>
              <button type="button" onClick={useCategoryMessages} disabled={!libraryCategoryId || !libraryMessages.length} className="h-9 rounded-lg bg-green-600 px-3 text-xs font-bold text-white disabled:opacity-40">
                Usar toda la categoria
              </button>
            </div>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {libraryMessages.map((savedMessage) => (
                <div key={savedMessage.id} className="rounded-lg border border-gray-200 p-3">
                  <div className="flex items-start justify-between gap-2">
                    {savedMessage.imagenUrl && <img src={resolveMediaUrl(savedMessage.imagenUrl)} alt="" className="h-12 w-12 shrink-0 rounded-md border object-cover" />}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-gray-800" title={savedMessage.nombre}>{savedMessage.nombre}</div>
                      {savedMessage.categoriaId && <span className="mt-1 inline-flex rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-bold text-green-700">{categories.find((category) => String(category.id) === String(savedMessage.categoriaId))?.nombre || "Categoria"}</span>}
                      <p className="mt-1 line-clamp-2 text-xs text-gray-500">{savedMessage.contenido}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => addMessageVariant(savedMessage.contenido, savedMessage.imagenUrl, savedMessage.imagenNombre)} disabled={messages.length >= 10} className="rounded bg-green-50 px-2 py-1 text-xs font-bold text-green-700 disabled:opacity-40">Usar</button>
                      <button type="button" onClick={() => openEditSavedMessage(savedMessage)} className="rounded p-1.5 text-gray-600 hover:bg-gray-100" title="Editar"><Pencil size={14} /></button>
                      <button type="button" onClick={() => deleteSavedMessage(savedMessage)} className="rounded p-1.5 text-red-600 hover:bg-red-50" title="Eliminar"><Trash2 size={14} /></button>
                    </div>
                  </div>
                </div>
              ))}
              {savedMessagesLoading && <div className="py-5 text-center text-xs text-gray-500"><LoaderCircle size={17} className="mr-2 inline animate-spin" />Cargando mensajes...</div>}
              {!savedMessagesLoading && !libraryMessages.length && <div className="rounded-lg bg-gray-50 p-4 text-center text-xs text-gray-500">No hay mensajes en esta categoria.</div>}
            </div>
          </section>

          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2"><Smartphone size={19} className="text-green-700" /><h2 className="font-bold text-gray-900">Canales de salida</h2></div>
              <button type="button" onClick={toggleAllInstances} className="rounded-lg border px-2.5 py-1.5 text-xs font-bold text-gray-700">
                {instances.filter((instance) => !instance.disabled).every((instance) => instance.selected) ? "Quitar todas" : "Seleccionar todas"}
              </button>
            </div>
            <p className="mb-3 text-xs text-gray-500">
              Puede seleccionar todas o marcar solamente las instancias conectadas en Message Hub.
            </p>
            <div className="space-y-2">
              {instances.map((instance) => (
                <label key={instance.index} className={`flex items-center gap-3 rounded-lg border p-3 ${instance.disabled ? "cursor-not-allowed bg-gray-100 opacity-60" : instance.selected ? "border-green-300 bg-green-50" : "bg-gray-50"}`}>
                  <input type="checkbox" checked={instance.selected} disabled={instance.disabled} onChange={(event) => updateInstance(instance.index, { selected: event.target.checked })} />
                  <span className="min-w-0 text-sm font-bold text-gray-700">Instancia {instance.index}<span className="ml-2 text-xs font-semibold text-gray-500">WA#{instance.index}</span>{instance.disabled && <span className="ml-2 text-xs font-semibold text-red-600">No disponible</span>}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center gap-2"><Timer size={19} className="text-green-700" /><h2 className="font-bold text-gray-900">Cadencia de envio</h2></div>
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              <label className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${sendMode === "immediate" ? "border-green-400 bg-green-50" : "border-gray-200"}`}>
                <input
                  type="radio"
                  name="sendMode"
                  value="immediate"
                  checked={sendMode === "immediate"}
                  onChange={() => { setSendMode("immediate"); invalidatePreview(); }}
                />
                <span><strong className="block text-sm text-gray-800">Enviar ahora</strong><span className="text-xs text-gray-500">Inicia al confirmar.</span></span>
              </label>
              <label className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${sendMode === "scheduled" ? "border-green-400 bg-green-50" : "border-gray-200"}`}>
                <input
                  type="radio"
                  name="sendMode"
                  value="scheduled"
                  checked={sendMode === "scheduled"}
                  onChange={() => { setSendMode("scheduled"); invalidatePreview(); }}
                />
                <span><strong className="block text-sm text-gray-800">Programar fecha y hora</strong><span className="text-xs text-gray-500">La cola iniciara en el momento indicado.</span></span>
              </label>
            </div>
            {sendMode === "scheduled" && (
              <label className="mb-4 block text-xs font-bold text-gray-600">
                Fecha y hora de inicio (Ecuador)
                <input
                  type="datetime-local"
                  min={toDateTimeLocal(new Date())}
                  value={scheduledAt}
                  onChange={(event) => { setScheduledAt(event.target.value); invalidatePreview(); }}
                  className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-green-500"
                />
                {!scheduleIsValid && <span className="mt-1 block font-medium text-red-600">Seleccione una fecha y hora actual o futura.</span>}
              </label>
            )}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs font-bold text-gray-600">
                Max. mensajes por lote
                <input type="number" min="1" max="20" value={batchSize} onChange={(event) => { setBatchSize(Number(event.target.value)); invalidatePreview(); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-green-500" />
              </label>
              <label className="text-xs font-bold text-gray-600">
                Cada cuantos minutos
                <input type="number" min="1" max="1440" value={intervalMinutes} onChange={(event) => { setIntervalMinutes(Number(event.target.value)); invalidatePreview(); }} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-green-500" />
              </label>
            </div>
            <div className="mt-3 rounded-lg border border-green-100 bg-green-50 p-3 text-xs text-green-800">
              Predeterminado: <strong>hasta 3 mensajes cada 5 minutos</strong>, con maximo uno por extension en cada lote. La etiqueta <strong>regestion</strong> se agregara a todos los contactos seleccionados.
            </div>
            <p className="mt-2 text-xs text-gray-500">Estimado actual: {estimatedBatches} lotes durante aproximadamente {estimatedMinutes} minutos.</p>
          </section>

          <section className="rounded-xl border bg-white p-4 shadow-sm">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-gray-50 p-3"><div className="text-xl font-bold text-gray-900">{selectedList.length}</div><div className="text-xs text-gray-500">Destinatarios</div></div>
              <div className="rounded-lg bg-gray-50 p-3"><div className="text-xl font-bold text-gray-900">{selectedInstances.length}</div><div className="text-xs text-gray-500">Numeros</div></div>
              <div className="rounded-lg bg-gray-50 p-3"><div className="text-xl font-bold text-gray-900">{selectedInstances.length ? Math.ceil(selectedList.length / selectedInstances.length) : 0}</div><div className="text-xs text-gray-500">Max. por numero</div></div>
            </div>
            <button
              type="button"
              onClick={runPreview}
              disabled={previewing || sending || !allMessagesValid || !selectedList.length || !selectedInstances.length || !messageHub?.configured || batchSize < 1 || intervalMinutes < 1 || !scheduleIsValid}
              className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {previewing ? <LoaderCircle size={17} className="animate-spin" /> : <Eye size={17} />} Generar vista previa
            </button>
          </section>
        </div>
      </div>

      {preview && (
        <section className="rounded-xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-bold text-blue-950">Vista previa del reparto</h2>
              <p className="text-sm text-blue-800">{preview.totalEligible} envios · {preview.totalExcluded} excluidos · reparto equilibrado entre {preview.distribution.length} numeros.</p>
              <p className="mt-1 text-xs font-semibold text-blue-700">{preview.messageCount || messages.length} variantes alternadas · hasta {effectiveBatchSize} envios cada {intervalMinutes} minutos · maximo uno por extension · etiqueta regestion.</p>
              <p className="mt-1 text-xs font-semibold text-blue-700">
                {sendMode === "scheduled" ? `Inicio programado: ${formatDateTime(parseEcuadorDateTime(scheduledAt).toISOString())}` : "Inicio inmediato al confirmar."}
              </p>
            </div>
            <button type="button" onClick={() => setPreview(null)} className="text-blue-900"><X size={19} /></button>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {preview.distribution.map((group) => (
              <div key={group.instanceIndex} className="rounded-lg border border-blue-100 bg-white p-3">
                <div className="flex items-center justify-between gap-2"><strong className="text-sm text-gray-900">{instanceLabel(group.instanceIndex)}</strong><span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-bold text-blue-800">{group.count}</span></div>
                <div className="mt-1 text-xs font-semibold text-gray-500">WA#{group.instanceIndex}</div>
                <ul className="mt-2 max-h-40 space-y-1 overflow-auto text-xs text-gray-600">
                  {group.contacts.map((contact) => <li key={contact.id} className="truncate" title={contact.name}>{contact.name}</li>)}
                </ul>
              </div>
            ))}
          </div>
          {preview.excluded.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <strong>Excluidos:</strong> {preview.excluded.map((contact) => `${contact.name} (${contact.blockedReason})`).join(", ")}
            </div>
          )}
          <div className="mt-4 flex justify-end">
            <button type="button" onClick={sendBroadcast} disabled={sending} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-50">
              {sending ? <LoaderCircle size={18} className="animate-spin" /> : <Send size={18} />} {sending ? "Guardando..." : sendMode === "scheduled" ? `Programar ${preview.totalEligible} envios` : `Enviar ahora a ${preview.totalEligible}`}
            </button>
          </div>
        </section>
      )}

      {activeExecutions.length > 0 && (
        <section className="rounded-xl border border-green-200 bg-green-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 size={20} className="text-green-700" />
                <h2 className="font-bold text-gray-900">Difusiones activas y programadas</h2>
              </div>
              <p className="mt-1 text-sm text-gray-700">
                {activeExecutions.length} {activeExecutions.length === 1 ? "difusión pendiente" : "difusiones pendientes"}. Puedes programar otra o ejecutar una nueva ahora.
              </p>
            </div>
            <button type="button" onClick={loadActiveExecution} className="inline-flex items-center gap-2 rounded-lg border border-green-200 bg-white px-3 py-2 text-xs font-bold text-green-700">
              <RefreshCcw size={14} /> Actualizar
            </button>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {activeExecutions.map((item) => (
              <article key={item.id} className="rounded-lg border border-green-100 bg-white p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-gray-900">Difusión #{item.id} · {executionStatusLabel(item)}</h3>
                    <p className="mt-1 text-sm text-gray-700">{item.processed || 0} de {item.total || 0} procesados · {item.sent || 0} enviados · {item.failed || 0} fallidos.</p>
                    <p className="mt-1 text-xs text-gray-600">Inicio solicitado: {formatDateTime(item.scheduledAt)}</p>
                    {item.nextBatchAt && <p className="mt-1 text-xs font-semibold text-green-800">{item.estado === "pending" ? "Inicio o siguiente lote" : "Siguiente lote"}: {formatDateTime(item.nextBatchAt)}</p>}
                  </div>
                  <button type="button" onClick={() => cancelBroadcast(item.id)} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600">Cancelar pendientes</button>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-green-100">
                  <div className="h-full bg-green-600 transition-all" style={{ width: `${item.total ? Math.min(100, ((item.processed || 0) / item.total) * 100) : 0}%` }} />
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-xl border bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div>
            <div className="flex items-center gap-2"><History size={19} className="text-green-700" /><h2 className="font-bold text-gray-900">Historial de difusiones</h2></div>
            <p className="mt-1 text-xs text-gray-500">Ejecuciones inmediatas y programadas, con sus resultados y canales utilizados.</p>
          </div>
          <button type="button" onClick={loadExecutionHistory} disabled={historyLoading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-bold text-gray-700 disabled:opacity-50">
            <RefreshCcw size={15} className={historyLoading ? "animate-spin" : ""} /> Actualizar
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr><th className="px-4 py-3">Difusion</th><th className="px-4 py-3">Inicio</th><th className="px-4 py-3">Configuracion</th><th className="px-4 py-3">Resultado</th><th className="px-4 py-3">Usuario</th><th className="px-4 py-3 text-right">Accion</th></tr>
            </thead>
            <tbody className="divide-y">
              {executionHistory.map((item) => (
                <tr key={item.id} className="align-top hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <div className="font-bold text-gray-900">#{item.id}</div>
                    <span className={`mt-1 inline-flex rounded-full px-2 py-1 text-xs font-bold ${item.estado === "completed" ? "bg-green-100 text-green-800" : item.estado === "partial" ? "bg-amber-100 text-amber-800" : item.estado === "cancelled" ? "bg-gray-100 text-gray-700" : "bg-blue-100 text-blue-800"}`}>{executionStatusLabel(item)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1 font-semibold text-gray-800"><CalendarClock size={14} /> {formatDateTime(item.scheduledAt)}</div>
                    <div className="mt-1 text-xs text-gray-500">Creada: {formatDateTime(item.createdAt)}</div>
                    {item.finishedAt && <div className="mt-1 text-xs text-gray-500">Finalizada: {formatDateTime(item.finishedAt)}</div>}
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    <div>{item.total || 0} clientes · {item.messageCount || 1} variantes</div>
                    <div className="mt-1 text-xs text-gray-500">Hasta {Math.min(item.batchSize || 0, (item.instanceIndexes || []).length)} por lote · cada {item.intervalMinutes} min</div>
                    <div className="mt-1 text-xs text-gray-500">{(item.instanceIndexes || []).map((index) => `WA#${index}`).join(", ") || "Sin canales"}</div>
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    <div>{item.sent || 0} enviados · {item.failed || 0} fallidos</div>
                    <div className="mt-1 text-xs text-gray-500">{item.processed || 0}/{item.total || 0} procesados · {item.tagged || 0} etiquetados</div>
                  </td>
                  <td className="px-4 py-3 text-gray-700">{item.creadoPor?.nombre || "-"}</td>
                  <td className="px-4 py-3 text-right"><button type="button" onClick={() => viewExecution(item.id)} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100"><Eye size={14} /> Ver</button></td>
                </tr>
              ))}
              {!historyLoading && !executionHistory.length && <tr><td colSpan="6" className="px-4 py-10 text-center text-sm text-gray-500">Todavia no hay difusiones registradas.</td></tr>}
              {historyLoading && <tr><td colSpan="6" className="px-4 py-10 text-center text-sm text-gray-500"><LoaderCircle size={18} className="mr-2 inline animate-spin" />Cargando historial...</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-xs text-gray-600">
          <span>{historyPagination.total || 0} difusiones registradas</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setHistoryPage((current) => Math.max(1, current - 1))} disabled={historyPage <= 1 || historyLoading} className="rounded border p-1.5 disabled:opacity-40" aria-label="Pagina anterior del historial"><ChevronLeft size={16} /></button>
            <span>Pagina {historyPagination.page || historyPage} de {historyPagination.totalPages || 1}</span>
            <button type="button" onClick={() => setHistoryPage((current) => Math.min(historyPagination.totalPages || 1, current + 1))} disabled={historyPage >= (historyPagination.totalPages || 1) || historyLoading} className="rounded border p-1.5 disabled:opacity-40" aria-label="Pagina siguiente del historial"><ChevronRight size={16} /></button>
          </div>
        </div>
      </section>

      {historyDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <button type="button" className="absolute inset-0 cursor-default bg-black/45" onClick={() => setHistoryDetail(null)} aria-label="Cerrar detalle" />
          <section className="relative z-10 max-h-[90vh] w-full max-w-4xl overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
              <div>
                <h2 className="font-bold text-gray-900">Difusion #{historyDetail.id} · {executionStatusLabel(historyDetail)}</h2>
                <p className="mt-1 text-sm text-gray-600">Inicio solicitado: {formatDateTime(historyDetail.scheduledAt)}</p>
              </div>
              <button type="button" onClick={() => setHistoryDetail(null)} className="rounded-lg bg-gray-100 p-2 text-gray-600 hover:bg-gray-200" aria-label="Cerrar"><X size={18} /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 border-b p-5 text-center sm:grid-cols-4">
              <div className="rounded-lg bg-gray-50 p-3"><div className="text-xl font-bold text-gray-900">{historyDetail.total || 0}</div><div className="text-xs text-gray-500">Clientes</div></div>
              <div className="rounded-lg bg-green-50 p-3"><div className="text-xl font-bold text-green-800">{historyDetail.sent || 0}</div><div className="text-xs text-green-700">Enviados</div></div>
              <div className="rounded-lg bg-red-50 p-3"><div className="text-xl font-bold text-red-700">{historyDetail.failed || 0}</div><div className="text-xs text-red-600">Fallidos</div></div>
              <div className="rounded-lg bg-blue-50 p-3"><div className="text-xl font-bold text-blue-800">{historyDetail.tagged || 0}</div><div className="text-xs text-blue-700">Etiquetados</div></div>
            </div>
            <div className="max-h-[55vh] overflow-auto">
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="px-4 py-3">Cliente</th><th className="px-4 py-3">Canal</th><th className="px-4 py-3">Estado</th><th className="px-4 py-3">Novedad</th></tr></thead>
                <tbody className="divide-y">
                  {(historyDetail.details || []).map((detail) => (
                    <tr key={detail.id}><td className="px-4 py-3 text-gray-800">{detail.contactName}</td><td className="px-4 py-3 text-gray-600">WA#{detail.instanceIndex}</td><td className="px-4 py-3 font-semibold text-gray-700">{DETAIL_STATUS[detail.estado] || detail.estado}</td><td className="px-4 py-3 text-red-700">{[detail.sendError, detail.tagError].filter(Boolean).join(" · ") || "-"}</td></tr>
                  ))}
                  {!(historyDetail.details || []).length && <tr><td colSpan="4" className="px-4 py-8 text-center text-gray-500">No hay detalles disponibles.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function TiktokAutomationPanel({ messageHub, onTabChange }) {
  const [config, setConfig] = useState({ activo: false, mensajeIds: [], instanceIndexes: [], batchSize: 3, intervalMinutes: 5 });
  const [availableMessages, setAvailableMessages] = useState([]);
  const [tiktokLists, setTiktokLists] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const selectedInstanceIndexes = (config.instanceIndexes || [])
    .map(Number)
    .filter((index) => !DISABLED_INSTANCE_SLOTS.includes(index));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [configurationResponse, messagesResponse, listsResponse, executionsResponse] = await Promise.all([
        api.get("/api/ghl/difusiones/tiktok/configuracion"),
        api.get("/api/ghl/difusiones/mensajes"),
        api.get("/api/ghl/difusiones/tiktok/listas"),
        api.get("/api/ghl/difusiones/ejecuciones", { params: { tagName: "tiktok", pageSize: 10 } }),
      ]);
      setConfig({
        ...configurationResponse.data.configuracion,
        instanceIndexes: (configurationResponse.data.configuracion.instanceIndexes || [])
          .map(Number)
          .filter((index) => !DISABLED_INSTANCE_SLOTS.includes(index)),
      });
      setAvailableMessages(messagesResponse.data.mensajes || []);
      setTiktokLists(listsResponse.data.listas || []);
      setExecutions(executionsResponse.data.executions || []);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleValue = (field, value) => setConfig((current) => ({
    ...current,
    [field]: current[field].map(String).includes(String(value))
      ? current[field].filter((item) => String(item) !== String(value))
      : [...current[field], value],
  }));

  const save = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await api.put("/api/ghl/difusiones/tiktok/configuracion", config);
      setConfig(response.data.configuracion);
      setNotice(response.data.configuracion.activo
        ? "Automatizacion TikTok activa. Las nuevas listas se enviaran al guardarse."
        : "Configuracion guardada. La automatizacion TikTok esta inactiva.");
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  return <div className="min-h-screen space-y-5 bg-gray-50 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="text-sm font-semibold text-green-700">GoHighLevel · Message Hub</div><h1 className="text-2xl font-bold text-gray-900">Difusión de mensajes</h1><p className="mt-1 text-sm text-gray-500">Automatización de los números ingresados por vendedores desde TikTok.</p></div>
      <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-bold text-gray-700 shadow-sm disabled:opacity-50"><RefreshCcw size={17} className={loading ? "animate-spin" : ""} /> Actualizar</button>
    </header>
    <div className="flex gap-2 overflow-x-auto rounded-xl border bg-white p-2 shadow-sm" role="tablist" aria-label="Secciones de difusión">
      <button type="button" role="tab" aria-selected="false" onClick={() => onTabChange("difusiones")} className="whitespace-nowrap rounded-lg px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">Difusiones</button>
      <button type="button" role="tab" aria-selected="false" onClick={() => onTabChange("clientes-piso")} className="whitespace-nowrap rounded-lg px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">Clientes piso</button>
      <button type="button" role="tab" aria-selected="true" className="whitespace-nowrap rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white">TikTok</button>
    </div>
    {error && <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle size={18} />{error}</div>}
    {notice && <div className="flex gap-2 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700"><CheckCircle2 size={18} />{notice}</div>}

    <section className="rounded-xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h2 className="font-bold text-gray-900">Envío automático al guardar</h2><p className="mt-1 max-w-3xl text-sm text-gray-500">Cada lista nueva se encola inmediatamente. Los mensajes se alternan entre destinatarios y los envíos respetan las instancias y la cadencia configuradas.</p></div>
        <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={Boolean(config.activo)} onChange={(event) => setConfig((current) => ({ ...current, activo: event.target.checked }))} />Automatización activa</label>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-gray-700">Máximo por lote<input type="number" min="1" max="20" value={config.batchSize || 3} onChange={(event) => setConfig((current) => ({ ...current, batchSize: Number(event.target.value) }))} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
        <label className="text-sm font-semibold text-gray-700">Intervalo (minutos)<input type="number" min="1" max="1440" value={config.intervalMinutes || 5} onChange={(event) => setConfig((current) => ({ ...current, intervalMinutes: Number(event.target.value) }))} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div><h3 className="text-sm font-bold text-gray-800">Mensajes configurados</h3><p className="mt-1 text-xs text-gray-500">Seleccione hasta 10 mensajes de la biblioteca de Difusiones.</p><div className="mt-2 max-h-72 space-y-2 overflow-auto rounded-lg border p-3">{availableMessages.map((message) => <label key={message.id} className="flex cursor-pointer items-start gap-2 rounded-lg p-2 text-sm hover:bg-gray-50"><input type="checkbox" checked={(config.mensajeIds || []).map(String).includes(String(message.id))} onChange={() => toggleValue("mensajeIds", message.id)} /><span className="min-w-0"><strong>{message.nombre}</strong><span className="mt-0.5 block line-clamp-2 text-xs text-gray-500">{message.contenido}</span></span></label>)}{!availableMessages.length && <p className="text-sm text-gray-500">No hay mensajes guardados. Créelos primero en la pestaña Difusiones.</p>}</div></div>
        <div><h3 className="text-sm font-bold text-gray-800">Instancias de salida</h3><p className="mt-1 text-xs text-gray-500">Seleccione los números de WhatsApp que repartirán los envíos.</p><div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">{INSTANCE_SLOTS.map((index) => { const disabled = DISABLED_INSTANCE_SLOTS.includes(index); const selected = selectedInstanceIndexes.includes(index); return <label key={index} className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${disabled ? "cursor-not-allowed bg-gray-100 opacity-60" : selected ? "border-green-300 bg-green-50" : "bg-white"}`}><input type="checkbox" checked={selected} disabled={disabled} onChange={() => toggleValue("instanceIndexes", index)} /><span>WA#{index}{disabled && <span className="block text-[11px] text-red-600">No disponible</span>}</span></label>; })}</div><p className="mt-3 text-xs text-gray-500">{messageHub?.configured ? `${messageHub.providerName} disponible.` : "Message Hub no disponible; la cola no podrá enviar."}</p></div>
      </div>
      <div className="mt-5 flex justify-end"><button type="button" onClick={save} disabled={saving || loading} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />}Guardar configuración</button></div>
    </section>

    <section className="rounded-xl border bg-white shadow-sm">
      <div className="border-b p-4"><h2 className="font-bold text-gray-900">Últimos registros guardados</h2><p className="text-xs text-gray-500">Listas ingresadas por los vendedores desde la sección TikTok.</p></div>
      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{tiktokLists.slice(0, 12).map((list) => <div key={list.id} className="rounded-xl border p-4"><div className="flex items-center justify-between gap-2"><strong className="text-sm text-gray-900">{list.fecha || list.nombre}</strong><span className="rounded-full bg-pink-50 px-2 py-1 text-xs font-bold text-pink-700">{list.totalClientes} números</span></div><p className="mt-2 text-xs text-gray-500">{list.creadoPor?.nombre || "Vendedor"} · {list.agencia?.nombre || "Sin agencia"}</p><p className="mt-1 text-xs text-gray-400">Guardado: {formatDateTime(list.createdAt)}</p></div>)}{!tiktokLists.length && <p className="py-6 text-center text-sm text-gray-500 sm:col-span-2 xl:col-span-3">Aún no existen registros TikTok.</p>}</div>
    </section>

    <section className="rounded-xl border bg-white shadow-sm">
      <div className="border-b p-4"><h2 className="font-bold text-gray-900">Últimos envíos TikTok</h2><p className="text-xs text-gray-500">Ejecuciones creadas automáticamente o desde el flujo TikTok.</p></div>
      <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{executions.map((execution) => <div key={execution.id} className="rounded-xl border p-4"><div className="flex items-center justify-between gap-2"><strong className="text-sm text-gray-900">Ejecución #{execution.id}</strong><span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-700">{executionStatusLabel(execution)}</span></div><p className="mt-2 text-xs text-gray-500">{formatDateTime(execution.createdAt)} · {execution.total} destinatarios</p><p className="mt-1 text-xs text-gray-500">{execution.messageCount || 1} mensaje(s) · WA {(execution.instanceIndexes || []).join(", ")}</p></div>)}{!executions.length && <p className="py-6 text-center text-sm text-gray-500 sm:col-span-2 xl:col-span-3">Aún no existen envíos TikTok.</p>}</div>
    </section>
  </div>;
}

TiktokAutomationPanel.propTypes = {
  messageHub: PropTypes.shape({ configured: PropTypes.bool, providerName: PropTypes.string }),
  onTabChange: PropTypes.func.isRequired,
};

function ClientesPisoPanel({ messageHub, onTabChange }) {
  const [floorMode, setFloorMode] = useState("automatico");
  const [config, setConfig] = useState({ activo: false, horaEnvio: "09:00", mensajeIds: [], instanceIndexes: [], batchSize: 3, intervalMinutes: 5 });
  const [floorMessages, setFloorMessages] = useState([]);
  const [messageForm, setMessageForm] = useState({ id: null, nombre: "", contenido: "" });
  const [agencias, setAgencias] = useState([]);
  const [lotes, setLotes] = useState([]);
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [sentBase, setSentBase] = useState([]);
  const [sentBaseFilters, setSentBaseFilters] = useState({ modo: "intervalo", desde: "", hasta: "", fechaDiaria: toDateTimeLocal(new Date()).slice(0, 10), estadoEnvio: "todos" });
  const [appliedSentBaseFilters, setAppliedSentBaseFilters] = useState({ desde: "", hasta: "", estadoEnvio: "todos" });
  const [sentBasePage, setSentBasePage] = useState(1);
  const [sentBasePageSize, setSentBasePageSize] = useState(10);
  const [sentBasePagination, setSentBasePagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [sentBaseLoading, setSentBaseLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingMessage, setSavingMessage] = useState(false);
  const [manualClients, setManualClients] = useState([]);
  const [manualSelectedIds, setManualSelectedIds] = useState([]);
  const [manualFilters, setManualFilters] = useState({ search: "", desde: "", hasta: "", estado: "todos", contrato: "todos" });
  const [manualAppliedFilters, setManualAppliedFilters] = useState({ search: "", desde: "", hasta: "", estado: "todos", contrato: "todos" });
  const [manualFilterOptions, setManualFilterOptions] = useState({ estados: [], contratos: [] });
  const [manualPage, setManualPage] = useState(1);
  const [manualPageSize, setManualPageSize] = useState(25);
  const [manualPagination, setManualPagination] = useState({ page: 1, pageSize: 25, total: 0, totalPages: 1 });
  const [manualLoading, setManualLoading] = useState(false);
  const [manualSending, setManualSending] = useState(false);
  const [manualResult, setManualResult] = useState(null);
  const [error, setError] = useState("");
  const selectedInstanceIndexes = (config.instanceIndexes || [])
    .map(Number)
    .filter((index) => !DISABLED_INSTANCE_SLOTS.includes(index));
  const availableInstanceIndexes = INSTANCE_SLOTS.filter((index) => !DISABLED_INSTANCE_SLOTS.includes(index));

  const loadBatch = useCallback(async (id) => {
    if (!id) return;
    const response = await api.get(`/api/ghl/difusiones/clientes-piso/lotes/${id}`);
    setSelectedBatch(response.data.lote);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [configurationResponse, messagesResponse, batchesResponse] = await Promise.all([
        api.get("/api/ghl/difusiones/clientes-piso/configuracion"),
        api.get("/api/ghl/difusiones/clientes-piso/mensajes"),
        api.get("/api/ghl/difusiones/clientes-piso/lotes"),
      ]);
      setConfig({
        ...configurationResponse.data.configuracion,
        instanceIndexes: (configurationResponse.data.configuracion.instanceIndexes || [])
          .map(Number)
          .filter((index) => !DISABLED_INSTANCE_SLOTS.includes(index)),
      });
      setFloorMessages(messagesResponse.data.mensajes || []);
      setAgencias(configurationResponse.data.agencias || []);
      setLotes(batchesResponse.data.lotes || []);
      if (selectedBatch?.id) await loadBatch(selectedBatch.id);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [loadBatch, selectedBatch?.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (sentBaseFilters.modo === "intervalo" && sentBaseFilters.desde && sentBaseFilters.hasta && sentBaseFilters.desde > sentBaseFilters.hasta) return undefined;
    const debounceId = window.setTimeout(() => {
      setSentBasePage(1);
      setAppliedSentBaseFilters(sentBaseFilters.modo === "diario"
        ? { desde: sentBaseFilters.fechaDiaria, hasta: sentBaseFilters.fechaDiaria, estadoEnvio: sentBaseFilters.estadoEnvio }
        : { desde: sentBaseFilters.desde, hasta: sentBaseFilters.hasta, estadoEnvio: sentBaseFilters.estadoEnvio });
    }, 500);
    return () => window.clearTimeout(debounceId);
  }, [sentBaseFilters]);

  const loadSentBase = useCallback(async () => {
    setSentBaseLoading(true);
    setError("");
    try {
      const response = await api.get("/api/ghl/difusiones/clientes-piso/base-envios", {
        params: {
          ...appliedSentBaseFilters,
          page: sentBasePage,
          pageSize: sentBasePageSize,
        },
      });
      setSentBase(response.data.registros || []);
      setSentBasePagination(response.data.pagination || { page: sentBasePage, pageSize: sentBasePageSize, total: 0, totalPages: 1 });
    } catch (requestError) {
      setSentBase([]);
      setError(errorMessage(requestError));
    } finally {
      setSentBaseLoading(false);
    }
  }, [appliedSentBaseFilters, sentBasePage, sentBasePageSize]);

  useEffect(() => { loadSentBase(); }, [loadSentBase]);
  useEffect(() => {
    if (manualFilters.desde && manualFilters.hasta && manualFilters.desde > manualFilters.hasta) return undefined;
    const debounceId = window.setTimeout(() => {
      setManualPage(1);
      setManualAppliedFilters({ ...manualFilters, search: manualFilters.search.trim() });
    }, 500);
    return () => window.clearTimeout(debounceId);
  }, [manualFilters]);

  const loadManualClients = useCallback(async () => {
    if (floorMode !== "manual") return;
    setManualLoading(true);
    setError("");
    try {
      const response = await api.get("/api/ghl/difusiones/clientes-piso/manual/clientes", {
        params: { ...manualAppliedFilters, page: manualPage, pageSize: manualPageSize },
      });
      setManualClients(response.data.clientes || []);
      setManualPagination(response.data.pagination || { page: manualPage, pageSize: manualPageSize, total: 0, totalPages: 1 });
      setManualFilterOptions(response.data.filtros || { estados: [], contratos: [] });
    } catch (requestError) {
      setManualClients([]);
      setError(errorMessage(requestError));
    } finally {
      setManualLoading(false);
    }
  }, [floorMode, manualAppliedFilters, manualPage, manualPageSize]);

  useEffect(() => { loadManualClients(); }, [loadManualClients]);
  useEffect(() => {
    if (!selectedBatch?.id || !["pending", "running"].includes(selectedBatch.estado)) return undefined;
    const timer = window.setInterval(() => loadBatch(selectedBatch.id).catch(() => {}), 10000);
    return () => window.clearInterval(timer);
  }, [loadBatch, selectedBatch?.estado, selectedBatch?.id]);

  const toggleValue = (field, value) => setConfig((current) => ({
    ...current,
    [field]: current[field].map(String).includes(String(value))
      ? current[field].filter((item) => String(item) !== String(value))
      : [...current[field], value],
  }));

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await api.put("/api/ghl/difusiones/clientes-piso/configuracion", config);
      setConfig(response.data.configuracion);
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSaving(false);
    }
  };

  const changeAutomaticProcessState = async (event) => {
    const activo = event.target.checked;
    if (activo) {
      setConfig((current) => ({ ...current, activo: true }));
      return;
    }

    const confirmation = await Swal.fire({
      title: "¿Desactivar clientes piso?",
      text: "Se detendrá el proceso automático y se cancelarán los envíos que continúen pendientes.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, desactivar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc2626",
    });
    if (!confirmation.isConfirmed) return;

    setSaving(true);
    setError("");
    try {
      const response = await api.put("/api/ghl/difusiones/clientes-piso/configuracion", {
        ...config,
        activo: false,
      });
      setConfig(response.data.configuracion);
      await Swal.fire({
        title: "Proceso desactivado",
        text: "Clientes piso quedó inactivo y los envíos pendientes fueron cancelados.",
        icon: "success",
        confirmButtonColor: "#16a34a",
      });
    } catch (requestError) {
      const message = errorMessage(requestError);
      setError(message);
      await Swal.fire("No se pudo desactivar", message, "error");
    } finally {
      setSaving(false);
    }
  };

  const saveMessage = async (event) => {
    event.preventDefault();
    setSavingMessage(true);
    setError("");
    try {
      const payload = { nombre: messageForm.nombre, contenido: messageForm.contenido };
      if (messageForm.id) {
        await api.put(`/api/ghl/difusiones/clientes-piso/mensajes/${messageForm.id}`, payload);
      } else {
        await api.post("/api/ghl/difusiones/clientes-piso/mensajes", payload);
      }
      const response = await api.get("/api/ghl/difusiones/clientes-piso/mensajes");
      setFloorMessages(response.data.mensajes || []);
      setMessageForm({ id: null, nombre: "", contenido: "" });
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setSavingMessage(false);
    }
  };

  const deleteMessage = async (message) => {
    if (!window.confirm(`¿Eliminar el mensaje "${message.nombre}" de clientes piso?`)) return;
    setError("");
    try {
      await api.delete(`/api/ghl/difusiones/clientes-piso/mensajes/${message.id}`);
      setFloorMessages((current) => current.filter((item) => String(item.id) !== String(message.id)));
      if (String(messageForm.id) === String(message.id)) {
        setMessageForm({ id: null, nombre: "", contenido: "" });
      }
    } catch (requestError) {
      setError(errorMessage(requestError));
    }
  };

  const toggleManualClient = (id) => {
    setManualSelectedIds((current) => current.includes(String(id))
      ? current.filter((value) => value !== String(id))
      : current.length >= 100 ? current : [...current, String(id)]);
  };

  const toggleManualPage = () => {
    const pageIds = manualClients.map((client) => String(client.id));
    const allSelected = pageIds.length > 0 && pageIds.every((id) => manualSelectedIds.includes(id));
    setManualSelectedIds((current) => {
      if (allSelected) return current.filter((id) => !pageIds.includes(id));
      return [...new Set([...current, ...pageIds])].slice(0, 100);
    });
  };

  const sendManual = async () => {
    if (!manualSelectedIds.length) {
      setError("Seleccione al menos un cliente para la prueba manual.");
      return;
    }
    if (!(config.mensajeIds || []).length || !selectedInstanceIndexes.length) {
      setError("Seleccione al menos un mensaje y una instancia de salida.");
      return;
    }
    if (!window.confirm(`¿Crear la difusión manual para ${manualSelectedIds.length} cliente(s) seleccionado(s)?`)) return;
    setManualSending(true);
    setManualResult(null);
    setError("");
    try {
      const response = await api.post("/api/ghl/difusiones/clientes-piso/manual/enviar", {
        confirmation: "ENVIAR",
        solicitudIds: manualSelectedIds,
        mensajeIds: config.mensajeIds,
        instanceIndexes: selectedInstanceIndexes,
        batchSize: config.batchSize,
        intervalMinutes: config.intervalMinutes,
      });
      setManualResult(response.data);
      setManualSelectedIds([]);
      await loadManualClients();
    } catch (requestError) {
      setError(errorMessage(requestError));
    } finally {
      setManualSending(false);
    }
  };

  const statusClass = (status) => ({
    sent: "bg-green-100 text-green-800", synced: "bg-blue-100 text-blue-800",
    excluded: "bg-amber-100 text-amber-800", error: "bg-red-100 text-red-700",
    failed: "bg-red-100 text-red-700", pending: "bg-gray-100 text-gray-700",
    processing: "bg-blue-100 text-blue-800", tagged: "bg-green-100 text-green-800",
  }[status] || "bg-gray-100 text-gray-700");
  const contractClass = (status) => String(status || "").toUpperCase().includes("REVISION")
    ? "bg-amber-100 text-amber-800"
    : String(status || "").toUpperCase().includes("APROBAD")
      ? "bg-green-100 text-green-800"
      : "bg-gray-100 text-gray-700";

  return <div className="min-h-screen space-y-5 bg-gray-50 p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="text-sm font-semibold text-green-700">GoHighLevel · Message Hub</div><h1 className="text-2xl font-bold text-gray-900">Difusión de mensajes</h1><p className="mt-1 text-sm text-gray-500">Proceso diario de clientes piso aprobados en Uphone.</p></div>
      <button type="button" onClick={() => { load(); loadSentBase(); }} disabled={loading || sentBaseLoading} aria-label="Actualizar clientes piso" className="inline-flex items-center gap-2 rounded-lg border bg-white px-3 py-2 text-sm font-bold text-gray-700 shadow-sm disabled:opacity-50"><RefreshCcw size={17} className={loading || sentBaseLoading ? "animate-spin" : ""} /> Actualizar</button>
    </header>
    <div className="flex gap-2 rounded-xl border bg-white p-2 shadow-sm" role="tablist" aria-label="Secciones de difusión">
      <button type="button" role="tab" aria-selected="false" onClick={() => onTabChange("difusiones")} className="rounded-lg px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">Difusiones</button>
      <button type="button" role="tab" aria-selected="true" className="rounded-lg bg-green-600 px-4 py-2 text-sm font-bold text-white">Clientes piso</button>
      <button type="button" role="tab" aria-selected="false" onClick={() => onTabChange("tiktok")} className="rounded-lg px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-100">TikTok</button>
    </div>
    {error && <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertTriangle size={18} />{error}</div>}

    <div className="grid gap-2 rounded-xl border bg-white p-2 shadow-sm sm:grid-cols-2" role="tablist" aria-label="Tipo de envío de clientes piso">
      <button type="button" role="tab" aria-selected={floorMode === "automatico"} onClick={() => setFloorMode("automatico")} className={`rounded-lg px-4 py-3 text-sm font-bold ${floorMode === "automatico" ? "bg-green-600 text-white" : "text-gray-600 hover:bg-gray-100"}`}>Automática</button>
      <button type="button" role="tab" aria-selected={floorMode === "manual"} onClick={() => setFloorMode("manual")} className={`rounded-lg px-4 py-3 text-sm font-bold ${floorMode === "manual" ? "bg-blue-600 text-white" : "text-gray-600 hover:bg-gray-100"}`}>Manual · Pruebas</button>
    </div>

    <section className="rounded-xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="font-bold text-gray-900">{floorMode === "automatico" ? "Configuración diaria automática" : "Prueba manual con selección"}</h2><p className="mt-1 text-sm text-gray-500">{floorMode === "automatico" ? "Procesa únicamente las solicitudes del día anterior en America/Guayaquil. No recorre el histórico al activarse." : "Permite escoger clientes de toda la base Uphone. Solo aparecen solicitudes aprobadas, sin contratos aprobados y sin duplicados."}</p></div>{floorMode === "automatico" && <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={Boolean(config.activo)} disabled={saving} onChange={changeAutomaticProcessState} />Proceso activo</label>}</div>
      <div className={`mt-5 grid gap-4 ${floorMode === "automatico" ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {floorMode === "automatico" && <label className="text-sm font-semibold text-gray-700">Hora diaria<input type="time" value={config.horaEnvio || "09:00"} onChange={(event) => setConfig({ ...config, horaEnvio: event.target.value })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>}
        <label className="text-sm font-semibold text-gray-700">Máximo por lote<input type="number" min="1" max="20" value={config.batchSize || 3} onChange={(event) => setConfig({ ...config, batchSize: Number(event.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
        <label className="text-sm font-semibold text-gray-700">Intervalo (minutos)<input type="number" min="1" max="1440" value={config.intervalMinutes || 5} onChange={(event) => setConfig({ ...config, intervalMinutes: Number(event.target.value) })} className="mt-1 w-full rounded-lg border px-3 py-2.5" /></label>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div><div className="flex items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-gray-800">Mensajes de clientes piso</h3><p className="text-xs text-gray-500">Biblioteca exclusiva para este proceso.</p></div><button type="button" onClick={() => setMessageForm({ id: null, nombre: "", contenido: "" })} className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-bold text-green-700" aria-label="Crear mensaje de clientes piso"><Plus size={15} />Nuevo</button></div><div className="mt-2 max-h-64 space-y-2 overflow-auto rounded-lg border p-3">{floorMessages.map((message) => <div key={message.id} className="flex items-start gap-2 rounded-lg p-2 text-sm hover:bg-gray-50"><label className="flex min-w-0 flex-1 cursor-pointer gap-2"><input type="checkbox" checked={(config.mensajeIds || []).map(String).includes(String(message.id))} onChange={() => toggleValue("mensajeIds", message.id)} /><span className="min-w-0"><strong>{message.nombre}</strong><span className="mt-0.5 block line-clamp-2 text-xs text-gray-500">{message.contenido}</span></span></label><button type="button" onClick={() => setMessageForm({ id: message.id, nombre: message.nombre, contenido: message.contenido })} className="rounded-md p-1.5 text-blue-700 hover:bg-blue-50" aria-label={`Editar mensaje ${message.nombre}`}><Pencil size={15} /></button><button type="button" onClick={() => deleteMessage(message)} className="rounded-md p-1.5 text-red-700 hover:bg-red-50" aria-label={`Eliminar mensaje ${message.nombre}`}><Trash2 size={15} /></button></div>)}{!floorMessages.length && <p className="text-sm text-gray-500">No hay mensajes de clientes piso. Cree uno para poder activar el proceso.</p>}</div></div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-gray-800">Instancias de salida</h3>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfig((current) => ({ ...current, instanceIndexes: availableInstanceIndexes }))} className="rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-bold text-blue-700">Seleccionar todas</button>
              <button type="button" onClick={() => setConfig((current) => ({ ...current, instanceIndexes: [] }))} className="rounded-lg border px-2.5 py-1.5 text-xs font-bold text-gray-600">Quitar todas</button>
            </div>
          </div>
          <p className="mt-1 text-xs text-gray-500">Seleccione los números que participarán en la difusión diaria.</p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {INSTANCE_SLOTS.map((index) => {
              const disabled = DISABLED_INSTANCE_SLOTS.includes(index);
              const selected = selectedInstanceIndexes.includes(index);
              return (
                <label key={index} className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-semibold ${disabled ? "cursor-not-allowed bg-gray-100 opacity-60" : selected ? "border-green-300 bg-green-50" : "bg-white"}`}>
                  <input type="checkbox" checked={selected} disabled={disabled} onChange={() => toggleValue("instanceIndexes", index)} />
                  <span>WA#{index}{disabled && <span className="mt-0.5 block text-[11px] text-red-600">No disponible</span>}</span>
                </label>
              );
            })}
          </div>
          <div className="mt-3 rounded-lg border border-blue-100 bg-blue-50 p-3">
            <div className="text-xs font-bold uppercase tracking-wide text-blue-700">Números seleccionados ({selectedInstanceIndexes.length})</div>
            {selectedInstanceIndexes.length ? (
              <div className="mt-2 flex flex-wrap gap-2">{selectedInstanceIndexes.map((index) => <span key={index} className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs font-bold text-blue-800">WA#{index}</span>)}</div>
            ) : <p className="mt-1 text-xs text-blue-700">Aún no ha seleccionado ningún número.</p>}
          </div>
          <p className="mt-2 text-xs text-gray-500">{messageHub?.configured ? `${messageHub.providerName} disponible.` : "Message Hub no disponible; el proceso no podrá enviar."}</p>
        </div>
      </div>
      <form onSubmit={saveMessage} className="mt-5 rounded-xl border border-green-100 bg-green-50/50 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-sm font-bold text-gray-900">{messageForm.id ? "Editar mensaje de clientes piso" : "Crear mensaje de clientes piso"}</h3><p className="text-xs text-gray-500">Estos mensajes no aparecen en las difusiones normales.</p></div>{messageForm.id && <button type="button" onClick={() => setMessageForm({ id: null, nombre: "", contenido: "" })} className="text-xs font-bold text-gray-600">Cancelar edición</button>}</div><div className="mt-3 grid gap-3 md:grid-cols-[240px_1fr]"><label className="text-sm font-semibold text-gray-700">Nombre<input type="text" minLength="3" maxLength="120" required value={messageForm.nombre} onChange={(event) => setMessageForm((current) => ({ ...current, nombre: event.target.value }))} className="mt-1 w-full rounded-lg border bg-white px-3 py-2.5" placeholder="Ej. Seguimiento clientes piso" /></label><label className="text-sm font-semibold text-gray-700">Contenido<textarea rows="3" required value={messageForm.contenido} onChange={(event) => setMessageForm((current) => ({ ...current, contenido: event.target.value }))} className="mt-1 w-full resize-y rounded-lg border bg-white px-3 py-2.5" placeholder="Escriba el mensaje para clientes piso" /></label></div><div className="mt-3 flex justify-end"><button type="submit" disabled={savingMessage} className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{savingMessage ? <LoaderCircle size={16} className="animate-spin" /> : <Save size={16} />}{messageForm.id ? "Guardar cambios" : "Crear mensaje"}</button></div></form>
      <div className="mt-5 rounded-lg bg-gray-50 p-3 text-sm text-gray-600"><strong>Agencias detectadas en Uphone:</strong> {agencias.length ? agencias.join(", ") : "No se encontraron valores coincidentes para Matriz, Sangolquí o Caupicho."}</div>
      {floorMode === "automatico" && <div className="mt-4 flex justify-end"><button type="button" onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving ? <LoaderCircle size={17} className="animate-spin" /> : <Save size={17} />}Guardar configuración</button></div>}
    </section>

    {floorMode === "manual" && <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
      <div className="border-b p-4">
        <div><h2 className="font-bold text-gray-900">Seleccionar destinatarios</h2><p className="text-xs text-gray-500">Filtre la base aprobada y seleccione hasta 100 clientes por prueba.</p></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <label className="text-xs font-bold text-gray-600 xl:col-span-2">Buscar cliente, cédula, teléfono o agencia<div className="mt-1 flex rounded-lg border bg-white"><Search size={17} className="ml-3 mt-2.5 text-gray-400" /><input type="search" value={manualFilters.search} onChange={(event) => setManualFilters((current) => ({ ...current, search: event.target.value }))} className="w-full min-w-0 rounded-lg px-3 py-2 text-sm font-normal outline-none" placeholder="Buscar en la base aprobada" /></div></label>
          <label className="text-xs font-bold text-gray-600">Desde<input type="date" value={manualFilters.desde} onChange={(event) => setManualFilters((current) => ({ ...current, desde: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-bold text-gray-600">Hasta<input type="date" value={manualFilters.hasta} onChange={(event) => setManualFilters((current) => ({ ...current, hasta: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-bold text-gray-600">Estado<select value={manualFilters.estado} onChange={(event) => setManualFilters((current) => ({ ...current, estado: event.target.value }))} className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="todos">Todos</option>{manualFilterOptions.estados.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="text-xs font-bold text-gray-600">Contrato<select value={manualFilters.contrato} onChange={(event) => setManualFilters((current) => ({ ...current, contrato: event.target.value }))} className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="todos">Todos</option>{manualFilterOptions.contratos.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="text-xs font-bold text-gray-600">Cantidad de registros<input type="number" min="1" max="100" value={manualPageSize} onChange={(event) => { setManualPageSize(Math.min(100, Math.max(1, Number(event.target.value) || 1))); setManualPage(1); }} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label>
          <div className="flex items-end"><button type="button" onClick={() => setManualFilters({ search: "", desde: "", hasta: "", estado: "todos", contrato: "todos" })} className="w-full rounded-lg border bg-white px-3 py-2 text-xs font-bold text-gray-600">Limpiar filtros</button></div>
        </div>
        {manualFilters.desde && manualFilters.hasta && manualFilters.desde > manualFilters.hasta && <p className="mt-2 text-sm font-semibold text-red-600">La fecha inicial no puede ser posterior a la fecha final.</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm"><span className="font-semibold text-blue-700">{manualSelectedIds.length} seleccionado(s)</span><div className="flex gap-2"><button type="button" onClick={() => setManualSelectedIds([])} disabled={!manualSelectedIds.length} className="rounded-lg border px-3 py-2 text-xs font-bold text-gray-600 disabled:opacity-40">Quitar selección</button><button type="button" onClick={toggleManualPage} disabled={!manualClients.length || manualLoading} className="rounded-lg border px-3 py-2 text-xs font-bold text-gray-700 disabled:opacity-40">{manualClients.length && manualClients.every((client) => manualSelectedIds.includes(String(client.id))) ? "Quitar página" : "Seleccionar página"}</button></div></div>
      </div>
      {manualResult && <div className="border-b border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"><strong>Difusión #{manualResult.execution?.id} creada.</strong> {manualResult.preparados} cliente(s) preparado(s){manualResult.omitidos ? ` y ${manualResult.omitidos} omitido(s).` : "."}</div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-sm"><thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="w-12 px-3 py-3"><input type="checkbox" checked={manualClients.length > 0 && manualClients.every((client) => manualSelectedIds.includes(String(client.id)))} onChange={toggleManualPage} disabled={!manualClients.length || manualLoading} aria-label="Seleccionar todos los registros de la página" /></th><th className="px-3 py-3">Cliente</th><th className="px-3 py-3">Cédula</th><th className="px-3 py-3">Teléfono</th><th className="px-3 py-3">Agencia</th><th className="px-3 py-3">Fecha</th><th className="px-3 py-3">Contrato</th><th className="px-3 py-3">Estado</th></tr></thead><tbody className="divide-y">
        {manualClients.map((client) => <tr key={client.id} className={manualSelectedIds.includes(String(client.id)) ? "bg-blue-50" : ""}><td className="px-3 py-3"><input type="checkbox" checked={manualSelectedIds.includes(String(client.id))} onChange={() => toggleManualClient(client.id)} aria-label={`Seleccionar ${client.cliente || client.cedula || client.id}`} /></td><td className="px-3 py-3 font-semibold text-gray-900">{client.cliente || "—"}</td><td className="px-3 py-3">{client.cedula || "—"}</td><td className="px-3 py-3">{client.telefono || "—"}</td><td className="px-3 py-3">{client.agencia || "—"}</td><td className="px-3 py-3">{client.fechaOrigen || "—"}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${contractClass(client.contrato)}`}>{client.contrato || "—"}</span></td><td className="px-3 py-3">{client.estadoSolicitud || "—"}</td></tr>)}
        {!manualLoading && !manualClients.length && <tr><td colSpan="8" className="px-4 py-10 text-center text-gray-500">No hay clientes aprobados que cumplan los filtros.</td></tr>}
        {manualLoading && <tr><td colSpan="8" className="px-4 py-10 text-center text-gray-500"><LoaderCircle size={18} className="mr-2 inline animate-spin" />Cargando clientes elegibles...</td></tr>}
      </tbody></table></div>
      <div className="flex flex-col gap-3 border-t bg-gray-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><span className="text-sm text-gray-600">{manualPagination.total} clientes únicos · Página {manualPagination.page} de {manualPagination.totalPages}</span><div className="flex flex-wrap gap-2"><button type="button" disabled={manualPage <= 1 || manualLoading} onClick={() => setManualPage((current) => Math.max(1, current - 1))} className="rounded-lg border bg-white px-3 py-2 text-sm font-bold disabled:opacity-40">Anterior</button><button type="button" disabled={manualPage >= manualPagination.totalPages || manualLoading} onClick={() => setManualPage((current) => current + 1)} className="rounded-lg border bg-white px-3 py-2 text-sm font-bold disabled:opacity-40">Siguiente</button><button type="button" onClick={sendManual} disabled={manualSending || !manualSelectedIds.length || !messageHub?.configured} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{manualSending ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}Enviar prueba manual</button></div></div>
    </section>}

    <section className="overflow-hidden rounded-xl border bg-white shadow-sm">
      <div className="border-b p-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div><h2 className="font-bold text-gray-900">Base de clientes piso</h2><p className="text-xs text-gray-500">Trazabilidad de clientes preparados, enviados, pendientes, excluidos o con error.</p></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <label className="text-xs font-bold text-gray-600">Planificación<select value={sentBaseFilters.modo} onChange={(event) => setSentBaseFilters((current) => ({ ...current, modo: event.target.value }))} className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="intervalo">Intervalo de fechas</option><option value="diario">Planificación diaria</option></select></label>
            {sentBaseFilters.modo === "diario" ? <label className="text-xs font-bold text-gray-600 xl:col-span-2">Día planificado<input type="date" value={sentBaseFilters.fechaDiaria} onChange={(event) => setSentBaseFilters((current) => ({ ...current, fechaDiaria: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label> : <><label className="text-xs font-bold text-gray-600">Desde<input type="date" value={sentBaseFilters.desde} onChange={(event) => setSentBaseFilters((current) => ({ ...current, desde: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label><label className="text-xs font-bold text-gray-600">Hasta<input type="date" value={sentBaseFilters.hasta} onChange={(event) => setSentBaseFilters((current) => ({ ...current, hasta: event.target.value }))} className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm font-normal" /></label></>}
            <label className="text-xs font-bold text-gray-600">Estado<select value={sentBaseFilters.estadoEnvio} onChange={(event) => setSentBaseFilters((current) => ({ ...current, estadoEnvio: event.target.value }))} className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal"><option value="todos">Todos</option><option value="enviado">Enviado</option><option value="no_enviado">No enviado</option></select></label>
            <label className="text-xs font-bold text-gray-600">Registros<select value={sentBasePageSize} onChange={(event) => { setSentBasePageSize(Number(event.target.value)); setSentBasePage(1); }} className="mt-1 block w-full rounded-lg border bg-white px-3 py-2 text-sm font-normal">{[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
          </div>
        </div>
        {sentBaseFilters.modo === "intervalo" && sentBaseFilters.desde && sentBaseFilters.hasta && sentBaseFilters.desde > sentBaseFilters.hasta && <p className="mt-2 text-sm font-semibold text-red-600">La fecha inicial no puede ser posterior a la fecha final.</p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1200px] text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="px-3 py-3">Fecha</th><th className="px-3 py-3">Cliente</th><th className="px-3 py-3">Cédula</th><th className="px-3 py-3">Teléfono</th><th className="px-3 py-3">Agencia</th><th className="px-3 py-3">Contrato</th><th className="px-3 py-3">Canal</th><th className="px-3 py-3">Situación</th><th className="px-3 py-3">Estado</th><th className="px-3 py-3">Novedad</th></tr></thead>
          <tbody className="divide-y">
            {sentBase.map((record) => <tr key={record.id} className="align-top"><td className="whitespace-nowrap px-3 py-3">{record.fechaOrigen || "—"}</td><td className="px-3 py-3 font-semibold text-gray-900">{record.cliente || "—"}</td><td className="px-3 py-3">{record.cedula || "—"}</td><td className="px-3 py-3">{record.telefono || "—"}</td><td className="px-3 py-3">{record.agencia || "—"}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${contractClass(record.contrato)}`}>{record.contrato || "—"}</span></td><td className="px-3 py-3">{record.instanceIndex ? `WA#${record.instanceIndex}` : "—"}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${statusClass(record.estadoEnvio)}`}>{DETAIL_STATUS[record.estadoEnvio] || record.estadoEnvio}</span></td><td className="px-3 py-3">{record.yaEnviado ? <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-1 text-xs font-bold text-green-800"><CheckCircle2 size={13} />Enviado</span> : <span className="rounded-full bg-gray-100 px-2 py-1 text-xs font-bold text-gray-600">No enviado</span>}</td><td className="max-w-xs px-3 py-3 text-xs text-red-700">{record.errorEnvio || "—"}</td></tr>)}
            {!sentBaseLoading && !sentBase.length && <tr><td colSpan="10" className="px-4 py-10 text-center text-sm text-gray-500">No hay clientes para el intervalo seleccionado.</td></tr>}
            {sentBaseLoading && <tr><td colSpan="10" className="px-4 py-10 text-center text-sm text-gray-500"><LoaderCircle size={18} className="mr-2 inline animate-spin" />Cargando base...</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-3 border-t bg-gray-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <span className="text-gray-600">{sentBasePagination.total} registros · Página {sentBasePagination.page} de {sentBasePagination.totalPages}</span>
        <div className="flex gap-2"><button type="button" disabled={sentBasePage <= 1 || sentBaseLoading} onClick={() => setSentBasePage((current) => Math.max(1, current - 1))} className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 font-bold text-gray-700 disabled:opacity-40"><ChevronLeft size={16} />Anterior</button><button type="button" disabled={sentBasePage >= sentBasePagination.totalPages || sentBaseLoading} onClick={() => setSentBasePage((current) => current + 1)} className="inline-flex items-center gap-1 rounded-lg border bg-white px-3 py-2 font-bold text-gray-700 disabled:opacity-40">Siguiente<ChevronRight size={16} /></button></div>
      </div>
    </section>

    <section className="grid gap-5 xl:grid-cols-[340px_1fr]">
      <div className="rounded-xl border bg-white shadow-sm"><div className="border-b p-4"><h2 className="font-bold text-gray-900">Lotes diarios</h2><p className="text-xs text-gray-500">La fecha corresponde a la solicitud Uphone.</p></div><div className="max-h-[620px] divide-y overflow-auto">{lotes.map((lot) => <button key={lot.id} type="button" onClick={() => loadBatch(lot.id).catch((requestError) => setError(errorMessage(requestError)))} className={`w-full p-4 text-left hover:bg-gray-50 ${String(selectedBatch?.id) === String(lot.id) ? "bg-green-50" : ""}`}><div className="flex justify-between gap-2"><strong className="text-sm text-gray-900">{lot.fechaOrigen}</strong><span className={`rounded-full px-2 py-1 text-xs font-bold ${statusClass(lot.estado)}`}>{lot.estado}</span></div><p className="mt-1 text-xs text-gray-500">{lot.total} registros · {lot.pendientes} preparados · {lot.excluidos} excluidos · {lot.errores} errores</p></button>)}{!lotes.length && <p className="p-6 text-center text-sm text-gray-500">Aún no existen lotes procesados.</p>}</div></div>
      <div className="overflow-hidden rounded-xl border bg-white shadow-sm">{selectedBatch ? <><div className="border-b p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-bold text-gray-900">Lote del {selectedBatch.fechaOrigen}</h2><p className="text-xs text-gray-500">Ejecución {selectedBatch.ejecucionId ? `#${selectedBatch.ejecucionId}` : "sin envío"}</p></div><button type="button" onClick={() => loadBatch(selectedBatch.id)} className="rounded-lg border p-2 text-gray-600" aria-label="Actualizar progreso del lote"><RefreshCcw size={17} /></button></div><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(selectedBatch.resumen || {}).map(([key, value]) => <div key={key} className="rounded-lg bg-gray-50 p-3 text-center"><div className="text-xl font-bold text-gray-900">{value}</div><div className="text-xs capitalize text-gray-500">{key}</div></div>)}</div></div><div className="max-h-[520px] overflow-auto"><table className="min-w-[1050px] w-full text-sm"><thead className="sticky top-0 bg-gray-50 text-left text-xs uppercase text-gray-500"><tr><th className="px-3 py-3">Fecha origen</th><th className="px-3 py-3">Agencia</th><th className="px-3 py-3">Cliente</th><th className="px-3 py-3">Teléfono</th><th className="px-3 py-3">Contrato</th><th className="px-3 py-3">Instancia</th><th className="px-3 py-3">Sincronización</th><th className="px-3 py-3">Envío</th><th className="px-3 py-3">Novedad</th></tr></thead><tbody className="divide-y">{(selectedBatch.detalles || []).map((detail) => <tr key={detail.id}><td className="px-3 py-3">{selectedBatch.fechaOrigen}</td><td className="px-3 py-3">{detail.agencia || "—"}</td><td className="px-3 py-3 font-semibold">{detail.cliente || "—"}</td><td className="px-3 py-3">{detail.telefono || "—"}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${contractClass(detail.contrato)}`}>{detail.contrato || "—"}</span></td><td className="px-3 py-3">{detail.instanceIndex ? `WA#${detail.instanceIndex}` : "—"}</td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${statusClass(detail.syncStatus)}`}>{detail.syncStatus}</span></td><td className="px-3 py-3"><span className={`rounded-full px-2 py-1 text-xs font-bold ${statusClass(detail.estadoEnvio)}`}>{detail.estadoEnvio}</span></td><td className="max-w-xs px-3 py-3 text-xs text-red-700">{detail.errorEnvio || "—"}</td></tr>)}</tbody></table></div></> : <div className="p-12 text-center text-sm text-gray-500"><Eye className="mx-auto mb-2" />Seleccione un lote para revisar su progreso.</div>}</div>
    </section>
  </div>;
}

ClientesPisoPanel.propTypes = {
  messageHub: PropTypes.shape({
    configured: PropTypes.bool,
    providerName: PropTypes.string,
    instanceSlots: PropTypes.arrayOf(PropTypes.number),
    disabledInstanceSlots: PropTypes.arrayOf(PropTypes.number),
  }),
  onTabChange: PropTypes.func.isRequired,
};

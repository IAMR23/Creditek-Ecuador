const { createGhlClient, getGhlConfig, requestGhl, toId } = require("./ghlService");
const { extraerContactoDesdeUpsert } = require("./ghlCedulaService");
const { limpiarTelefono } = require("../utils/stevoUtils");

const NUMERO_4800 = "+593979104800";
const ETIQUETA_4800 = "wa: +593979104800";

async function etiquetarMensajeEntrante4800({ payload, instancia, isFromMe, upsertResponse }) {
  const deviceNumber = payload?.device?.number ?? payload?.data?.device?.number;
  // Si se proporciona el numero del dispositivo, es la fuente mas precisa.
  const es4800 = deviceNumber != null
    ? limpiarTelefono(deviceNumber) === NUMERO_4800
    : String(instancia || "").trim() === "4800" || limpiarTelefono(instancia) === NUMERO_4800;
  if (isFromMe || !es4800) return { status: "ignored" };

  const contact = extraerContactoDesdeUpsert(upsertResponse);
  const contactId = toId(contact?.id || contact?._id || contact?.contactId);
  if (!contactId) return { status: "contact_not_found" };

  const config = getGhlConfig({ requirePipelineId: false });
  const client = createGhlClient({
    ...config,
    apiVersion: process.env.GHL_CONTACTS_API_VERSION || "2021-07-28",
  });
  await requestGhl(client, {
    method: "POST",
    url: `/contacts/${encodeURIComponent(contactId)}/tags`,
    data: { tags: [ETIQUETA_4800] },
    maxRetries: 2,
  });
  return { status: "tagged" };
}

module.exports = { etiquetarMensajeEntrante4800 };

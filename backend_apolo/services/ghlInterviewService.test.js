const assert = require("node:assert/strict");
const { test } = require("node:test");

const {
  INTERVIEW_TAG,
  INTERVIEW_LINK,
  INTERVIEW_MESSAGE,
  normalizeEcuadorMobilePhone,
  sendInterviewLink,
} = require("./ghlInterviewService");

const jsonResponse = (payload, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => "application/json" },
  json: async () => payload,
});

test("normaliza celulares ecuatorianos aceptados por GHL", () => {
  assert.equal(normalizeEcuadorMobilePhone("099 123 4567"), "+593991234567");
  assert.equal(normalizeEcuadorMobilePhone("+593 99 123 4567"), "+593991234567");
  assert.equal(normalizeEcuadorMobilePhone("022345678"), "");
});

test("envia el enlace mediante el proveedor e instancia de Message Hub", async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("conversationChannels/SMS")) {
      return jsonResponse({
        conversationChannel: {
          SMS: [{ conversationProvider: { _id: "provider-abs", name: "Whatsapp" } }],
        },
      });
    }
    if (url.endsWith("/contacts/upsert")) {
      return jsonResponse({ contact: { id: "contact-1" } });
    }
    if (url.endsWith("/conversations/messages")) {
      return jsonResponse({ messageId: "message-1" });
    }
    return jsonResponse({});
  };

  const result = await sendInterviewLink(
    { phone: "0991234567", instanceIndex: 10 },
    {
      getConfig: () => ({
        token: "secret",
        locationId: "location-abs",
        baseUrl: "https://services.example.test",
      }),
      fetch: fakeFetch,
    },
  );

  assert.equal(result.instanceIndex, 10);
  assert.equal(result.messageId, "message-1");
  assert.equal(result.tag, INTERVIEW_TAG);
  assert.equal(calls.length, 4);
  assert.equal(calls[0].options.headers.Version, "v3");
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    locationId: "location-abs",
    phone: "+593991234567",
    country: "EC",
    createNewIfDuplicateAllowed: false,
  });
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    type: "SMS",
    contactId: "contact-1",
    conversationProviderId: "provider-abs",
    message: `${INTERVIEW_MESSAGE}\n\n{ WA#10 }`,
  });
  assert.equal(calls[3].url, "https://services.example.test/contacts/contact-1/tags");
  assert.equal(calls[3].options.method, "POST");
  assert.equal(calls[3].options.headers.Version, "v3");
  assert.deepEqual(JSON.parse(calls[3].options.body), {
    tags: ["agendada"],
  });
});

test("no etiqueta el contacto cuando falla el envio del mensaje", async () => {
  const calls = [];
  const fakeFetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("conversationChannels/SMS")) {
      return jsonResponse({
        conversationChannel: {
          SMS: [{ conversationProvider: { _id: "provider-abs", name: "Whatsapp" } }],
        },
      });
    }
    if (url.endsWith("/contacts/upsert")) {
      return jsonResponse({ contact: { id: "contact-1" } });
    }
    return jsonResponse({ message: "No enviado" }, 500);
  };

  await assert.rejects(
    () => sendInterviewLink(
      { phone: "0991234567", instanceIndex: 10 },
      {
        getConfig: () => ({
          token: "secret",
          locationId: "location-abs",
          baseUrl: "https://services.example.test",
        }),
        fetch: fakeFetch,
      },
    ),
    { code: "GHL_ABS_UPSTREAM_ERROR" },
  );

  assert.equal(calls.length, 3);
  assert.equal(calls.some(({ url }) => url.endsWith("/tags")), false);
});

test("informa cuando el mensaje salio pero fallo la etiqueta agendada", async () => {
  const fakeFetch = async (url) => {
    if (url.includes("conversationChannels/SMS")) {
      return jsonResponse({
        conversationChannel: {
          SMS: [{ conversationProvider: { _id: "provider-abs", name: "Whatsapp" } }],
        },
      });
    }
    if (url.endsWith("/contacts/upsert")) {
      return jsonResponse({ contact: { id: "contact-1" } });
    }
    if (url.endsWith("/conversations/messages")) {
      return jsonResponse({ messageId: "message-1" });
    }
    return jsonResponse({ message: "No etiquetado" }, 500);
  };

  await assert.rejects(
    () => sendInterviewLink(
      { phone: "0991234567", instanceIndex: 10 },
      {
        getConfig: () => ({
          token: "secret",
          locationId: "location-abs",
          baseUrl: "https://services.example.test",
        }),
        fetch: fakeFetch,
      },
    ),
    {
      code: "GHL_ABS_INTERVIEW_TAG_FAILED",
      message: /fue enviado.*no se pudo agregar la etiqueta agendada/i,
    },
  );
});

test("compone el mensaje de invitacion de Alanis con el enlace de entrevista", () => {
  assert.equal(
    INTERVIEW_MESSAGE,
    `¡Hola! 👋
Te saluda Alanis del Departamento de Reclutamiento y Selección CREDITEK.

Te comento que hemos revisado tu información y tu perfil nos resulta interesante. Por ello, queremos invitarte a una entrevista.
Para ello por favor agenda tu entrevista en el siguiente enlace, en el horario que más se adapte a ti:


*ENLACE DE AGENDAMIENTO* :
${INTERVIEW_LINK}

¡Te esperamos!`,
  );
});

test("rechaza instancias fuera de los diez canales disponibles", async () => {
  await assert.rejects(
    () => sendInterviewLink({ phone: "0991234567", instanceIndex: 11 }),
    { code: "GHL_ABS_INSTANCE_INVALID" },
  );
});

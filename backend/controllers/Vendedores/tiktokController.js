const service = require("../../services/tiktokClientesService");

const respondError = (res, error) => res.status(error.statusCode || 500).json({
  ok: false,
  code: error.code || "TIKTOK_ERROR",
  message: error.message || "No se pudo completar la operacion TikTok",
});

async function create(req, res) {
  try {
    return res.status(201).json({ ok: true, lista: await service.createList(req.body || {}, req.user) });
  } catch (error) {
    return respondError(res, error);
  }
}

async function list(req, res) {
  try {
    return res.json({ ok: true, listas: await service.listLists({ ownerId: req.user.id }) });
  } catch (error) {
    return respondError(res, error);
  }
}

async function detail(req, res) {
  try {
    return res.json({ ok: true, lista: await service.getList(req.params.id, { ownerId: req.user.id }) });
  } catch (error) {
    return respondError(res, error);
  }
}

module.exports = { create, detail, list };
